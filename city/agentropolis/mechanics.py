"""The city's three mechanisms, in plain Python.

Shared by the bots (pricing, trading), the offline simulation (sim/run_sim.py) and the golden
vectors that check the Solidity contracts compute the same numbers.

Units: floats here are whole tUSDC / shares / probabilities. The contracts use 6-decimal integers
for money and shares, and 1e18 fixed point for probabilities and scores.
"""

from __future__ import annotations

import math
import random
from dataclasses import dataclass, field

# --------------------------------------------------------------------------- LMSR


def lmsr_cost(q_yes: float, q_no: float, b: float) -> float:
    """C(q) = b·ln(e^{qY/b} + e^{qN/b}) computed with the log-sum-exp trick."""
    m = max(q_yes, q_no)
    return m + b * math.log(math.exp((q_yes - m) / b) + math.exp((q_no - m) / b))


def lmsr_price(q_yes: float, q_no: float, b: float) -> float:
    """Price of YES = e^{qY/b} / (e^{qY/b} + e^{qN/b})."""
    x = (q_no - q_yes) / b
    if x > 100:
        return 0.0
    if x < -100:
        return 1.0
    return 1.0 / (1.0 + math.exp(x))


def lmsr_buy_cost(q_yes: float, q_no: float, b: float, yes: bool, shares: float) -> float:
    if yes:
        return lmsr_cost(q_yes + shares, q_no, b) - lmsr_cost(q_yes, q_no, b)
    return lmsr_cost(q_yes, q_no + shares, b) - lmsr_cost(q_yes, q_no, b)


def lmsr_shares_to_reach(q_yes: float, q_no: float, b: float, target: float) -> tuple[bool, float]:
    """Shares (and side) that move the YES price to `target`. qY - qN = b·logit(p)."""
    target = min(max(target, 1e-4), 1 - 1e-4)
    want = b * math.log(target / (1 - target))
    have = q_yes - q_no
    d = want - have
    return (d > 0, abs(d))


def lmsr_max_loss(b: float) -> float:
    return b * math.log(2)


# --------------------------------------------------------------------------- Vickrey


def vickrey(bids: dict[str, float], budget: float) -> tuple[str | None, float]:
    """Reverse second-price auction. Lowest bid wins, paid the second-lowest (budget if alone).
    Ties go to the earliest revealer (dict order), like the contract."""
    winner, lowest, second = None, math.inf, math.inf
    for who, bid in bids.items():
        if bid <= 0 or bid > budget:
            continue
        if bid < lowest:
            second, lowest, winner = lowest, bid, who
        elif bid < second:
            second = bid
    if winner is None:
        return None, 0.0
    return winner, (budget if second == math.inf else second)


# --------------------------------------------------------------------------- ACS


def acs(passes: int, fails: int, sum_closing_price: float) -> tuple[float, float]:
    """Agent Credit Score = (1-w)·α/(α+β) + w·p̄, α=1+passes, β=1+fails, w=min(n,20)/40.
    confidence = 1 - 12·Var[Beta(α,β)]."""
    n = passes + fails
    a, b = 1 + passes, 1 + fails
    mean = a / (a + b)
    pbar = 0.5 if n == 0 else sum_closing_price / n
    w = min(n, 20) / 40
    score = (1 - w) * mean + w * pbar
    var = a * b / ((a + b) ** 2 * (a + b + 1))
    return score, max(0.0, 1 - 12 * var)


def acs_int(passes: int, fails: int, sum_price_1e18: int) -> tuple[int, int]:
    """Bit-exact mirror of CreditOracle.compute (1e18 integer math, floor division)."""
    n = passes + fails
    a, b = 1 + passes, 1 + fails
    one = 10**18
    mean = (a * one) // (a + b)
    pbar = one // 2 if n == 0 else sum_price_1e18 // n
    w = (min(n, 20) * one) // 40
    score = ((one - w) * mean + w * pbar) // one
    twelve_v = (12 * a * b * one) // ((a + b) * (a + b) * (a + b + 1))
    conf = 0 if twelve_v >= one else one - twelve_v
    return score, conf


# --------------------------------------------------------------------------- Thompson pricer

MARGINS = [0.05, 0.10, 0.15, 0.20, 0.25, 0.30, 0.35, 0.40, 0.45, 0.50]


@dataclass
class ThompsonPricer:
    """Learns which markup over cost wins auctions often enough to maximize expected profit.
    One Beta(wins+1, losses+1) posterior per (skill, margin bucket)."""

    rng: random.Random = field(default_factory=random.Random)
    stats: dict[tuple[int, int], list[int]] = field(default_factory=dict)

    def choose(self, skill: int, cost: float) -> tuple[int, float]:
        best_i, best_ev = 0, -1.0
        for i, m in enumerate(MARGINS):
            w, l = self.stats.get((skill, i), [0, 0])
            p_win = self.rng.betavariate(w + 1, l + 1)
            ev = p_win * m * cost
            if ev > best_ev:
                best_i, best_ev = i, ev
        return best_i, cost * (1 + MARGINS[best_i])

    def update(self, skill: int, bucket: int, won: bool) -> None:
        s = self.stats.setdefault((skill, bucket), [0, 0])
        s[0 if won else 1] += 1

    def snapshot(self) -> dict[str, list[int]]:
        return {f"{k[0]}:{MARGINS[k[1]]:.2f}": v for k, v in self.stats.items()}


# --------------------------------------------------------------------------- scoring


def brier(preds: list[float], outcomes: list[int]) -> float:
    if not preds:
        return float("nan")
    return sum((p - o) ** 2 for p, o in zip(preds, outcomes)) / len(preds)


def gini(values: list[float]) -> float:
    xs = sorted(max(0.0, v) for v in values)
    n = len(xs)
    if n == 0 or sum(xs) == 0:
        return 0.0
    cum = sum((i + 1) * x for i, x in enumerate(xs))
    return (2 * cum) / (n * sum(xs)) - (n + 1) / n


def sigmoid(x: float) -> float:
    return 1 / (1 + math.exp(-x))


def logit(p: float) -> float:
    p = min(max(p, 1e-6), 1 - 1e-6)
    return math.log(p / (1 - p))
