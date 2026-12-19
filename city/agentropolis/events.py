"""Log polling + ABI decoding shared by the bots' event bus and the indexer."""

from __future__ import annotations

import asyncio
import logging
from typing import AsyncIterator

from web3 import AsyncWeb3
from web3._utils.events import get_event_data

from .chain import CONTRACTS, Chain

log = logging.getLogger("events")

SKIP = {"Transfer", "Approval", "OwnershipTransferred", "AllowListUpdated"}


def _sig(ev: dict) -> str:
    return f"{ev['name']}({','.join(i['type'] for i in ev['inputs'])})"


def jsonable(v):
    if isinstance(v, (bytes, bytearray)):
        return "0x" + bytes(v).hex()
    if hasattr(v, "hex") and not isinstance(v, (str, int)):
        h = v.hex()
        return h if h.startswith("0x") else "0x" + h
    if isinstance(v, bool):
        return v
    if isinstance(v, int):
        return str(v) if abs(v) >= 2**53 else v
    if isinstance(v, (list, tuple)):
        return [jsonable(x) for x in v]
    if isinstance(v, dict):
        return {k: jsonable(x) for k, x in v.items()}
    return v


class Decoder:
    def __init__(self, chain: Chain):
        self.chain = chain
        self.by_topic: dict[str, tuple[str, dict]] = {}
        self.addr_name: dict[str, str] = {}
        for cname in CONTRACTS + ["PolicyWallet"]:
            for item in chain.abis[cname]:
                if item.get("type") == "event" and item["name"] not in SKIP:
                    t = AsyncWeb3.keccak(text=_sig(item)).hex()
                    t = t if t.startswith("0x") else "0x" + t
                    self.by_topic.setdefault(t, (cname, item))
        for cname in CONTRACTS:
            self.addr_name[chain.dep[cname].lower()] = cname

    def decode(self, lg) -> dict | None:
        if not lg["topics"]:
            return None
        t0 = lg["topics"][0].hex()
        t0 = t0 if t0.startswith("0x") else "0x" + t0
        hit = self.by_topic.get(t0)
        if not hit:
            return None
        cname, abi = hit
        try:
            d = get_event_data(self.chain.w3.codec, abi, lg)
        except Exception:
            return None
        addr = lg["address"].lower()
        th = lg["transactionHash"].hex()
        return {
            "type": d["event"],
            "contract": self.addr_name.get(addr, "PolicyWallet" if cname == "PolicyWallet" else cname),
            "address": lg["address"],
            "block": lg["blockNumber"],
            "tx": th if th.startswith("0x") else "0x" + th,
            "logIndex": lg["logIndex"],
            "args": {k: v for k, v in d["args"].items()},
        }


async def poll_events(chain: Chain, start_block: int, interval: float = 0.4) -> AsyncIterator[dict]:
    """Yields decoded events (with block timestamps) forever, in order."""
    dec = Decoder(chain)
    nxt = start_block
    ts_cache: dict[int, int] = {}
    while True:
        try:
            head = await chain.w3.eth.block_number
            if head >= nxt:
                to = min(head, nxt + 500)
                logs = await chain.w3.eth.get_logs({"fromBlock": nxt, "toBlock": to})
                for lg in logs:
                    ev = dec.decode(lg)
                    if ev is None:
                        continue
                    b = ev["block"]
                    if b not in ts_cache:
                        ts_cache[b] = (await chain.w3.eth.get_block(b))["timestamp"]
                        if len(ts_cache) > 2000:
                            ts_cache.pop(min(ts_cache))
                    ev["ts"] = ts_cache[b]
                    yield ev
                nxt = to + 1
                if to < head:
                    continue
            # heartbeat with the chain clock so waiters can make progress without events
            blk = await chain.w3.eth.get_block("latest")
            yield {"type": "_tick", "block": blk["number"], "ts": blk["timestamp"]}
        except Exception as e:
            log.warning("poll error: %s", str(e)[:200])
        await asyncio.sleep(interval)
