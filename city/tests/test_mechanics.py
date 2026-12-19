import math
import random

from agentropolis.mechanics import (
    ThompsonPricer, acs, acs_int, lmsr_buy_cost, lmsr_cost, lmsr_max_loss, lmsr_price, lmsr_shares_to_reach, vickrey,
)


def test_slide8_lmsr_numbers():
    assert round(lmsr_max_loss(50), 2) == 34.66
    assert round(lmsr_buy_cost(0, 0, 50, True, 100), 2) == 71.69
    assert round(lmsr_price(100, 0, 50), 4) == 0.8808


def test_lmsr_overflow_safe_and_reach():
    assert math.isfinite(lmsr_cost(1e6, 0, 50))
    side, sh = lmsr_shares_to_reach(0, 0, 50, 0.8)
    assert side and abs(lmsr_price(sh, 0, 50) - 0.8) < 1e-9


def test_vickrey_second_price():
    assert vickrey({"a": 30, "b": 20, "c": 25}, 100) == ("b", 25)
    assert vickrey({"a": 10}, 40) == ("a", 40)
    assert vickrey({"a": 50}, 40) == (None, 0.0)


def test_acs_prior_and_int_mirror():
    assert acs(0, 0, 0) == (0.5, 0.0)
    for p, f in [(0, 1), (3, 0), (10, 5), (40, 2)]:
        s_int, c_int = acs_int(p, f, (p + f) * 6 * 10**17)
        s, c = acs(p, f, (p + f) * 0.6)
        assert abs(s_int / 1e18 - s) < 1e-12 and abs(c_int / 1e18 - c) < 1e-12


def test_thompson_learns_profitable_margin():
    tp = ThompsonPricer(random.Random(1))
    rng = random.Random(2)
    for _ in range(600):
        b, _ = tp.choose(0, 10.0)
        margin = [0.05 * (i + 1) for i in range(10)][b]
        tp.update(0, b, rng.random() < max(0.0, 1 - margin * 2.2))  # high margins rarely win
    picks = [tp.choose(0, 10.0)[0] for _ in range(200)]
    assert sum(picks) / len(picks) < 6  # it learned to avoid the greedy buckets
