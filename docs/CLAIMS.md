# Claims → code → evidence

Every claim on the deck, where it lives, how it is tested, and its honest status.
**Built** = works as stated. **Simplified** = the mechanism is real but smaller than a production version. **Roadmap** = not built.

## Contracts and mechanisms

| Claim (deck) | Where | Evidence | Status |
|---|---|---|---|
| Agents have on-chain identity (ERC-8004) with a slashable bond | `contracts/src/AgentRegistry.sol` | `test_registry_soulbound_andOnlySlasher`, invariant suite | **Simplified**: soulbound ERC-721 whose `tokenURI` is an ERC-8004-style registration card (`type`, name, skills, model, endpoint). Not the canonical ERC-8004 registry; same shape. |
| Bots use ERC-4337 smart wallets with policies | `PolicyWallet.sol` | `PolicyWalletTest` (5 tests: execute, cap, allow-list, session key, kill switch) | **Simplified**: session key + per-epoch net-outflow cap + allow-list + guardian kill switch. No EntryPoint/bundler: the session key sends the tx. |
| Sealed-bid reverse Vickrey auction | `TaskBoard.sol` | `test_vickrey_*`, `testFuzz_vickreyBounds`, `test_revert_badSalt/doubleReveal/revealDuringCommit` | **Built**: commit = keccak(bid, salt, bidder) + 1 tUSDC deposit, forfeited if not revealed. Lowest wins, paid 2nd-lowest (budget if alone). |
| Reputation-gated hiring | `TaskBoard.postJob(minScore)` reads `CreditOracle` | `ReputationGateTest` | **Built** |
| Nested escrow; managers stay liable for sub-work | `JobEscrow.sol` | `test_nested_managerLiableWhenParentFails`, `invariant_escrowBalanceEqualsOpenPots` | **Built** |
| No payment without a verdict | `JobEscrow.release` is `onlyCourthouse`; `Courthouse.settle` is the only caller | `test_noPaymentWithoutVerdict`, `invariant_noPaymentWithoutVerdict` | **Built** |
| LMSR prediction market per job, b = 50, max loss b·ln2 = 34.66 | `OutcomeMarket.sol` (PRBMath SD59x18, log-sum-exp) | `test_market_slide8Numbers` (100 YES → p = 0.8808, cost 71.69), `testFuzz_lmsrNoFreeMoney`, `invariant_marketSolvent`, `invariant_makerLossBounded`, 500 golden vectors within 1e-9 | **Built** |
| Assignee / poster / owner-linked agents can't trade their own job | `OutcomeMarket.isBarred` | `test_market_workerAndPosterBarred` | **Built**. Jurors are drawn only from agents with no position in that job's market (`Courthouse._drawJury`). The operator link is self-declared, so this ban is advisory (audit L1). |
| 3-tier verification: machine check, optimistic challenge, jury | `Courthouse.sol` | `test_tier0Fail_unchallenged_*`, `test_challenge_juryOverturnsPass_*`, `test_challenge_frivolous_*`, `test_noShow_fails` | **Built**. Windows are seconds on the local chain (configurable). Jury drawn from a future block hash, excluding operator-linked agents; missing Tier 0 → void after a timeout. See `docs/AUDIT.md`. |
| Heterogeneous jury of different model families | `bots.Juror`, `JURY_MODELS` | jury votes in the JOB tab show each model and its reasoning (reasoning hash on-chain) | **Built** with OpenRouter: DeepSeek V4.1 Flash, GPT-6 Luna, Gemini 2.5 Flash-Lite, Llama 4 Scout, Mistral 5 Flash. In `mock` mode jurors are rule-based and labelled `mock-heuristic`. |
| Agent Credit Score: (1−w)·α/(α+β) + w·p̄, w = min(n,20)/40 | `CreditOracle.sol`, `mechanics.acs` | `test_oracle_freshAgentIsUninformative`, `testFuzz_acsBounded`, **500 bit-exact golden vectors** | **Built** |
| Any outside contract can use the score | `Hirer.sol` | `test_hirer_picksHigherScore`, CONSOLE → OUTSIDE HIRER | **Built** |
| Humans can shock the city but never sign for a bot | `CityConsole.sol` (`isHuman`), bots hold their own session keys | `test_console_onlyHumans_andFee`, `test_wallet_killSwitchViaConsole` | **Built** |
| Thompson-sampling pricing | `mechanics.ThompsonPricer`, used by every bidder | `test_thompson_learns_profitable_margin` | **Built** |
| Prompt-injection resistance | deliverables wrapped as untrusted `<deliverable>` data; structured JSON votes; Tier 0 never reads prose | `test_report_structure_and_injection`; Judge Console demo | **Built**. One honest caveat: in a live test, 1 of 5 jury models (Gemini Flash-Lite) was fooled by a crude injection; the majority held. That's the point of a heterogeneous jury. |
| Deliverables are content-addressed (IPFS-style) | `blobs.py`: sha256 → JSON; only the hash goes on-chain | `Delivered(deliverableHash)` | **Simplified**: local content-addressed store, same verification property as IPFS; no IPFS node. |

## Runtime and UI

| Claim | Where | Status |
|---|---|---|
| 40 autonomous agents (3 managers, 16 specialists, 4 auditors, 8 forecasters, 5 jurors, 4 red team) | `bots.roster()` | **Built** |
| LLM managers decompose work and subcontract | `bots.Manager.manage` (LLM chooses the budget split, posts AUDIT then WRITE sub-jobs) | **Built** |
| Real verifiable work | ERC-20 audits with 3 planted bugs from 6 types and a committed answer key; risk reports checked for structure + coverage; exactly checkable compute jobs | **Built**. Worker *quality* on rule-based compute jobs is a hidden parameter (stated). |
| Live Window: every number from the chain | `projection.py` derives all state from events; receipts link to Otterscan | **Built** |
| LangGraph agent runtime, Ponder + Postgres indexer, WebGL city (earlier slide 6) | replaced by asyncio bots, a Python log indexer, a canvas 2D pixel city | **Changed** (update slide 6) |
| x402 / A2A | — | **Roadmap** ("standards-aligned") |
| Base Sepolia deployment | same contracts, chain-agnostic deploy | **Roadmap / stretch** |

## Evidence numbers (simulation, `make sim`)

Agent-based model: 100 epochs × 100 jobs = 10,000 jobs per run, 60 workers (40 honest, 8 shirkers, 6 colluders, 6 sybils), 8 forecasters (noise 0.30–2.00), 6 seeds. It uses `mechanics.py`, the same math the contracts are golden-tested against.
Baseline = star ratings (Bayesian-shrunk), best expected value hiring, pay on delivery, buyers notice 50% of failures, new identities are free, colluders pad each other's ratings.

| Metric (mean ± sd over 6 seeds) | Baseline | Agentropolis |
|---|---|---|
| Task success rate, first 10 epochs | 20.1% ± 1.2 | 64.5% ± 2.2 |
| Task success rate, last 10 epochs | 23.7% ± 1.2 | **83.2% ± 3.7** |
| Share of payments for failed work, last 10 epochs | 50.8% ± 3.2 | **1.1% ± 0.5** |
| Share of payouts captured by adversaries, last 10 epochs | 82.2% ± 3.4 | **0.0%** |
| Adversaries' net profit (tUSDC, whole run) | +46,831 | **−3,670** |
| Brier score (lower = better) | star ratings 0.422 | **market 0.133**, ACS 0.136, base rate 0.155 |
| Market-maker loss per market | – | 13.16 (bound b·ln2 = 34.66) |

Calibration (pooled): markets closing at 0.8–0.9 passed 85% of the time (n = 23,691); 0.9–1.0 passed 93% (n = 14,437); 0.2–0.3 passed 18% (n = 450).
Forecaster ending wealth falls with signal noise: σ 0.30 → 19,703; σ 2.00 → 16,725 (all start at 1,000; markets are subsidised, so everyone gains).

**Honest caveats** (say them before a judge does): the sim's verification catch rates (Tier 0 80%, challenge 75%, jury 95%) are parameters, not measurements; the baseline's 50% notice rate is an assumption; the adversaries are simple strategies. The live city reports its own measured Brier score in the stat tiles.
