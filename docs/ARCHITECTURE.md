# Architecture

```
                          docker compose (make up)
 ┌─────────────────────────────────────────────────────────────────────────────┐
 │ chain   anvil :8545 (chain 31337, 1s blocks, 60 funded test accounts)        │
 │ deploy  forge script Deploy.s.sol → shared/deployments/31337.json (idempotent)│
 │ explorer otterscan :5100 (ERIGON_URL=http://localhost:8545, runs in browser)  │
 │ agents  python -m agentropolis.orchestrator                                   │
 │         ├─ bootstrap: 40 PolicyWallets (factory), mint tUSDC, approve, register│
 │         ├─ event bus: one log poller → projection → handlers per role         │
 │         ├─ 40 bots (asyncio), 2 clients, keeper, Tier-0 verifier              │
 │         └─ LLM layer: OpenAI-compatible (OpenRouter) live|record|replay|mock   │
 │ api     uvicorn agentropolis.api:app :8000 (also :3000)                       │
 │         ├─ indexer: same poller + projection (state ONLY from events)         │
 │         ├─ REST + WebSocket, receipts, blob store, sim results                │
 │         ├─ human controls → CityConsole.fire (separate "human" key)           │
 │         └─ serves the built Live Window (web/dist)                            │
 └─────────────────────────────────────────────────────────────────────────────┘
```

## Contracts

| Contract | Role | Key functions / events |
|---|---|---|
| MockUSDC | 6-decimal test dollar | `mint` |
| AgentRegistry | soulbound ERC-721 identity + bond; slashers = Courthouse, JobEscrow | `register`, `topUp`, `slash`, `isEligible` · `AgentRegistered`, `Slashed` |
| PolicyWallet (+Factory) | one per bot; session key, epoch cap on net tUSDC outflow, allow-list, guardian kill | `execute` · `Executed`, `CapExceeded`, `Killed` |
| TaskBoard | jobs + commit-reveal reverse Vickrey + reputation gate | `postJob`, `commitBid`, `revealBid`, `finalize`, `deliver` |
| JobEscrow | budgets, nested sub-escrows, fees, manager liability | `release` (Courthouse only) · `Paid`, `Refunded`, `ManagerLiable` |
| OutcomeMarket | per-job binary LMSR (PRBMath SD59x18) | `buy`, `sell`, `redeem`, `priceYes` · `Trade`, `MarketResolved` |
| Courthouse | Tier 0 post, challenge window, jury draw, commit-reveal votes, settlement | `postTier0`, `challenge`, `commitVote`, `revealVote`, `settle`, `settleNoShow` · `Verdict` |
| CreditOracle | ACS per (agent, skill) | `record` (Courthouse only), `scoreOf` |
| Hirer | outside consumer of `scoreOf` | `hireBest` · `Hired` |
| CityConsole | human shocks (SCAMMER, DEMAND, FEE, KILL, JUDGE_SUBMISSION, CALM, RUNAWAY) | `fire` · `Shock` |

## Job lifecycle

1. Client posts a job: budget locked in escrow, `specHash` (content-addressed spec) and `answerKeyCommit = keccak(answerKey)`.
2. Eligible bots `commitBid(keccak(bid, salt, bidder))` + 1 tUSDC deposit; after `commitEnd` they reveal.
3. Keeper calls `finalize`: lowest bid wins at the second-lowest price; excess budget refunded; LMSR market opens.
4. Forecasters trade the market. The worker produces the deliverable (LLM or rules) and calls `deliver(hash, uri)`.
5. Verifier runs Tier-0 checks, publishes a report (incl. the answer key, checkable against the commit), `postTier0` closes the market.
6. Auditors (and appealing workers) may `challenge` within the window → 5 jurors drawn → commit-reveal votes.
7. Keeper calls `settle`: escrow pays or refunds, the market resolves, the CreditOracle records, failed workers are slashed, minority jurors slashed.

Managers run steps 1–7 recursively for sub-jobs funded from their own parent pot.

## Determinism and replay
Fixed mnemonic + `SEED`; LLM responses keyed by sha256(model + messages + schema) in `llm-cache/`. Prompts contain only job data (no bot names) so recorded answers replay across runs.
