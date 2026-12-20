"""City state derived ONLY from contract events. The UI is a view of the chain, not of the bots.

Used by the indexer (api.py) to serve the Live Window, and by the keeper to know what needs finalizing.
"""

from __future__ import annotations

import json
import base64
from collections import deque
from typing import Any

from .events import jsonable
from .jobs.catalog import SKILL_NAMES

U = 10**6
W = 10**18

SHOCK_KINDS = ["SCAMMER", "DEMAND", "FEE", "KILL", "JUDGE_SUBMISSION", "CALM", "RUNAWAY"]


def parse_card(uri: str) -> dict:
    try:
        if uri.startswith("data:application/json;base64,"):
            return json.loads(base64.b64decode(uri.split(",", 1)[1]))
        if uri.startswith("data:application/json,"):
            return json.loads(uri.split(",", 1)[1])
    except Exception:
        pass
    return {"name": uri[:24]}


def skills_of(mask: int) -> list[str]:
    return [n for i, n in enumerate(SKILL_NAMES) if (mask >> i) & 1]


class Projection:
    def __init__(self, deployment: dict):
        self.dep = deployment
        self.agents: dict[str, dict] = {}  # wallet address (lower) -> agent
        self.jobs: dict[int, dict] = {}
        self.wallet_of_key: dict[str, str] = {}
        self.feed: deque = deque(maxlen=3000)
        self.seq = 0
        self.now = 0
        self.block = 0
        self.fee_bps = 200
        self.paid_log: deque = deque(maxlen=5000)  # (ts, amount)
        self.totals = dict(paid=0, fees=0, refunded=0, slashed=0, settled=0, passed=0, failed=0,
                           challenges=0, overturned=0, trades=0, volume=0, txs=0, cap_blocks=0,
                           jury_cases=0, posted=0, cancelled=0)
        self.brier_market: list[tuple[float, int]] = []
        self.shocks: list[dict] = []
        self.scam_mode = False
        self.demand = 100
        self.hires: list[dict] = []
        self._txs: set[str] = set()

    # ------------------------------------------------------------------ helpers

    def name(self, addr: str | None) -> str:
        if not addr:
            return "?"
        a = self.agents.get(addr.lower())
        if a:
            return a["name"]
        for k in ("deployer", "verifier", "treasury"):
            if self.dep.get(k, "").lower() == addr.lower():
                return k
        for k, v in self.dep.items():
            if isinstance(v, str) and v.lower() == addr.lower():
                return k
        return addr[:8]

    def _job(self, jid: int) -> dict:
        return self.jobs.setdefault(jid, {"id": jid, "phase": "unknown", "bids": {}, "steps": [], "trades": [],
                                          "votes": {}, "jurors": [], "children": []})

    def _step(self, j: dict, step: str, ev: dict, **extra) -> None:
        j["steps"].append({"step": step, "tx": ev["tx"], "block": ev["block"], "ts": ev["ts"], **extra})

    # ------------------------------------------------------------------ apply

    def apply(self, ev: dict) -> dict | None:
        """Update state; return the public feed item (events.schema.json) or None."""
        if ev["type"] == "_tick":
            self.now = max(self.now, ev["ts"])
            self.block = max(self.block, ev["block"])
            return None
        self.now = max(self.now, ev["ts"])
        self.block = max(self.block, ev["block"])
        if ev["tx"] not in self._txs:
            self._txs.add(ev["tx"])
            self.totals["txs"] += 1
        a = ev["args"]
        t = ev["type"]
        h = getattr(self, f"_on_{t}", None)
        extra = h(ev, a) if h else None
        item = {
            "seq": self.seq,
            "type": t,
            "contract": ev["contract"],
            "block": ev["block"],
            "tx": ev["tx"],
            "logIndex": ev["logIndex"],
            "ts": ev["ts"],
            "data": jsonable(dict(a)),
            "offchain": False,
        }
        if extra:
            item.update(extra)
        self.seq += 1
        self.feed.append(item)
        return item

    # registry -----------------------------------------------------------------

    def _on_AgentRegistered(self, ev, a):
        card = parse_card(a["cardURI"])
        addr = a["agent"].lower()
        self.agents[addr] = {
            "address": a["agent"], "id": a["agentId"], "name": card.get("name", f"agent-{a['agentId']}"),
            "role": card.get("role", "agent"), "model": card.get("model", ""), "skills": skills_of(a["skillsMask"]),
            "operator": a["operator"], "bond": a["bond"] / U, "earned": 0.0, "slashed": 0.0, "jobs_won": 0,
            "passes": 0, "fails": 0, "scores": {}, "killed": False, "cap_hits": 0, "district": "home",
            "registered_at": ev["ts"], "card": card,
        }
        return {"text": f"{card.get('name')} registered ({card.get('role')}), bond {a['bond'] / U:.0f} tUSDC"}

    def _on_BondToppedUp(self, ev, a):
        ag = self.agents.get(a["agent"].lower())
        if ag:
            ag["bond"] = a["newBond"] / U
        return {"text": f"{self.name(a['agent'])} topped up its bond"}

    def _on_Slashed(self, ev, a):
        amt = a["amount"] / U
        self.totals["slashed"] += amt
        ag = self.agents.get(a["agent"].lower())
        if ag:
            ag["bond"] = max(0.0, ag["bond"] - amt)
            ag["slashed"] += amt
            ag["district"] = "courthouse"
        return {"text": f"⚔ {self.name(a['agent'])} slashed {amt:.2f} tUSDC (job #{a['jobId']})",
                "severity": "bad"}

    # board --------------------------------------------------------------------

    def _on_JobPosted(self, ev, a):
        jid = a["jobId"]
        j = self._job(jid)
        j.update(poster=a["poster"], posterName=self.name(a["poster"]), skill=SKILL_NAMES[a["skill"]],
                 budget=a["budget"] / U, parent=a["parentJobId"] or None, specHash=jsonable(a["specHash"]),
                 answerKeyCommit=jsonable(a["answerKeyCommit"]), commitEnd=a["commitEnd"],
                 revealEnd=a["revealEnd"], minScore=a["minScore"] / W, phase="bidding", postedAt=ev["ts"])
        self._step(j, "posted", ev)
        self.totals["posted"] += 1
        if a["parentJobId"]:
            self._job(a["parentJobId"])["children"].append(jid)
        who = self.name(a["poster"])
        sub = f" (sub-job of #{a['parentJobId']})" if a["parentJobId"] else ""
        return {"text": f"{who} posted {SKILL_NAMES[a['skill']]} job #{jid} for {a['budget'] / U:.2f} tUSDC{sub}"}

    def _on_BidCommitted(self, ev, a):
        j = self._job(a["jobId"])
        j["bids"][a["bidder"].lower()] = {"bidder": a["bidder"], "name": self.name(a["bidder"]),
                                          "commitment": jsonable(a["commitment"]), "bid": None, "tx": ev["tx"]}
        ag = self.agents.get(a["bidder"].lower())
        if ag:
            ag["district"] = "hall"
        return {"text": f"{self.name(a['bidder'])} sealed a bid on #{a['jobId']}"}

    def _on_BidRevealed(self, ev, a):
        j = self._job(a["jobId"])
        b = j["bids"].setdefault(a["bidder"].lower(), {"bidder": a["bidder"], "name": self.name(a["bidder"])})
        b["bid"] = a["bid"] / U
        b["revealTx"] = ev["tx"]
        j["phase"] = "revealing"
        return {"text": f"{self.name(a['bidder'])} revealed {a['bid'] / U:.2f} on #{a['jobId']}"}

    def _on_DepositForfeited(self, ev, a):
        return {"text": f"{self.name(a['bidder'])} never revealed on #{a['jobId']}: deposit forfeited"}

    def _on_JobAwarded(self, ev, a):
        j = self._job(a["jobId"])
        j.update(phase="awarded", worker=a["worker"], workerName=self.name(a["worker"]), price=a["price"] / U,
                 secondPrice=a["secondPrice"] / U, deliverBy=a["deliverBy"])
        self._step(j, "awarded", ev)
        ag = self.agents.get(a["worker"].lower())
        if ag:
            ag["jobs_won"] += 1
            ag["district"] = "workshop"
        second = f", 2nd-lowest {a['secondPrice'] / U:.2f}" if a["secondPrice"] else " (sole bidder: budget)"
        return {"text": f"#{a['jobId']} awarded to {self.name(a['worker'])} at {a['price'] / U:.2f} tUSDC{second}"}

    def _on_JobCancelled(self, ev, a):
        j = self._job(a["jobId"])
        j["phase"] = "cancelled"
        self.totals["cancelled"] += 1
        self._step(j, "cancelled", ev)
        return {"text": f"#{a['jobId']} cancelled: no valid bids"}

    def _on_Delivered(self, ev, a):
        j = self._job(a["jobId"])
        j.update(phase="delivered", deliverableHash=jsonable(a["deliverableHash"]), uri=a["uri"])
        self._step(j, "delivered", ev)
        return {"text": f"{self.name(a['worker'])} delivered #{a['jobId']}"}

    # escrow -------------------------------------------------------------------

    def _on_Locked(self, ev, a):
        return None

    def _on_SubFunded(self, ev, a):
        return {"text": f"#{a['parentJobId']} funds sub-job #{a['childJobId']} with {a['amount'] / U:.2f}"}

    def _on_PriceSet(self, ev, a):
        return None

    def _on_Paid(self, ev, a):
        amt = a["amount"] / U
        self.totals["paid"] += amt
        self.totals["fees"] += a["fee"] / U
        self.paid_log.append((ev["ts"], amt))
        ag = self.agents.get(a["to"].lower())
        if ag:
            ag["earned"] += amt
        j = self._job(a["jobId"])
        j["paid"] = amt
        return {"text": f"💰 {self.name(a['to'])} paid {amt:.2f} tUSDC for #{a['jobId']}", "severity": "good"}

    def _on_Refunded(self, ev, a):
        self.totals["refunded"] += a["amount"] / U
        return {"text": f"{a['amount'] / U:.2f} tUSDC from #{a['jobId']} returned to {self.name(a['to'])}"}

    def _on_ManagerLiable(self, ev, a):
        return {"text": f"Manager {self.name(a['manager'])} liable for {a['owed'] / U:.2f} of paid sub-work on "
                        f"#{a['jobId']}", "severity": "bad"}

    def _on_FeeChanged(self, ev, a):
        self.fee_bps = a["feeBps"]
        return {"text": f"Protocol fee is now {a['feeBps'] / 100:.1f}%"}

    # market -------------------------------------------------------------------

    def _on_MarketOpened(self, ev, a):
        j = self._job(a["jobId"])
        j["market"] = {"open": True, "priceYes": 0.5, "b": a["b"] / U}
        j["trades"].append({"ts": ev["ts"], "price": 0.5})
        return {"text": f"Market opened on #{a['jobId']}: will {self.name(a['worker'])} pass?"}

    def _on_Trade(self, ev, a):
        j = self._job(a["jobId"])
        p = a["newPriceYes"] / W
        j.setdefault("market", {})["priceYes"] = p
        j["trades"].append({"ts": ev["ts"], "price": p, "trader": self.name(a["trader"]), "yes": a["yes"],
                            "shares": a["shares"] / U, "cost": a["cost"] / U, "tx": ev["tx"]})
        self.totals["trades"] += 1
        self.totals["volume"] += a["cost"] / U
        ag = self.agents.get(a["trader"].lower())
        if ag:
            ag["district"] = "exchange"
        side = "YES" if a["yes"] else "NO"
        verb = "bought" if a["shares"] > 0 else "sold"
        return {"text": f"{self.name(a['trader'])} {verb} {abs(a['shares']) / U:.1f} {side} on #{a['jobId']} → "
                        f"p={p:.2f}"}

    def _on_MarketClosed(self, ev, a):
        j = self._job(a["jobId"])
        j.setdefault("market", {})["closing"] = a["closingPriceYes"] / W
        j["market"]["open"] = False
        return None

    def _on_MarketResolved(self, ev, a):
        j = self._job(a["jobId"])
        cp = a["closingPriceYes"] / W
        self.brier_market.append((cp, int(a["passed"])))
        j.setdefault("market", {})["resolved"] = a["passed"]
        return {"text": f"Market #{a['jobId']} resolved {'YES' if a['passed'] else 'NO'} (closed at p={cp:.2f})"}

    def _on_MarketSkipped(self, ev, a):
        return None

    def _on_Redeemed(self, ev, a):
        return {"text": f"{self.name(a['trader'])} redeemed {a['payout'] / U:.2f} from market #{a['jobId']}"}

    # courthouse ---------------------------------------------------------------

    def _on_Tier0Posted(self, ev, a):
        j = self._job(a["jobId"])
        j.update(phase="window", tier0=a["passed"], reportHash=jsonable(a["reportHash"]), windowEnd=a["windowEnd"])
        self._step(j, "tier0", ev, passed=a["passed"])
        verdict = "PASS ✓" if a["passed"] else "FAIL ✗"
        return {"text": f"Tier 0 machine check on #{a['jobId']}: {verdict}",
                "severity": "good" if a["passed"] else "bad"}

    def _on_Challenged(self, ev, a):
        j = self._job(a["jobId"])
        j.update(phase="jury", challenger=a["challenger"], challengerName=self.name(a["challenger"]),
                 drawBlock=a["drawBlock"])
        self._step(j, "challenged", ev)
        self.totals["challenges"] += 1
        ag = self.agents.get(a["challenger"].lower())
        if ag:
            ag["district"] = "courthouse"
        return {"text": f"⚖ {self.name(a['challenger'])} challenged #{a['jobId']} (bond {a['bond'] / U:.0f})",
                "severity": "warn"}

    def _on_JurorsDrawn(self, ev, a):
        j = self._job(a["jobId"])
        j["jurors"] = [{"address": x, "name": self.name(x), "model": (self.agents.get(x.lower()) or {}).get("model")}
                       for x in a["jurors"]]
        j.update(juryCommitEnd=a["commitEnd"], juryRevealEnd=a["revealEnd"])
        self.totals["jury_cases"] += 1
        for x in a["jurors"]:
            ag = self.agents.get(x.lower())
            if ag:
                ag["district"] = "courthouse"
        return {"text": f"Jury drawn for #{a['jobId']}: " + ", ".join(self.name(x) for x in a["jurors"])}

    def _on_VoteCommitted(self, ev, a):
        j = self._job(a["jobId"])
        j["votes"][a["juror"].lower()] = {"name": self.name(a["juror"]), "committed": True, "pass": None}
        return {"text": f"{self.name(a['juror'])} sealed a vote on #{a['jobId']}"}

    def _on_VoteRevealed(self, ev, a):
        j = self._job(a["jobId"])
        v = j["votes"].setdefault(a["juror"].lower(), {"name": self.name(a["juror"])})
        v.update(**{"pass": a["pass"], "reasoningHash": jsonable(a["reasoningHash"]), "tx": ev["tx"],
                    "model": (self.agents.get(a["juror"].lower()) or {}).get("model")})
        return {"text": f"{self.name(a['juror'])} votes {'PASS' if a['pass'] else 'FAIL'} on #{a['jobId']}",
                "severity": "good" if a["pass"] else "bad"}

    def _on_JuryUnavailable(self, ev, a):
        j = self._job(a["jobId"])
        j.update(juryCommitEnd=ev["ts"], juryRevealEnd=ev["ts"])
        return {"text": f"Not enough independent jurors for #{a['jobId']}: Tier 0 stands, bond refunded"}

    def _on_JurorPaid(self, ev, a):
        return None

    def _on_JurorJoined(self, ev, a):
        return None

    def _on_ChallengeResolved(self, ev, a):
        if a["challengerWon"]:
            self.totals["overturned"] += 1
        return {"text": f"Challenge on #{a['jobId']} {'upheld' if a['challengerWon'] else 'rejected'}"}

    def _on_Verdict(self, ev, a):
        j = self._job(a["jobId"])
        j.update(phase="settled", passed=a["passed"], tier=a["tier"], slashed=a["slashed"] / U, settledAt=ev["ts"])
        self._step(j, "verdict", ev, passed=a["passed"], tier=a["tier"])
        self.totals["settled"] += 1
        self.totals["passed" if a["passed"] else "failed"] += 1
        ag = self.agents.get(a["worker"].lower())
        if ag:
            ag["passes" if a["passed"] else "fails"] += 1
        tiers = {0: "Tier 0 (no-show)", 1: "Tier 1 (unchallenged)", 2: "Tier 2 (jury)", 3: "void (no Tier-0 report)"}
        return {"text": f"Verdict #{a['jobId']}: {'PASSED' if a['passed'] else 'FAILED'} at {tiers.get(a['tier'])}",
                "severity": "good" if a["passed"] else "bad"}

    # oracle / hirer / console --------------------------------------------------

    def _on_ScoreUpdated(self, ev, a):
        ag = self.agents.get(a["agent"].lower())
        if ag:
            ag["scores"][SKILL_NAMES[a["skill"]]] = {"score": a["score"] / W, "confidence": a["confidence"] / W,
                                                    "n": a["n"]}
        return {"text": f"{self.name(a['agent'])} ACS[{SKILL_NAMES[a['skill']]}] = {a['score'] / W:.3f} "
                        f"(confidence {a['confidence'] / W:.2f}, n={a['n']})"}

    def _on_Hired(self, ev, a):
        h = {"chosen": self.name(a["chosen"]), "other": self.name(a["other"]), "skill": SKILL_NAMES[a["skill"]],
             "scoreChosen": a["scoreChosen"] / W, "scoreOther": a["scoreOther"] / W, "tx": ev["tx"]}
        self.hires.append(h)
        return {"text": f"External Hirer contract read scoreOf() and hired {h['chosen']} "
                        f"({h['scoreChosen']:.3f}) over {h['other']} ({h['scoreOther']:.3f})", "severity": "good"}

    def _on_Shock(self, ev, a):
        kind = SHOCK_KINDS[a["kind"]] if a["kind"] < len(SHOCK_KINDS) else str(a["kind"])
        self.shocks.append({"kind": kind, "param": jsonable(a["param"]), "ts": ev["ts"], "note": a["note"]})
        if kind == "SCAMMER":
            self.scam_mode = True
        elif kind == "CALM":
            self.scam_mode = False
            self.demand = 100
        elif kind == "DEMAND":
            self.demand = a["param"]
        target = ""
        if kind in ("KILL", "RUNAWAY"):
            target = " → " + self.name("0x" + format(a["param"], "040x"))
        return {"text": f"⚡ Human shock: {kind}{target} {a['note']}".strip(), "severity": "warn"}

    def _on_HumanSet(self, ev, a):
        return None

    # wallets ------------------------------------------------------------------

    def _on_WalletCreated(self, ev, a):
        self.wallet_of_key[a["sessionKey"].lower()] = a["wallet"]
        return None

    def _on_Executed(self, ev, a):
        return None

    def _on_CapExceeded(self, ev, a):
        self.totals["cap_blocks"] += 1
        ag = self.agents.get(a["wallet"].lower())
        if ag:
            ag["cap_hits"] += 1
            # one feed line per wallet per 20s; the counter keeps the full total
            if ev["ts"] - ag.get("_last_cap_ts", 0) < 20:
                return {"text": None}
            ag["_last_cap_ts"] = ev["ts"]
            n = ag["cap_hits"]
            return {"text": f"🛑 {ag['name']} hit its spend cap ({a['attempted'] / U:.0f} > {a['cap'] / U:.0f} tUSDC/epoch): "
                            f"blocked{f' ({n} blocks so far)' if n > 1 else ''}", "severity": "bad"}
        return {"text": f"🛑 {self.name(a['wallet'])} hit its spend cap ({a['attempted'] / U:.0f} > "
                        f"{a['cap'] / U:.0f} tUSDC/epoch): transaction blocked", "severity": "bad"}

    def _on_Revived(self, ev, a):
        ag = self.agents.get(a["wallet"].lower())
        if ag:
            ag["killed"] = False
            ag["district"] = "home"
        return {"text": f"{self.name(a['wallet'])}'s wallet was unfrozen by its owner"}

    def _on_Killed(self, ev, a):
        ag = self.agents.get(a["wallet"].lower())
        if ag:
            ag["killed"] = True
            ag["district"] = "jail"
        return {"text": f"☠ Kill switch: {self.name(a['wallet'])}'s wallet frozen", "severity": "bad"}

    # ------------------------------------------------------------------ stats

    def stats(self) -> dict:
        now = self.now
        gdp_min = sum(x for t, x in self.paid_log if t >= now - 60)
        scores = [s["score"] for ag in self.agents.values() for s in ag["scores"].values() if s["n"] > 0]
        # inequality among agents that compete for paid work (jurors/auditors/forecasters earn elsewhere)
        earned = [ag["earned"] for ag in self.agents.values() if ag["jobs_won"] > 0 or ag["role"] in ("specialist", "manager")]
        mb = self.brier_market
        brier_m = sum((p - o) ** 2 for p, o in mb) / len(mb) if mb else None
        # base-rate guesser: predicts the running pass rate before each outcome
        br, seen, passes = 0.0, 0, 0
        for _, o in mb:
            guess = (passes + 1) / (seen + 2)
            br += (guess - o) ** 2
            seen += 1
            passes += o
        brier_base = br / seen if seen else None
        from .mechanics import gini

        return {
            "block": self.block,
            "chainTime": now,
            "gdpPerMin": round(gdp_min, 2),
            "jobsPosted": self.totals["posted"],
            "jobsSettled": self.totals["settled"],
            "passRate": (self.totals["passed"] / self.totals["settled"]) if self.totals["settled"] else None,
            "slashedTotal": round(self.totals["slashed"], 2),
            "paidTotal": round(self.totals["paid"], 2),
            "refundedTotal": round(self.totals["refunded"], 2),
            "feesTotal": round(self.totals["fees"], 2),
            "meanACS": round(sum(scores) / len(scores), 3) if scores else None,
            "gini": round(gini(earned), 3) if earned else 0,
            "feeBps": self.fee_bps,
            "brierMarket": round(brier_m, 4) if brier_m is not None else None,
            "brierBaseRate": round(brier_base, 4) if brier_base is not None else None,
            "marketsResolved": len(mb),
            "challenges": self.totals["challenges"],
            "overturned": self.totals["overturned"],
            "juryCases": self.totals["jury_cases"],
            "trades": self.totals["trades"],
            "volume": round(self.totals["volume"], 2),
            "txs": self.totals["txs"],
            "capBlocks": self.totals["cap_blocks"],
            "agents": len(self.agents),
            "killed": sum(1 for a in self.agents.values() if a["killed"]),
            "scamMode": self.scam_mode,
            "demand": self.demand,
        }

    def job_summary(self, j: dict) -> dict:
        keys = ("id", "phase", "skill", "budget", "price", "posterName", "workerName", "parent", "passed", "tier",
                "tier0", "postedAt", "settledAt", "children")
        out = {k: j.get(k) for k in keys}
        out["priceYes"] = (j.get("market") or {}).get("priceYes")
        out["nBids"] = len(j["bids"])
        out["nTrades"] = sum("trader" in t for t in j["trades"])
        return out

    def cases(self) -> list[dict]:
        """Every job that reached a jury, newest first (the UI replays them)."""
        out = []
        for j in sorted((x for x in self.jobs.values() if x["jurors"]), key=lambda x: -x["id"]):
            votes = [v.get("pass") for v in j["votes"].values()]
            out.append({"id": j["id"], "worker": j.get("workerName"), "challenger": j.get("challengerName"),
                        "passed": j.get("passed"), "phase": j["phase"], "yes": votes.count(True), "no": votes.count(False)})
        return out

    def snapshot(self) -> dict[str, Any]:
        return {
            "stats": self.stats(),
            "agents": list(self.agents.values()),
            "jobs": [self.job_summary(j) for j in sorted(self.jobs.values(), key=lambda x: -x["id"])[:150]],
            "hires": self.hires[-10:],
            "shocks": self.shocks[-20:],
            "deployment": self.dep,
        }
