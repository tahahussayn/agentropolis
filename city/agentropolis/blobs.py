"""Content-addressed blob store (sha256 -> JSON). Only the hash goes on-chain, so content is verifiable:
same trust property as IPFS with zero infrastructure. Shared between the agents and api containers."""

from __future__ import annotations

import hashlib
import json
from pathlib import Path
from typing import Any

from .config import CFG


def _dir() -> Path:
    d = CFG.data_dir / "blobs"
    d.mkdir(parents=True, exist_ok=True)
    return d


def canonical(obj: Any) -> bytes:
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()


def put(obj: Any) -> str:
    """Store a JSON-able object; returns '0x' + sha256 hex (fits a bytes32)."""
    raw = canonical(obj)
    h = "0x" + hashlib.sha256(raw).hexdigest()
    p = _dir() / f"{h}.json"
    if not p.exists():
        tmp = p.with_suffix(".tmp")
        tmp.write_bytes(raw)
        tmp.replace(p)
    return h


def get(h: str) -> Any | None:
    if not h.startswith("0x"):
        h = "0x" + h
    p = _dir() / f"{h.lower()}.json"
    if not p.exists():
        return None
    return json.loads(p.read_bytes())


def uri(h: str) -> str:
    return f"blob://{h}"


# Secrets (answer keys) are written by the poster and read only by the Tier-0 verifier,
# which publishes them in its report so anyone can check them against answerKeyCommit.
def put_secret(job_spec_hash: str, obj: Any) -> None:
    d = CFG.data_dir / "secrets"
    d.mkdir(parents=True, exist_ok=True)
    (d / f"{job_spec_hash}.json").write_bytes(canonical(obj))


def get_secret(job_spec_hash: str) -> Any | None:
    p = CFG.data_dir / "secrets" / f"{job_spec_hash}.json"
    return json.loads(p.read_bytes()) if p.exists() else None
