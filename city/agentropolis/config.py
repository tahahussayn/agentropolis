"""Runtime configuration. Everything comes from env vars (see .env.example) with safe local defaults."""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

ROOT = Path(os.environ.get("AGENTROPOLIS_ROOT", Path(__file__).resolve().parents[2]))
load_dotenv(ROOT / ".env", override=False)


def _int(name: str, default: int) -> int:
    return int(os.environ.get(name, default))


@dataclass(frozen=True)
class Config:
    rpc_url: str = os.environ.get("RPC_URL", "http://127.0.0.1:8545")
    explorer_url: str = os.environ.get("EXPLORER_URL", "http://localhost:5100")
    mnemonic: str = os.environ.get("MNEMONIC", "test test test test test test test test test test test junk")
    seed: int = _int("SEED", 42)
    shared_dir: Path = ROOT / "shared"
    data_dir: Path = Path(os.environ.get("DATA_DIR", ROOT / "data"))
    llm_cache_dir: Path = ROOT / "llm-cache"
    sim_dir: Path = ROOT / "sim" / "out"

    llm_mode: str = os.environ.get("LLM_MODE", "auto")  # auto | mock | replay | record | live
    llm_base_url: str = os.environ.get("LLM_BASE_URL", "https://openrouter.ai/api/v1")
    llm_api_key: str = os.environ.get("LLM_API_KEY", "")
    llm_model: str = os.environ.get("LLM_MODEL", "deepseek/deepseek-v4.1-flash")
    jury_models: str = os.environ.get("JURY_MODELS", "")

    bid_window: int = _int("BID_WINDOW", 4)
    job_interval: float = float(os.environ.get("JOB_INTERVAL", 6))  # seconds between client jobs

    # Account indices on the Anvil mnemonic
    IDX_DEPLOYER: int = 0
    IDX_VERIFIER: int = 1
    IDX_TREASURY: int = 2
    IDX_KEEPER: int = 3
    IDX_CLIENTS: tuple[int, ...] = (4, 5)
    IDX_BOTS_START: int = 6  # 40 bots: 6..45
    IDX_SPARES_START: int = 46  # sybil respawns: 46..58
    IDX_HUMAN: int = 59  # the human console (CityConsole.isHuman); separate key so nonces never collide


CFG = Config()
