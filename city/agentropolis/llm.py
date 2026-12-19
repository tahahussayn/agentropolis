"""LLM layer: any OpenAI-compatible endpoint (OpenRouter, DeepSeek, Ollama...) with record/replay.

Modes (LLM_MODE):
  auto    replay when recorded; otherwise live (and record) if LLM_API_KEY is set, else mock  [default]
  mock    deterministic heuristic brains; no network, no key
  replay  answer from llm-cache/ when the exact prompt was recorded, else fall back to mock
  record  call the live model and save every response into llm-cache/ (commit it)
  live    call the live model, don't record

Cache key = sha256(model + messages + schema). Every result says where it came from, and the UI
shows it, so a mocked answer is never passed off as a model's answer.
"""

from __future__ import annotations

import asyncio
import hashlib
import json
import logging
import re
from dataclasses import dataclass
from typing import Any, Callable

import httpx

from .config import CFG

log = logging.getLogger("llm")


@dataclass
class LLMResult:
    data: dict
    model: str
    source: str  # live | replay | mock


def _key(model: str, messages: list[dict], schema: dict | None) -> str:
    raw = json.dumps({"m": model, "msg": messages, "s": schema}, sort_keys=True)
    return hashlib.sha256(raw.encode()).hexdigest()


def _extract_json(text: str) -> dict:
    text = text.strip()
    fence = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", text, re.S)
    if fence:
        text = fence.group(1)
    start, end = text.find("{"), text.rfind("}")
    if start == -1 or end == -1:
        raise ValueError("no JSON object in response")
    return json.loads(text[start : end + 1])


def _validate(obj: dict, schema: dict | None) -> None:
    if not schema:
        return
    for k in schema.get("required", []):
        if k not in obj:
            raise ValueError(f"missing key {k}")
    for k, spec in schema.get("properties", {}).items():
        if k in obj and spec.get("type") == "boolean" and not isinstance(obj[k], bool):
            raise ValueError(f"{k} must be boolean")
        if k in obj and spec.get("type") == "array" and not isinstance(obj[k], list):
            raise ValueError(f"{k} must be an array")


class LLM:
    def __init__(self, mode: str | None = None):
        self.mode = (mode or CFG.llm_mode).lower()
        if self.mode == "auto":
            self.mode = "record" if CFG.llm_api_key else "replay"
        if self.mode in ("live", "record") and not CFG.llm_api_key:
            log.warning("LLM_MODE=%s but LLM_API_KEY is empty: falling back to replay/mock", self.mode)
            self.mode = "replay"
        self.cache_dir = CFG.llm_cache_dir
        self.cache_dir.mkdir(parents=True, exist_ok=True)
        self._client: httpx.AsyncClient | None = None
        self._sem = asyncio.Semaphore(6)
        self.calls = {"live": 0, "replay": 0, "mock": 0, "errors": 0}

    @property
    def default_model(self) -> str:
        return CFG.llm_model

    def jury_models(self) -> list[str]:
        ms = [m.strip() for m in CFG.jury_models.split(",") if m.strip()]
        return ms or [CFG.llm_model]

    async def json(
        self,
        messages: list[dict],
        schema: dict | None,
        mock: Callable[[], dict],
        model: str | None = None,
        temperature: float = 0.2,
        max_tokens: int = 1200,
    ) -> LLMResult:
        model = model or self.default_model
        key = _key(model, messages, schema)
        path = self.cache_dir / f"{key}.json"

        if self.mode == "mock":
            self.calls["mock"] += 1
            return LLMResult(mock(), "mock-heuristic", "mock")

        if self.mode in ("replay", "record") and path.exists():
            self.calls["replay"] += 1
            return LLMResult(json.loads(path.read_text())["data"], model, "replay")

        if self.mode == "replay":
            self.calls["mock"] += 1
            return LLMResult(mock(), "mock-heuristic", "mock")

        try:
            data = await self._call(model, messages, schema, temperature, max_tokens)
            _validate(data, schema)
        except Exception as e:  # never let a flaky API stall the city
            self.calls["errors"] += 1
            log.warning("LLM call failed (%s); using heuristic fallback", str(e)[:200])
            return LLMResult(mock(), "mock-heuristic", "mock")
        self.calls["live"] += 1
        if self.mode == "record":
            path.write_text(json.dumps({"model": model, "messages": messages, "data": data}, indent=1))
        return LLMResult(data, model, "live")

    async def _call(self, model, messages, schema, temperature, max_tokens) -> dict:
        if self._client is None:
            self._client = httpx.AsyncClient(timeout=60)
        sys_hint = ""
        if schema:
            sys_hint = (
                "\nRespond with ONLY a JSON object (no prose, no code fences) matching this JSON schema:\n"
                + json.dumps(schema)
            )
        msgs = [dict(m) for m in messages]
        if msgs and msgs[0]["role"] == "system":
            msgs[0]["content"] += sys_hint
        else:
            msgs.insert(0, {"role": "system", "content": sys_hint})
        body = {
            "model": model,
            "messages": msgs,
            "temperature": temperature,
            "max_tokens": max_tokens,
            "response_format": {"type": "json_object"},
        }
        headers = {"Authorization": f"Bearer {CFG.llm_api_key}", "X-Title": "Agentropolis"}
        async with self._sem:
            for attempt in range(4):
                r = await self._client.post(f"{CFG.llm_base_url.rstrip('/')}/chat/completions", json=body, headers=headers)
                if r.status_code in (400, 404) and "response_format" in body:
                    body.pop("response_format")  # some providers reject JSON mode; the prompt still asks for JSON
                    continue
                if r.status_code in (429, 500, 502, 503) and attempt < 3:
                    await asyncio.sleep(1.5 * (attempt + 1))
                    continue
                r.raise_for_status()
                content = r.json()["choices"][0]["message"].get("content") or ""
                return _extract_json(content)
        raise RuntimeError("LLM request failed after retries")
