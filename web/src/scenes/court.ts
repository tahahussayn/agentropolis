import { clamp, coin, dark, disc, easeOut, INK, light, line, oval, px, text, type G } from "../city/pixel";
import { drawPerson, idleFrame, lookFor } from "../city/sprites";
import { VH, VW, type Scene } from "./kit";

export type Vote = { name: string; address: string; pass: boolean | null; committed?: boolean; model?: string; reasoning?: { reasons?: string[]; model?: string; source?: string } | null };
export type CourtJob = {
  id: number; skill: string; workerName?: string; worker?: string; challengerName?: string; challenger?: string;
  tier0?: boolean; passed?: boolean; phase: string; price?: number; slashed?: number; tier?: number;
  jurors: { address: string; name: string; model?: string }[]; votes: Vote[];
};

export const isAppeal = (j?: CourtJob | null) => !!(j?.challenger && j.worker && j.challenger.toLowerCase() === j.worker.toLowerCase());
export const seatX = (i: number) => 128 + i * 38;

/** "google/gemini-2.5-flash-lite" -> "gemini-2.5" (fits a juror tag) */
export function shortModel(m?: string | null) {
  if (m === "mock-heuristic") return "rules";
  return m ? m.split("/").pop()!.split("-").slice(0, 2).join("-") : "";
}

function backdrop(g: G, t: number) {
  for (let x = 0; x < VW; x += 16) {
    const c = x % 32 ? "#80492a" : "#8c5432";
    px(g, x, 0, 16, 104, c); px(g, x, 0, 1, 104, dark(c, 0.45)); px(g, x + 1, 0, 1, 104, light(c, 0.16));
    px(g, x + 4, 34, 9, 62, dark(c, 0.18)); px(g, x + 5, 35, 8, 61, light(c, 0.06));
  }
  px(g, 0, 26, VW, 4, "#5a3018"); px(g, 0, 26, VW, 1, "#d09858"); px(g, 0, 0, VW, 4, "#5a3018");
  // rose window with the scales, throwing a shaft of light
  g.globalAlpha = 0.1;
  for (let y = 0; y < 170; y++) px(g, VW / 2 - 24 - y * 0.35, 10 + y, 48 + y * 0.7, 1, "#ffe8a0");
  g.globalAlpha = 1;
  disc(g, VW / 2, 18, 25, INK); disc(g, VW / 2, 18, 23, "#e8b828"); disc(g, VW / 2, 18, 21, INK);
  for (let a = 0; a < 12; a++) { const A = (a * Math.PI) / 6; disc(g, VW / 2 + Math.cos(A) * 15, 18 + Math.sin(A) * 15, 4, ["#f87878", "#78c8f8", "#f8d860", "#88d888"][a % 4]); }
  disc(g, VW / 2, 18, 10, "#fff4c8");
  px(g, VW / 2, 11, 1, 14, "#a87010"); px(g, VW / 2 - 6, 13, 13, 1, "#a87010"); for (const s of [-6, 6]) { line(g, VW / 2 + s, 14, VW / 2 + s, 17, "#a87010"); px(g, VW / 2 + s - 2, 18, 5, 2, "#c89018"); } px(g, VW / 2 - 3, 25, 7, 1, "#a87010");
  for (const x of [66, VW - 82]) { // fluted columns
    px(g, x - 1, 0, 18, 106, INK); px(g, x, 0, 16, 106, "#dcdff0"); px(g, x, 0, 3, 106, "#ffffff"); for (const f of [5, 9]) px(g, x + f, 8, 1, 92, "#a8acc8"); px(g, x + 13, 0, 3, 106, "#9498b8");
    for (const y of [0, 98]) { px(g, x - 4, y, 24, 8, INK); px(g, x - 3, y + 1, 22, 6, "#f0f2fc"); px(g, x - 3, y + 5, 22, 1, "#a8acc8"); }
    const fl = Math.round(Math.sin(t / 120 + x) * 1); // wall torches
    px(g, x + 6, 46, 4, 10, "#5a3018"); disc(g, x + 8, 42, 5, "#f87820"); disc(g, x + 8, 41 + fl, 3, "#f8d030"); px(g, x + 8, 38 + fl, 1, 4, "#fffbe0");
  }
  for (const [x0, right] of [[0, 0], [VW - 54, 1]]) { // curtains
    for (let i = 0; i < 54; i += 6) {
      const d = right ? 54 - i : i, len = 98 - d * 0.9, sway = Math.round(Math.sin(t / 1000 + i / 9) * 1);
      px(g, x0 + i + sway, 0, 6, len, "#b42c34"); px(g, x0 + i + sway, 0, 2, len, "#dc5450"); px(g, x0 + i + sway + 4, 0, 2, len, "#7c1c2c"); px(g, x0 + i + sway, len - 3, 6, 3, "#f0c030");
    }
    px(g, x0, 0, 54, 7, "#c89018"); px(g, x0, 0, 54, 2, "#f8e078"); for (let i = 3; i < 54; i += 6) px(g, x0 + i, 7, 1, 4, "#f0c030");
  }
  for (let y = 104, r = 0; y < VH; r++) { // marble in perspective
    const h = 7 + r * 2, w = 22 + r * 5;
    for (let x = VW / 2 - w * 10, c = 0; x < VW; x += w, c++) { const f = (c + r) % 2 ? "#ece6da" : "#b8ac9c"; px(g, x, y, w, h, f); px(g, x, y, w, 1, light(f, 0.4)); px(g, x + 3, y + h / 2, w / 3, 1, dark(f, 0.07)); }
    y += h;
  }
  px(g, 0, 104, VW, 3, "#4c2814");
  for (let y = 107; y < VH; y++) { const w = 30 + (y - 107) * 0.28; px(g, VW / 2 - w, y, w * 2, 1, y % 6 === 0 ? "#a02c38" : "#b83440"); px(g, VW / 2 - w, y, 4, 1, "#f0c030"); px(g, VW / 2 + w - 4, y, 4, 1, "#f0c030"); }
}

function bench(g: G) {
  px(g, 106, 70, 196, 40, INK); px(g, 107, 71, 194, 38, "#8a5028");
  px(g, 103, 68, 202, 7, INK); px(g, 104, 69, 200, 5, "#d09858"); px(g, 104, 69, 200, 1, "#f8d098");
  for (let i = 0; i < 5; i++) { const x = seatX(i) - 16; px(g, x, 78, 32, 28, "#6a3818"); px(g, x + 1, 79, 31, 27, "#9c6034"); px(g, x + 1, 79, 31, 1, "#c88850"); }
}

function stamp(g: G, x: number, y: number, state: string, t: number) {
  const bg = state === "pass" ? "#38a850" : state === "fail" ? "#d83838" : state === "sealed" ? "#283050" : "#8c8ca0";
  px(g, x - 10, y - 8, 21, 17, INK); px(g, x - 9, y - 7, 19, 15, bg); px(g, x - 9, y - 7, 19, 2, light(bg, 0.45)); px(g, x - 9, y + 6, 19, 2, dark(bg, 0.3));
  if (state === "pass") for (let i = 0; i < 9; i++) px(g, x - 4 + i, y + (i < 3 ? i : 5 - i) - 1, 1, 3, "#fff");
  else if (state === "fail") for (let i = -4; i <= 4; i++) { px(g, x + i, y + i * 0.9, 2, 2, "#fff"); px(g, x + i, y - i * 0.9, 2, 2, "#fff"); }
  else if (state === "sealed") { px(g, x - 6, y - 4, 13, 9, "#f8f0d8"); for (let i = 0; i < 6; i++) { px(g, x - 6 + i, y - 4 + i * 0.7, 1, 1, "#a89870"); px(g, x + 6 - i, y - 4 + i * 0.7, 1, 1, "#a89870"); } px(g, x - 1, y - 1, 3, 3, "#d83838"); }
  else for (let i = 0; i < 3; i++) px(g, x - 5 + i * 4, y, 3, 3, i <= Math.floor(t / 300) % 3 ? "#ffffff" : "#b4b4c8");
}

function dais(g: G, cx: number, cy: number, rx: number, ry: number) {
  oval(g, cx, cy + 4, rx + 1, ry + 1, INK); oval(g, cx, cy + 3, rx, ry, "#988870"); oval(g, cx, cy, rx + 1, ry + 1, INK); oval(g, cx, cy, rx, ry, "#c8b898"); oval(g, cx, cy - 1, rx - 4, ry - 2, "#e8dcc4");
}

/** `age` = ms since the case opened; `since` = ms since the verdict (or null while undecided). */
export function drawCourt(g: G, t: number, j: CourtJob | null, roles: { worker?: string; challenger?: string }, age: number, since: number | null) {
  backdrop(g, t);
  const votes = new Map((j?.votes ?? []).map((v) => [v.address.toLowerCase(), v]));
  const jurors = (j?.jurors ?? []).slice(0, 5);
  jurors.forEach((ju, i) => {
    const v = votes.get(ju.address.toLowerCase());
    drawPerson(g, seatX(i), 92 + (v?.pass != null ? -3 : 0), { ...lookFor("juror", ju.name.charCodeAt(ju.name.length - 1) * 7), tool: undefined }, idleFrame(t, i * 811), 0, { scale: 2, flat: true });
  });
  bench(g);
  jurors.forEach((ju, i) => {
    const v = votes.get(ju.address.toLowerCase());
    stamp(g, seatX(i), 87, v?.pass === true ? "pass" : v?.pass === false ? "fail" : v?.committed ? "sealed" : "wait", t);
  });
  const e = easeOut(age / 650), foeX = 336 + (1 - e) * 130, heroX = 84 - (1 - e) * 200;
  dais(g, foeX, 150, 36, 9);
  dais(g, heroX, 206, 62, 13);
  const done = j?.phase === "settled" && since != null;
  const lost = done && j?.passed === false, won = done && j?.passed === true;
  const flash = done && since < 1800 && Math.floor(t / 110) % 2 === 0;
  const appeal = isAppeal(j);
  if (appeal) { // the Tier 0 machine stands in for a challenger
    px(g, foeX - 17, 104, 34, 44, INK); px(g, foeX - 16, 105, 32, 42, "#8c90a8"); px(g, foeX - 16, 105, 32, 3, "#d0d4e4"); px(g, foeX - 12, 111, 24, 15, INK); px(g, foeX - 11, 112, 22, 13, "#102818");
    text(g, j?.tier0 ? "OK" : "NO", foeX, 115, j?.tier0 ? "#58e080" : "#f86858", { align: "center" });
    for (let i = 0; i < 3; i++) px(g, foeX - 11 + i * 8, 131, 5, 4, ["#f86858", "#f8d030", "#58e080"][(i + Math.floor(t / 400)) % 3]);
    px(g, foeX - 12, 139, 24, 4, "#585c74"); px(g, foeX, 96, 1, 8, INK); disc(g, foeX, 95, 2, Math.floor(t / 500) % 2 ? "#f86858" : "#883028");
  } else drawPerson(g, foeX, 152, lookFor(roles.challenger ?? "auditor", 11), idleFrame(t, 400), 0, { scale: 2, tint: won && flash ? "rgba(255,255,255,0.8)" : undefined });
  const shake = lost && since < 1800 ? Math.round(Math.sin(t / 22) * 2) : 0;
  drawPerson(g, heroX + shake, 208, lookFor(roles.worker ?? "specialist", 5), idleFrame(t, 1900), 1, { scale: 4, tint: lost && flash ? "rgba(255,60,60,0.6)" : undefined });
  if (done) {
    const f = clamp(since / 220), gy = 46 + f * 16; // gavel
    px(g, 308, gy - 6, 20, 11, INK); px(g, 309, gy - 5, 18, 9, "#a86030"); px(g, 309, gy - 5, 18, 2, "#d89458"); px(g, 313, gy - 5, 2, 9, "#f0c030"); line(g, 316, gy + 5, 310 + (1 - f) * 12, gy + 20, "#6a3818", 3);
    if (since > 220 && since < 520) for (let i = 0; i < 8; i++) line(g, 318 + Math.cos(i) * 14, 66 + Math.sin(i) * 8, 318 + Math.cos(i) * 22, 66 + Math.sin(i) * 13, "#fff4b0");
    if (lost) {
      for (let i = 0; i < 7; i++) { const k = clamp(since / 1500); if (k < 1) coin(g, heroX + 20 + i * 9 * k + k * 30, 130 - Math.sin(k * Math.PI) * (30 + i * 5) + k * 60, t + i * 70); }
      if (j?.slashed) text(g, `-${j.slashed.toFixed(1)}`, heroX + 40, 132 - clamp(since / 1200) * 14, "#ffd0c8", { shadow: "#801818" });
    } else if (won && since < 5000) for (let i = 0; i < 26; i++) px(g, (i * 53) % VW, ((since / (9 + (i % 5)) + i * 37) % VH), 3, 2, ["#f8d030", "#f87878", "#78c8f8", "#88d888"][i % 4]);
  }
}

// ---------------------------------------------------------------- replay

const SEAL = 2400, REVEAL = 6200, EACH = 2600;
export const replayLength = (j: CourtJob) => REVEAL + Math.max(1, j.votes.length) * EACH + 6000;

/** The same case as it stood `t` ms into the replay: votes appear sealed, then open one by one. */
export function caseAt(j: CourtJob, t: number): { job: CourtJob; since: number | null } {
  const cast = j.votes.filter((v) => v.pass != null);
  const end = REVEAL + cast.length * EACH + 800;
  const votes = j.votes.flatMap((v) => {
    const i = cast.indexOf(v);
    if (t < SEAL + j.votes.indexOf(v) * 500) return [];
    return [i >= 0 && t >= REVEAL + i * EACH ? v : { ...v, pass: null, committed: true, reasoning: null }];
  });
  const since = t >= end ? t - end : null;
  return { job: { ...j, votes, phase: since == null ? "jury" : "settled" }, since };
}

export function courtLine(j: CourtJob): string {
  const cast = j.votes.filter((v) => v.pass != null);
  const yes = cast.filter((v) => v.pass).length, no = cast.length - yes;
  if (j.phase === "settled")
    return j.passed ? `VERDICT: PASSED (${yes}-${no}). ${j.workerName} keeps the pay.` : `VERDICT: FAILED (${no}-${yes}). ${j.workerName} is slashed ${j.slashed?.toFixed(1) ?? ""} tUSDC!`;
  const v = cast[cast.length - 1];
  if (v) return `${v.name} (${shortModel(v.reasoning?.model ?? v.model)}) votes ${v.pass ? "PASS" : "FAIL"}: "${v.reasoning?.reasons?.[0] ?? "no reason stored"}"`;
  if (j.votes.length) return `The jury deliberates… ${j.votes.length}/${j.jurors.length} votes sealed. Nobody can copy anyone.`;
  return isAppeal(j)
    ? `${j.workerName} appeals the Tier 0 FAIL on job #${j.id}! The jury will decide.`
    : `${j.challengerName} challenges ${j.workerName}'s work on job #${j.id}! Tier 0 said ${j.tier0 ? "PASS" : "FAIL"}.`;
}

export function courtScene(j: CourtJob, roles: { worker?: string; challenger?: string }): Scene {
  const ms = replayLength(j);
  const stops = [0, SEAL, ...j.votes.map((_, i) => SEAL + i * 500), ...j.votes.map((_, i) => REVEAL + i * EACH), REVEAL + j.votes.filter((v) => v.pass != null).length * EACH + 800];
  return {
    ms,
    draw: (g, t) => { const s = caseAt(j, t); drawCourt(g, t, s.job, roles, t, s.since); },
    captions: [...new Set(stops)].sort((a, b) => a - b).map((at) => [at, courtLine(caseAt(j, at).job)]),
  };
}
