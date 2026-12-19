"""Runs the whole city: bootstrap 40 bots, then the event bus, clients, keeper and Tier-0 verifier.

    uv run python -m agentropolis.orchestrator
"""

from __future__ import annotations

import asyncio
import logging
import random

from . import blobs
from .bots import Client, Keeper, Verifier, bootstrap, fund_clients, roster
from .chain import Chain
from .config import CFG
from .llm import LLM
from .projection import Projection
from .world import World

log = logging.getLogger("orchestrator")


async def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(message)s", datefmt="%H:%M:%S")
    for noisy in ("httpx", "web3", "urllib3", "asyncio"):
        logging.getLogger(noisy).setLevel(logging.WARNING)
    chain = Chain()
    log.info("waiting for chain at %s", CFG.rpc_url)
    while True:
        try:
            await chain.connect()
            break
        except FileNotFoundError:
            log.info("no deployment yet; waiting")
            await asyncio.sleep(2)
    llm = LLM()
    log.info("LLM mode: %s, model: %s, jury: %s", llm.mode, llm.default_model, llm.jury_models())
    proj = Projection(chain.dep)
    world = World(chain=chain, llm=llm, proj=proj, deployer=chain.signer(CFG.IDX_DEPLOYER),
                  rng=random.Random(CFG.seed), chain_bid_window=CFG.bid_window, job_interval=CFG.job_interval,
                  spares=list(range(CFG.IDX_SPARES_START, CFG.IDX_HUMAN)))

    # Build state from history first (no actions), then go live.
    head = await chain.w3.eth.block_number
    world.live_from_block = head + 1
    bus = asyncio.create_task(world.run_bus(chain.dep.get("startBlock", 0)))

    specs = roster(llm.default_model, llm.jury_models())
    bots = await bootstrap(world, specs)
    clients = [Client(world, chain.signer(i), f"Client-{n}") for n, i in enumerate(CFG.IDX_CLIENTS, 1)]
    await fund_clients(world, [c.signer for c in clients])

    for b in bots:
        b.attach()
        b.attach_common()
    Verifier(world, chain.signer(CFG.IDX_VERIFIER)).attach()

    async def on_shock(ev):
        a = ev["args"]
        if a["kind"] == 4:  # JUDGE_SUBMISSION: param is the sha256 of a blob the API stored
            h = "0x" + format(a["param"], "064x")
            blob = blobs.get(h) or {}
            text = str(blob.get("text", ""))[:8000]
            log.info("judge submission received (%d chars)", len(text))
            await clients[0].post("report", judge_text=text)

    world.on("Shock", on_shock)
    tasks = [bus, asyncio.create_task(Keeper(world, chain.signer(CFG.IDX_KEEPER)).run())]
    tasks += [asyncio.create_task(c.run()) for c in clients]
    log.info("city is live: %d agents", len(bots))
    await asyncio.gather(*tasks)


if __name__ == "__main__":
    asyncio.run(main())
