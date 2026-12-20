from agentropolis.projection import Projection


def ev(kind, n, **args):
    return {"type": kind, "contract": "Courthouse", "address": "0x0", "block": n, "tx": f"0x{n}", "logIndex": 0, "ts": n, "args": args}


def test_cases_lists_only_jobs_that_reached_a_jury_with_vote_counts():
    p = Projection({})
    jurors = [f"0x{i}" for i in range(3)]
    p.apply(ev("Challenged", 1, jobId=7, challenger="0xc", bond=10, drawBlock=2))
    p.apply(ev("Challenged", 2, jobId=8, challenger="0xc", bond=10, drawBlock=3))
    p.apply(ev("JurorsDrawn", 3, jobId=7, jurors=jurors, commitEnd=4, revealEnd=5))
    for i, j in enumerate(jurors[:2]):
        p.apply(ev("VoteRevealed", 4 + i, jobId=7, juror=j, reasoningHash=b"\0" * 32, **{"pass": i == 0}))
    p.apply(ev("VoteCommitted", 6, jobId=7, juror=jurors[2]))
    p.apply(ev("Verdict", 7, jobId=7, passed=False, tier=2, worker="0xw", slashed=5_000_000))
    assert [(c["id"], c["yes"], c["no"], c["passed"], c["phase"]) for c in p.cases()] == [(7, 1, 1, False, "settled")]
