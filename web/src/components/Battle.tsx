import { useEffect, useRef, useState } from "react";
import type { G } from "../city/pixel";
import { courtLine, drawCourt, isAppeal, seatX, shortModel, type CourtJob } from "../scenes/court";
import { VW } from "../scenes/kit";
import { get, set, useStore } from "../store";
import { PixelCanvas } from "./Player";

function BondBar({ value, max = 50 }: { value: number; max?: number }) {
  const f = Math.max(0, Math.min(1, value / max));
  return (
    <div className="hpbar">
      <span>BOND</span>
      <div className="track"><div className="fill" style={{ width: `${f * 100}%`, background: f > 0.5 ? "#48c048" : f > 0.2 ? "#f8c030" : "#f04838" }} /></div>
      <em>{value.toFixed(1)}</em>
    </div>
  );
}

/** Name plates over the courtroom: the same for a live case and a replay. */
export function CourtOverlay({ j }: { j: CourtJob }) {
  const agents = useStore((s) => s.agents);
  const worker = j.worker ? agents[j.worker.toLowerCase()] : undefined;
  const challenger = j.challenger ? agents[j.challenger.toLowerCase()] : undefined;
  const appeal = isAppeal(j);
  return (
    <>
      <div className="jury-labels">
        {j.jurors.slice(0, 5).map((ju, i) => {
          const v = j.votes.find((x) => x.address.toLowerCase() === ju.address.toLowerCase());
          return (
            <div key={ju.address} style={{ left: `${(seatX(i) / VW) * 100}%` }} title={v?.reasoning?.reasons?.join(" · ") ?? ""}>
              <b>{ju.name}</b>
              <small>{shortModel(v?.reasoning?.model ?? ju.model)}</small>
            </div>
          );
        })}
      </div>
      <div className="namebox foe-box">
        <b>{appeal ? "TIER 0 CHECK" : j.challengerName}</b>
        <small>{appeal ? `machine said ${j.tier0 ? "PASS" : "FAIL"}` : challenger?.role ?? "challenger"}</small>
        {!appeal && <BondBar value={challenger?.bond ?? 0} />}
      </div>
      <div className="namebox hero-box">
        <b>{j.workerName}</b> <small>{worker?.role ?? "worker"} · job #{j.id} {j.skill}</small>
        <BondBar value={worker?.bond ?? 0} />
      </div>
    </>
  );
}

const rolesOf = (j?: CourtJob | null) => {
  const a = get().agents;
  return { worker: j?.worker && a[j.worker.toLowerCase()]?.role, challenger: j?.challenger && a[j.challenger.toLowerCase()]?.role };
};

/** The live courtroom: opens by itself when a jury is drawn. */
export function Battle() {
  const jobId = useStore((s) => s.battleJob);
  const [job, setJob] = useState<CourtJob | null>(null);
  const opened = useRef(0), settledAt = useRef<number | null>(null);

  useEffect(() => {
    if (jobId == null) return;
    opened.current = performance.now();
    settledAt.current = null;
    let alive = true;
    const tick = async () => {
      try {
        const res = await fetch(`/api/jobs/${jobId}`);
        if (!res.ok || !alive) return;
        const j: CourtJob = await res.json();
        if (j.phase === "settled") settledAt.current ??= performance.now();
        setJob(j);
      } catch { /* api restarting */ }
    };
    tick();
    const id = setInterval(() => {
      tick();
      const s = get();
      if (s.battleUntil && performance.now() > s.battleUntil) set({ battleJob: null, battleUntil: 0 });
    }, 800);
    return () => { alive = false; clearInterval(id); };
  }, [jobId]);

  if (jobId == null) return null;
  const j = job?.id === jobId ? job : null;
  const draw = (g: G, now: number) => drawCourt(g, now, j, rolesOf(j), now - opened.current, settledAt.current == null ? null : now - settledAt.current);
  return (
    <div className="battle">
      <div className="theatre-bar">
        <b>⚖ JURY TRIAL</b><span className="badge live">LIVE ON-CHAIN</span>
        <button className="btn" onClick={() => set({ selectedJob: jobId, tab: "job" })}>INSPECT JOB #{jobId}</button>
        <button className="btn ghost" aria-label="Close" onClick={() => set({ battleJob: null })}>×</button>
      </div>
      <div className="screen-fit"><div className="screen">
        <PixelCanvas draw={draw} />
        {j && <CourtOverlay j={j} />}
      </div></div>
      <div className={`dialog in-battle ${j?.phase === "settled" ? (j.passed ? "good" : "bad") : ""}`}>
        <p>{j ? courtLine(j) : "A case reaches the Courthouse…"}</p>
        <span className="arrow">▼</span>
      </div>
    </div>
  );
}

