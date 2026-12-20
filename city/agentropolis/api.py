"""Indexer + API for the Live Window.

All state is derived from contract events (projection.py). The only off-chain stream is the
labelled "thoughts" channel. Human controls (shocks, judge console, hirer) are on-chain transactions.

    uv run uvicorn agentropolis.api:app --port 8000
"""

from __future__ import annotations

import asyncio
import json
import logging
import time
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from . import blobs
from .chain import USDC, Chain, TxError
from .config import CFG, ROOT
from .events import poll_events
from .projection import SHOCK_KINDS, Projection
from .world import thoughts_path

log = logging.getLogger("api")


class State:
    chain: Chain | None = None
    proj: Projection | None = None
    sockets: set[WebSocket] = set()
    thoughts: list[dict] = []
    ready = False
    human = None


S = State()


async def broadcast(msg: dict) -> None:
    dead = []
    data = json.dumps(msg)
    for ws in list(S.sockets):
        try:
            await ws.send_text(data)
        except Exception:
            dead.append(ws)
    for ws in dead:
        S.sockets.discard(ws)


async def indexer() -> None:
    chain = Chain()
    while True:
        try:
            await chain.connect()
            break
        except FileNotFoundError:
            await asyncio.sleep(2)
    S.chain = chain
    S.proj = Projection(chain.dep)
    S.human = chain.signer(CFG.IDX_HUMAN)
    head = await chain.w3.eth.block_number
    log.info("indexing from block %s (head %s)", chain.dep.get("startBlock", 0), head)
    async for ev in poll_events(chain, chain.dep.get("startBlock", 0)):
        item = S.proj.apply(ev)
        if ev["type"] == "_tick":
            if not S.ready:
                S.ready = True
                log.info("indexer caught up at block %s", ev["block"])
            continue
        if item and S.ready:
            await broadcast({"kind": "event", "event": item})


async def stats_pusher() -> None:
    while True:
        await asyncio.sleep(1.0)
        if S.proj and S.ready and S.sockets:
            await broadcast({"kind": "stats", "stats": S.proj.stats(),
                             "agents": [{k: a[k] for k in ("address", "name", "district", "bond", "killed", "earned")}
                                        for a in S.proj.agents.values()]})


async def thoughts_tailer() -> None:
    p = thoughts_path()
    pos = 0
    while True:
        await asyncio.sleep(0.5)
        if not p.exists():
            continue
        size = p.stat().st_size
        if size < pos:
            pos = 0
        if size == pos:
            continue
        with open(p) as f:
            f.seek(pos)
            chunk = f.read()
            pos = f.tell()
        for line in chunk.splitlines():
            try:
                t = json.loads(line)
            except json.JSONDecodeError:
                continue
            item = {"type": "Thought", "offchain": True, "ts": t.get("chainTs") or t["ts"], **t}
            S.thoughts.append(item)
            if S.ready:
                await broadcast({"kind": "thought", "thought": item})
        S.thoughts = S.thoughts[-800:]


@asynccontextmanager
async def lifespan(app: FastAPI):
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(message)s", datefmt="%H:%M:%S")
    tasks = [asyncio.create_task(indexer()), asyncio.create_task(stats_pusher()), asyncio.create_task(thoughts_tailer())]
    yield
    for t in tasks:
        t.cancel()


app = FastAPI(title="Agentropolis API", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


def need():
    if not S.proj:
        raise HTTPException(503, "indexer starting")
    return S.proj


# --------------------------------------------------------------------------- reads


@app.get("/api/health")
async def health():
    return {"ok": True, "ready": S.ready, "block": S.proj.block if S.proj else None}


@app.get("/api/state")
async def state():
    p = need()
    snap = p.snapshot()
    snap["explorer"] = CFG.explorer_url
    snap["llmMode"] = CFG.llm_mode
    return snap


@app.get("/api/feed")
async def feed(limit: int = 200):
    p = need()
    return {"events": list(p.feed)[-limit:], "thoughts": S.thoughts[-limit:]}


@app.get("/api/cases")
async def cases():
    return need().cases()


@app.get("/api/jobs/{job_id}")
async def job(job_id: int):
    p = need()
    j = p.jobs.get(job_id)
    if not j:
        raise HTTPException(404, "no such job")
    out = dict(j)
    spec = blobs.get(j.get("specHash", "")) or {}
    if "source" in spec:
        spec = {**spec, "source": spec["source"]}
    out["spec"] = spec
    out["deliverable"] = blobs.get(j.get("deliverableHash", "")) if j.get("deliverableHash") else None
    out["tier0Report"] = blobs.get(j.get("reportHash", "")) if j.get("reportHash") else None
    votes = []
    for addr, v in j.get("votes", {}).items():
        reasoning = blobs.get(v.get("reasoningHash", "")) if v.get("reasoningHash") else None
        votes.append({**v, "address": addr, "reasoning": reasoning})
    out["votes"] = votes
    out["thoughts"] = [t for t in S.thoughts if t.get("job") == job_id][-40:]
    return JSONResponse(json.loads(json.dumps(out, default=str)))


@app.get("/api/agents/{addr}")
async def agent(addr: str):
    p = need()
    a = p.agents.get(addr.lower())
    if not a:
        raise HTTPException(404, "no such agent")
    jobs = [p.job_summary(j) for j in p.jobs.values() if str(j.get("worker", "")).lower() == addr.lower()]
    return {**a, "jobs": jobs[-30:], "thoughts": [t for t in S.thoughts if str(t.get("agent", "")).lower() == addr.lower()][-30:]}


@app.get("/api/blob/{h}")
async def blob(h: str):
    b = blobs.get(h)
    if b is None:
        raise HTTPException(404, "no such blob")
    return b


@app.get("/api/tx/{h}")
async def tx(h: str):
    if not S.chain:
        raise HTTPException(503, "starting")
    rc = await S.chain.w3.eth.get_transaction_receipt(h)
    t = await S.chain.w3.eth.get_transaction(h)
    return {"hash": h, "block": rc["blockNumber"], "from": t["from"], "to": t["to"], "gasUsed": rc["gasUsed"],
            "status": rc["status"], "logs": len(rc["logs"]), "fromName": need().name(t["from"]),
            "toName": need().name(t["to"] or "")}


@app.get("/api/sim")
async def sim():
    p = CFG.sim_dir / "summary.json"
    if not p.exists():
        raise HTTPException(404, "run `make sim` first")
    s = json.loads(p.read_text())
    return s


@app.get("/api/sim/chart/{name}")
async def sim_chart(name: str):
    p = (CFG.sim_dir / name).resolve()
    if p.parent != CFG.sim_dir.resolve() or not p.exists() or p.suffix != ".png":
        raise HTTPException(404)
    return FileResponse(p)


# --------------------------------------------------------------------------- human controls (all on-chain)


class ShockIn(BaseModel):
    kind: str
    param: int | str = 0
    note: str = ""


@app.post("/api/shock")
async def shock(s: ShockIn):
    p = need()
    kind = s.kind.upper()
    if kind not in SHOCK_KINDS:
        raise HTTPException(400, f"kind must be one of {SHOCK_KINDS}")
    param = s.param
    if isinstance(param, str):
        param = int(param, 16) if param.startswith("0x") else int(param)
    fn = S.chain.c["CityConsole"].functions.fire(SHOCK_KINDS.index(kind), param, s.note[:120])
    try:
        rc = await S.human.send(fn)
    except TxError as e:
        raise HTTPException(400, str(e)[:300])
    return {"tx": rc["transactionHash"].hex(), "kind": kind, "param": str(param)}


class JudgeIn(BaseModel):
    text: str


@app.post("/api/judge")
async def judge(j: JudgeIn):
    need()
    text = j.text.strip()
    if not text:
        raise HTTPException(400, "empty submission")
    h = blobs.put({"kind": "judge-submission", "text": text[:8000], "at": int(time.time())})
    fn = S.chain.c["CityConsole"].functions.fire(4, int(h, 16), "judge console submission")
    rc = await S.human.send(fn)
    return {"tx": rc["transactionHash"].hex(), "blob": h}


class HireIn(BaseModel):
    a: str | None = None
    b: str | None = None
    skill: int = 0


@app.post("/api/hire")
async def hire(h: HireIn):
    p = need()
    a, b = h.a, h.b
    if not (a and b):
        skill_name = ["COMPUTE", "AUDIT", "WRITE", "MANAGE", "JURY", "FORECAST"][h.skill]
        ranked = sorted((x for x in p.agents.values() if skill_name in x["scores"]),
                        key=lambda x: x["scores"][skill_name]["score"])
        if len(ranked) < 2:
            raise HTTPException(400, "not enough scored agents yet")
        a, b = ranked[0]["address"], ranked[-1]["address"]
    fn = S.chain.c["Hirer"].functions.hireBest(a, b, h.skill)
    rc = await S.human.send(fn)
    return {"tx": rc["transactionHash"].hex(), "a": p.name(a), "b": p.name(b)}


# --------------------------------------------------------------------------- websocket


@app.websocket("/ws")
async def ws(sock: WebSocket):
    await sock.accept()
    S.sockets.add(sock)
    try:
        if S.proj:
            await sock.send_text(json.dumps({"kind": "snapshot", "state": {**S.proj.snapshot(), "explorer": CFG.explorer_url,
                                                                            "llmMode": CFG.llm_mode},
                                             "feed": list(S.proj.feed)[-150:], "thoughts": S.thoughts[-150:]},
                                            default=str))
        while True:
            await sock.receive_text()
    except WebSocketDisconnect:
        pass
    finally:
        S.sockets.discard(sock)


# --------------------------------------------------------------------------- static web build (optional)

DIST = Path(ROOT / "web" / "dist")
if DIST.exists():
    app.mount("/assets", StaticFiles(directory=DIST / "assets"), name="assets")

    @app.get("/{path:path}")
    async def spa(path: str):
        f = DIST / path
        if path and f.exists() and f.is_file():
            return FileResponse(f)
        return FileResponse(DIST / "index.html")
