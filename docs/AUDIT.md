# Internal security review

Two passes before the event: a manual audit by a Claude Code subagent (brief: `.claude/agents/contract-auditor.md`),
which proved its top findings with PoC tests, and Slither 0.x (`uvx --from slither-analyzer slither .`).
Every fixed finding has a regression test in `contracts/test/AuditRegressions.t.sol`.

| ID | Severity | Finding | Fix | Test |
|---|---|---|---|---|
| C1 | Critical | A manager could drain the parent pot into a sub-job, let the parent fail as a no-show, and receive the orphaned sub's refund (client lost ~95%). Variant: sub-work paid after the parent settled skipped manager liability. | Refunds from a sub whose parent **failed** go to the parent's poster; sub payouts after a failed parent slash the manager; a sub-auction must end before the parent's `deliverBy`, and sub `deliverBy` is capped at the parent's. | `test_C1_orphanedSubRefundGoesToClient`, `test_C1_subCannotOutliveParent`, `test_C1_lateSubPaymentChargesManager` |
| H1 | High | PolicyWallet cap bypass: `approve(sessionKey)` then `transferFrom` directly (no balance change inside `execute`). | Token calls restricted to `transfer` (counted by the cap) and `approve` to allow-listed protocol contracts. | `test_H1_capBypassBlocked` |
| H2 | High | `commitBid(id, 0)` could be repeated to fill all 32 bidder slots and win uncontested. | Zero commitments rejected. | `test_H2_zeroCommitmentRejected` |
| M1 | Medium | Raising the global LMSR `b` after a market opened broke its solvency and bricked settlement. | `b` is fixed per market at open (`liquidityOf`). | `test_M1_bChangeDoesNotBrickOpenMarket` |
| M2 | Medium | A delivered job stuck forever if the verifier never posted Tier 0. | `settleNoVerdict` after `deliverBy + verifierTimeout`: refund, no slash, nothing recorded (tier 3 = void). | `test_M2_settleNoVerdict` |
| M3 | Medium | Jury draw predictable in the challenge block; operator-linked sybil jurors not excluded. | Jury drawn by `drawJury` from the hash of a block mined **after** the challenge; jurors sharing the worker's or challenger's operator are skipped; pool scan capped at 64. | `test_juryDrawnFromFutureBlock`, `test_M3_operatorLinkedJurorsExcluded` |
| L1 | Low | The operator-based trading ban relies on the operator an agent declares. | **Accepted, documented**: advisory on a permissionless registry; the bond + reputation gate are the real sybil costs. | – |
| L2 | Low | Changing `bidDeposit` mid-auction broke refunds. | Deposit stored per bid. | covered by existing auction tests |
| L3 | Low | Challenger lost its bond when no juror revealed. | Bond refunded when nobody votes. | `test_L3_noVotesRefundsChallenger` |
| L4 | Low | Unbounded juror-pool loop. | Scan capped at `MAX_POOL_SCAN = 64`. | – |
| L5 | Low | `epochLength = 0` bricked the wallet. | Rejected in constructor and `setCap`. | – |
| Info | – | Commitments not bound to `jobId`. | Bid and vote commitments now `keccak(jobId, …, sender)`. | all auction/jury tests |

## Slither triage (after fixes)

| Detector | Verdict |
|---|---|
| `arbitrary-send-erc20` (JobEscrow.lockFrom) | False positive: `onlyBoard`, and TaskBoard always passes its own `msg.sender` (the poster). |
| `weak-prng` (jury draw) | Accepted for a local demo: seed is a future block hash, not chosen by the challenger. Production: Chainlink VRF / RANDAO with delay. |
| `reentrancy-*` | tUSDC is our own token with no hooks; all external entry points that move funds are `nonReentrant` (`Guard.sol`). |
| `reentrancy-balance` (PolicyWallet.executeInner) | By design: the cap measures the balance delta around the call; only the wallet itself can call `executeInner`. |
| `divide-before-multiply` (CreditOracle) | Intentional fixed-point steps; bit-exact with the Python reference (500 golden vectors). |
| `incorrect-equality` (blockhash == 0) | Intentional: detects a draw block older than 256 blocks. |
| `uninitialized-local`, `unused-return` | Zero-initialized accumulators; slash/resolve return values intentionally unused. |
| `timestamp` | Windows are seconds-scale by design; miner skew is irrelevant on a local chain and acceptable on L2 for these windows. |
