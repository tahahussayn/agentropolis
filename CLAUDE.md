# Agentropolis: guide for Claude Code sessions

Read this first. The full plan and rationale are in `PLAN.md`; claims vs reality are in `docs/CLAIMS.md`.

## What this is
A bot-only economy on a local EVM chain. 40 Python bots trade work through 10 Solidity contracts; a React/canvas
"Live Window" renders state derived only from contract events. Everything runs with `make up` (Docker).

## Layout
- `contracts/` Foundry. `src/` contracts, `script/CityBase.sol` (shared deploy used by tests AND Deploy.s.sol),
  `test/` unit + fuzz + invariant + golden. Libs are git submodules (forge-std, prb-math v4.1.0). `via_ir = true`.
- `shared/abis/` exported ABIs (committed; regenerate with `make abis`). `shared/deployments/<chainId>.json` written by deploy.
- `city/agentropolis/` Python runtime: `chain.py` (signer, nonce mgmt, PolicyWallet routing), `events.py` (log poller/decoder),
  `projection.py` (event → state, the single source of truth for UI + keeper), `bots.py` (roles, clients, keeper, verifier),
  `jobs/` (job catalog, ERC-20 planted-bug generator, Tier-0 checks), `llm.py` (OpenAI-compatible, live/record/replay/mock),
  `mechanics.py` (LMSR, Vickrey, ACS, Thompson: shared with the sim and golden vectors), `api.py` (FastAPI + WS).
- `sim/` offline simulation (`run_sim.py`) and golden-vector generator (`golden.py`). Outputs in `sim/out/` are committed.
- `web/` Vite + React + TS. `src/city/` canvas overworld (map.ts tiles/buildings, sprites.ts pixel maps,
  pixel.ts drawing helpers), `src/scenes/` animated scenes as pure functions of time (shared by the TOUR replays and the STORY
  presentation), `src/features.ts` feature registry (real data for each scene), `src/components/`.

## Conventions (do not break)
- Money is tUSDC with **6 decimals**; probabilities/scores are **1e18** fixed point on-chain, floats off-chain.
- Never hard-code addresses: read `shared/deployments/<chainId>.json`.
- Bots only touch money through their `PolicyWallet.execute()`; humans only through `CityConsole.fire()`.
- Contract time checks use strict `>` (e.g. reveal requires `block.timestamp > commitEnd`); off-chain waits use
  `World.wait_until(ts)` which waits for `latest.timestamp > ts`.
- If you change mechanics, change `mechanics.py` AND the contract, then `make abis` (regenerates golden vectors) and `make test`.
- Account indices on the Anvil mnemonic: 0 deployer, 1 verifier, 2 treasury, 3 keeper, 4-5 clients, 6-45 bots,
  46-58 sybil spares, 59 human console. Never reuse a key across processes (nonce collisions).
- LLM prompts must not contain run-specific data that isn't in the job (no bot names) so `llm-cache/` replays.
- `.env` is gitignored; the Anvil mnemonic is public test data. Never commit a real key.
- Deck numbers come only from `make sim` output. Never hand-edit numbers.

## Commands
`make up | down | reset | logs s=agents | demo | test | sim | abis | dev` · contracts: `cd contracts && forge test`
· python: `cd city && uv run pytest -q` · web: `cd web && npx tsc -b`.

## Workflow
Plan first for each unit, tests first for contracts (use the `test-writer` subagent), then `contract-auditor`
reviews. Commit small, when green. Log notable sessions in `docs/BUILD_LOG.md`.
