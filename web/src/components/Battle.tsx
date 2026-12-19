import { useEffect, useRef, useState } from "react";
import { paletteFor, drawPerson } from "../city/sprites";
import { get, set, useStore } from "../store";

type Vote = { name: string; pass: boolean | null; committed?: boolean; model?: string; reasoning?: { reasons?: string[]; model?: string; source?: string } | null };
type JobDetail = {
  id: number; skill: string; workerName?: string; worker?: string; challengerName?: string; challenger?: string;
  tier0?: boolean; passed?: boolean; phase: string; price?: number; slashed?: number;
  jurors: { address: string; name: string; model?: string }[]; votes: Vote[];
};

function Portrait({ role, seed, flip }: { role: string; seed: number; flip?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const g = ref.current!.getContext("2d")!;
    g.imageSmoothingEnabled = false;
    let raf = 0;
    const loop = (t: number) => {
      g.clearRect(0, 0, 24, 24);
      drawPerson(g, 12, 21 + (Math.floor(t / 400) % 2), paletteFor(role, seed), 0, flip ? 2 : 3);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [role, seed, flip]);
  return <canvas ref={ref} width={24} height={24} className="portrait" />;
}

function BondBar({ value, max = 50 }: { value: number; max?: number }) {
  const f = Math.max(0, Math.min(1, value / max));
  const col = f > 0.5 ? "#48c048" : f > 0.2 ? "#f8c030" : "#f04838";
  return (
    <div className="hpbar">
      <span>BOND</span>
      <div className="track"><div className="fill" style={{ width: `${f * 100}%`, background: col }} /></div>
      <em>{value.toFixed(1)}/{max}</em>
    </div>
  );
}

export function Battle() {
  const jobId = useStore((s) => s.battleJob);
  const until = useStore((s) => s.battleUntil);
  const agents = useStore((s) => s.agents);
  const [job, setJob] = useState<JobDetail | null>(null);

  useEffect(() => {
    if (jobId == null) return;
    let alive = true;
    const tick = async () => {
      try {
        const r = await fetch(`/api/jobs/${jobId}`);
        if (r.ok && alive) setJob(await r.json());
      } catch { /* ignore */ }
    };
    tick();
    const id = setInterval(() => {
      tick();
      const s = get();
      if (s.battleUntil && performance.now() > s.battleUntil) set({ battleJob: null, battleUntil: 0 });
    }, 900);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [jobId]);

  if (jobId == null || !job || job.id !== jobId) return null;
  const worker = job.worker ? agents[job.worker.toLowerCase()] : undefined;
  const challenger = job.challenger ? agents[job.challenger.toLowerCase()] : undefined;
  const votes = new Map(job.votes.map((v) => [v.name, v]));
  const revealed = job.votes.filter((v) => v.pass !== null && v.pass !== undefined);
  const latest = revealed[revealed.length - 1];
  let line = `${job.challengerName} challenges ${job.workerName}'s work on job #${job.id}! Tier 0 said ${job.tier0 ? "PASS" : "FAIL"}.`;
  if (job.votes.length && !revealed.length) line = `The jury is deliberating… ${job.votes.length}/${job.jurors.length} sealed votes.`;
  if (latest) line = `${latest.name} votes ${latest.pass ? "PASS" : "FAIL"}: "${latest.reasoning?.reasons?.[0] ?? "…"}"`;
  if (job.phase === "settled")
    line = job.passed
      ? `VERDICT: PASSED. ${job.workerName} keeps the pay.`
      : `VERDICT: FAILED. ${job.workerName} is slashed ${job.slashed?.toFixed(1) ?? ""} tUSDC!`;

  return (
    <div className="battle" onClick={() => set({ selectedJob: job.id, tab: "job" })}>
      <div className="arena">
        <div className="side foe">
          <div className="namebox">
            <b>{job.challengerName ?? "?"}</b> <small>{challenger?.role ?? "challenger"}</small>
            <BondBar value={challenger?.bond ?? 0} />
          </div>
          <div className="pad"><Portrait role={challenger?.role ?? "auditor"} seed={7} flip /></div>
        </div>
        <div className="jury">
          <div className="jury-title">JURY · JOB #{job.id} · {job.skill}</div>
          <div className="jurors">
            {job.jurors.map((j) => {
              const v = votes.get(j.name);
              const state = v?.pass === true ? "pass" : v?.pass === false ? "fail" : v?.committed ? "sealed" : "waiting";
              return (
                <div className={`juror ${state}`} key={j.address} title={v?.reasoning?.reasons?.join(" · ") ?? ""}>
                  <Portrait role="juror" seed={j.name.charCodeAt(j.name.length - 1)} />
                  <b>{j.name}</b>
                  <small>{(v?.reasoning?.model ?? j.model ?? "").split("/").pop()}</small>
                  <span>{state === "pass" ? "PASS" : state === "fail" ? "FAIL" : state === "sealed" ? "SEALED" : "…"}</span>
                </div>
              );
            })}
          </div>
        </div>
        <div className="side hero">
          <div className="pad"><Portrait role={worker?.role ?? "specialist"} seed={3} /></div>
          <div className="namebox">
            <b>{job.workerName ?? "?"}</b> <small>{worker?.role ?? "worker"}</small>
            <BondBar value={worker?.bond ?? 0} />
          </div>
        </div>
      </div>
      <div className={`dialog in-battle ${job.phase === "settled" ? (job.passed ? "good" : "bad") : ""}`}>
        <p>{line}</p>
        <span className="arrow">▼</span>
      </div>
      <button className="btn ghost close" onClick={(e) => { e.stopPropagation(); set({ battleJob: null }); }}>×</button>
    </div>
  );
}
