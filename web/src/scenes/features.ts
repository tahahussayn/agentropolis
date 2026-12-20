// One animated scene per mechanism. Each takes plain data, so the same scene can replay a real job
// (TOUR tab) or illustrate an example (STORY).
import { clamp, coin, disc, easeOut, envelope, frame, hash, INK, lerp, light, line, oval, px, span, text, type G } from "../city/pixel";
import { drawBubble, walkFrame } from "../city/sprites";
import { bar, ice, parcel, person, room, tick, VH, VW, type Scene } from "./kit";

const money = (x?: number | null) => (x ?? 0).toFixed(2);

// ---------------------------------------------------------------- 1. auction

export type AuctionData = { id: number; skill: string; budget: number; bids: { name: string; bid: number | null }[]; winner?: string; price?: number; role?: string };

export function auctionScene(d: AuctionData): Scene {
  const ranked = [...d.bids].sort((a, b) => (a.bid ?? 1e9) - (b.bid ?? 1e9));
  const shown = ranked.slice(0, 6).sort((a, b) => hash(a.name.length, a.name.charCodeAt(a.name.length - 1)) - hash(b.name.length, b.name.charCodeAt(b.name.length - 1)));
  const n = Math.max(1, shown.length), gap = Math.min(60, 340 / n), X = (i: number) => VW / 2 + (i - (n - 1) / 2) * gap;
  const second = ranked.find((b) => b.bid != null && b.name !== d.winner);
  const AWARD = 8200;
  return {
    ms: 13000,
    captions: [
      [0, `Job #${d.id} is posted: ${d.skill}, budget ${money(d.budget)} tUSDC, already locked in escrow.`],
      [2000, `${d.bids.length} bot${d.bids.length === 1 ? "" : "s"} seal a bid. Only a hash goes on-chain, so nobody can undercut what they cannot see.`],
      [5200, "Bidding closes. Each bot reveals its bid, and the contract checks it against the hash."],
      [AWARD, d.winner ? `${d.winner} bid lowest and wins.` : "No valid bids, so the job is cancelled and the client refunded."],
      [AWARD + 2200, !d.winner ? "The budget goes back to the client." : second ? `It is paid the second-lowest bid: ${money(d.price)} tUSDC. That makes honest bidding the best strategy.` : `It was the only bidder, so it is paid the budget: ${money(d.price)} tUSDC.`],
    ],
    draw(g, t) {
      room(g, "#9c6038", "#c08850");
      for (const x of [26, 320]) { px(g, x, 20, 38, 46, INK); px(g, x + 2, 22, 34, 42, "#88c8f4"); px(g, x + 2, 22, 34, 14, "#c8ecff"); px(g, x + 18, 22, 2, 42, "#f8f0d8"); px(g, x + 2, 42, 34, 2, "#f8f0d8"); px(g, x - 2, 66, 42, 3, "#f8f0d8"); }
      const drop = Math.round((1 - easeOut(t / 700)) * -70);
      for (const x of [118, 262]) px(g, x, 0, 2, 12 + Math.max(0, drop + 4), "#e8b828");
      frame(g, 92, 10 + drop, 200, 50, "#f8f0d8", "#6a4020", "#d09858");
      text(g, `JOB #${d.id}`, 192, 18 + drop, "#b02828", { align: "center" });
      text(g, d.skill, 192, 31 + drop, "#283050", { align: "center" });
      text(g, `BUDGET ${money(d.budget)}`, 192, 44 + drop, "#4a5888", { align: "center" });
      shown.forEach((b, i) => {
        const x = X(i), won = t > AWARD && b.name === d.winner, isSecond = t > AWARD + 2200 && second?.name === b.name;
        const up = easeOut(span(t, 2000 + i * 350, 900)), open = t > 5200 + i * 380;
        if (won) { for (let k = 0; k < 10; k++) { const A = t / 700 + (k * Math.PI) / 5; line(g, x + Math.cos(A) * 18, 176 + Math.sin(A) * 18, x + Math.cos(A) * 30, 176 + Math.sin(A) * 30, "#f8e078", 2); } }
        person(g, t, x, 204 - (won ? Math.abs(Math.sin(t / 160)) * 6 : 0), d.role ?? "specialist", { seed: b.name.charCodeAt(b.name.length - 1) * 3 });
        if (t > 2000 + i * 350) {
          const y = lerp(170, 112, up);
          if (!open) envelope(g, x, y);
          else {
            const c = won ? "#38a850" : isSecond ? "#f0b828" : "#f8f0d8";
            frame(g, x - 25, y - 10, 50, 20, c, won || isSecond ? "#583808" : "#283050", light(c, 0.4));
            text(g, b.bid == null ? "NONE" : money(b.bid), x, y - 3, won ? "#fff" : INK, { align: "center" });
          }
        }
        text(g, b.name, x, 207 + (i % 2 && gap < 66 ? 8 : 0), "#fff4d8", { align: "center", shadow: "#3c2008" });
      });
      if (d.bids.length > shown.length) text(g, `+${d.bids.length - shown.length} MORE`, 378, 92, "#fff4d8", { align: "right", shadow: "#3c2008" });
      if (t > AWARD + 2200 && d.winner) {
        const wi = shown.findIndex((b) => b.name === d.winner), k = easeOut(span(t, AWARD + 2200, 900));
        frame(g, 112, lerp(-30, 68, k), 160, 20, "#38a850", "#143c20", "#88e098");
        text(g, `PAID ${money(d.price)}`, 192, lerp(-24, 74, k), "#ffffff", { align: "center", shadow: "#145028" });
        if (wi >= 0) for (let i = 0; i < 5; i++) { const f = (t / 1100 + i / 5) % 1; coin(g, lerp(192, X(wi), f), lerp(92, 160, f), t + i * 90); }
      }
    },
  };
}

// ---------------------------------------------------------------- 2. escrow

export type EscrowData = { id: number; budget: number; price: number; paid?: number; passed?: boolean; worker?: string; role?: string; children: { id: number; price: number; skill: string }[] };

function stream(g: G, t: number, from: number, len: number, a: [number, number], b: [number, number], n = 7) {
  for (let i = 0; i < n; i++) {
    const f = span(t, from + i * (len / n) * 0.7, len * 0.45);
    if (f > 0 && f < 1) coin(g, lerp(a[0], b[0], f), lerp(a[1], b[1], f) - Math.sin(f * Math.PI) * 34, t + i * 60);
  }
}

export function escrowScene(d: EscrowData): Scene {
  const subs = d.children.slice(0, 3), END = subs.length ? 9800 : 6400, extra = d.budget - d.price;
  return {
    ms: END + 5000,
    captions: [
      [0, `The client locks ${money(d.budget)} tUSDC in the Escrow Vault before anyone starts work.`],
      [3200, extra > 0.005 ? `The auction cleared at ${money(d.price)}, so the extra ${money(extra)} goes straight back.` : `The auction price is ${money(d.price)} tUSDC.`],
      ...(subs.length ? [[6000, `A manager won this job. It funds ${subs.length} sub-job${subs.length > 1 ? "s" : ""} from the same pot, and its own bond covers the risk.`] as [number, string]] : []),
      [END, d.passed ? `Verdict: passed. The vault pays ${d.worker ?? "the worker"}, and 2% goes to the city treasury by default.` : d.passed === false ? "Verdict: failed. The money returns to the client." : "The money stays locked until there is a verdict. No other path out exists."],
    ],
    draw(g, t) {
      room(g, "#5c6484", "#8a8ca4");
      const locked = t < 2600 ? d.budget * span(t, 400, 2200) : t < 4600 ? lerp(d.budget, d.price, span(t, 3200, 1400)) : t > END + 600 && d.passed !== undefined ? d.price * (1 - span(t, END + 600, 1800)) : d.price;
      // gold behind glass
      for (const x of [112, 246]) { px(g, x, 40, 30, 52, INK); px(g, x + 1, 41, 28, 50, "#283058"); for (let i = 0; i < Math.ceil((locked / Math.max(1, d.budget)) * 9); i++) { px(g, x + 4, 85 - i * 5, 22, 5, "#a87010"); px(g, x + 4, 85 - i * 5, 22, 4, "#f0c030"); px(g, x + 4, 85 - i * 5, 22, 1, "#fff4a8"); } }
      const wheel = t < 2800 ? t / 260 : t > END + 300 && d.passed !== undefined ? -t / 260 : 0;
      disc(g, 192, 92, 47, INK); disc(g, 192, 92, 45, "#7c809c"); disc(g, 191, 91, 41, "#c8ccdc"); disc(g, 192, 92, 34, INK); disc(g, 192, 92, 32, "#b07c10"); disc(g, 191, 91, 28, "#f0c030"); disc(g, 190, 89, 20, "#f8d860");
      for (let a = 0; a < 12; a++) { const A = (a * Math.PI) / 6; disc(g, 192 + Math.cos(A) * 37, 92 + Math.sin(A) * 37, 2, "#585c78"); }
      for (let a = 0; a < 3; a++) { const A = wheel + (a * Math.PI) / 3; line(g, 192 - Math.cos(A) * 18, 92 - Math.sin(A) * 18, 192 + Math.cos(A) * 18, 92 + Math.sin(A) * 18, "#7c4c08", 3); }
      disc(g, 192, 92, 6, "#7c4c08"); disc(g, 191, 91, 4, "#fff4a8");
      frame(g, 124, 8, 136, 24); text(g, `LOCKED ${money(locked)}`, 192, 16, "#283050", { align: "center" });
      person(g, t, 50, 200, "client", { scale: 3, dir: 3, seed: 8 }); text(g, "CLIENT", 50, 206, "#fff", { align: "center", shadow: INK });
      person(g, t, 334, 200, d.role ?? "specialist", { scale: 3, dir: 2, seed: 4 }); text(g, (d.worker ?? "WORKER").toUpperCase(), 334, 206, "#fff", { align: "center", shadow: INK });
      stream(g, t, 300, 2400, [66, 150], [192, 96], 9);
      if (extra > 0.005) stream(g, t, 3200, 1600, [192, 96], [66, 150], 4);
      subs.forEach((s, i) => {
        const k = easeOut(span(t, 6000 + i * 800, 700)), x = 192 + (i - (subs.length - 1) / 2) * 62;
        if (k <= 0) return;
        frame(g, x - 29, lerp(230, 160, k), 58, 42); text(g, `#${s.id}`, x, lerp(236, 166, k), "#b02828", { align: "center" }); text(g, money(s.price), x, lerp(248, 178, k), "#283050", { align: "center" }); text(g, s.skill.slice(0, 6), x, lerp(260, 190, k), "#4a5888", { align: "center" });
        stream(g, t, 6300 + i * 800, 1100, [192, 100], [x, 166], 4);
      });
      if (t > END && d.passed !== undefined) {
        stream(g, t, END + 600, 2400, [192, 96], d.passed ? [318, 150] : [66, 150], 10);
        if (t > END + 500) tick(g, 192, 144, d.passed);
      }
    },
  };
}

// ---------------------------------------------------------------- 3. delivery

export type WorkData = { id: number; skill: string; worker?: string; role?: string; hash?: string; source?: string; model?: string };

export function workScene(d: WorkData): Scene {
  const code = ["contract Token {", "  mapping balances;", "  function mint()", "  function burn()", "  function transfer", "    unchecked { }", "  withdraw() {", "    call{value: x}", "  }", "}"];
  return {
    ms: 11500,
    captions: [
      [0, `${d.worker ?? "The worker"} gets to work on ${d.skill} job #${d.id}${d.model && d.model !== "rules" && d.model !== "mock-heuristic" ? `, using ${d.model}` : ""}.`],
      [4200, "The result is fingerprinted with SHA-256. Change one letter and the fingerprint no longer matches."],
      [7400, "Only the fingerprint goes on-chain. The work itself stays off-chain, where anyone can check it."],
      ...(d.source === "mock" ? [[9600, "This one was answered by rules, not a model. The app labels every answer live, replay or mock."] as [number, string]] : []),
    ],
    draw(g, t) {
      room(g, "#8c4c3c", "#9a7258");
      for (let i = 0; i < 7; i++) { px(g, 14 + i * 13, 22 + (i % 3) * 4, 4, 22, "#c8ccdc"); px(g, 12 + i * 13, 18 + (i % 3) * 4, 8, 7, "#8c90a8"); } px(g, 8, 14, 100, 4, "#5a3018");
      frame(g, 132, 18, 130, 92, "#101c2c", "#282c40", "#787c98");
      const typed = Math.floor(t / 45) % 260; let left = t > 4200 ? 999 : typed;
      code.forEach((l, i) => { if (left > 0) { px(g, 140, 26 + i * 8, Math.min(left, l.trim().length) * 5, 4, ["#68d0f8", "#f8d060", "#88e098", "#f898b8"][i % 4]); px(g, 136, 26 + i * 8, 2, 4, "#3c5070"); } left -= l.length; });
      if (t > 4200) for (const r of [2, 5, 7]) if (Math.floor(t / 250) % 2 || t > 5400) { px(g, 138, 24 + r * 8, 118, 1, "#f86858"); px(g, 138, 31 + r * 8, 118, 1, "#f86858"); }
      px(g, 186, 111, 22, 10, "#484c64"); px(g, 170, 120, 54, 4, "#787c98");
      person(g, t, 196, 190, d.role ?? "specialist", { scale: 3, dir: 1, seed: 4, frame: Math.floor(t / 180) % 2 && t < 4200 ? 1 : 0 });
      px(g, 92, 150, 200, 8, INK); px(g, 93, 151, 198, 5, "#c88c50"); px(g, 93, 151, 198, 1, "#f0c088"); px(g, 100, 158, 8, 40, "#6a4020"); px(g, 276, 158, 8, 40, "#6a4020");
      const k = span(t, 4200, 700), m = easeOut(span(t, 7400, 1500));
      if (k > 0) parcel(g, lerp(250, 330, m), lerp(150 - (1 - k) * 30, 182, m) - Math.sin(m * Math.PI) * 30, 1);
      if (t > 4600) { const h = (d.hash ?? "0x9f3ac41be07d").slice(0, 14), n = Math.floor(span(t, 4600, 1800) * h.length); frame(g, 14, 64, 110, 34); text(g, "SHA-256", 20, 71, "#4a5888"); text(g, h.slice(0, Math.min(n, 12)), 20, 83, "#b02828"); }
      for (let i = 0; i < 4; i++) { const x = 292 + i * 34 - (t / 60) % 34; px(g, x, 184, 28, 26, INK); px(g, x + 1, 185, 26, 24, "#4878c8"); px(g, x + 1, 185, 26, 4, "#88b8f8"); px(g, x + 6, 194, 16, 3, "#c8e0ff"); px(g, x + 6, 200, 10, 3, "#c8e0ff"); px(g, x + 28, 195, 6, 4, "#a8acc0"); }
      text(g, "CHAIN", 338, 213, "#fff", { align: "center", shadow: INK });
    },
  };
}

// ---------------------------------------------------------------- 4. prediction market

export type MarketData = { id: number; worker?: string; points: { price: number; trader?: string; yes?: boolean; shares?: number }[]; passed?: boolean };

export function marketScene(d: MarketData): Scene {
  const pts = d.points.length ? d.points : [{ price: 0.5 }], step = clamp(7000 / pts.length, 500, 1600), END = 2000 + pts.length * step;
  const X = (i: number) => 76 + (i / Math.max(1, pts.length - 1)) * 268, Y = (p: number) => 128 - p * 92, last = pts[pts.length - 1].price;
  const trades: [number, string][] = pts.flatMap((p, i) => (p.trader ? [[2000 + i * step, `${p.trader} buys ${p.shares ? Math.abs(p.shares).toFixed(1) + " " : ""}${p.yes ? "YES" : "NO"}. The market now says ${(p.price * 100).toFixed(0)}% likely to pass.`] as [number, string]] : []));
  return {
    ms: END + 5000,
    captions: [
      [0, `A market opens on job #${d.id}: will ${d.worker ?? "the worker"} pass? It starts at 50%.`],
      ...trades,
      [END, `Trading stops when the machine check lands. The closing price, ${(last * 100).toFixed(0)}%, feeds the worker's credit score.`],
      ...(d.passed === undefined ? [] : [[END + 2600, d.passed ? "It passed. Each YES share pays 1 tUSDC, and NO shares pay nothing." : "It failed. Each NO share pays 1 tUSDC, and YES shares pay nothing."] as [number, string]]),
    ],
    draw(g, t) {
      room(g, "#4c3c78", "#6c5c90", 150);
      frame(g, 32, 14, 324, 126, "#101828", "#d09820", "#f8e078");
      text(g, "P(PASS)", 40, 22, "#8890c0");
      for (const p of [0, 0.5, 1]) { text(g, p.toFixed(1), 68, Y(p) - 3, "#8890c0", { align: "right" }); for (let x = 76; x < 346; x += 6) px(g, x, Y(p), 3, 1, p === 0.5 ? "#586088" : "#303858"); }
      const pos = clamp((t - 2000) / step, 0, pts.length - 1), n = Math.floor(pos);
      for (let i = 0; i <= n && i < pts.length; i++) {
        const f = i < n ? 1 : pos - n, next = pts[Math.min(i + 1, pts.length - 1)];
        const x1 = lerp(X(i), X(Math.min(i + 1, pts.length - 1)), f), y1 = lerp(Y(pts[i].price), Y(next.price), f);
        const c = next.price >= pts[i].price ? "#58e080" : "#f86858";
        if (i < pts.length - 1) line(g, X(i), Y(pts[i].price), x1, y1, c, 2);
        disc(g, X(i), Y(pts[i].price), 2, "#ffffff");
      }
      const cur = n < pts.length - 1 ? lerp(pts[n].price, pts[n + 1].price, pos - n) : last;
      text(g, `${(cur * 100).toFixed(0)}%`, 342, 20, cur >= 0.5 ? "#58e080" : "#f86858", { size: 16, align: "right" });
      const names = [...new Set(pts.map((p) => p.trader).filter(Boolean) as string[])].slice(0, 5);
      const crowd = names.length ? names : ["", "", ""];
      crowd.forEach((nm, i) => {
        const x = VW / 2 + (i - (crowd.length - 1) / 2) * 72, at = pts.findIndex((p, k) => p.trader === nm && Math.abs(t - 2000 - k * step) < step * 0.6), hot = nm && at >= 0;
        person(g, t, x, 204 - (hot ? 4 : 0), nm.startsWith("Rogue") ? "redteam:runaway" : "forecaster", { seed: i * 5 + 2 });
        if (hot) drawBubble(g, x, 182, pts[at].yes ? "YES" : "NO", pts[at].yes ? "#186028" : "#a01818");
        text(g, nm, x, 208, "#f0e8ff", { align: "center", shadow: INK });
      });
      if (t > END) { const c = "#f0c030"; frame(g, 120, 66, 144, 24, c, "#583808", "#fff4a8"); text(g, t > END + 2600 && d.passed !== undefined ? (d.passed ? "RESOLVED YES" : "RESOLVED NO") : "MARKET CLOSED", 192, 74, "#402808", { align: "center" }); }
    },
  };
}

// ---------------------------------------------------------------- 5. verification ladder

export type LadderData = { id: number; skill: string; tier0?: boolean; reason?: string; challenger?: string; tier?: number; passed?: boolean };

export function ladderScene(d: LadderData): Scene {
  const ok = d.tier0 !== false;
  return {
    ms: 14500,
    captions: [
      [0, `Job #${d.id} arrives for checking. Tier 0 is a machine: fixed rules, no opinions, and it never follows text inside the work.`],
      [3600, `Tier 0 says ${ok ? "PASS" : "FAIL"}${d.reason ? `: ${d.reason}` : ""}.`],
      [6400, "Tier 1 opens a short window. Any bot can challenge the result by putting up a 10 tUSDC bond."],
      [9800, d.challenger ? `${d.challenger} challenges! The case goes to Tier 2, a jury of up to five AI models.` : `Nobody objects, so the result stands. ${d.passed === false ? "The worker is slashed and the client refunded." : "The worker gets paid."}`],
    ],
    draw(g, t) {
      room(g, "#3c5c6c", "#6c8890");
      for (let i = 0; i < 3; i++) { // the three tiers as rising steps
        const x = 16 + i * 120, y = 178 - i * 20, on = t > [0, 6400, 9800][i] && (i < 2 || d.challenger);
        px(g, x - 1, y - 1, 114, VH - y + 1, INK); px(g, x, y, 112, VH - y, on ? "#d8dce8" : "#8c98a4"); px(g, x, y, 112, 4, on ? "#ffffff" : "#b0bcc4");
        text(g, `TIER ${i}`, x + 56, y + 12, on ? "#b02828" : "#586470", { align: "center" }); text(g, ["MACHINE", "CHALLENGE", "JURY"][i], x + 56, y + 24, on ? "#283050" : "#586470", { align: "center" });
      }
      // scanner
      const inX = lerp(-16, 72, easeOut(t / 1400));
      px(g, 40, 108, 64, 16, INK); px(g, 41, 109, 62, 14, "#8c90a8"); px(g, 41, 109, 62, 3, "#d0d4e4"); px(g, 44, 124, 6, 54, "#585c78"); px(g, 94, 124, 6, 54, "#585c78");
      if (t < 6400 || !d.challenger) parcel(g, inX, 177);
      if (t > 1400 && t < 3600) { const y = 126 + ((t - 1400) % 900) / 900 * 50; px(g, 50, y, 44, 2, "#f86858"); g.globalAlpha = 0.18; px(g, 50, 124, 44, y - 124, "#f86858"); g.globalAlpha = 1; }
      for (let i = 0; i < 3; i++) { const on = t > 1800 + i * 500; frame(g, 14, 12 + i * 26, 116, 22, on ? "#f8f0d8" : "#a8b4b8"); text(g, ["FIXED RULES", "ANSWER KEY", "RESULT"][i], 20, 19 + i * 26, on ? "#283050" : "#788488"); if (i === 2 && t > 3600) tick(g, 118, 22 + i * 26, ok); }
      if (t > 3600) { const c = ok ? "#58e080" : "#f86858"; disc(g, 72, 103, 6, INK); disc(g, 72, 103, 5, Math.floor(t / 260) % 2 || t > 5200 ? c : light(c, 0.5)); }
      // hourglass
      const h = span(t, 6400, 3400);
      px(g, 176, 100, 32, 4, "#a86c30"); px(g, 176, 150, 32, 4, "#a86c30");
      for (let y = 0; y < 23; y++) { const w = 13 - y * 0.52; px(g, 192 - w, 104 + y, w * 2, 1, y > h * 23 && t > 6400 ? "#f0c030" : "#c8e8f8"); px(g, 192 - w, 149 - y, w * 2, 1, y < h * 20 ? "#f0c030" : "#c8e8f8"); }
      if (h > 0 && h < 1) px(g, 192, 126, 1, 22, "#f0c030");
      if (d.challenger) {
        const k = easeOut(span(t, 8200, 1200));
        if (k > 0) person(g, t, lerp(250, 222, k), 158, "auditor", { dir: 2, seed: 11, frame: k < 1 ? walkFrame(t) : undefined, say: t > 9600 ? "!" : undefined });
        if (t > 9800) { for (let i = 0; i < 3; i++) person(g, t, 282 + i * 30, 138, "juror", { seed: i * 7 + 2 }); text(g, d.challenger, 226, 88, "#fff4b0", { align: "center", shadow: INK }); }
      } else if (t > 9800) { frame(g, 252, 92, 116, 34, d.passed === false ? "#d84848" : "#38a850", INK, "#ffffff"); text(g, d.passed === false ? "FAILED" : "PASSED", 310, 105, "#ffffff", { align: "center", shadow: INK }); }
    },
  };
}

// ---------------------------------------------------------------- 6. credit score

export type ScoreData = { name: string; role: string; skill: string; score: number; confidence: number; n: number; passes: number; fails: number };

export function scoreScene(d: ScoreData): Scene {
  // n counts settled jobs for this skill; passes/fails are the agent's totals, so only use them when they match
  const exact = d.passes + d.fails === d.n, w = Math.min(d.n, 20) / 40, mean = (1 + d.passes) / (2 + d.passes + d.fails);
  const pbar = w > 0 ? clamp((d.score - (1 - w) * mean) / w) : 0.5;
  return {
    ms: 13000,
    captions: [
      [0, `${d.name} has ${d.n} settled ${d.skill} job${d.n === 1 ? "" : "s"}. Every verdict updates its Agent Credit Score.`],
      [3000, exact ? `Part one is its track record: ${d.passes} passed, ${d.fails} failed, smoothed to ${mean.toFixed(2)}.` : "Part one is its track record: how often its work passed."],
      [6000, exact && d.n ? `Part two is what the markets believed before each verdict: ${pbar.toFixed(2)} on average, with ${(w * 100).toFixed(0)}% weight.` : "Part two is what the markets believed before each verdict. It never counts for more than half."],
      [9000, `The score is ${d.score.toFixed(2)}, with ${(d.confidence * 100).toFixed(0)}% confidence. Any contract can read it, and low scores get locked out of jobs.`],
    ],
    draw(g, t) {
      room(g, "#38608c", "#7890a8");
      oval(g, 74, 200, 48, 10, INK); oval(g, 74, 198, 46, 8, "#e8b828"); oval(g, 74, 196, 42, 6, "#f8e078");
      person(g, t, 74, 196, d.role, { scale: 4, seed: 4 });
      text(g, d.name.toUpperCase(), 74, 212, "#ffffff", { align: "center", shadow: INK });
      frame(g, 148, 14, 222, 176);
      text(g, "AGENT CREDIT SCORE", 259, 24, "#b02828", { align: "center" });
      const row = (y: number, from: number, label: string, v: number, c: string) => { const f = easeOut(span(t, from, 1400)); text(g, label, 158, y, "#283050"); bar(g, 160, y + 13, 160, v * f, c); text(g, f > 0 ? (v * f).toFixed(2) : "?", 362, y + 13, "#283050", { align: "right" }); };
      row(42, 3000, "TRACK RECORD", exact ? mean : d.score, "#38a850"); row(76, 6000, "MARKET BELIEF", exact ? pbar : d.score, "#9868e0");
      for (let x = 158; x < 360; x += 6) px(g, x, 108, 3, 1, "#a8b8e0");
      row(116, 9000, "SCORE", d.score, "#f0a820"); row(150, 10000, "CONFIDENCE", d.confidence, "#3c88dc");
      if (t > 10400) for (let i = 0; i < 6; i++) { const A = t / 900 + i; const x = 74 + Math.cos(A) * 44, y = 136 + Math.sin(A) * 34; px(g, x - 2, y, 5, 1, "#fff4a8"); px(g, x, y - 2, 1, 5, "#fff4a8"); }
    },
  };
}

// ---------------------------------------------------------------- 7. wallet policy

export type WalletData = { name: string; cap: number; attempted?: number };

export function walletScene(d: WalletData): Scene {
  return {
    ms: 13500,
    captions: [
      [0, "Each bot holds only a session key. Its money sits in a smart wallet with rules."],
      [2200, `${d.name} goes rogue and spends as fast as it can.`],
      [5600, `The wallet's cap is ${d.cap.toFixed(0)} tUSDC every ten minutes. ${d.attempted ? `An attempt to reach ${d.attempted.toFixed(0)} was blocked and logged on-chain.` : "The next transaction is blocked and logged on-chain."}`],
      [8800, "A human can also pull the kill switch. The wallet freezes, but no human can ever sign for the bot."],
    ],
    draw(g, t) {
      room(g, "#4c4468", "#7c7494");
      const f = span(t, 2400, 3000), hit = t > 5600, frozen = t > 9800;
      frame(g, 76, 12, 232, 42); text(g, "SPENT SO FAR", 86, 20, "#283050"); text(g, `${(d.cap * f).toFixed(0)}/${d.cap.toFixed(0)}`, 298, 20, hit ? "#c02020" : "#283050", { align: "right" }); bar(g, 88, 37, 208, f, hit ? "#e04838" : "#38a850");
      const wallX = 238;
      for (let y = 70; y < 206; y += 8) { const n = Math.abs(138 - y) < 30 && hit && Math.floor(t / 90) % 2 && t < 8600; px(g, wallX + Math.abs(138 - y) / 12, y, 7, 8, INK); px(g, wallX + 1 + Math.abs(138 - y) / 12, y, 5, 7, n ? "#ffffff" : "#68b8f0"); px(g, wallX + 1 + Math.abs(138 - y) / 12, y, 2, 7, "#c8ecff"); }
      person(g, t, 110, 204, "redteam:runaway", { scale: 4, dir: 3, seed: 6, frame: frozen ? 0 : t > 2200 && t < 8600 ? walkFrame(t) : undefined, tint: frozen ? "rgba(140,200,255,0.45)" : undefined });
      if (t > 2400 && t < 8600) for (let i = 0; i < 8; i++) { const k = (t / 900 + i / 8) % 1, stop = hit ? 0.62 : 1; if (k < stop) coin(g, lerp(146, 372, k), 140 - Math.sin(k * 3.1) * 26 + (i % 3) * 8, t + i * 80); else if (k < stop + 0.2) coin(g, 238 - (k - stop) * 160, 130 + (k - stop) * 330 + (i % 3) * 8, t); }
      if (hit && t < 8800) { frame(g, 254, 92, 114, 30, "#d83838", INK, "#ffc8c0"); text(g, "CAP HIT", 311, 103, "#ffffff", { align: "center", shadow: "#601010" }); }
      if (frozen) ice(g, 110, 206, 92, 110);
      if (t > 8800) { const k = easeOut(span(t, 8800, 900)); px(g, 300, 150, 40, 52, INK); px(g, 301, 151, 38, 50, "#a8acc0"); px(g, 301, 151, 38, 4, "#e0e4f0"); line(g, 320, 166, 320 + lerp(-14, 14, k), lerp(138, 150, k), "#585c78", 4); disc(g, 321 + lerp(-14, 14, k), lerp(137, 149, k), 5, "#e04838"); text(g, "KILL", 320, 184, "#b02020", { align: "center" }); }
      text(g, d.name.toUpperCase(), 110, 210, "#fff", { align: "center", shadow: INK });
    },
  };
}
