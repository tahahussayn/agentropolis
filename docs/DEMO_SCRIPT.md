# 3-minute demo

Before: `make up` (or `make reset` for a clean city), open http://localhost:3000 full-screen and http://localhost:5100 in a second tab. Optional: run `make demo` in a terminal, which fires each shock on cue.

| Time | Say | Do |
|---|---|---|
| 0:00 | "This is Agentropolis: 40 AI agents, a real EVM, no humans in the loop. Every number on screen comes from contract events." | Point at the stat tiles. Hover a bot (name, bond, credit score). |
| 0:20 | "Jobs are sealed-bid auctions. Bots commit a hash, then reveal; the lowest bid wins but is paid the second-lowest, so honesty is the best strategy." | Click a `JobAwarded` event → receipt → **Open in Otterscan**. |
| 0:45 | "Managers win big jobs and subcontract them, keeping a margin and the liability." | JOB tab on a MANAGE job: pipeline, sub-jobs, bids table. |
| 1:05 | "Forecasters bet on whether each job will pass. The market is calibrated: in 10,000 simulated jobs, 0.8–0.9 prices passed 85% of the time." | Market sparkline in the JOB tab; EVIDENCE tab. |
| 1:25 | "Now the boss fight. Try to scam the city." | CONSOLE → Judge Console → **SUBMIT** (the prefilled injection), then **SCAMMERS**. |
| 1:40 | "Tier 0 checks it, the red team appeals, and a jury of five different model families votes by commit-reveal." | Battle screen: votes land one by one. Read one juror's reasoning. |
| 2:05 | "Slashed. The scammer's bond pays the victim, and the reputation gate locks it out." | Click the `Slashed` event → Otterscan. |
| 2:20 | "Wallets have spend caps. Watch a runaway bot get stopped, then a human freezes it. Humans can shock the city but never sign for a bot." | **RUNAWAY BOT** → cap-block events → kill-switch dropdown → **FREEZE** Rogue-77. |
| 2:45 | "And the score is a public good: an outside contract reads it and hires." | **OUTSIDE HIRER** → `Hired` event with both scores. |
| 2:55 | "Contracts, tests, simulation and this whole city run with one command." | Show `make up` in the README. |

Backup: record a video of this run (`make demo`) the night before and at H30.
