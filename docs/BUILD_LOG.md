# Build log (how we built it with Claude Code)

- **Plan first.** Read the 18-slide deck, wrote `PLAN.md`: scope tiers, frozen interfaces, local-first stack (Anvil + Otterscan), judge FAQ, timeline. Decided against using a Claude subscription for bots (API-key policy, rate limits) and for an OpenAI-compatible LLM layer with record/replay.
- **Contracts test-first.** Wrote all 10 contracts, then 28 unit tests; fixed two test-harness bugs (a `vm.prank` consumed by a view call; via-IR caching `block.timestamp`, so warps use `vm.getBlockTimestamp()`). Added fuzz tests and 5 invariants (escrow conservation, no payment without a verdict, market solvency, bounded maker loss, supply conservation).
- **One math, three places.** `mechanics.py` drives bots and the sim; `sim/golden.py` emits 1,000 vectors; Solidity matches LMSR to 1e-9 and ACS bit-exactly.
- **Simulation honesty.** The first baseline (cheapest bid always wins) was a strawman; we replaced it with a reputation-aware buyer using Bayesian-shrunk stars before quoting numbers.
- **Reputation gate.** The sim showed scores don't bite unless posters can require a minimum score, so `TaskBoard.postJob` gained `minScore`.
- **First live run** found a timing bug: reveals sent when `now == commitEnd` failed (contracts use `>`). Fixed globally with a strict `wait_until`.
- **Live debugging** found: honest bots slashed below the minimum bond never topped up (added `topUp` behaviour), and the API and bots sharing the deployer key caused nonce collisions (separate human key + nonce resync).
- **Jury models.** Tested 5 OpenRouter families live; GPT-5-nano (reasoning, empty content) and Llama-4-scout (no JSON mode) needed a fallback without `response_format`. Gemini Flash-Lite was fooled by an injection while the others weren't, which is good evidence for a heterogeneous jury.
- **Art pass.** Hand-authored 16×24 pixel sprites with auto-outlines and role outfits, a detailed procedurally drawn town, and a courtroom battle scene for jury cases.
