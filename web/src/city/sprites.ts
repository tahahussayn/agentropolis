// Original hand-authored pixel-art townsfolk (16x24 incl. hat headroom), auto-outlined, cached.
// Letters map to palette slots; '.' is transparent.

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

type Look = { pal: Palette; hat?: string };

export function lookFor(role: string, seed: number): Look {
  const u = Math.abs(Math.floor(seed)) >>> 0;
  const [S, s] = SKINS[u % SKINS.length];
  const [H, h] = HAIRS[(u >>> 3) % HAIRS.length];
  const base: Palette = { S, s, H, h, E: "#202030", W: "#ffffff", P: "#38405a", p: "#262c40", F: "#3a2418", K: "#2a2a38", Y: "#f8d838", y: "#c09818" };
  const r = role.startsWith("redteam") ? "redteam" : role;
  switch (r) {
    case "manager": return { pal: { ...base, C: "#e8b030", c: "#b07818", T: "#d83838", K: "#583818", Y: "#fff070", y: "#d0a820" }, hat: "crown" };
    case "specialist": return { pal: { ...base, C: "#4888e0", c: "#2860b0", T: "#f8f8f8", A: "#e05040", a: "#a83028" }, hat: "cap" };
    case "auditor": return { pal: { ...base, C: "#e88038", c: "#b05818", T: "#f8e8c0", A: "#8a6038", a: "#5a3c20" }, hat: "wide" };
    case "forecaster": return { pal: { ...base, C: "#9068d8", c: "#6440a8", T: "#f8d838", A: "#6a48c0", a: "#3e2888", Y: "#ffe860" }, hat: "wizard" };
    case "juror": return { pal: { ...base, C: "#2c2c3c", c: "#18181f", T: "#f8f8f8", P: "#22222c", p: "#141418", W: "#f4f4f8", w: "#c8c8d8", H: "#f4f4f8", h: "#c8c8d8" }, hat: "wig" };
    case "redteam": return { pal: { ...base, H: "#2a2036", h: "#140c1c", S: "#9a90a8", s: "#706880", C: "#3a2c48", c: "#241830", T: "#c82828", A: "#2a2036", a: "#140c1c", E: "#ff3030", W: "#ff9090", P: "#241c2c", p: "#140c18" }, hat: "hood" };
    default: return { pal: { ...base, C: "#909090", c: "#686868", T: "#c0c0c0" } };
  }
}

// ---------------------------------------------------------------- rasterize + outline + cache

const SW = 18, SH = 26; // 16x24 plus a 1px outline margin
const cache = new Map<string, HTMLCanvasElement>();

function blit(px: (string | null)[][], map: Map, pal: Palette, ox: number, oy: number, mirror = false) {
  for (let y = 0; y < map.length; y++) {
    const row = map[y];
    for (let x = 0; x < row.length; x++) {
      const ch = row[mirror ? row.length - 1 - x : x];
      if (ch === ".") continue;
      const col = pal[ch];
      if (!col) continue;
      const X = ox + x, Y = oy + y;
      if (Y >= 0 && Y < SH && X >= 0 && X < SW) px[Y][X] = col;
    }
  }
}

/** dir: 0 down, 1 up, 2 left, 3 right. frame: 0 idle, 1/2 walk */
export function spriteFor(look: Look, dir: number, frame: number, tint?: string): HTMLCanvasElement {
  const key = `${JSON.stringify(look.pal)}|${look.hat}|${dir}|${frame}|${tint ?? ""}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const px: (string | null)[][] = Array.from({ length: SH }, () => Array(SW).fill(null));
  const side = dir >= 2;
  const mirror = dir === 2;
  const body = dir === 1 ? BACK : side ? SIDE : FRONT;
  const legs = (side ? LEGS_SIDE : LEGS_FRONT)[frame % 3];
  const bodyTop = 1 + 4; // outline margin + hat headroom
  blit(px, legs, look.pal, 1, bodyTop + 15, mirror);
  blit(px, body, look.pal, 1, bodyTop, mirror);
  if (look.hat) {
    const h = HATS[look.hat];
    const m = dir === 1 ? h.back ?? h.front : side ? h.side : h.front;
    blit(px, m, look.pal, 1, h.top, mirror); // h.top = canvas row of the hat map's first row
  }
  // outline: transparent pixels touching an opaque one become dark
  const out = px.map((r) => r.slice());
  for (let y = 0; y < SH; y++)
    for (let x = 0; x < SW; x++) {
      if (px[y][x]) continue;
      if (px[y - 1]?.[x] || px[y + 1]?.[x] || px[y][x - 1] || px[y][x + 1]) out[y][x] = "#1c1c2c";
    }
  const c = document.createElement("canvas");
  c.width = SW;
  c.height = SH;
  const g = c.getContext("2d")!;
  for (let y = 0; y < SH; y++)
    for (let x = 0; x < SW; x++) {
      const col = out[y][x];
      if (!col) continue;
      g.fillStyle = col;
      g.fillRect(x, y, 1, 1);
    }
  if (tint) {
    g.globalCompositeOperation = "source-atop";
    g.fillStyle = tint;
    g.fillRect(0, 0, SW, SH);
  }
  cache.set(key, c);
  return c;
}

/** Draw with feet at (x, y). */
export function drawPerson(g: CanvasRenderingContext2D, x: number, y: number, look: Look, frame: number, dir: number, opts: { ghost?: boolean; tint?: string; scale?: number; bob?: number } = {}) {
  const s = opts.scale ?? 1;
  const spr = spriteFor(look, dir, frame, opts.tint);
  g.globalAlpha = opts.ghost ? 0.5 : 1;
  // ground shadow
  g.fillStyle = "rgba(20,24,40,0.28)";
  g.beginPath();
  g.ellipse(Math.round(x), Math.round(y - 1 * s), 6 * s, 2 * s, 0, 0, Math.PI * 2);
  g.fill();
  g.drawImage(spr, Math.round(x - (SW / 2) * s), Math.round(y - (SH - 2) * s + (opts.bob ?? 0) * s), SW * s, SH * s);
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
