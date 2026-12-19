"""Shared runtime context for the bots: chain, event bus, projection, LLM, thoughts log."""

from __future__ import annotations

import asyncio
import json
import logging
import os
import random
import time
from collections import defaultdict
from dataclasses import dataclass, field
from typing import Awaitable, Callable

from eth_abi import encode as abi_encode
from web3 import Web3

from .chain import Chain, Signer
from .config import CFG
from .events import poll_events
from .llm import LLM
from .projection import Projection

log = logging.getLogger("world")

Handler = Callable[[dict], Awaitable[None]]


def keccak_abi(types: list[str], values: list) -> bytes:
    return Web3.keccak(abi_encode(types, values))


def b32(hexstr: str) -> bytes:
    return bytes.fromhex(hexstr[2:] if hexstr.startswith("0x") else hexstr)


@dataclass
class World:
    chain: Chain
    llm: LLM
    proj: Projection
    deployer: Signer
    rng: random.Random
    quality: dict[str, float] = field(default_factory=dict)  # hidden worker quality (the "world truth")
    subs: dict[str, list[Handler]] = field(default_factory=lambda: defaultdict(list))
    settled: dict[int, asyncio.Future] = field(default_factory=dict)
    live_from_block: int = 0
    chain_bid_window: int = 4
    job_interval: float = 6.0
    spares: list[int] = field(default_factory=list)

    # ------------------------------------------------------------------ bus

    def on(self, event_type: str, fn: Handler) -> None:
        self.subs[event_type].append(fn)

    async def run_bus(self, start_block: int) -> None:
        async for ev in poll_events(self.chain, start_block):
            self.proj.apply(ev)
            if ev["type"] in ("Verdict", "JobCancelled"):
                jid = ev["args"]["jobId"]
                fut = self.settled.get(jid)
                if fut and not fut.done():
                    fut.set_result(ev)
            if ev["type"] == "_tick" or ev["block"] < self.live_from_block:
                continue  # history replay builds state but never triggers bot actions
            for fn in self.subs.get(ev["type"], []):
                asyncio.create_task(self._safe(fn, ev))

    @staticmethod
    async def _safe(fn: Handler, ev: dict) -> None:
        try:
            await fn(ev)
        except Exception as e:
            log.exception("handler %s failed on %s: %s", getattr(fn, "__qualname__", fn), ev["type"], e)

    async def wait_until(self, ts: int, timeout: float = 120) -> None:
        """Wait until the latest block's timestamp is strictly greater than ts (contracts use `>`)."""
        t0 = time.monotonic()
        while self.proj.now <= ts:
            if time.monotonic() - t0 > timeout:
                raise TimeoutError(f"chain clock stuck before {ts}")
            await asyncio.sleep(0.3)

    async def await_settled(self, job_id: int, timeout: float = 200) -> dict | None:
        j = self.proj.jobs.get(job_id)
        if j and j.get("phase") in ("settled", "cancelled"):
            return {"args": {"jobId": job_id, "passed": j.get("passed", False)}, "type": "Verdict"}
        fut = self.settled.setdefault(job_id, asyncio.get_running_loop().create_future())
        try:
            return await asyncio.wait_for(asyncio.shield(fut), timeout)
        except asyncio.TimeoutError:
            return None

    # ------------------------------------------------------------------ thoughts (off-chain, labelled)

    def think(self, agent: str, name: str, text: str, job: int | None = None, **extra) -> None:
        d = CFG.data_dir
        d.mkdir(parents=True, exist_ok=True)
        rec = {"ts": int(time.time()), "chainTs": self.proj.now, "agent": agent, "name": name, "text": text,
               "job": job, **extra}
        with open(d / "thoughts.jsonl", "a") as f:
            f.write(json.dumps(rec) + "\n")
        log.info("[%s] %s", name, text)


def thoughts_path():
    return CFG.data_dir / "thoughts.jsonl"


def env_flag(name: str) -> bool:
    return os.environ.get(name, "").lower() in ("1", "true", "yes")
