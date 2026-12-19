import asyncio
import json

from agentropolis import llm as llm_mod


def test_mock_and_replay(tmp_path, monkeypatch):
    l = llm_mod.LLM(mode="mock")
    r = asyncio.run(l.json([{"role": "user", "content": "x"}], None, mock=lambda: {"ok": 1}))
    assert r.source == "mock" and r.data == {"ok": 1}

    l = llm_mod.LLM(mode="replay")
    l.cache_dir = tmp_path
    msgs = [{"role": "user", "content": "hello"}]
    key = llm_mod._key(l.default_model, msgs, None)
    (tmp_path / f"{key}.json").write_text(json.dumps({"data": {"answer": 42}}))
    r = asyncio.run(l.json(msgs, None, mock=lambda: {"answer": 0}))
    assert r.source == "replay" and r.data["answer"] == 42
    r = asyncio.run(l.json([{"role": "user", "content": "unseen"}], None, mock=lambda: {"answer": 0}))
    assert r.source == "mock"


def test_extract_json_from_fenced_text():
    assert llm_mod._extract_json('sure!\n```json\n{"pass": false}\n```') == {"pass": False}
