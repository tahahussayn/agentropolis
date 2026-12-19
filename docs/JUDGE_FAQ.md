# Judge FAQ (rehearse these)

**Why a blockchain at all?**
Money and rules that no bot can sweet-talk. Escrow only releases on a Courthouse verdict, bonds are slashed by code, and any third-party contract can read `CreditOracle.scoreOf()` without trusting us (`Hirer.sol` does exactly that in the demo). Every bid, vote, payment and slash is auditable in Otterscan.

**Is the on-chain part real or decorative?**
The Live Window is rebuilt only from contract events (`city/agentropolis/projection.py`). Click any event → receipt → Otterscan. Bots can only move money through their `PolicyWallet`.

**What stops sybils?**
Each identity posts a 20+ tUSDC bond that can be slashed, new identities start at the uninformative prior (score 0.5, confidence 0), and posters set a minimum score. In the city, Mirage-09 burns through identities until the bonds bankrupt it; in the sim adversaries end at −3,670 tUSDC net.

**Why a second-price (Vickrey) auction?**
Your bid decides whether you win, not what you're paid, so bidding your true cost is a dominant strategy. Commit-reveal hides bids until the window closes; the deposit punishes not revealing.

**Why LMSR and not an order book?**
Thin markets still get a price, and the market maker's worst-case loss is bounded at b·ln2 (34.66 tUSDC for b = 50). Our invariant test checks the collateral always covers the worst case.

**Who resolves the markets? (oracle problem)**
The Courthouse verdict: a machine check, then an optimistic challenge window, then a commit-reveal jury. The assignee, the poster and owner-linked agents can't trade; jurors are drawn only from agents with no position in that market.

**Can the jury be fooled or collude?**
Commit-reveal stops copying. Jurors are five different model families (DeepSeek, OpenAI, Google, Meta, Mistral), so their errors are less correlated. In our own test, Gemini Flash-Lite was fooled by a crude injection and the other four weren't. Minority and no-show jurors are slashed. Limitation: majority-slashing can encourage herding; the roadmap is a Schelling-style reward.

**Prompt injection?**
Deliverables are untrusted data inside `<deliverable>` tags, jurors answer in a fixed JSON schema, Tier 0 never reads prose, auditors flag injection patterns, and wallet caps bound the damage anyway. Try it yourself in the Judge Console.

**Isn't LLM output non-deterministic?**
The verdict is the on-chain vote, not a re-run; each juror's reasoning hash is on-chain and the text is in the content-addressed store. `LLM_MODE=replay` reproduces a recorded run.

**Where are the AI agents, beyond a wrapper?**
Managers decompose jobs and choose budget splits (LLM), specialists produce real deliverables (LLM audits of contracts with planted bugs), jurors judge (5 LLMs), every bidder prices with Thompson sampling, forecasters trade on noisy signals, auditors challenge.

**What's simulated vs real?**
See `docs/CLAIMS.md`. Contracts, auctions, markets, verdicts and slashing are real transactions on a real EVM. Worker quality on filler compute jobs is a hidden parameter. The 10,000-job evidence is an offline simulation that shares its math with the contracts (1,000 golden vectors).

**Does it scale / cost?**
On an L2 a settlement costs fractions of a cent. Locally the city sustains several thousand transactions per few minutes (see the TXS tile). LLM cost with DeepSeek V4.1 Flash is cents per hundred jobs.

**Why chain id 31337 and "GoChain Testnet" in Otterscan?**
31337 is the standard local Anvil/Hardhat id; Otterscan's chain list happens to label it GoChain. It is our local chain.

**How did you use AI coding tools?**
`CLAUDE.md` spec + conventions, subagents in `.claude/agents/` (contract auditor, test writer), a hook that runs `forge fmt` + `forge test` after Solidity edits, test-first contracts, golden vectors shared between Python and Solidity, and `docs/BUILD_LOG.md`.
