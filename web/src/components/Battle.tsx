import { useEffect, useRef, useState } from "react";
import { drawPerson, lookFor } from "../city/sprites";
import { get, set, useStore } from "../store";

type Vote = { name: string; address: string; pass: boolean | null; committed?: boolean; model?: string; reasoning?: { reasons?: string[]; model?: string; source?: string } | null };
type JobDetail = {
  id: number; skill: string; workerName?: string; worker?: string; challengerName?: string; challenger?: string;
  tier0?: boolean; passed?: boolean; phase: string; price?: number; slashed?: number;
  jurors: { address: string; name: string; model?: string }[]; votes: Vote[];
};

/** "google/gemini-2.5-flash-lite" -> "gemini-2.5" (fits a juror tag) */
export function shortModel(m?: string | null) {
  if (!m) return "";
  return m.split("/").pop()!.split("-").slice(0, 2).join("-");
}

// Scene is 288x168 (same aspect as the city map), drawn crisp and scaled up.
const SW = 288, SH = 168;
const JX = (i: number) => 84 + i * 30;
const INK = "#1c1c2c";

function r(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, c: string) {
  g.fillStyle = c;
  g.fillRect(Math.round(x), Math.round(y), w, h);
}

function backdrop(g: CanvasRenderingContext2D, t: number) {
  // back wall: wood panels
  r(g, 0, 0, SW, 78, "#7a4a2a");
  for (let x = 0; x < SW; x += 12) {
    r(g, x, 0, 11, 78, x % 24 ? "#8a5632" : "#94603a");
    r(g, x, 0, 1, 78, "#5a3418");
  }
  r(g, 0, 22, SW, 3, "#5a3418");
  r(g, 0, 25, SW, 1, "#b07848");
  // round window with the scales
  g.fillStyle = INK; g.beginPath(); g.arc(SW / 2, 20, 17, 0, Math.PI * 2); g.fill();
  g.fillStyle = "#a8d8f8"; g.beginPath(); g.arc(SW / 2, 20, 15, 0, Math.PI * 2); g.fill();
  g.fillStyle = "#d8f0ff"; g.beginPath(); g.arc(SW / 2 - 4, 15, 6, 0, Math.PI * 2); g.fill();
  r(g, SW / 2 - 1, 9, 2, 17, "#c89818");
  r(g, SW / 2 - 9, 12, 18, 2, "#e8b828");
  r(g, SW / 2 - 11, 17, 6, 2, "#e8b828");
  r(g, SW / 2 + 5, 17, 6, 2, "#e8b828");
  // curtains
  for (const [x, dir] of [[0, 1], [SW - 34, -1]] as const) {
    for (let i = 0; i < 34; i += 4) {
      const sway = Math.round(Math.sin(t / 900 + i) * 0.7);
      r(g, x + i + sway, 0, 4, 70 - Math.abs((dir > 0 ? i : 34 - i) - 10) * 0.3, i % 8 ? "#c83838" : "#a02828");
    }
    r(g, x, 0, 34, 5, "#e8b828");
  }
  // columns
  for (const x of [40, SW - 52]) {
    r(g, x - 1, 0, 14, 80, INK);
    r(g, x, 0, 12, 80, "#d8d8e8");
    r(g, x + 2, 0, 3, 80, "#ffffff");
    r(g, x + 9, 0, 3, 80, "#b0b0c8");
    r(g, x - 3, 0, 18, 5, "#c8c8d8");
  }
  // floor: checkered marble
  for (let y = 78, row = 0; y < SH; y += 10, row++)
    for (let x = (row % 2) * 16 - 32; x < SW; x += 32) {
      r(g, x, y, 16, 10, "#e8e0d0");
      r(g, x + 16, y, 16, 10, "#c8bca8");
    }
  r(g, 0, 78, SW, 2, "#5a3418");
  // red carpet
  r(g, SW / 2 - 22, 80, 44, SH - 80, "#b83030");
  r(g, SW / 2 - 22, 80, 3, SH - 80, "#e8b828");
  r(g, SW / 2 + 19, 80, 3, SH - 80, "#e8b828");
}

function bench(g: CanvasRenderingContext2D) {
  r(g, 66, 50, 156, 30, INK);
  r(g, 67, 51, 154, 6, "#c88850");
  r(g, 67, 57, 154, 22, "#9a6430");
  for (let x = 72; x < 220; x += 24) {
    r(g, x, 60, 18, 15, "#8a5428");
    r(g, x + 1, 61, 16, 1, "#b07040");
  }
  r(g, 67, 51, 154, 1, "#e8b070");
}

function platform(g: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number) {
  g.fillStyle = INK; g.beginPath(); g.ellipse(cx, cy, rx + 1, ry + 1, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = "#b8a890"; g.beginPath(); g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = "#d8ccb4"; g.beginPath(); g.ellipse(cx, cy - 2, rx - 4, ry - 3, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = "#e8e0cc"; g.beginPath(); g.ellipse(cx - rx / 4, cy - 3, rx / 3, ry / 3, 0, 0, Math.PI * 2); g.fill();
}

function stamp(g: CanvasRenderingContext2D, x: number, y: number, state: string, t: number) {
  const bg = state === "pass" ? "#38a048" : state === "fail" ? "#d83030" : state === "sealed" ? "#283050" : "#888898";
  r(g, x - 7, y - 7, 15, 13, INK);
  r(g, x - 6, y - 6, 13, 11, bg);
  r(g, x - 6, y - 6, 13, 2, "rgba(255,255,255,0.3)");
  const c = state === "sealed" ? "#f8d030" : "#ffffff";
  if (state === "pass") {
    for (const [a, b] of [[-3, 0], [-2, 1], [-1, 2], [0, 1], [1, 0], [2, -1], [3, -2]]) r(g, x + a, y + b - 1, 1, 2, c);
  } else if (state === "fail") {
    for (let i = -3; i <= 3; i++) { r(g, x + i, y + i - 1, 1, 1, c); r(g, x + i, y - i - 1, 1, 1, c); r(g, x + i + 1, y + i - 1, 1, 1, c); r(g, x + i + 1, y - i - 1, 1, 1, c); }
  } else if (state === "sealed") {
    r(g, x - 4, y - 3, 9, 6, c);
    r(g, x - 3, y - 2, 7, 1, "#283050");
    r(g, x - 1, y - 1, 3, 1, "#283050");
  } else {
    const d = Math.floor(t / 300) % 3;
    for (let i = 0; i < 3; i++) r(g, x - 4 + i * 3, y, 2, 2, i <= d ? "#ffffff" : "#b0b0c0");
  }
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
  const agents = useStore((s) => s.agents);
  const [job, setJob] = useState<JobDetail | null>(null);
  const jobRef = useRef<JobDetail | null>(null);
  const ref = useRef<HTMLCanvasElement>(null);
  const opened = useRef(0);
  jobRef.current = job;

  useEffect(() => {
    if (jobId == null) return;
    opened.current = performance.now();
    let alive = true;
    const tick = async () => {
      try {
        const res = await fetch(`/api/jobs/${jobId}`);
        if (res.ok && alive) setJob(await res.json());
      } catch { /* ignore */ }
    };
    tick();
    const id = setInterval(() => {
      tick();
      const s = get();
      if (s.battleUntil && performance.now() > s.battleUntil) set({ battleJob: null, battleUntil: 0 });
    }, 800);
    return () => { alive = false; clearInterval(id); };
  }, [jobId]);

  useEffect(() => {
    if (jobId == null) return;
    const c = ref.current;
    if (!c) return;
    const g = c.getContext("2d")!;
    g.imageSmoothingEnabled = false;
    let raf = 0;
    const loop = (t: number) => {
      const j = jobRef.current;
      const s = get();
      const age = t - opened.current;
      backdrop(g, t);
      // jurors seated behind the bench
      const votes = new Map((j?.votes ?? []).map((v) => [v.address.toLowerCase(), v]));
      (j?.jurors ?? []).forEach((ju, i) => {
        const v = votes.get(ju.address.toLowerCase());
        const lean = v?.pass != null ? -1 : 0;
        drawPerson(g, JX(i), 57 + lean, lookFor("juror", ju.name.charCodeAt(ju.name.length - 1) * 7), 0, 0);
      });
      bench(g);
      (j?.jurors ?? []).forEach((ju, i) => {
        const v = votes.get(ju.address.toLowerCase());
        const st = v?.pass === true ? "pass" : v?.pass === false ? "fail" : v?.committed ? "sealed" : "wait";
        stamp(g, JX(i), 67, st, t);
      });
      // platforms + combatants
      const slide = Math.min(1, age / 650);
      const ease = 1 - Math.pow(1 - slide, 3);
      const foeX = 252 + (1 - ease) * 120, heroX = 70 - (1 - ease) * 140;
      platform(g, foeX, 104, 28, 8);
      platform(g, heroX, 156, 56, 13);
      const settled = j?.phase === "settled";
      const workerLost = settled && j?.passed === false;
      const foeLost = settled && j?.passed === true;
      const flash = Math.floor(t / 110) % 2 === 0;
      const appeal = j && j.challenger && j.worker && j.challenger.toLowerCase() === j.worker.toLowerCase();
      const foe = appeal ? null : j?.challenger ? s.agents[j.challenger.toLowerCase()] : null;
      const hero = j?.worker ? s.agents[j.worker.toLowerCase()] : null;
      const bob = (k: number) => Math.floor((t + k) / 450) % 2;
      const foeTint = foeLost && flash ? "rgba(255,255,255,0.8)" : undefined;
      const heroTint = workerLost && flash ? "rgba(255,60,60,0.6)" : undefined;
      const shake = workerLost && t % 300 < 150 ? (Math.random() - 0.5) * 4 : 0;
      drawPerson(g, foeX, 104 - bob(0), lookFor(foe?.role ?? "verifier", 11), 0, 0, { scale: 2, tint: foeTint });
      drawPerson(g, heroX + shake, 158 - bob(200), lookFor(hero?.role ?? "specialist", 5), 0, 1, { scale: 3, tint: heroTint });
      if (workerLost && age % 1000 < 500) {
        g.fillStyle = "#ffffff";
        g.font = "8px 'Press Start 2P'";
        g.fillText(`-${(j?.slashed ?? 0).toFixed(1)}`, heroX + 24, 80);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [jobId]);

  if (jobId == null) return null;
  const j = job && job.id === jobId ? job : null;
  const appeal = !!(j && j.challenger && j.worker && j.challenger.toLowerCase() === j.worker.toLowerCase());
  const worker = j?.worker ? agents[j.worker.toLowerCase()] : undefined;
  const challenger = j?.challenger ? agents[j.challenger.toLowerCase()] : undefined;
  const revealed = (j?.votes ?? []).filter((v) => v.pass != null);
  const latest = revealed[revealed.length - 1];
  let line = "A case reaches the Courthouse…";
  if (j) {
    line = appeal
      ? `${j.workerName} appeals the Tier-0 FAIL on job #${j.id}! The jury will decide.`
      : `${j.challengerName} challenges ${j.workerName}'s work on job #${j.id}! Tier 0 said ${j.tier0 ? "PASS" : "FAIL"}.`;
    if (j.votes.length && !revealed.length) line = `The jury deliberates… ${j.votes.length}/${j.jurors.length} votes sealed (commit-reveal).`;
    if (latest) line = `${latest.name} (${shortModel(latest.reasoning?.model ?? latest.model)}) votes ${latest.pass ? "PASS" : "FAIL"}: "${latest.reasoning?.reasons?.[0] ?? "…"}"`;
    if (j.phase === "settled")
      line = j.passed
        ? `VERDICT: PASSED (${revealed.filter((v) => v.pass).length}-${revealed.filter((v) => !v.pass).length}). ${j.workerName} keeps the pay.`
        : `VERDICT: FAILED (${revealed.filter((v) => !v.pass).length}-${revealed.filter((v) => v.pass).length}). ${j.workerName} is slashed ${j.slashed?.toFixed(1) ?? ""} tUSDC!`;
  }

  return (
    <div className="battle" onClick={() => set({ selectedJob: jobId, tab: "job" })}>
      <canvas ref={ref} width={SW} height={SH} className="battle-canvas" />
      {j && (
        <>
          <div className="jury-labels">
            {j.jurors.map((ju, i) => {
              const v = j.votes.find((x) => x.address.toLowerCase() === ju.address.toLowerCase());
              return (
                <div key={ju.address} style={{ left: `${(JX(i) / SW) * 100}%` }} title={v?.reasoning?.reasons?.join(" · ") ?? ""}>
                  <b>{ju.name}</b>
                  <small>{shortModel(v?.reasoning?.model ?? ju.model)}</small>
                </div>
              );
            })}
          </div>
          <div className="namebox foe-box">
            <b>{appeal ? "TIER-0 VERIFIER" : j.challengerName}</b> <small>{appeal ? "machine check · said FAIL" : challenger?.role ?? "challenger"}</small>
            {appeal ? <div className="hpbar"><span>CHECK</span><em>{j.tier0 ? "PASS" : "FAIL"}</em></div> : <BondBar value={challenger?.bond ?? 0} />}
          </div>
          <div className="namebox hero-box">
            <b>{j.workerName}</b> <small>{worker?.role ?? "worker"} · job #{j.id} {j.skill}</small>
            <BondBar value={worker?.bond ?? 0} />
          </div>
          <div className={`dialog in-battle ${j.phase === "settled" ? (j.passed ? "good" : "bad") : ""}`}>
            <p>{line}</p>
            <span className="arrow">▼</span>
          </div>
        </>
      )}
      <button className="btn ghost close" onClick={(e) => { e.stopPropagation(); set({ battleJob: null }); }}>×</button>
    </div>
  );
}
