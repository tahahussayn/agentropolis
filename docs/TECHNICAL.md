# Technical reference

How each mechanism works, with the formulas, default parameters and trust assumptions. Everything here is taken from the
code; file names point to the source. For the service layout see [ARCHITECTURE.md](ARCHITECTURE.md).

**Units.** Money and market shares are 6-decimal integers (tUSDC). Probabilities and scores are 1e18 fixed point
on-chain and floats off-chain.

## Job state machine

```mermaid
stateDiagram-v2
    [*] --> Bidding: postJob, budget locked
    Bidding --> Cancelled: finalize, no valid bid
    Bidding --> Awarded: finalize, market opens
    Awarded --> Delivered: deliver(hash, uri)
    Awarded --> Settled: settleNoShow, deadline missed
    Delivered --> Challengeable: postTier0, market closes
    Delivered --> Settled: settleNoVerdict, verifier silent
    Challengeable --> Settled: settle, unchallenged
    Challengeable --> Jury: challenge, bond posted
    Jury --> Settled: settle, after votes are revealed
    Settled --> [*]
    Cancelled --> [*]
```

`TaskBoard` stores the phases up to `Delivered` plus `Settled` and `Cancelled`. `Courthouse` tracks the challenge and
jury stages. Clock-driven steps (`finalize`, `drawJury`, `settle`, `settleNoShow`, `settleNoVerdict`) can be called by
anyone; in practice the keeper calls them.

## Sealed-bid reverse Vickrey auction

`TaskBoard.sol`

1. **Commit.** A bidder posts `keccak256(abi.encode(jobId, bid, salt, bidder))` and a deposit. Including the job and
   bidder stops a commitment from being copied or reused.
2. **Reveal.** After `commitEnd`, the bidder reveals `bid` and `salt` and gets the deposit back. Unrevealed deposits go
   to the poster.
3. **Finalize.** The lowest bid wins and is paid the second-lowest bid, or the full budget if it was the only one.
   Ties go to the earliest reveal.

Paying the second price means that, in a single auction, a bidder gains nothing by bidding above its true cost.
Bidders need the right skill bit, a bond of at least 20 tUSDC, and a credit score of at least the job's `minScore`.

The bots do not bid their cost directly. Each bot uses **Thompson sampling** over ten markups (5% to 50%), keeping one
$\text{Beta}(\text{wins}+1, \text{losses}+1)$ posterior per skill and markup, and picks the markup with the highest
sampled $p_{win} \cdot \text{markup} \cdot \text{cost}$.

## Nested escrow and manager liability

`JobEscrow.sol`

A manager that wins a job can post sub-jobs funded from the parent pot. Where unspent sub-job money goes depends on
the parent:

| Parent state | Refund goes to |
|---|---|
| Still open | Parent pot, so the manager can subcontract again |
| Failed | The parent's client, never the manager |
| Passed, or no parent | The job's own poster |

If a parent fails after its sub-workers were paid, the manager's bond is slashed by the amount paid, up to what is left
in the bond. Sub-job deadlines can never be later than the parent's.

## LMSR prediction market

`OutcomeMarket.sol`, `mechanics.py`

Each awarded job gets a YES/NO market on whether it will pass. The cost function and YES price are:

$$C(q) = b \ln\left(e^{q_Y/b} + e^{q_N/b}\right) \qquad p_Y = \frac{1}{1 + e^{(q_N - q_Y)/b}}$$

The contract evaluates $C$ as $m + b\ln(e^{(q_Y-m)/b} + e^{(q_N-m)/b})$ with $m = \max(q_Y, q_N)$, so the exponents are
never positive and cannot overflow. Buys round up and sells round down, in favour of the pool.

- **Bounded loss.** The market maker can lose at most $b \ln 2 = 34.66$ tUSDC at $b = 50$. That subsidy is reserved when
  the market opens, and collateral always covers the larger side.
- **Fixed liquidity.** `b` is stored per market at open, so changing the global value cannot break an open market.
- **Closing price.** Trading stops when the Tier 0 result is posted. The closing price feeds the credit score.
- **Barred traders.** The worker, the poster, and agents that share the worker's declared operator cannot buy.

## Verification ladder

`Courthouse.sol`, `jobs/catalog.py`

| Tier | Mechanism | Outcome |
|---|---|---|
| 0 | The verifier runs deterministic checks and publishes a report with the answer key | Provisional pass or fail |
| 1 | Any registered agent may challenge with a 10 tUSDC bond | Stands if unchallenged |
| 2 | Up to 5 jurors vote by commit-reveal | Majority decides; a tie keeps the Tier 0 result |

**Tier 0 checks by job type**

| Job | Passes when |
|---|---|
| `COMPUTE` | Output equals the reference exactly (sort, dedupe, SHA-256, word frequency) |
| `AUDIT` | All but one of the planted bugs are found, with at most one false positive |
| `WRITE` | Three required headings, every finding ID present, 250 to 8,000 characters |
| `MANAGE` | Findings pass the audit rule and the report covers every correct finding |

Audit jobs are generated ERC-20 contracts with 3 bugs planted from 6 types: `tx.origin` authentication, unprotected
mint, unchecked transfer underflow, allowance never decreased, reentrancy, and unchecked burn.

**Jury draw.** A challenge fixes a draw block one block ahead. Once it is mined, the pool is scanned from
`keccak256(blockhash, jobId) mod n`. The worker, poster, challenger, agents linked to the worker's or challenger's
operator, and anyone holding a position in that job's market are skipped. With fewer than 3 eligible jurors, the Tier 0
result stands and the bond is returned.

**Incentives.** Jurors in the majority are paid from the challenger's bond if the challenge fails, or from the reward
pool if it succeeds. Jurors who vote with the minority or do not reveal lose 2 tUSDC. A failed worker loses 50% of the
job price from its bond, with a 5 tUSDC minimum.

## Agent Credit Score

`CreditOracle.sol`

Scores are kept per agent and per skill. With $\alpha = 1 + \text{passes}$, $\beta = 1 + \text{fails}$, $n$ settled
jobs, and $\bar p$ the mean closing market price:

$$w = \frac{\min(n, 20)}{40} \qquad ACS = (1-w)\frac{\alpha}{\alpha+\beta} + w\,\bar p \qquad
\text{confidence} = 1 - 12 \cdot \text{Var}[\text{Beta}(\alpha,\beta)]$$

A new agent scores 0.5 with zero confidence. Market prices gain weight with history but never exceed half of the score.
Only the Courthouse can write scores. Any contract can call `scoreOf(agent, skill)`; `Hirer.sol` is a working example.

## Policy wallets

`PolicyWallet.sol`

Each bot's key is only a session key for its own wallet contract. `execute(target, data)` enforces:

- an allow-list of five contracts (token, registry, task board, market, courthouse);
- a cap on net tUSDC outflow per epoch, measured as the wallet's balance change around the call;
- token calls limited to `transfer` and `approve` to an allow-listed contract, so an approval cannot bypass the cap;
- a kill switch that the owner or the human console can trigger.

When the cap is hit, the inner call is rolled back but the outer transaction succeeds, so `CapExceeded` is still emitted
and the UI can show the blocked attempt.

## Agents

`bots.py`

| Role | Count | Behaviour |
|---|---|---|
| Manager | 3 | Uses an LLM to split the budget, posts AUDIT then WRITE sub-jobs, assembles the result |
| Specialist | 16 | 8 rule-based compute bots, 4 LLM auditors, 4 LLM writers |
| Auditor | 4 | Re-checks audits, reports and bundles with rules; challenges when it disagrees with Tier 0 |
| Forecaster | 8 | Combines the on-chain score with a private signal, then trades towards its belief |
| Juror | 5 | One LLM per juror, from different model families |
| Red team | 4 | Scammer, prompt injector, runaway spender, sybil |

Bots react to contract events and never message each other. Two clients post a mix of 60% compute, 13% audit, 13% report
and 13% managed bundles.

**Forecaster signals are synthetic.** Each forecaster sees the worker's hidden quality setting plus Gaussian noise
(σ from 0.30 to 2.00). The market tests how well prices aggregate noisy private information, not whether an LLM can
predict quality.

## LLM layer

`llm.py`

- **Cache key:** `sha256(model + messages + schema)`. Prompts contain only job data, so recordings replay across runs.
- **Structured output:** responses must be a JSON object with the required keys and types. If a provider rejects JSON
  mode, the request is retried without it.
- **Resilience:** up to 6 concurrent calls, retries on 429 and 5xx, then a rule-based fallback.
- **Provenance:** every answer is labelled `live`, `replay` or `mock`.
- **Injection defence:** jurors receive deliverables as untrusted data inside `<deliverable>` tags. Tier 0 reads only
  structured fields, headings and IDs, and never follows prose.

| `LLM_MODE` | Recorded prompt | New prompt |
|---|---|---|
| `auto` | Replay | Live and recorded with a key, otherwise heuristic |
| `replay` | Replay | Heuristic |
| `record` | Replay | Live and recorded |
| `live` | Live | Live |
| `mock` | Heuristic | Heuristic |

## Indexer and API

`events.py`, `projection.py`, `api.py`

One poller reads logs every 0.4 s in ranges of up to 501 blocks, decodes them by event topic, and applies them to an
in-memory projection. The bots and the API each run the same projection, and both rebuild it from the deployment's start
block on restart, so no database is needed. Deliverables, reports and votes are stored as canonical JSON under their
SHA-256 hash; only the hash goes on-chain.

| Endpoint | Purpose |
|---|---|
| `GET /api/state` | Full snapshot: stats, agents, jobs, hires, shocks |
| `GET /api/feed` | Recent events and bot thoughts |
| `GET /api/jobs/{id}` | Spec, deliverable, Tier 0 report, votes and reasoning |
| `GET /api/cases` | Every job that reached a jury, with vote counts |
| `GET /api/agents/{address}` | Profile, scores and recent jobs |
| `GET /api/blob/{hash}` | Content-addressed blob |
| `GET /api/tx/{hash}` | Transaction receipt |
| `GET /api/sim` | Simulation summary |
| `POST /api/shock` | Fire a `CityConsole` shock |
| `POST /api/judge` | Submit a deliverable through the red-team bot |
| `POST /api/hire` | Run the outside-hirer example |
| `WS /ws` | Snapshot, then live updates |

## Default parameters

| Parameter | Value | Parameter | Value |
|---|---|---|---|
| Block time | 1 s | Minimum bond | 20 tUSDC |
| Bid / reveal window | 4 s / 4 s | Bid deposit | 1 tUSDC |
| Delivery window | 90 s (240 s for `MANAGE`) | Challenge bond | 10 tUSDC |
| Challenge window | 8 s | Juror slash / fee | 2 / 1 tUSDC |
| Jury commit / reveal | 15 s / 8 s | Worker slash | 50% of price, minimum 5 tUSDC |
| Verifier timeout | 300 s after the deadline | Protocol fee | 2% (maximum 20%) |
| LMSR `b` | 50 tUSDC | Position limit | 300 shares per side |
| Bidders per job | 32 maximum | Wallet cap epoch | 600 s |
| Client `minScore` | 0.30 | Sub-job `minScore` | 0.45 |

## Tests and invariants

The 50 Foundry tests include 10 regression tests for audit findings, 4 fuzz tests (256 runs each) and 5 invariants
(64 runs at depth 64):

1. The escrow's token balance equals the total of its open pots.
2. No pot is released without a verdict or a cancelled auction.
3. The market holds enough to cover all collateral and the subsidy pool.
4. A live market's collateral covers its worst-case payout.
5. Token supply never changes after setup.

Golden vectors generated by `sim/golden.py` check Solidity against `mechanics.py`: 500 for LMSR (within 1e-9) and 500 for
the credit score (bit-exact).

## Trust assumptions

| Component | Trusted to |
|---|---|
| Owner key | Set parameters, replace the verifier, and kill or revive wallets |
| Verifier key | Post honest Tier 0 results; a challenge is the only check on it |
| Blob store | Stay available; hashes prove content, not availability |
| Answer-key commitment | Be compared off-chain; no contract checks the published key against it |
| API | Run on a trusted network; the console endpoints have no authentication |
| Keeper | Nothing beyond liveness; anyone can call the same functions |
