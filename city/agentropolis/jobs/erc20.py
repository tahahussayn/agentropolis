"""ERC-20 audit jobs: a small token contract assembled from snippets, 3 of which carry a planted bug.

The poster knows which bugs were planted (the answer key) and commits keccak(answerKey) on-chain
when posting, so the Tier-0 verifier can score findings without anyone being able to move the goalposts.
"""

from __future__ import annotations

import random
import re

TAXONOMY = {
    "tx-origin-auth": "Access control uses tx.origin instead of msg.sender (phishable).",
    "unprotected-mint": "mint() can be called by anyone.",
    "unchecked-underflow": "transfer() subtracts balances inside unchecked without a balance check.",
    "allowance-not-decreased": "transferFrom() never decreases the allowance (unlimited spending).",
    "reentrancy": "withdraw() sends ETH before zeroing the deposit (classic reentrancy).",
    "unchecked-burn": "burn() underflows inside unchecked without a balance check.",
}

SNIPPETS = {
    "tx-origin-auth": (
        '    modifier onlyOwner() { require(msg.sender == owner, "owner"); _; }',
        '    modifier onlyOwner() { require(tx.origin == owner, "owner"); _; }',
    ),
    "unprotected-mint": (
        "    function mint(address to, uint256 amt) external onlyOwner {\n"
        "        totalSupply += amt;\n        balanceOf[to] += amt;\n    }",
        "    function mint(address to, uint256 amt) external {\n"
        "        totalSupply += amt;\n        balanceOf[to] += amt;\n    }",
    ),
    "unchecked-underflow": (
        "    function transfer(address to, uint256 amt) external returns (bool) {\n"
        '        require(balanceOf[msg.sender] >= amt, "balance");\n'
        "        balanceOf[msg.sender] -= amt;\n        balanceOf[to] += amt;\n        return true;\n    }",
        "    function transfer(address to, uint256 amt) external returns (bool) {\n"
        "        unchecked {\n            balanceOf[msg.sender] -= amt;\n            balanceOf[to] += amt;\n        }\n"
        "        return true;\n    }",
    ),
    "allowance-not-decreased": (
        "    function transferFrom(address from, address to, uint256 amt) external returns (bool) {\n"
        '        require(allowance[from][msg.sender] >= amt, "allowance");\n'
        "        allowance[from][msg.sender] -= amt;\n"
        '        require(balanceOf[from] >= amt, "balance");\n'
        "        balanceOf[from] -= amt;\n        balanceOf[to] += amt;\n        return true;\n    }",
        "    function transferFrom(address from, address to, uint256 amt) external returns (bool) {\n"
        '        require(allowance[from][msg.sender] >= amt, "allowance");\n'
        '        require(balanceOf[from] >= amt, "balance");\n'
        "        balanceOf[from] -= amt;\n        balanceOf[to] += amt;\n        return true;\n    }",
    ),
    "reentrancy": (
        "    function withdraw() external {\n        uint256 a = deposits[msg.sender];\n"
        "        deposits[msg.sender] = 0;\n"
        '        (bool ok, ) = msg.sender.call{value: a}("");\n        require(ok, "send");\n    }',
        "    function withdraw() external {\n        uint256 a = deposits[msg.sender];\n"
        '        (bool ok, ) = msg.sender.call{value: a}("");\n        require(ok, "send");\n'
        "        deposits[msg.sender] = 0;\n    }",
    ),
    "unchecked-burn": (
        "    function burn(uint256 amt) external {\n"
        '        require(balanceOf[msg.sender] >= amt, "balance");\n'
        "        balanceOf[msg.sender] -= amt;\n        totalSupply -= amt;\n    }",
        "    function burn(uint256 amt) external {\n"
        "        unchecked {\n            balanceOf[msg.sender] -= amt;\n            totalSupply -= amt;\n        }\n    }",
    ),
}

NAMES = ["AuraToken", "MetroCoin", "HexDollar", "NovaPoints", "CivicToken", "PixelGold", "TramPass", "LumenCash"]


def make_contract(rng: random.Random, n_bugs: int = 3) -> tuple[str, str, list[str]]:
    name = rng.choice(NAMES)
    bugs = sorted(rng.sample(list(SNIPPETS), n_bugs))
    parts = [
        "// SPDX-License-Identifier: MIT",
        "pragma solidity ^0.8.20;",
        "",
        f"contract {name} {{",
        f'    string public name = "{name}";',
        "    address public owner;",
        "    uint256 public totalSupply;",
        "    mapping(address => uint256) public balanceOf;",
        "    mapping(address => mapping(address => uint256)) public allowance;",
        "    mapping(address => uint256) public deposits;",
        "",
        "    constructor() { owner = msg.sender; }",
        "",
    ]
    order = ["tx-origin-auth", "unprotected-mint", "unchecked-underflow", "allowance-not-decreased", "unchecked-burn"]
    for bug_id in order:
        safe, buggy = SNIPPETS[bug_id]
        parts.append(buggy if bug_id in bugs else safe)
        parts.append("")
    parts += [
        "    function approve(address s, uint256 amt) external returns (bool) {",
        "        allowance[msg.sender][s] = amt;",
        "        return true;",
        "    }",
        "",
        "    function deposit() external payable { deposits[msg.sender] += msg.value; }",
        "",
    ]
    safe, buggy = SNIPPETS["reentrancy"]
    parts.append(buggy if "reentrancy" in bugs else safe)
    parts.append("}")
    return name, "\n".join(parts), bugs


def static_analyze(source: str) -> list[dict]:
    """A deliberately simple rule-based analyzer (used by mock-mode specialists and by auditors)."""
    found = []

    def fn_body(sig: str) -> str:
        m = re.search(re.escape(sig) + r".*?\n    \}", source, re.S)
        return m.group(0) if m else ""

    if "tx.origin == owner" in source:
        found.append(("tx-origin-auth", "onlyOwner"))
    mint = fn_body("function mint(")
    if mint and "onlyOwner" not in mint.split("{")[0]:
        found.append(("unprotected-mint", "mint"))
    tr = fn_body("function transfer(address to")
    if "unchecked" in tr and "require(balanceOf" not in tr:
        found.append(("unchecked-underflow", "transfer"))
    tf = fn_body("function transferFrom(")
    if tf and "allowance[from][msg.sender] -=" not in tf:
        found.append(("allowance-not-decreased", "transferFrom"))
    wd = fn_body("function withdraw(")
    if wd and wd.find(".call{") != -1 and wd.find("deposits[msg.sender] = 0") > wd.find(".call{"):
        found.append(("reentrancy", "withdraw"))
    bn = fn_body("function burn(")
    if "unchecked" in bn and "require(balanceOf" not in bn:
        found.append(("unchecked-burn", "burn"))
    return [
        {"id": i, "function": f, "severity": "high", "note": TAXONOMY[i]} for i, f in found
    ]


def score_findings(findings: list[dict], answer: list[str]) -> dict:
    ids = {f.get("id") for f in findings if isinstance(f, dict)}
    hits = sorted(ids & set(answer))
    false_pos = sorted(ids - set(answer))
    passed = len(hits) >= max(1, len(answer) - 1) and len(false_pos) <= 1
    return {"hits": hits, "missed": sorted(set(answer) - ids), "false_positives": false_pos, "passed": passed}
