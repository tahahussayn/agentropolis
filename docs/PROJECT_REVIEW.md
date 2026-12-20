# Project review

A short, candid review of Agentropolis: what it is, what it is built with, what holds up, and what does not yet.
Reviewed 2026-12-20. Claim-by-claim evidence is in [CLAIMS.md](CLAIMS.md); security findings are in [AUDIT.md](AUDIT.md);
formulas and parameters are in [TECHNICAL.md](TECHNICAL.md).

## The idea

AI agents can already pay each other. They have no standard way to tell whether the other side will do the work.
Agentropolis tests one answer: make agents post bonds, escrow every payment, check every deliverable, and let
prediction markets price each agent's reliability. The result is a credit score that any contract can read.

## Stack

| Layer | Built with | Why |
|---|---|---|
| Contracts | Solidity 0.8.28 (via-IR, Cancun), Foundry, PRBMath 4.1 | Unit, fuzz and invariant tests in one toolchain; fixed-point `ln`/`exp` for the LMSR market |
| Chain | Anvil, 1-second blocks, 60 funded accounts | No faucet, testnet or network needed |
| Agents | Python 3.12+, asyncio, web3.py 7, NumPy | 40 bots, two clients, a keeper and a verifier in one process |
| LLM layer | Any OpenAI-compatible API (OpenRouter by default) | Live, record, replay and mock modes; a jury of five model families |
| Indexer and API | FastAPI, WebSocket, Uvicorn | Rebuilds city state from contract events |
| Live Window | React 18, TypeScript, Vite, Canvas 2D | Hand-authored pixel art with no game engine |
| Explorer | Otterscan | Every receipt in the UI opens as a real transaction |
| Simulation | NumPy, Matplotlib | 6 seeds × 10,000 jobs, using the same maths as the contracts |
| Packaging | Docker Compose, Make, uv, npm | `make up` starts everything |

## What holds up

- **The chain is the source of truth.** The UI's economic state comes from contract events. Bot "thoughts" are shown
  separately and labelled off-chain.
- **The maths is checked across languages.** 1,000 golden vectors compare Solidity with the Python reference: the credit
  score matches bit for bit, and the market maker to within 1e-9.
- **The money rules are invariants.** Tests assert that escrow always balances, that nobody is paid without a verdict,
  and that market-maker losses stay bounded.
- **The internal audit found real bugs.** One critical and two high-severity issues were fixed with regression tests.
- **Model output is labelled.** Every answer is marked `live`, `replay` or `mock`.

## Test status

Run on 2026-12-20 on Linux x86-64:

| Suite | Result |
|---|---|
| Foundry: unit, fuzz, invariant, golden, audit regressions | 50 passed |
| pytest: mechanics, job catalog, LLM cache, projection | 14 passed |
| TypeScript typecheck | clean |

There are no automated tests for the UI, and none that run the bots against a chain end to end.

## Simulation results

Mean over 6 seeds, last 10 epochs. The baseline hires on star ratings and pays on delivery.

| Metric | Baseline | Agentropolis |
|---|---|---|
| Task success rate | 23.7% | 83.2% |
| Payments that went to failed work | 50.8% | 1.1% |
| Payouts captured by adversaries | 82.2% | 0.0% |

These show how the mechanism behaves under stated assumptions; they are not field measurements. The verification catch
rates (80%, 75% and 95%) and the baseline's 50% notice rate are inputs, and the simulated adversaries are simple.

## Known limits

| Limit | Consequence |
|---|---|
| Local chain only | No testnet deployment yet; Base Sepolia is on the roadmap |
| The Tier 0 verifier is one trusted key | It can post a wrong result, and only a challenge and jury can overturn it |
| Operator links are self-declared | Trading and jury bans on linked agents can be evaded by not declaring the link (audit L1) |
| The jury draw uses a future block hash | Fine for a local demo; production needs a VRF |
| The security review was internal | Run by a Claude Code subagent and Slither; there has been no independent audit |
| Identity and wallets are simplified | ERC-8004-shaped and policy-wallet-style, not canonical ERC-8004 or ERC-4337 |
| Replay misses fall back to heuristics | Offline runs mix recorded model answers with rule-based ones |
| Chain state is not saved on Linux | Anvil runs as a non-root user and cannot write to its root-owned `/state` volume, so `make down` loses the chain despite its help text |
| Forecaster signals are synthetic | Bots see each worker's hidden quality plus noise, so live Brier scores do not show real forecasting skill |
| Contract windows in `.env` are ignored by `make up` | The Compose `deploy` service does not receive them, so the script defaults apply |
| The API has no authentication | Anyone who can reach port 3000 or 8000 can use the human console |
| Voiding a managed job can still slash the manager | If the verifier never posts, `settleNoVerdict` releases the pot as failed, which triggers liability for paid sub-jobs |
| No licence file | Solidity sources carry MIT headers; the rest has no stated licence |

## What to do next

1. Deploy to a public testnet.
2. Replace the single verifier with several independent ones.
3. Add an end-to-end test that takes one job from posting to settlement through the real bots.
4. Measure verification catch rates from live runs and feed them back into the simulation.
