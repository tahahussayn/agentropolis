"""Generate golden vectors from mechanics.py for the Solidity tests (contracts/test/Golden.t.sol).

The contracts must compute the same LMSR cost (within 1e-9 relative error) and the bit-exact same
credit score as the Python reference the bots and the simulation use.
"""

import json
import math
import random
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "city"))
from agentropolis.mechanics import acs_int, lmsr_cost  # noqa: E402

N = 500
rng = random.Random(8004)
B = 50.0

lm_y, lm_n, lm_c = [], [], []
for _ in range(N):
    qy = rng.randint(0, 400_000_000)  # 6-decimal shares, up to 400
    qn = rng.randint(0, 400_000_000)
    cost = lmsr_cost(qy / 1e6, qn / 1e6, B)
    lm_y.append(str(qy))
    lm_n.append(str(qn))
    lm_c.append(str(int(round(cost * 1e18))))

ac_p, ac_f, ac_s, ac_score, ac_conf = [], [], [], [], []
for _ in range(N):
    p = rng.randint(0, 300)
    f = rng.randint(0, 300)
    n = p + f
    s = sum(rng.randint(0, 10**18) for _ in range(min(n, 5))) * (n // max(1, min(n, 5))) if n else 0
    score, conf = acs_int(p, f, s)
    ac_p.append(str(p))
    ac_f.append(str(f))
    ac_s.append(str(s))
    ac_score.append(str(score))
    ac_conf.append(str(conf))

out = {
    "lmsr": {"b": str(int(B * 1e6)), "qYes": lm_y, "qNo": lm_n, "cost18": lm_c},
    "acs": {"passes": ac_p, "fails": ac_f, "sumPrice": ac_s, "score": ac_score, "confidence": ac_conf},
}
path = ROOT / "contracts" / "test" / "golden" / "vectors.json"
path.write_text(json.dumps(out))
print(f"wrote {N} LMSR + {N} ACS vectors to {path.relative_to(ROOT)}")
