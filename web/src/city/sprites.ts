// Original hand-authored pixel-art townsfolk (16x24 incl. hat headroom), auto-outlined, cached.
// Letters map to palette slots; '.' is transparent.

import { dark, INK, light, mix, oval, px } from "./pixel";

export type Palette = Record<string, string>;
type Map = string[];

// ---------------------------------------------------------------- body maps (16 wide x 20 tall)
// H hair  h hair shade  S skin  s skin shade  E eye  W white  C cloth  c cloth shade  K belt
// P pants  p pants shade  F shoe  T accessory (tie/badge)

const FRONT: Map = [
  "......HHHH......",
  "....HHHHHHHH....",
  "...HHHHHHHHHH...",
  "...HHhHHHHhHH...",
  "...HSSSSSSSSH...",
  "...SSWESSWESS...",
  "...SSWESSWESS...",
  "....SSSSSSSS....",
  ".....ssSSss.....",
  "....CCCTTCCC....",
  "...CCCCTTCCCC...",
  "..SCCCCTTCCCcS..",
  "..SCCCCCCCCCcS..",
  "..sCCCCCCCCCcs..",
  "...KKKKKKKKKK...",
];
const BACK: Map = [
  "......HHHH......",
  "....HHHHHHHH....",
  "...HHHHHHHHHH...",
  "...HHHHHHHHHH...",
  "...HHHHHHHHHH...",
  "...HHHHHHHHHH...",
  "...hHHHHHHHHh...",
  "....hhhhhhhh....",
  ".....ssssss.....",
  "....CCCCCCCC....",
  "...CCCCCCCCCC...",
  "..SCCCCCCCCCcS..",
  "..SCCCCCCCCCcS..",
  "..sCCCCCCCCCcs..",
  "...KKKKKKKKKK...",
];
const SIDE: Map = [
  ".....HHHH.......",
  "...HHHHHHHH.....",
  "..HHHHHHHHHH....",
  "..HHHHHHHHHH....",
  "..HHHHSSSSSS....",
  "..HHHSSSSWES....",
  "..HHhSSSSWES....",
  "...HhSSSSSSS....",
  ".....sSSSs......",
  ".....CCCCCT.....",
  "....CCCCCCC.....",
  "....CCCSCCc.....",
  "....CCCSCCc.....",
  "....cCCsCCc.....",
  "....KKKKKKK.....",
];
const LEGS_FRONT: Map[] = [
  ["....PPPPPPPP....", "....PPp..pPP....", "....PPp..pPP....", "....FFF..FFF....", "................"],
  ["....PPPPPPPP....", "....PPp..pPP....", "....FFF..pPP....", ".........FFF....", "................"],
  ["....PPPPPPPP....", "....PPp..pPP....", "....PPp..FFF....", "....FFF.........", "................"],
];
const LEGS_SIDE: Map[] = [
  [".....PPPPP......", ".....PPpPP......", ".....PPpPP......", ".....FFFFFF.....", "................"],
  [".....PPPPP......", "....PPp.PPp.....", "...FFP...PPp....", "..........FFF...", "................"],
  [".....PPPPP......", "....pPP.PPp.....", "....PPp..FFF....", "...FFF..........", "................"],
];

// ---------------------------------------------------------------- hats (placed so row 4 == body row 0)
type Hat = { front: Map; side: Map; back?: Map; top: number };
const HATS: Record<string, Hat> = {
  cap: {
    top: 3,
    front: ["................", "................", "....AAAAAAAA....", "...AAAAAAAAAA...", "...AAAYYAAAAA...", "..aaaaaaaaaaaa.."],
    side: ["................", "................", "...AAAAAAAA.....", "..AAAAAAAAAA....", "..AAAAAAAAAAA...", "..aaaaaaaaaaaaa."],
  },
  wizard: {
    top: 2,
    front: [".......AA.......", "......AAAa......", ".....AAYAa......", ".....AAAAaa.....", "....AAAAAAaa....", "...AAAAAAAAAa...", ".aaaaaaaaaaaaaa."],
    side: ["........AA......", ".......AAa......", "......AYAa......", "......AAAAa.....", ".....AAAAAAa....", "....AAAAAAAAa...", "..aaaaaaaaaaaa.."],
  },
  wide: {
    top: 3,
    front: ["................", ".....AAAAAA.....", "....AAAAAAAA....", "....aaaaaaaa....", ".AAAAAAAAAAAAAA.", "................"],
    side: ["................", "....AAAAAA......", "...AAAAAAAA.....", "...aaaaaaaa.....", "AAAAAAAAAAAAAA..", "................"],
  },
  wig: {
    top: 3,
    front: ["................", ".....WWWWWW.....", "...WWWWWWWWWW...", "..WWw......wWW..", "..WW........WW..", "..Ww........wW..", "..WW........WW..", "...w........w..."],
    side: ["................", "....WWWWWW......", "..WWWWWWWWWW....", "..WWWW..........", "..WWw...........", "..WWW...........", "..wWw...........", "...w............"],
    back: ["................", ".....WWWWWW.....", "...WWWWWWWWWW...", "..WWWWWWWWWWWW..", "..WWwWWWWWWwWW..", "..WWWWWWWWWWWW..", "..wWWWWwWWWWWw..", "...w..w..w..w..."],
  },
  hood: {
    top: 3,
    front: ["................", ".....AAAAAA.....", "....AAAAAAAA....", "...AAAAAAAAAA...", "...AAa....aAA...", "...AA......AA...", "...AA......AA...", "...Aa......aA...", "....a......a...."],
    side: ["................", "....AAAAAA......", "...AAAAAAAAA....", "..AAAAAAAAAAA...", "..AAAAAa........", "..AAAAA.........", "..AAAAa.........", "...AAAa.........", "....aa.........."],
    back: ["................", ".....AAAAAA.....", "....AAAAAAAA....", "...AAAAAAAAAA...", "...AAAAAAAAAA...", "...AAAAAAAAAA...", "...AAAAAAAAAA...", "...aAAAAAAAAa...", "....aaaaaaaa...."],
  },
  crown: {
    top: 2,
    front: ["................", "................", "....Y.YY.Y.Y....", "....YYYYYYYY....", "....yyyyyyyy....", "................"],
    side: ["................", "................", "...Y.YY.Y.Y.....", "...YYYYYYYY.....", "...yyyyyyyy.....", "................"],
  },
};

// ---------------------------------------------------------------- roles

const SKINS = [["#f8d8b8", "#e0b090"], ["#f0c098", "#d09870"], ["#d8a070", "#b07848"], ["#a87048", "#805030"], ["#f8e0c8", "#e0b8a0"]];
const HAIRS = [["#483020", "#302010"], ["#885030", "#603018"], ["#e8c058", "#b89030"], ["#303038", "#181820"], ["#c05838", "#903820"], ["#e8e8f0", "#b8b8c8"]];

export type Look = { pal: Palette; hat?: string; tool?: string };

export function lookFor(role: string, seed: number): Look {
  const u = Math.abs(Math.floor(seed)) >>> 0;
  const [S, s] = SKINS[u % SKINS.length];
  const [H, h] = HAIRS[(u >>> 3) % HAIRS.length];
  const base: Palette = { S, s, H, h, E: "#202030", W: "#ffffff", P: "#38405a", p: "#262c40", F: "#3a2418", K: "#2a2a38", Y: "#f8d838", y: "#c09818" };
  const r = role.startsWith("redteam") ? "redteam" : role;
  switch (r) {
    case "manager": return { pal: { ...base, C: "#e8b030", c: "#b07818", T: "#d83838", K: "#583818", Y: "#fff070", y: "#d0a820" }, hat: "crown", tool: "manager" };
    case "specialist": return { pal: { ...base, C: "#4888e0", c: "#2860b0", T: "#f8f8f8", A: "#e05040", a: "#a83028" }, hat: "cap", tool: "specialist" };
    case "auditor": return { pal: { ...base, C: "#e88038", c: "#b05818", T: "#f8e8c0", A: "#8a6038", a: "#5a3c20" }, hat: "wide", tool: "auditor" };
    case "forecaster": return { pal: { ...base, C: "#9068d8", c: "#6440a8", T: "#f8d838", A: "#6a48c0", a: "#3e2888", Y: "#ffe860" }, hat: "wizard", tool: "forecaster" };
    case "juror": return { pal: { ...base, C: "#2c2c3c", c: "#18181f", T: "#f8f8f8", P: "#22222c", p: "#141418", W: "#f4f4f8", w: "#c8c8d8", H: "#f4f4f8", h: "#c8c8d8" }, hat: "wig", tool: "juror" };
    case "redteam": return { pal: { ...base, H: "#2a2036", h: "#140c1c", S: "#9a90a8", s: "#706880", C: "#3a2c48", c: "#241830", T: "#c82828", A: "#2a2036", a: "#140c1c", E: "#ff3030", W: "#ff9090", P: "#241c2c", p: "#140c18" }, hat: "hood", tool: "redteam" };
    default: return { pal: { ...base, C: "#909090", c: "#686868", T: "#c0c0c0" } };
  }
}

// ---------------------------------------------------------------- tools of the trade (held in the right hand)

const TOOL_PAL: Palette = {
  "1": "#e0e4f0", "2": "#98e0f8", "3": "#8a5428", "4": "#f8d030", "5": "#b070f8", "6": "#ffffff", "7": "#d83838", "8": "#7880a0", "9": "#e8c8ff",
};
/** x/y are in body coordinates: the hand sits near column 13, row 13. */
const TOOLS: Record<string, { x: number; y: number; map: Map }> = {
  manager: { x: 12, y: 9, map: [".44..", "66666", "68886", "66666", "68866", "66666"] },
  specialist: { x: 13, y: 8, map: ["1.1", "111", ".8.", ".1.", ".1.", ".1."] },
  auditor: { x: 12, y: 7, map: [".111.", "12621", "12221", ".111.", "..3..", "..3.."] },
  forecaster: { x: 13, y: 2, map: [".55.", "5965", "5555", ".55.", ".33.", ".3..", ".3..", ".3..", ".3..", ".3..", ".3..", ".3..", ".3..", ".3..", ".3..", ".3.."] },
  juror: { x: 12, y: 9, map: ["33333", "34443", "33333", "..3..", "..3.."] },
  redteam: { x: 13, y: 7, map: [".1.", ".16", ".1.", ".1.", "444", ".3."] },
};

// ---------------------------------------------------------------- rasterize + shade + outline + cache

const OX = 4, SW = 26, SH = 27, FOOT = 24; // room for the tool on the right, outline all round
const cache = new Map<string, HTMLCanvasElement>();
const SOFT = new Set(["C", "H", "A", "P", "W", "S"]); // materials that get automatic light and shade

type Cell = { c: string; k: string } | null;

function blit(cells: Cell[][], map: Map, pal: Palette, ox: number, oy: number, mirror = false) {
  for (let y = 0; y < map.length; y++) {
    const row = map[y];
    for (let x = 0; x < row.length; x++) {
      const ch = row[mirror ? row.length - 1 - x : x];
      if (ch === "." || !pal[ch]) continue;
      const X = ox + x, Y = oy + y;
      if (Y >= 0 && Y < SH && X >= 0 && X < SW) cells[Y][X] = { c: pal[ch], k: ch };
    }
  }
}

/** dir: 0 down, 1 up, 2 left, 3 right. frame: 0 idle, 1/2 stride, 3 breathing in, 4 blink */
export function spriteFor(look: Look, dir: number, frame: number, tint?: string): HTMLCanvasElement {
  const key = `${JSON.stringify(look)}|${dir}|${frame}|${tint ?? ""}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const cells: Cell[][] = Array.from({ length: SH }, () => Array(SW).fill(null));
  const side = dir >= 2, mirror = dir === 2;
  const body = dir === 1 ? BACK : side ? SIDE : FRONT;
  const legs = (side ? LEGS_SIDE : LEGS_FRONT)[frame < 3 ? frame : 0];
  const top = 5, sink = frame === 3 ? 1 : 0;
  const pal = frame === 4 ? { ...look.pal, E: look.pal.s, W: look.pal.S } : look.pal;
  blit(cells, legs, pal, OX, top + 15, mirror);
  blit(cells, body, pal, OX, top + sink, mirror);
  if (look.hat) {
    const h = HATS[look.hat];
    blit(cells, dir === 1 ? h.back ?? h.front : side ? h.side : h.front, look.pal, OX, h.top + sink, mirror);
  }
  // light from the top left: lift lit edges, deepen the far ones
  const shaded: Cell[][] = cells.map((r) => r.slice());
  for (let y = 0; y < SH; y++)
    for (let x = 0; x < SW; x++) {
      const p = cells[y][x];
      if (!p || !SOFT.has(p.k)) continue;
      const same = (X: number, Y: number) => cells[Y]?.[X]?.k.toLowerCase() === p.k.toLowerCase();
      const strength = p.k === "S" ? 0.5 : 1;
      if (!same(x, y - 1) || !same(x - 1, y)) shaded[y][x] = { ...p, c: light(p.c, 0.3 * strength) };
      else if (!same(x + 1, y) || !same(x, y + 1)) shaded[y][x] = { ...p, c: dark(p.c, 0.22 * strength) };
    }
  if (dir === 0 && look.hat !== "hood") // a little warmth in the cheeks
    for (const cx of [4, 11]) { const p = shaded[top + sink + 7]?.[OX + cx]; if (p?.k === "S") p.c = mix(p.c, "#e87868", 0.45); }
  const tool = look.tool && dir !== 1 ? TOOLS[look.tool] : undefined;
  if (tool) {
    const w = tool.map[0].length;
    blit(shaded, tool.map, TOOL_PAL, mirror ? OX + 16 - tool.x - w : OX + tool.x, top + sink + tool.y, mirror);
  }
  // outline in a dark version of whatever it touches, instead of flat black
  const out: (string | null)[][] = shaded.map((r) => r.map((p) => p?.c ?? null));
  for (let y = 0; y < SH; y++)
    for (let x = 0; x < SW; x++) {
      if (shaded[y][x]) continue;
      const n = shaded[y + 1]?.[x] ?? shaded[y - 1]?.[x] ?? shaded[y][x - 1] ?? shaded[y][x + 1];
      if (n) out[y][x] = mix(n.c, INK, 0.78);
    }
  const c = document.createElement("canvas");
  c.width = SW;
  c.height = SH;
  const g = c.getContext("2d")!;
  for (let y = 0; y < SH; y++)
    for (let x = 0; x < SW; x++) if (out[y][x]) px(g, x, y, 1, 1, out[y][x]!);
  if (tint) {
    g.globalCompositeOperation = "source-atop";
    g.fillStyle = tint;
    g.fillRect(0, 0, SW, SH);
  }
  cache.set(key, c);
  return c;
}

/** Which idle frame to show: mostly still, a slow breath, an occasional blink. */
export function idleFrame(t: number, seed = 0) {
  const k = (t + (seed % 5000)) % 4200;
  return k > 4050 ? 4 : Math.floor(k / 700) % 2 ? 3 : 0;
}
const WALK = [1, 0, 2, 0];
export const walkFrame = (t: number) => WALK[Math.floor(t / 110) % 4];

/** Draw with feet at (x, y). */
export function drawPerson(g: CanvasRenderingContext2D, x: number, y: number, look: Look, frame: number, dir: number, opts: { ghost?: boolean; tint?: string; scale?: number; bob?: number; flat?: boolean } = {}) {
  const s = opts.scale ?? 1;
  const spr = spriteFor(look, dir, frame, opts.tint);
  g.globalAlpha = opts.ghost ? 0.5 : 1;
  if (!opts.flat) {
    oval(g, x + s, y - s, 6 * s, 2 * s, "rgba(20,24,40,0.2)");
    oval(g, x, y - s, 5 * s, 1.4 * s, "rgba(20,24,40,0.22)");
  }
  g.drawImage(spr, Math.round(x - (OX + 8) * s), Math.round(y - FOOT * s + (opts.bob ?? 0) * s), SW * s, SH * s);
  g.globalAlpha = 1;
}

export function drawBubble(g: CanvasRenderingContext2D, x: number, y: number, text: string, color = "#282838", bg = "#ffffff") {
  g.font = "8px 'Press Start 2P'";
  const w = Math.max(14, Math.ceil(g.measureText(text).width) + 8);
  const bx = Math.round(x - w / 2), by = Math.round(y - 40);
  g.fillStyle = "#1c1c2c";
  g.fillRect(bx + 1, by - 1, w - 2, 15);
  g.fillRect(bx - 1, by + 1, w + 2, 11);
  g.fillRect(bx, by, w, 13);
  g.fillStyle = bg;
  g.fillRect(bx + 1, by + 1, w - 2, 11);
  g.fillRect(bx, by + 2, w, 9);
  // tail
  g.fillStyle = "#1c1c2c";
  g.fillRect(Math.round(x) - 2, by + 13, 5, 2);
  g.fillRect(Math.round(x) - 1, by + 15, 3, 1);
  g.fillStyle = bg;
  g.fillRect(Math.round(x) - 1, by + 12, 3, 2);
  g.fillStyle = color;
  g.textBaseline = "top";
  g.fillText(text, bx + 4, by + 3);
}
