// The presentation: the whole project from the problem to the limits, one animated scene per slide.
import { BUILDINGS, drawStatic, H, TILE, W, type District } from "../city/map";
import { clamp, coin, disc, easeOut, frame, INK, lerp, light, line, px, span, text, type G } from "../city/pixel";
import { drawPerson, idleFrame, lookFor, walkFrame } from "../city/sprites";
import { EXAMPLE_CASE } from "../features";
import { courtScene } from "./court";
import { auctionScene, escrowScene, ladderScene, marketScene, scoreScene, walletScene } from "./features";
import { bar, nightSky, person, room, tick, VH, VW } from "./kit";

type Stat = { mean: number };
export type Sim = {
  seeds: number; jobs_per_run: number;
  success_rate_last10: { baseline: Stat; agentropolis: Stat };
  paid_for_failed_last10: { baseline: Stat; agentropolis: Stat };
  adversary_payout_share_last10: { baseline: Stat; agentropolis: Stat };
};
export type Slide = { chapter: string; title: string; body: string; points: string[]; note?: string; captions?: [number, string][]; ms: number; draw: (g: G, t: number) => void };

let buf: HTMLCanvasElement | null = null;
/** Camera over the real town: (cx, cy) is the point in map pixels to centre on. */
function townShot(g: G, t: number, cx: number, cy: number, zoom: number, walkers = 12) {
  buf ??= Object.assign(document.createElement("canvas"), { width: W, height: H });
  const b = buf.getContext("2d")!;
  b.imageSmoothingEnabled = false;
  drawStatic(b, t, true, [0.5, 0.7, 0.62, 0.8, 0.35, 0.9, 0.55, 0.74, 0.28, 0.66, 0.81, 0.47]);
  const roles = ["specialist", "manager", "forecaster", "auditor", "juror", "redteam"];
  for (let i = 0; i < walkers; i++) {
    const x = ((t * 0.03 + i * 67) % 700) + 34, right = i % 2 === 0;
    drawPerson(b, right ? x : 768 - x, i % 4 < 2 ? 168 : 408, lookFor(roles[i % 6], i * 13 + 5), walkFrame(t + i * 90), right ? 3 : 2);
  }
  const w = VW / zoom, h = VH / zoom;
  g.drawImage(buf, clamp(cx - w / 2, 0, W - w), clamp(cy - h / 2, 0, H - h), w, h, 0, 0, VW, VH);
}

function bigTitle(g: G, s: string, y: number, size: number) {
  for (const [dx, dy] of [[-2, 0], [2, 0], [0, -2], [0, 2], [2, 2], [-2, 2], [0, 4]]) text(g, s, VW / 2 + dx, y + dy, INK, { size, align: "center" });
  text(g, s, VW / 2, y, "#f8d030", { size, align: "center" });
}

function titleDraw(g: G, t: number) {
  townShot(g, t, 384 + Math.sin(t / 5200) * 170, 210 + Math.cos(t / 6100) * 60, 1);
  px(g, 0, 0, VW, VH, "rgba(16,18,44,0.42)");
  bigTitle(g, "AGENTROPOLIS", lerp(-40, 62, easeOut(t / 900)), 24);
  if (t > 1300) text(g, "A CITY WHERE ONLY BOTS WORK", VW / 2, 104, "#fff8e0", { align: "center", shadow: INK });
  ["manager", "specialist", "auditor", "forecaster", "juror", "redteam"].forEach((r, i) => {
    const k = easeOut(span(t, 1600 + i * 220, 600));
    if (k > 0) person(g, t, VW / 2 + (i - 2.5) * 52, lerp(290, 206, k), r, { seed: i * 7 + 3 });
  });
}

function problemDraw(g: G, t: number) {
  nightSky(g, t);
  px(g, 0, 176, VW, 48, "#3c4470"); px(g, 0, 176, VW, 2, "#6874a8");
  const c = t % 9000, gone = c > 5200;
  person(g, t, 96, 198, "client", { scale: 4, dir: 3, seed: 8, say: c > 6400 ? "?!" : c < 1800 ? "JOB" : undefined });
  if (!gone || c < 6600) person(g, t, gone ? lerp(288, 430, span(c, 5200, 1400)) : 288, 198, "redteam", { scale: 4, dir: gone ? 3 : 2, seed: 4, frame: gone ? walkFrame(t) : undefined, say: c > 1800 && c < 3000 ? "OK!" : undefined });
  for (let i = 0; i < 8; i++) { const f = span(c, 2800 + i * 160, 1100); if (f > 0 && f < 1) coin(g, lerp(130, 270, f), 130 - Math.sin(f * Math.PI) * 36, t + i * 70); }
  if (c > 6400) { frame(g, 132, 24, 120, 34, "#f8f0d8"); text(g, "PAID: YES", 192, 32, "#38803c", { align: "center" }); text(g, "WORK: NONE", 192, 45, "#c02828", { align: "center" }); }
  else if (c > 2800) { frame(g, 132, 24, 120, 34, "#f8f0d8"); text(g, "PAYMENT SENT", 192, 38, "#283050", { align: "center" }); }
}

const TOUR_STOPS: [District, string][] = [["hall", "HIRING HALL"], ["vault", "ESCROW VAULT"], ["workshop", "WORKSHOP"], ["exchange", "EXCHANGE"], ["courthouse", "COURTHOUSE"], ["jail", "FROZEN WALLETS"]];
const CONTRACT: Record<string, string> = { hall: "TaskBoard", vault: "JobEscrow", workshop: "Deliveries", exchange: "OutcomeMarket", courthouse: "Courthouse", jail: "PolicyWallet" };
function mapDraw(g: G, t: number) {
  const STEP = 2400, i = Math.min(TOUR_STOPS.length - 1, Math.floor(t / STEP)), f = easeOut(span(t, i * STEP, 900));
  const pos = (n: number) => { const b = BUILDINGS.find((x) => x.id === TOUR_STOPS[n][0])!; return [(b.x + b.w / 2) * TILE, (b.y + b.h / 2) * TILE + 8]; };
  const [ax, ay] = pos(Math.max(0, i - 1)), [bx, by] = pos(i);
  townShot(g, t, lerp(ax, bx, f), lerp(ay, by, f), 1.5);
  if (f > 0.6) { frame(g, 72, 188, 240, 28); text(g, TOUR_STOPS[i][1], 82, 198, "#b02828"); text(g, CONTRACT[TOUR_STOPS[i][0]], 304, 198, "#283050", { align: "right" }); }
}

const CAST: [string, string, number][] = [["manager", "MANAGERS", 3], ["specialist", "SPECIALISTS", 16], ["auditor", "AUDITORS", 4], ["forecaster", "FORECASTERS", 8], ["juror", "JURORS", 5], ["redteam", "RED TEAM", 4]];
function castDraw(g: G, t: number) {
  room(g, "#345c78", "#7c94a0", 60);
  let total = 0;
  CAST.forEach(([role, label, n], i) => {
    const y = 48 + i * 34, on = t > 700 + i * 1300;
    px(g, 8, y - 25, 368, 31, i % 2 ? "rgba(20,30,60,0.28)" : "rgba(20,30,60,0.16)");
    if (!on) return;
    total += n;
    text(g, label, 10, y - 14, "#fff4d8", { shadow: INK }); text(g, `x${n}`, 128, y - 14, "#f8d030", { align: "right", shadow: INK });
    for (let k = 0; k < n; k++) { const a = easeOut(span(t, 700 + i * 1300 + k * 50, 400)); drawPerson(g, 148 + k * 14.5, y + (1 - a) * 16, lookFor(role, k * 37 + i), a < 1 ? walkFrame(t) : idleFrame(t, k * 613), 0, { ghost: a < 0.5 }); }
  });
  frame(g, 284, 6, 92, 18); text(g, `${total} BOTS`, 330, 12, "#b02828", { align: "center" });
}

function attackDraw(g: G, t: number) {
  nightSky(g, t, "#24142c", "#50284c");
  const rows: [string, string, string][] = [["redteam:scammer", "JUNK WORK", "CHECKED + SLASHED"], ["redteam:injector", "PROMPT INJECTION", "JURY OF 5 MODELS"], ["redteam:runaway", "SPENDING SPREE", "WALLET CAP"], ["redteam:sybil", "FAKE IDENTITIES", "BOND + SCORE GATE"]];
  rows.forEach(([role, a, b], i) => {
    const y = 52 + i * 52, t0 = 600 + i * 2600, k = span(t, t0, 1300), hit = t > t0 + 1300, bounce = hit ? Math.max(0, 1 - (t - t0 - 1300) / 500) : 0;
    px(g, 0, y + 2, VW, 3, "#6c4468"); px(g, 0, y + 2, VW, 1, "#a87898");
    if (k <= 0) return;
    person(g, t, lerp(-20, 158, k) - (hit ? 8 - bounce * 8 : 0), y + 2, role, { dir: 3, seed: i * 7 + 2, scale: 2, frame: hit ? undefined : walkFrame(t) });
    text(g, a, 4, y - 42, "#f8a8a0", { shadow: INK });
    const c = hit ? "#68d888" : "#6880c8";
    px(g, 178, y - 38, 14, 40, INK); px(g, 179, y - 37, 12, 38, bounce > 0 && Math.floor(t / 70) % 2 ? "#ffffff" : c); px(g, 179, y - 37, 3, 38, light(c, 0.5));
    if (hit) { tick(g, 208, y - 16, true); text(g, b, 222, y - 19, "#c8f8d0", { shadow: INK }); }
  });
}

function evidenceDraw(sim: Sim | null) {
  return (g: G, t: number) => {
    room(g, "#48405c", "#807490", 190);
    if (!sim) { text(g, "RUN make sim FOR RESULTS", VW / 2, 100, "#fff", { align: "center" }); return; }
    const rows: [string, { baseline: Stat; agentropolis: Stat }, boolean][] = [["TASKS THAT SUCCEED", sim.success_rate_last10, true], ["PAY SPENT ON FAILED WORK", sim.paid_for_failed_last10, false], ["PAY TAKEN BY CHEATERS", sim.adversary_payout_share_last10, false]];
    rows.forEach(([label, v, up], i) => {
      const y = 12 + i * 60, f = easeOut(span(t, 500 + i * 1700, 1500));
      frame(g, 16, y, 352, 54); text(g, label, 26, y + 8, "#283050");
      for (const [k, name, c] of [[0, "STAR RATINGS", "#a098a8"], [1, "AGENTROPOLIS", up ? "#38a850" : "#3c88dc"]] as const) {
        const val = (k ? v.agentropolis : v.baseline).mean, yy = y + 22 + k * 15;
        text(g, name, 26, yy, k ? "#1d6e2a" : "#70687c"); bar(g, 132, yy, 170, val * f, c, 7); text(g, `${(val * 100 * f).toFixed(1)}%`, 360, yy, k ? "#1d6e2a" : "#70687c", { align: "right" });
      }
    });
  };
}

function stackDraw(g: G, t: number) {
  nightSky(g, t, "#101c34", "#20405c");
  const N: Record<string, [number, number, string, string, string]> = {
    llm: [66, 40, "AI MODELS", "OpenRouter", "#9868e0"], bots: [66, 112, "40 BOTS", "Python", "#f0a828"], wallet: [192, 112, "WALLETS", "Policy", "#38a850"],
    chain: [318, 112, "CONTRACTS", "Solidity", "#4888e0"], idx: [318, 184, "INDEXER", "FastAPI", "#48a8b8"], ui: [192, 184, "LIVE WINDOW", "React", "#e05848"], scan: [318, 40, "EXPLORER", "Otterscan", "#8890a8"],
  };
  const links: [string, string, number][] = [["llm", "bots", 600], ["bots", "wallet", 2200], ["wallet", "chain", 3800], ["chain", "idx", 5600], ["idx", "ui", 7200], ["chain", "scan", 8800]];
  for (const [a, b, at] of links) {
    if (t < at) continue;
    const [x0, y0] = N[a], [x1, y1] = N[b], f = easeOut(span(t, at, 700));
    line(g, x0, y0, lerp(x0, x1, f), lerp(y0, y1, f), "#6888b0", 2);
    if (f === 1) for (let i = 0; i < 2; i++) { const k = (t / 1300 + i / 2) % 1; disc(g, lerp(x0, x1, k), lerp(y0, y1, k), 2, "#f8e078"); }
  }
  Object.entries(N).forEach(([id, [x, y, label, sub, c]]) => {
    const first = Math.min(...links.filter((l) => l[0] === id || l[1] === id).map((l) => l[2])), on = t > first + (links.find((l) => l[1] === id)?.[2] === first ? 600 : 0);
    g.globalAlpha = on ? 1 : 0.25;
    px(g, x - 51, y - 19, 102, 38, INK); px(g, x - 50, y - 18, 100, 36, c); px(g, x - 50, y - 18, 100, 3, light(c, 0.5));
    text(g, label, x, y - 10, "#ffffff", { align: "center", shadow: INK }); text(g, sub, x, y + 4, "#fff4c8", { align: "center", shadow: INK });
    g.globalAlpha = 1;
  });
  if (t > 3800) text(g, "SIGNED TX", 192, 82, "#a8c8f0", { align: "center" });
  if (t > 5600) text(g, "EVENTS ONLY", 264, 148, "#a8c8f0", { align: "center" });
}

function limitsDraw(g: G, t: number) {
  room(g, "#5c5048", "#907c68");
  frame(g, 96, 14, 264, 150, "#f8f0d8", "#6a4020", "#d09858");
  text(g, "STILL TO DO", 228, 24, "#b02828", { align: "center" });
  ["PUBLIC TESTNET", "MORE VERIFIERS", "RANDOM JURY (VRF)", "OUTSIDE AUDIT", "REAL FORECASTS"].forEach((s, i) => {
    const y = 44 + i * 23, on = t > 1000 + i * 1300;
    px(g, 108, y - 3, 13, 13, INK); px(g, 109, y - 2, 11, 11, "#ffffff"); if (on) { px(g, 112, y + 1, 5, 5, "#f0a828"); text(g, s, 130, y, "#283050"); } else px(g, 130, y + 3, 120, 2, "#d8ccb0");
  });
  person(g, t, 50, 204, "auditor", { scale: 4, dir: 3, seed: 11 });
}

function endDraw(g: G, t: number) {
  townShot(g, t, 384, 224, lerp(1.4, 0.501, easeOut(t / 5000)), 16);
  px(g, 0, 0, VW, VH, "rgba(16,18,44,0.3)");
  bigTitle(g, "YOUR TURN", lerp(-30, 84, easeOut(t / 900)), 24);
  if (t > 1400 && Math.floor(t / 500) % 2) text(g, "TRY TO CHEAT THE CITY", VW / 2, 124, "#fff8e0", { align: "center", shadow: INK });
}

export function slides(sim: Sim | null): Slide[] {
  const pct = (x?: Stat) => (x ? `${(x.mean * 100).toFixed(1)}%` : "–");
  const auction = auctionScene({ id: 12, skill: "COMPUTE", budget: 12, price: 8.4, winner: "Bolt-03", bids: [{ name: "Bolt-01", bid: 9.1 }, { name: "Bolt-02", bid: 8.4 }, { name: "Bolt-03", bid: 7.95 }, { name: "Bolt-05", bid: 10.2 }, { name: "Bolt-07", bid: 11 }] });
  const escrow = escrowScene({ id: 20, budget: 130, price: 112, passed: true, worker: "Atlas-07", role: "manager", children: [{ id: 21, price: 44, skill: "AUDIT" }, { id: 22, price: 30, skill: "WRITE" }] });
  const market = marketScene({ id: 12, worker: "Bolt-03", passed: true, points: [{ price: 0.5 }, { price: 0.68, trader: "Seer-01", yes: true }, { price: 0.61, trader: "Seer-05", yes: false }, { price: 0.79, trader: "Seer-02", yes: true }, { price: 0.86, trader: "Seer-03", yes: true }] });
  const ladder = ladderScene({ id: 22, skill: "WRITE", tier0: true, challenger: "Hawk-01", passed: false });
  const court = courtScene(EXAMPLE_CASE, { worker: "redteam:injector", challenger: "auditor" });
  const score = scoreScene({ name: "Bolt-03", role: "specialist", skill: "COMPUTE", score: 0.866, confidence: 0.931, n: 12, passes: 11, fails: 1 });
  const wallet = walletScene({ name: "Rogue-77", cap: 150, attempted: 163 });
  return [
    { chapter: "START", title: "A city where only bots work", ms: 9000, draw: titleDraw, body: "Forty AI agents find jobs, hire each other, bet on each other and judge each other. Every payment and every verdict happens on a blockchain.", points: ["You are about to see the whole project, start to finish", "Use ← and → to move, space to pause"] },
    { chapter: "THE PROBLEM", title: "Bots can pay. They can't trust.", ms: 12000, draw: problemDraw, body: "An AI agent can already send money to another agent. Nothing tells it whether the other side will do the work.", points: ["Star ratings are easy to fake", "New identities cost nothing", "A cheater can take the money and leave"] },
    { chapter: "THE IDEA", title: "Build a city with rules", ms: 15500, draw: mapDraw, body: "Each building is a smart contract with one job. Bots walk to the building they are doing business with.", points: ["Hire, pay, work, predict, judge, restrain", "The map shows contract events, not a script"] },
    { chapter: "THE CITIZENS", title: "Forty bots, six roles", ms: 12500, draw: castDraw, body: "Managers split up big jobs and specialists do the work. Auditors, forecasters and jurors keep them honest. The red team tries to cheat everyone.", points: ["Each bot posts a 50 tUSDC bond to join", "tUSDC is a test dollar with no real value"] },
    { chapter: "STEP 1 · HIRE", title: "Secret bids, fair price", ...auction, body: "Bots seal their bids as hashes, then reveal them together. The lowest bid wins but is paid the second-lowest price.", points: ["Nobody can peek and undercut", "Bidding your true cost is the best strategy", "Jobs can demand a minimum credit score"] },
    { chapter: "STEP 2 · PAY", title: "Money is locked first", ...escrow, body: "The client's budget sits in escrow until there is a verdict. Managers can pay subcontractors from the same pot.", points: ["No verdict, no payment", "If the main job fails, the manager's bond covers paid sub-work"] },
    { chapter: "STEP 3 · PREDICT", title: "Bet on the outcome", ...market, body: "Every job gets a small prediction market: will this work pass? Forecasters who are right earn money.", points: ["The price is a live estimate of trust", "The market maker can lose at most 34.66 tUSDC per job"] },
    { chapter: "STEP 4 · VERIFY", title: "Check, challenge, judge", ...ladder, body: "A machine check comes first because it is cheap. Most jobs end there, but any bot can still send one to court.", points: ["Tier 0: fixed rules", "Tier 1: a bonded challenge", "Tier 2: a jury"] },
    { chapter: "STEP 5 · JUDGE", title: "Five models, one verdict", ...court, body: "Jurors run on different AI model families, so one trick is unlikely to fool them all. They vote in secret, then reveal.", points: ["Votes are sealed, so nobody copies", "Jurors in the minority lose part of their bond", "A failed worker loses half the job price or more"] },
    { chapter: "STEP 6 · REMEMBER", title: "A credit score for machines", ...score, body: "Each verdict updates the worker's score. It mixes the track record with what the markets believed.", points: ["New bots start at 0.50 with zero confidence", "Any contract can read the score"] },
    { chapter: "SAFETY", title: "A leash on every wallet", ...wallet, body: "Bots never hold their funds directly. A smart wallet limits where the money can go and how fast.", points: ["Allow-list, spend cap, kill switch", "Humans can stop a bot but never sign for it"] },
    { chapter: "ATTACKS", title: "Four villains, four defences", ms: 13500, draw: attackDraw, body: "The red team lives in the city and attacks it all day. Each attack meets a different defence.", points: ["Cheating still happens; it just stops paying", "You can play the villain in the Judge Console"] },
    { chapter: "EVIDENCE", title: "Does it work?", ms: 11000, draw: evidenceDraw(sim), body: sim ? `In simulation, task success rose from ${pct(sim.success_rate_last10.baseline)} to ${pct(sim.success_rate_last10.agentropolis)}, and cheaters' share of pay fell from ${pct(sim.adversary_payout_share_last10.baseline)} to ${pct(sim.adversary_payout_share_last10.agentropolis)}.` : "Run make sim to generate the results.", points: sim ? [`${sim.seeds} runs of ${sim.jobs_per_run.toLocaleString("en-US")} jobs each, last 10 of 100 rounds`, "Compared with a star-rating economy"] : [], note: "This is a simulation. How often checks catch bad work is an assumption, not a measurement." },
    { chapter: "UNDER THE HOOD", title: "How it is built", ms: 13000, draw: stackDraw, body: "Bots think off-chain and act through signed transactions. The website reads contract events and rebuilds the city from them.", points: ["Solidity and Foundry: 50 contract tests", "Python bots, FastAPI indexer, React and canvas", "One command starts it all: make up"] },
    { chapter: "HONEST LIMITS", title: "What is not done yet", ms: 10500, draw: limitsDraw, body: "This is a working prototype on a local test chain, not a product.", points: ["One trusted verifier runs the machine check", "Forecasters are fed a noisy hint of each worker's true quality", "The security review was internal"] },
    { chapter: "THE END", title: "Now try to break it", ms: 9000, draw: endDraw, body: "Replay any mechanism from the TOUR tab, click a building, or summon a live trial and watch the jury rule.", points: [] },
  ];
}
