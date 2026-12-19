"""Copy contract ABIs from contracts/out into shared/abis (committed, so runtime images need no forge)."""

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
NAMES = [
    "MockUSDC", "AgentRegistry", "PolicyWallet", "PolicyWalletFactory", "TaskBoard", "JobEscrow",
    "OutcomeMarket", "Courthouse", "CreditOracle", "Hirer", "CityConsole",
]
out = ROOT / "shared" / "abis"
out.mkdir(parents=True, exist_ok=True)
for n in NAMES:
    file = "PolicyWallet" if n == "PolicyWalletFactory" else n
    src = ROOT / "contracts" / "out" / f"{file}.sol" / f"{n}.json"
    abi = json.loads(src.read_text())["abi"]
    (out / f"{n}.json").write_text(json.dumps(abi, indent=1))
print(f"exported {len(NAMES)} ABIs to shared/abis/")
