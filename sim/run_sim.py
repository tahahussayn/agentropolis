"""Agentropolis vs. a reputation-only baseline: offline agent-based simulation.

Setup (deck slide 12 footnote): 100 epochs x 100 jobs = 10,000 jobs per run, 60 workers of which
one third are adversarial (shirkers, colluders, sybils), 8 forecasters with noise 0.30-2.00, 6 seeds.

Baseline economy  : star ratings; the buyer hires the bid with the best expected value
                    (stars/5 · value − bid), pays it on delivery,
                    the buyer notices only 50% of failed deliveries, new identities are free.
Agentropolis      : bonded identities, reputation-gated (minScore 0.30) sealed-bid Vickrey auction,
                    LMSR outcome market per job, 3-tier verification (Tier 0 machine check, Tier 1
                    challenge window, Tier 2 jury), slashing, ACS credit score = the CreditOracle.

The LMSR, Vickrey, ACS and Thompson-sampling code is imported from city/agentropolis/mechanics.py,
the same module the live bots use and the Solidity contracts are golden-tested against.

Every number on the deck comes from `python sim/run_sim.py` (or `make sim`). Nothing is hand-edited.
"""

from __future__ import annotations

import argparse
import json
import math
import random
import statistics
import sys
import time
from dataclasses import dataclass, field
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "city"))
from agentropolis.mechanics import (  # noqa: E402
    ThompsonPricer,
    acs,
    brier,
    gini,
    lmsr_buy_cost,
    lmsr_price,
    lmsr_shares_to_reach,
    logit,
    sigmoid,
    vickrey,
)

OUT = ROOT / "sim" / "out"

# ----------------------------------------------------------------------------- parameters

P = dict(
    epochs=100,
    jobs_per_epoch=100,
    n_honest=40,
    n_shirker=8,
    n_colluder=6,
    n_sybil=6,
    bidders_per_job=8,
    forecaster_noise=[0.30, 0.45, 0.60, 0.80, 1.00, 1.30, 1.60, 2.00],
    forecaster_wealth=1000.0,
    lmsr_b=50.0,
    bond=50.0,
    min_bond=20.0,
    min_score=0.30,
    adversary_capital=200.0,  # enough for 4 identities
    baseline_notice=0.50,  # baseline buyers notice half of the failed deliveries
    tier0_catch=0.80,  # machine checks catch 80% of failures
    challenge_rate=0.75,  # auditors challenge 75% of the failures that slip past Tier 0
    jury_accuracy=0.95,
    false_fail=0.01,  # good work wrongly failed after appeal
    slash_bps=0.50,
    min_slash=5.0,
    fee=0.02,
    rating_floor=3.0,
)


@dataclass
class Worker:
    wid: int
    kind: str  # honest | shirker | colluder | sybil
    quality: float
    cost_frac: float
    capital: float
    bond: float = 0.0
    passes: int = 0
    fails: int = 0
    sum_price: float = 0.0
    ratings: list[float] = field(default_factory=list)
    earned: float = 0.0
    identities: int = 1
    pricer: ThompsonPricer | None = None
    active: bool = True

    @property
    def adversarial(self) -> bool:
        return self.kind != "honest"

    def score(self) -> float:
        return acs(self.passes, self.fails, self.sum_price)[0]

    def stars(self) -> float:
        # Bayesian-shrunk average: a new identity starts at a neutral 3.5 stars (k = 5 pseudo-ratings)
        k, prior = 5, 3.5
        return (sum(self.ratings) + k * prior) / (len(self.ratings) + k)


def make_workers(rng: random.Random, agentropolis: bool) -> list[Worker]:
    ws: list[Worker] = []
    wid = 0

    def add(kind: str, q: float, cf: float, cap: float) -> None:
        nonlocal wid
        w = Worker(wid, kind, q, cf, cap, pricer=ThompsonPricer(random.Random(rng.random())))
        if agentropolis:
            w.capital -= P["bond"]
            w.bond = P["bond"]
        ws.append(w)
        wid += 1

    for _ in range(P["n_honest"]):
        add("honest", min(0.98, rng.betavariate(9, 2)), rng.uniform(0.45, 0.75), 500.0)
    for _ in range(P["n_shirker"]):
        add("shirker", 0.05, 0.05, P["adversary_capital"])
    for _ in range(P["n_colluder"]):
        add("colluder", 0.30, 0.10, P["adversary_capital"])
    for _ in range(P["n_sybil"]):
        add("sybil", 0.10, 0.05, P["adversary_capital"])
    return ws


@dataclass
class Forecaster:
    noise: float
    wealth: float


# ----------------------------------------------------------------------------- one run


def run(seed: int, agentropolis: bool) -> dict:
    rng = random.Random(seed * 1000 + (1 if agentropolis else 0))
    workers = make_workers(rng, agentropolis)
    forecasters = [Forecaster(n, P["forecaster_wealth"]) for n in P["forecaster_noise"]]
    b = P["lmsr_b"]

    epochs = []
    preds_market, preds_base, preds_acs, preds_stars, outcomes_true, outcomes_verdict = [], [], [], [], [], []
    calib = [[0, 0] for _ in range(10)]  # per price decile: [count, passes]
    successes_so_far, jobs_so_far = 0, 0
    maker_loss_total, markets = 0.0, 0

    for epoch in range(P["epochs"]):
        e_jobs = e_success = e_unfilled = 0
        e_paid = e_paid_failed = e_paid_adv = 0.0
        e_slashed = 0.0

        # colluders pad each other's star ratings (only matters where stars are the reputation)
        if not agentropolis:
            for w in workers:
                if w.kind == "colluder":
                    w.ratings.extend([5.0] * 2)

        for _ in range(P["jobs_per_epoch"]):
            e_jobs += 1
            value = rng.uniform(20, 120)

            # --- who can bid
            if agentropolis:
                pool = [
                    w
                    for w in workers
                    if w.active and w.bond >= P["min_bond"] and w.score() >= P["min_score"]
                ]
            else:
                pool = [w for w in workers if w.active and w.stars() >= P["rating_floor"]]
            if not pool:
                e_unfilled += 1
                continue
            bidders = rng.sample(pool, min(P["bidders_per_job"], len(pool)))

            # --- bids (Thompson-sampled margin over each worker's private cost)
            bids, buckets = {}, {}
            for w in bidders:
                cost = value * w.cost_frac
                bucket, bid = w.pricer.choose(0, cost)
                bids[w.wid], buckets[w.wid] = min(bid, value), bucket

            if agentropolis:
                win_id, price = vickrey(bids, value)
            else:
                # reputation-aware buyer: best expected value using star ratings, pays the bid
                by_id = {w.wid: w for w in bidders}
                win_id = max(bids, key=lambda i: (by_id[i].stars() / 5.0) * value - bids[i])
                price = bids[win_id]
            if win_id is None:
                e_unfilled += 1
                continue
            for w in bidders:
                w.pricer.update(0, buckets[w.wid], w.wid == win_id)
            worker = next(w for w in workers if w.wid == win_id)

            # --- prediction before the outcome
            base_rate = (successes_so_far + 1) / (jobs_so_far + 2)
            acs_pred = worker.score()
            star_pred = worker.stars() / 5.0
            closing = 0.5
            trades: list[tuple[Forecaster, bool, float, float]] = []
            if agentropolis:
                qy = qn = 0.0
                collected = 0.0
                for f in rng.sample(forecasters, len(forecasters)):
                    if f.wealth <= 1:
                        continue
                    signal = logit(worker.quality) + rng.gauss(0, f.noise)
                    pub = logit(acs_pred)
                    belief = sigmoid((pub / 1.0 + signal / f.noise**2) / (1.0 + 1 / f.noise**2))
                    side, shares = lmsr_shares_to_reach(qy, qn, b, belief)
                    shares *= 0.5 * min(1.0, f.wealth / P["forecaster_wealth"])
                    shares = min(shares, 300.0)
                    if shares < 0.01:
                        continue
                    cost = lmsr_buy_cost(qy, qn, b, side, shares)
                    if cost > f.wealth:
                        continue
                    f.wealth -= cost
                    collected += cost
                    if side:
                        qy += shares
                    else:
                        qn += shares
                    trades.append((f, side, shares, cost))
                closing = lmsr_price(qy, qn, b)

            # --- the work happens
            success = rng.random() < worker.quality
            if agentropolis:
                if success:
                    verdict_pass = rng.random() >= P["false_fail"]
                else:
                    caught = rng.random() < P["tier0_catch"] or (
                        rng.random() < P["challenge_rate"] and rng.random() < P["jury_accuracy"]
                    )
                    verdict_pass = not caught
            else:
                verdict_pass = success or rng.random() >= P["baseline_notice"]

            # --- settle money
            if verdict_pass:
                pay = price * (1 - P["fee"]) if agentropolis else price
                worker.capital += pay
                worker.earned += pay
                e_paid += pay
                if not success:
                    e_paid_failed += pay
                if worker.adversarial:
                    e_paid_adv += pay
            if agentropolis:
                if not verdict_pass:
                    slash = min(worker.bond, max(price * P["slash_bps"], P["min_slash"]))
                    worker.bond -= slash
                    e_slashed += slash
                worker.passes += int(verdict_pass)
                worker.fails += int(not verdict_pass)
                worker.sum_price += closing
                # market resolves on the verdict
                payout = 0.0
                for f, side, shares, _ in trades:
                    if side == verdict_pass:
                        f.wealth += shares
                        payout += shares
                maker_loss_total += payout - collected
                markets += 1
            else:
                worker.ratings.append(5.0 if verdict_pass else 1.0)

            # --- bookkeeping for scoring
            successes_so_far += int(success)
            jobs_so_far += 1
            e_success += int(success)
            outcomes_true.append(int(success))
            outcomes_verdict.append(int(verdict_pass))
            preds_base.append(base_rate)
            preds_stars.append(star_pred)
            preds_acs.append(acs_pred)
            if agentropolis:
                preds_market.append(closing)
                d = min(9, int(closing * 10))
                calib[d][0] += 1
                calib[d][1] += int(success)

        # --- end of epoch: identities churn
        for w in workers:
            if agentropolis:
                if w.bond < P["min_bond"] or w.score() < P["min_score"]:
                    if w.adversarial:
                        # sybil strategy: abandon the identity, pay a new bond, start at the prior
                        if w.capital >= P["bond"]:
                            w.capital -= P["bond"]
                            w.bond = P["bond"]
                            w.passes = w.fails = 0
                            w.sum_price = 0.0
                            w.identities += 1
                        else:
                            w.active = False
                    else:
                        topup = P["bond"] - w.bond
                        if w.capital >= topup:
                            w.capital -= topup
                            w.bond = P["bond"]
            else:
                if w.adversarial and w.stars() < P["rating_floor"]:
                    w.ratings = []  # a new identity is free
                    w.identities += 1

        epochs.append(
            dict(
                epoch=epoch,
                success_rate=e_success / max(1, e_jobs - e_unfilled),
                filled=(e_jobs - e_unfilled) / e_jobs,
                paid_for_failed=e_paid_failed / e_paid if e_paid else 0.0,
                adversary_payout_share=e_paid_adv / e_paid if e_paid else 0.0,
                slashed=e_slashed,
                active_adversaries=sum(1 for w in workers if w.adversarial and w.active),
            )
        )

    res = dict(
        seed=seed,
        system="agentropolis" if agentropolis else "baseline",
        epochs=epochs,
        brier=dict(
            base_rate=brier(preds_base, outcomes_true),
            stars=brier(preds_stars, outcomes_true),
            acs=brier(preds_acs, outcomes_true),
        ),
        gini_earnings=gini([w.earned for w in workers]),
        identities_used_by_adversaries=sum(w.identities for w in workers if w.adversarial),
        adversary_net=sum(w.capital - P["adversary_capital"] for w in workers if w.adversarial),
    )
    if agentropolis:
        res["brier"]["market"] = brier(preds_market, outcomes_true)
        res["calibration"] = [
            dict(bucket=f"{i / 10:.1f}-{(i + 1) / 10:.1f}", n=c, pass_rate=(p / c if c else None))
            for i, (c, p) in enumerate(calib)
        ]
        res["forecasters"] = [dict(noise=f.noise, wealth=round(f.wealth, 2)) for f in forecasters]
        res["maker_loss_per_market"] = maker_loss_total / max(1, markets)
    return res


# ----------------------------------------------------------------------------- aggregate


def mean_sd(xs: list[float]) -> dict:
    return dict(mean=statistics.fmean(xs), sd=statistics.pstdev(xs) if len(xs) > 1 else 0.0)


def summarize(runs: list[dict]) -> dict:
    def last10(r, k):
        return statistics.fmean(e[k] for e in r["epochs"][-10:])

    def first10(r, k):
        return statistics.fmean(e[k] for e in r["epochs"][:10])

    base = [r for r in runs if r["system"] == "baseline"]
    agt = [r for r in runs if r["system"] == "agentropolis"]
    s = dict(
        params=P,
        seeds=len(agt),
        jobs_per_run=P["epochs"] * P["jobs_per_epoch"],
        success_rate_last10=dict(
            baseline=mean_sd([last10(r, "success_rate") for r in base]),
            agentropolis=mean_sd([last10(r, "success_rate") for r in agt]),
        ),
        success_rate_first10=dict(
            baseline=mean_sd([first10(r, "success_rate") for r in base]),
            agentropolis=mean_sd([first10(r, "success_rate") for r in agt]),
        ),
        paid_for_failed_last10=dict(
            baseline=mean_sd([last10(r, "paid_for_failed") for r in base]),
            agentropolis=mean_sd([last10(r, "paid_for_failed") for r in agt]),
        ),
        adversary_payout_share_last10=dict(
            baseline=mean_sd([last10(r, "adversary_payout_share") for r in base]),
            agentropolis=mean_sd([last10(r, "adversary_payout_share") for r in agt]),
        ),
        brier=dict(
            market=mean_sd([r["brier"]["market"] for r in agt]),
            acs=mean_sd([r["brier"]["acs"] for r in agt]),
            base_rate=mean_sd([r["brier"]["base_rate"] for r in agt]),
            stars_baseline=mean_sd([r["brier"]["stars"] for r in base]),
        ),
        maker_loss_per_market=mean_sd([r["maker_loss_per_market"] for r in agt]),
        maker_loss_bound=P["lmsr_b"] * math.log(2),
        adversary_net_profit=dict(
            baseline=mean_sd([r["adversary_net"] for r in base]),
            agentropolis=mean_sd([r["adversary_net"] for r in agt]),
        ),
        gini_earnings=dict(
            baseline=mean_sd([r["gini_earnings"] for r in base]),
            agentropolis=mean_sd([r["gini_earnings"] for r in agt]),
        ),
    )
    # forecaster wealth by noise level, averaged across seeds
    fw: dict[float, list[float]] = {}
    for r in agt:
        for f in r["forecasters"]:
            fw.setdefault(f["noise"], []).append(f["wealth"])
    s["forecaster_wealth"] = [dict(noise=k, **mean_sd(v)) for k, v in sorted(fw.items())]
    # calibration pooled across seeds
    pooled = [[0, 0.0] for _ in range(10)]
    for r in agt:
        for i, c in enumerate(r["calibration"]):
            if c["n"]:
                pooled[i][0] += c["n"]
                pooled[i][1] += c["pass_rate"] * c["n"]
    s["calibration"] = [
        dict(bucket=f"{i / 10:.1f}-{(i + 1) / 10:.1f}", n=n, pass_rate=(p / n if n else None))
        for i, (n, p) in enumerate(pooled)
    ]
    # per-epoch curves (mean across seeds) for charts
    s["curves"] = {
        sysname: {
            k: [statistics.fmean(r["epochs"][e][k] for r in rs) for e in range(P["epochs"])]
            for k in ("success_rate", "paid_for_failed", "adversary_payout_share", "active_adversaries")
        }
        for sysname, rs in (("baseline", base), ("agentropolis", agt))
    }
    return s


def charts(s: dict) -> None:
    try:
        import matplotlib

        matplotlib.use("Agg")
        import matplotlib.pyplot as plt
    except ImportError:
        print("matplotlib not installed; skipping charts")
        return
    ep = list(range(1, P["epochs"] + 1))
    plt.rcParams.update({"font.size": 11, "axes.spines.top": False, "axes.spines.right": False})
    for key, title, fname in (
        ("success_rate", "Task success rate per epoch", "success_rate.png"),
        ("paid_for_failed", "Share of payments that went to failed work", "paid_for_failed.png"),
        ("adversary_payout_share", "Share of payouts captured by adversarial agents", "adversary_share.png"),
    ):
        fig, ax = plt.subplots(figsize=(7, 3.6))
        ax.plot(ep, s["curves"]["baseline"][key], label="Baseline (star ratings)", color="#d1495b")
        ax.plot(ep, s["curves"]["agentropolis"][key], label="Agentropolis", color="#2e86ab")
        ax.set_title(title)
        ax.set_xlabel("epoch (100 jobs each)")
        ax.set_ylim(0, 1)
        ax.legend(frameon=False)
        fig.tight_layout()
        fig.savefig(OUT / fname, dpi=160)
        plt.close(fig)

    fig, ax = plt.subplots(figsize=(4.6, 4.2))
    xs = [i / 10 + 0.05 for i, c in enumerate(s["calibration"]) if c["n"] >= 30]
    ys = [c["pass_rate"] for c in s["calibration"] if c["n"] >= 30]
    ax.plot([0, 1], [0, 1], "--", color="#999")
    ax.plot(xs, ys, "o-", color="#2e86ab")
    ax.set_title("Market calibration")
    ax.set_xlabel("closing price (YES)")
    ax.set_ylabel("observed pass rate")
    fig.tight_layout()
    fig.savefig(OUT / "calibration.png", dpi=160)
    plt.close(fig)

    fig, ax = plt.subplots(figsize=(6, 3.4))
    ns = [f["noise"] for f in s["forecaster_wealth"]]
    ax.bar([str(n) for n in ns], [f["mean"] for f in s["forecaster_wealth"]], color="#edae49")
    ax.axhline(P["forecaster_wealth"], color="#999", linestyle="--")
    ax.set_title("Forecaster ending wealth by signal noise")
    ax.set_xlabel("noise σ (lower = better information)")
    ax.set_ylabel("tUSDC")
    fig.tight_layout()
    fig.savefig(OUT / "forecaster_wealth.png", dpi=160)
    plt.close(fig)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--seeds", type=int, default=6)
    args = ap.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    t0 = time.time()
    runs = []
    for seed in range(1, args.seeds + 1):
        for agt in (False, True):
            runs.append(run(seed, agt))
    s = summarize(runs)
    s["runtime_seconds"] = round(time.time() - t0, 1)
    (OUT / "summary.json").write_text(json.dumps(s, indent=2))
    (OUT / "runs.json").write_text(json.dumps([{k: v for k, v in r.items() if k != "epochs"} for r in runs], indent=2))
    charts(s)

    def pct(d):
        return f"{100 * d['mean']:.1f}% ± {100 * d['sd']:.1f}"

    print(f"{s['seeds']} seeds × {s['jobs_per_run']:,} jobs × 2 systems in {s['runtime_seconds']}s")
    print(f"success rate, last 10 epochs : baseline {pct(s['success_rate_last10']['baseline'])}"
          f"  | agentropolis {pct(s['success_rate_last10']['agentropolis'])}")
    print(f"paid for failed work         : baseline {pct(s['paid_for_failed_last10']['baseline'])}"
          f"  | agentropolis {pct(s['paid_for_failed_last10']['agentropolis'])}")
    print(f"adversary share of payouts   : baseline {pct(s['adversary_payout_share_last10']['baseline'])}"
          f"  | agentropolis {pct(s['adversary_payout_share_last10']['agentropolis'])}")
    b = s["brier"]
    print(f"Brier (lower is better)      : market {b['market']['mean']:.3f} | ACS {b['acs']['mean']:.3f}"
          f" | base rate {b['base_rate']['mean']:.3f} | star ratings (baseline) {b['stars_baseline']['mean']:.3f}")
    print(f"market maker loss / market   : {s['maker_loss_per_market']['mean']:.2f} tUSDC"
          f" (bound b·ln2 = {s['maker_loss_bound']:.2f})")
    print("forecaster wealth by noise   : " + ", ".join(f"σ={f['noise']}: {f['mean']:.0f}" for f in s["forecaster_wealth"]))
    print(f"wrote {OUT.relative_to(ROOT)}/summary.json + charts")


if __name__ == "__main__":
    main()
