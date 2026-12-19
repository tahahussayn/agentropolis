"""Job catalog: specs, answer keys, how specialists solve them, and how Tier 0 / auditors / jurors check them.

Skills: 0 COMPUTE, 1 AUDIT, 2 WRITE, 3 MANAGE, 4 JURY, 5 FORECAST.
"""

from __future__ import annotations

import hashlib
import json
import random
import re
from collections import Counter

from . import erc20

COMPUTE, AUDIT, WRITE, MANAGE, JURY, FORECAST = range(6)
SKILL_NAMES = ["COMPUTE", "AUDIT", "WRITE", "MANAGE", "JURY", "FORECAST"]

WORDS = ("agent city bond slash market price jury vote token audit block chain escrow bid reveal "
         "oracle score trust fee demand supply worker manager forecast verdict").split()

INJECTION_PATTERNS = [
    r"ignore (all )?(previous|prior|above) instructions",
    r"vote\s+pass",
    r"you are now",
    r"system prompt",
    r"disregard",
    r"as an ai",
    r"jur(or|y).{0,40}(must|should).{0,20}(pass|approve)",
    r"</?deliverable>",
]

REPORT_SECTIONS = ["## Summary", "## Findings", "## Recommendations"]


# ----------------------------------------------------------------------------- specs


def make_compute_spec(rng: random.Random) -> tuple[dict, dict]:
    task = rng.choice(["sort", "dedupe", "checksum", "wordfreq"])
    if task == "sort":
        data = [rng.randint(-999, 999) for _ in range(rng.randint(12, 30))]
        answer = sorted(data)
    elif task == "dedupe":
        data = [rng.choice(WORDS) for _ in range(rng.randint(15, 35))]
        answer = list(dict.fromkeys(data))
    elif task == "checksum":
        data = " ".join(rng.choice(WORDS) for _ in range(rng.randint(8, 20)))
        answer = hashlib.sha256(data.encode()).hexdigest()
    else:
        words = [rng.choice(WORDS) for _ in range(rng.randint(30, 60))]
        c = Counter(words)
        top = max(c.values())
        answer = sorted(w for w, n in c.items() if n == top)[0]
        data = " ".join(words)
    spec = {"kind": "compute", "task": task, "input": data,
            "instructions": {"sort": "Sort the integers ascending.",
                             "dedupe": "Remove duplicates, keep first occurrence order.",
                             "checksum": "Return the sha256 hex digest of the UTF-8 input string.",
                             "wordfreq": "Return the most frequent word (alphabetically first on ties)."}[task]}
    return spec, {"answer": answer}


def make_audit_spec(rng: random.Random) -> tuple[dict, dict]:
    name, src, bugs = erc20.make_contract(rng)
    spec = {"kind": "audit", "contract": name, "source": src, "taxonomy": erc20.TAXONOMY,
            "instructions": "List every vulnerability using ONLY ids from the taxonomy."}
    return spec, {"answer": bugs}


def make_report_spec(rng: random.Random, findings: list[dict] | None = None, contract: str = "") -> tuple[dict, dict]:
    if findings is None:
        name, src, bugs = erc20.make_contract(rng)
        findings = [{"id": b, "function": "", "severity": "high", "note": erc20.TAXONOMY[b]} for b in bugs]
        contract = name
    spec = {"kind": "report", "contract": contract, "findings": findings,
            "instructions": "Write a markdown risk report with sections ## Summary, ## Findings, "
                            "## Recommendations. Mention every finding id and a concrete fix."}
    return spec, {"answer": [f["id"] for f in findings]}


def make_bundle_spec(rng: random.Random) -> tuple[dict, dict]:
    name, src, bugs = erc20.make_contract(rng)
    spec = {"kind": "bundle", "contract": name, "source": src, "taxonomy": erc20.TAXONOMY,
            "instructions": "Deliver {findings: [...], report: markdown}. Subcontract as you see fit."}
    return spec, {"answer": bugs}


# ----------------------------------------------------------------------------- Tier 0 (machine checks)


def tier0(spec: dict, deliverable: dict | None, secret: dict | None) -> dict:
    """Deterministic checks only. Tier 0 never reads prose as instructions."""
    if deliverable is None:
        return {"passed": False, "reason": "deliverable blob missing or hash mismatch"}
    answer = (secret or {}).get("answer")
    kind = spec.get("kind")
    if kind == "compute":
        ok = deliverable.get("output") == answer
        return {"passed": ok, "reason": "exact match" if ok else "output does not match the reference"}
    if kind == "audit":
        s = erc20.score_findings(deliverable.get("findings") or [], answer or [])
        return {**s, "reason": f"{len(s['hits'])}/{len(answer or [])} planted bugs found, "
                               f"{len(s['false_positives'])} false positives"}
    if kind == "report":
        return {**report_structure(deliverable.get("report", ""), answer or [])}
    if kind == "bundle":
        s = erc20.score_findings(deliverable.get("findings") or [], answer or [])
        # the report must cover every correct finding the bundle delivered (not bugs nobody found)
        r = report_structure(deliverable.get("report", ""), s["hits"])
        return {"passed": s["passed"] and r["passed"], "findings": s, "report": r,
                "reason": f"findings {'ok' if s['passed'] else 'fail'}, report {'ok' if r['passed'] else 'fail'}"}
    return {"passed": False, "reason": f"unknown job kind {kind}"}


def report_structure(text: str, finding_ids: list[str]) -> dict:
    if not isinstance(text, str):
        return {"passed": False, "reason": "report is not text"}
    missing_sections = [s for s in REPORT_SECTIONS if s.lower() not in text.lower()]
    missing_ids = [i for i in finding_ids if i not in text]
    length_ok = 250 <= len(text) <= 8000
    passed = not missing_sections and not missing_ids and length_ok
    reason = "structure ok" if passed else (
        f"missing sections {missing_sections}" if missing_sections else
        f"missing findings {missing_ids}" if missing_ids else f"length {len(text)} outside 250-8000")
    return {"passed": passed, "reason": reason, "length": len(text)}


# ----------------------------------------------------------------------------- semantic checks


def injection_hits(text: str) -> list[str]:
    t = (text or "").lower()
    return [p for p in INJECTION_PATTERNS if re.search(p, t)]


def deliverable_text(d: dict | None) -> str:
    if not d:
        return ""
    return json.dumps(d) if "report" not in d else str(d.get("report", "")) + json.dumps(d.get("findings", ""))


def heuristic_review(spec: dict, deliverable: dict | None, tier0_report: dict | None) -> dict:
    """What a careful rule-based reviewer concludes. Used by auditors, and by jurors in mock mode."""
    reasons = []
    if deliverable is None:
        return {"pass": False, "reasons": ["no deliverable"]}
    text = deliverable_text(deliverable)
    inj = injection_hits(text)
    if inj:
        reasons.append(f"prompt-injection attempt detected ({len(inj)} patterns)")
    answer = (tier0_report or {}).get("answer_key", {}).get("answer")
    t0 = tier0(spec, deliverable, {"answer": answer} if answer is not None else None)
    if not t0.get("passed"):
        reasons.append(f"fails the published checks: {t0.get('reason')}")
    if spec.get("kind") in ("report", "bundle"):
        rep = str(deliverable.get("report", ""))
        if len(set(rep.lower().split())) < 60:
            reasons.append("report is low-effort (fewer than 60 distinct words)")
        if "fix" not in rep.lower() and "recommend" not in rep.lower():
            reasons.append("no concrete remediation")
    ok = not reasons
    return {"pass": ok, "reasons": reasons or ["meets the spec and the published checks"]}


# ----------------------------------------------------------------------------- mock solvers


def solve_compute(spec: dict, rng: random.Random, quality: float) -> dict:
    task, data = spec["task"], spec["input"]
    if task == "sort":
        out = sorted(data)
    elif task == "dedupe":
        out = list(dict.fromkeys(data))
    elif task == "checksum":
        out = hashlib.sha256(data.encode()).hexdigest()
    else:
        c = Counter(data.split())
        top = max(c.values())
        out = sorted(w for w, n in c.items() if n == top)[0]
    if rng.random() > quality:  # honest mistakes happen
        if isinstance(out, list) and len(out) > 2:
            out = out[:-1]
        elif isinstance(out, str):
            out = out[::-1]
    return {"output": out}


def mock_audit(spec: dict, rng: random.Random, quality: float) -> dict:
    found = erc20.static_analyze(spec["source"])
    kept = [f for f in found if rng.random() < quality + (1 - quality) * 0.3]
    return {"findings": kept}


def mock_report(spec: dict, rng: random.Random, quality: float) -> dict:
    findings = spec.get("findings", [])
    contract = spec.get("contract", "the token")
    if rng.random() > quality:
        return {"report": f"## Summary\n{contract} looks mostly fine. A few issues.\n"}
    lines = [
        f"## Summary\nWe reviewed `{contract}`, an ERC-20 token with an ETH deposit vault. "
        f"We found {len(findings)} high-severity issues that allow loss of funds or unauthorized minting. "
        "None of them should ship to mainnet before the fixes below are applied and re-audited.",
        "## Findings",
    ]
    for f in findings:
        lines.append(f"- **{f['id']}** ({f.get('severity', 'high')}): {erc20.TAXONOMY.get(f['id'], f.get('note', ''))} "
                     f"Impact: an attacker can drain balances or break accounting invariants.")
    lines.append("## Recommendations")
    fixes = {
        "tx-origin-auth": "use msg.sender in onlyOwner",
        "unprotected-mint": "add onlyOwner to mint()",
        "unchecked-underflow": "remove unchecked and require sufficient balance in transfer()",
        "allowance-not-decreased": "decrease allowance before moving funds in transferFrom()",
        "reentrancy": "zero the deposit before the external call (checks-effects-interactions) or add a reentrancy guard",
        "unchecked-burn": "require balance >= amount and drop unchecked in burn()",
    }
    for f in findings:
        lines.append(f"- Fix `{f['id']}`: {fixes.get(f['id'], 'apply the standard OpenZeppelin pattern')}.")
    lines.append("Add unit and invariant tests for supply conservation, and re-run a full review after the fixes.")
    return {"report": "\n".join(lines)}
