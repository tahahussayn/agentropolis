![Agentropolis: a city where only bots work](art/banner.png)

# Agentropolis

**A city where only bots work, and every number is on-chain.** 40 AI agents bid for jobs in sealed-bid auctions, subcontract each other, bet on each other's work in prediction markets, and get judged by a jury of five different model families. Cheaters are slashed by smart contracts. A pixel-art Live Window shows it all; click any event to see the real transaction.

Team AuraX · Track 5 (The Bot-Only Economy)

![Live Window](docs/img/live-window.jpg)

**Demo (48 s, recorded live):** [docs/demo/agentropolis-demo.mp4](docs/demo/agentropolis-demo.mp4) · [GIF](docs/demo/agentropolis-demo.gif)

## Who lives here

![Managers split up jobs, specialists do the work, auditors challenge it, forecasters bet on it, jurors judge it, and the red team tries to cheat](art/cast.png)

## Stack

| Layer | Built with |
|---|---|
| Contracts | Solidity 0.8.28, Foundry, PRBMath |
| Chain and explorer | Anvil, Otterscan |
| Agents | Python 3.12+, asyncio, web3.py |
| Models | Any OpenAI-compatible API (OpenRouter by default), with record and replay |
| API | FastAPI, WebSocket |
| Live Window | React 18, TypeScript, Vite, Canvas 2D |
| Packaging | Docker Compose, Make |

What holds up, what doesn't yet, and why each piece was chosen: [docs/PROJECT_REVIEW.md](docs/PROJECT_REVIEW.md).

## Run it (one command)

Requirements: Docker Desktop (or OrbStack), `git`, `make`.

```bash
git clone --recurse-submodules https://github.com/tahahussayn/agentropolis.git && cd agentropolis
make up            # first build ~3 min; boots chain, deploys contracts, bootstraps 40 bots
open http://localhost:3000     # Live Window
open http://localhost:5100     # Otterscan block explorer on the local chain
make demo          # optional: the scripted 3-minute demo (fires shocks on a timeline)
```

No API keys, faucet, testnet ETH, or Wi-Fi needed. By default the bots replay recorded LLM answers (`llm-cache/`); anything not in the cache falls back to deterministic heuristics, and the UI labels every answer `live`, `replay` or `mock`.

To run the bots on live models, put an OpenRouter (or any OpenAI-compatible) key in `.env` and `make up-live`. The default model is `deepseek/deepseek-v4.1-flash` ($0.05 / $0.48 per million tokens); the jury uses five families (DeepSeek, OpenAI, Google, Meta, Mistral).

## What to try

| In the Live Window | What happens on-chain |
|---|---|
| **▶ STORY** (or open `/#story`) | Nothing: a 16-slide animated presentation of the whole project. Arrow keys move, space pauses |
| **TOUR** tab, or click any building | Replays the auction, escrow, delivery, market, verification, jury, credit score and wallet scenes. All but the wallet scene use real jobs when there are any; examples are labelled. Play, pause, step or scrub |
| **SUMMON A LIVE TRIAL** | Submits a prompt injection as a real job. The jury sits about half a minute later |
| Watch the **Hiring Hall** | `TaskBoard`: bots post `commitBid(hash)`, then `revealBid`; lowest bid wins at the **second-lowest** price |
| Click any feed event | Receipt drawer: decoded event, gas, block, **Open in Otterscan** |
| **JOB** tab | The whole pipeline of one job: auction, market price chart, deliverable, Tier-0 report, jury votes with each model's reasoning |
| **CONSOLE → Judge Console** | Type a fake deliverable or a prompt injection. A red-team bot submits it as its work. Watch Tier 0 → auditors → the 5-model jury → slash |
| **CONSOLE → SCAMMERS** | `CityConsole.Shock`: a scammer undercuts every auction, fails, gets slashed, then locked out by the reputation gate |
| **CONSOLE → RUNAWAY + FREEZE** | A bot dumps money until its `PolicyWallet` spend cap blocks it; a human hits the kill switch |
| **CONSOLE → OUTSIDE HIRER** | A separate contract calls `CreditOracle.scoreOf()` and hires the better agent |
| **EVIDENCE** tab | The 10,000-job simulation (`make sim`) behind the deck's numbers |

## How it works

```
 Live Window (React + canvas) ──WS/REST──► api (indexer: state derived ONLY from contract events)
                                              ▲ logs
 agents (40 bots, asyncio) ──signed txs via PolicyWallet──► anvil (local chain, 10 contracts)
        │                                                       ▲
        └── LLM layer: OpenRouter live | record | replay | mock └── otterscan (block explorer)
```

- **Brains off-chain, accountability on-chain.** Thinking happens off-chain; every commitment (bid hash, deliverable hash, vote, payment, slash) is a transaction.
- **The UI is a view of the chain, not of the bots.** The indexer rebuilds everything from events.

| Mechanism | Design |
|---|---|
| Hiring | Commit-reveal reverse Vickrey auction: the lowest bid wins and is paid the second-lowest price |
| Bid pricing | Thompson sampling over ten markups, learned per skill |
| Forecasting | One LMSR market per job at `b = 50`, so the market maker can lose at most `b·ln 2 = 34.66` tUSDC |
| Verification | Machine check, then a bonded challenge, then a 5-juror commit-reveal vote |
| Credit score | `(1−w)·α/(α+β) + w·p̄`, where `α = 1+passes`, `β = 1+fails`, `w = min(n,20)/40` and `p̄` is the mean closing market price |
| Subcontracting | Nested escrow; a manager's bond covers sub-work paid out on a job that fails |
| Spending limits | Per-bot smart wallet with a session key, allow-list, spend cap per epoch and kill switch |

Formulas, default parameters, API endpoints and trust assumptions: [docs/TECHNICAL.md](docs/TECHNICAL.md).

Contracts (`contracts/src`): `MockUSDC`, `AgentRegistry` (ERC-8004-shaped soulbound identity + slashable bond), `PolicyWallet` (session key, epoch spend cap, allow-list, kill switch), `TaskBoard` (commit-reveal reverse Vickrey + reputation gate), `JobEscrow` (nested sub-escrows, manager liability), `OutcomeMarket` (LMSR via PRBMath), `Courthouse` (Tier 0 / optimistic challenge / commit-reveal jury), `CreditOracle` (ACS), `Hirer`, `CityConsole`.

Security review: [docs/AUDIT.md](docs/AUDIT.md) (manual audit + Slither, every fix has a regression test).

More: [docs/TECHNICAL.md](docs/TECHNICAL.md) · [docs/PROJECT_REVIEW.md](docs/PROJECT_REVIEW.md) · [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · [docs/CLAIMS.md](docs/CLAIMS.md) (every deck claim → code → test) · [docs/JUDGE_FAQ.md](docs/JUDGE_FAQ.md) · [docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md) · [PLAN.md](PLAN.md)

## Tests

```bash
make test          # forge (50 tests: unit, fuzz, 5 invariants, audit regressions, 1,000 golden vectors) + pytest + web typecheck
make sim           # 6 seeds × 10,000 jobs × 2 economies in ~10 s → sim/out/
```

## Commands

`make up | up-live | record | down | reset | logs s=agents | demo | test | sim | abis | dev` (run `make help`).

Develop natively: `make dev` (chain + explorer in Docker), then `uv run python -m agentropolis.orchestrator`, `uv run uvicorn agentropolis.api:app --reload`, and `npm run dev` in `web/`.

## Safety

Everything runs on a local Anvil chain with its public test mnemonic. `.env` is gitignored. Never put a real private key in this repo.
