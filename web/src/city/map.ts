// Agentropolis overworld: an original, procedurally drawn top-down pixel town (48 x 28 tiles of 16px).
// Each district is a contract; bots walk to the one they are transacting with.

import { bayer, clamp, dark, disc, gable, hash, INK, lerp, light, line, mix, oval, px, text, textWidth, type G } from "./pixel";

export const TILE = 16;
export const COLS = 48;
export const ROWS = 28;
export const W = COLS * TILE;
export const H = ROWS * TILE;

export type District = "hall" | "workshop" | "exchange" | "courthouse" | "vault" | "jail" | "home";

type Style = "hall" | "vault" | "workshop" | "exchange" | "court" | "jail";
export type Building = { id: District; label: string; x: number; y: number; w: number; h: number; style: Style };

export const BUILDINGS: Building[] = [
  { id: "hall", label: "HIRING HALL", x: 3, y: 2, w: 11, h: 6, style: "hall" },
  { id: "vault", label: "ESCROW VAULT", x: 19, y: 2, w: 10, h: 5, style: "vault" },
  { id: "workshop", label: "WORKSHOP", x: 34, y: 2, w: 11, h: 6, style: "workshop" },
  { id: "exchange", label: "EXCHANGE", x: 3, y: 16, w: 11, h: 6, style: "exchange" },
  { id: "courthouse", label: "COURTHOUSE", x: 34, y: 15, w: 11, h: 7, style: "court" },
  { id: "jail", label: "FROZEN", x: 20, y: 20, w: 8, h: 4, style: "jail" },
];

export const ZONES: Record<District, { x0: number; y0: number; x1: number; y1: number }> = {
  hall: { x0: 3, y0: 9, x1: 13, y1: 10 },
  vault: { x0: 19, y0: 7, x1: 28, y1: 8 },
  workshop: { x0: 34, y0: 9, x1: 44, y1: 10 },
  exchange: { x0: 3, y0: 24, x1: 13, y1: 25 },
  courthouse: { x0: 34, y0: 24, x1: 44, y1: 25 },
  jail: { x0: 20, y0: 24, x1: 27, y1: 25 },
  home: { x0: 17, y0: 11, x1: 30, y1: 18 },
};

type Kind = "grass" | "path" | "plaza" | "water" | "pond" | "flower" | "tall";

export const grid: Kind[][] = Array.from({ length: ROWS }, () => Array<Kind>(COLS).fill("grass"));
const fill = (x0: number, y0: number, x1: number, y1: number, k: Kind) => {
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (grid[y]?.[x] !== undefined) grid[y][x] = k;
};
fill(2, 9, 45, 10, "path");
fill(2, 24, 45, 25, "path");
fill(15, 2, 16, 25, "path");
fill(31, 2, 32, 25, "path");
fill(19, 7, 28, 8, "path");
fill(22, 19, 25, 23, "path");
fill(17, 11, 30, 18, "plaza");
fill(22, 13, 25, 16, "water");
fill(4, 12, 11, 14, "pond");
fill(5, 15, 10, 15, "pond");
for (const [x0, y0, x1, y1] of [[35, 12, 37, 13], [41, 12, 43, 13], [18, 21, 19, 22], [28, 21, 29, 22]]) fill(x0, y0, x1, y1, "tall");
for (let y = 2; y < ROWS - 2; y++)
  for (let x = 2; x < COLS - 2; x++) if (grid[y][x] === "grass" && hash(x, y, 7) > 0.9) grid[y][x] = "flower";

export function buildingAt(x: number, y: number): Building | undefined {
  const tx = x / TILE, ty = y / TILE;
  return BUILDINGS.find((b) => tx >= b.x && tx < b.x + b.w && ty >= b.y && ty < b.y + b.h);
}

const isK = (x: number, y: number, k: Kind | Kind[]) => {
  const v = grid[y]?.[x];
  return Array.isArray(k) ? k.includes(v as Kind) : v === k;
};

// ---------------------------------------------------------------- palette
const P = {
  ink: INK,
  g0: "#9adc78", g1: "#84ce68", g2: "#6cbc56", g3: "#54a248", g4: "#3c8040", g5: "#2c6038",
  sand: "#eedcaa", sand1: "#f8ecc8", sand2: "#dcc288", sand3: "#b8985c", sand4: "#8c7044",
  brick: "#dccdb8", brick2: "#c6b298", brick3: "#9c886c", brick4: "#e8dcc8",
  w0: "#8cd4fc", w1: "#5cb0f4", w2: "#3c88dc", w3: "#2862b4", foam: "#e0f6ff",
  trunk: "#8a5a30", trunk2: "#5c381c",
};

// ---------------------------------------------------------------- ground

/** Smooth value noise, so grass and sand change tone in soft patches instead of squares. */
function noise(x: number, y: number, scale: number, seed: number) {
  const X = x / scale, Y = y / scale, x0 = Math.floor(X), y0 = Math.floor(Y);
  const s = (v: number) => v * v * (3 - 2 * v);
  const fx = s(X - x0), fy = s(Y - y0);
  return lerp(lerp(hash(x0, y0, seed), hash(x0 + 1, y0, seed), fx), lerp(hash(x0, y0 + 1, seed), hash(x0 + 1, y0 + 1, seed), fx), fy);
}

function dithered(g: G, X: number, Y: number, tones: string[], scale: number, seed: number) {
  for (let y = 0; y < TILE; y += 2)
    for (let x = 0; x < TILE; x += 2) {
      const v = clamp(noise(X + x, Y + y, scale, seed) * 1.5 - 0.25) * (tones.length - 1);
      const i = Math.min(tones.length - 1, Math.floor(v + bayer((X + x) >> 1, (Y + y) >> 1)));
      px(g, X + x, Y + y, 2, 2, tones[i]);
    }
}

function tuft(g: G, x: number, y: number) {
  px(g, x, y + 1, 1, 3, P.g3); px(g, x + 2, y, 1, 4, P.g3); px(g, x + 4, y + 1, 1, 3, P.g3);
  px(g, x + 1, y + 3, 3, 1, P.g4); px(g, x + 2, y, 1, 1, P.g0);
}

function grassTile(g: G, x: number, y: number) {
  const X = x * TILE, Y = y * TILE;
  dithered(g, X, Y, [P.g2, P.g1, P.g0], 46, 1);
  const n = hash(x, y, 3);
  if (n > 0.45) tuft(g, X + 1 + Math.floor(hash(x, y, 5) * 9), Y + 2 + Math.floor(hash(x, y, 6) * 9));
  if (n > 0.8) tuft(g, X + 1 + Math.floor(hash(x, y, 8) * 9), Y + 2 + Math.floor(hash(x, y, 9) * 9));
  if (n < 0.05) { px(g, X + 5, Y + 8, 5, 3, "#70707c"); px(g, X + 5, Y + 7, 4, 2, "#a8a8b4"); px(g, X + 6, Y + 7, 1, 1, "#d8d8e0"); }
  else if (n < 0.08) { px(g, X + 8, Y + 8, 2, 3, "#f0e4d0"); px(g, X + 6, Y + 5, 6, 3, "#c83838"); px(g, X + 7, Y + 4, 4, 1, "#e85848"); px(g, X + 8, Y + 5, 1, 1, "#fff"); px(g, X + 10, Y + 6, 1, 1, "#fff"); }
}

function edges(x: number, y: number, k: Kind | Kind[]) {
  return { t: !isK(x, y - 1, k), b: !isK(x, y + 1, k), l: !isK(x - 1, y, k), r: !isK(x + 1, y, k) };
}

/** Grass creeping over the rim of a path, with a thin shadow line. */
function fringe(g: G, x: number, y: number, e: ReturnType<typeof edges>) {
  const X = x * TILE, Y = y * TILE;
  for (let i = 0; i < TILE; i++) {
    const d = 1 + Math.floor(hash(X + i, Y, 21) * 3), d2 = 1 + Math.floor(hash(X, Y + i, 22) * 3);
    if (e.t) { px(g, X + i, Y, 1, d, P.g2); px(g, X + i, Y + d, 1, 1, P.g4); px(g, X + i, Y + d + 1, 1, 1, P.sand2); }
    if (e.b) { px(g, X + i, Y + 16 - d, 1, d, P.g1); px(g, X + i, Y + 15 - d, 1, 1, P.sand3); }
    if (e.l) { px(g, X, Y + i, d2, 1, P.g2); px(g, X + d2, Y + i, 1, 1, P.sand3); }
    if (e.r) { px(g, X + 16 - d2, Y + i, d2, 1, P.g2); px(g, X + 15 - d2, Y + i, 1, 1, P.sand3); }
  }
  for (const [a, b, cx, cy] of [[e.t, e.l, 0, 0], [e.t, e.r, 12, 0], [e.b, e.l, 0, 12], [e.b, e.r, 12, 12]] as const)
    if (a && b) { px(g, X + cx, Y + cy, 4, 4, P.g2); px(g, X + (cx ? 11 : 4), Y + cy, 1, 3, P.g3); }
}

function pathTile(g: G, x: number, y: number) {
  const X = x * TILE, Y = y * TILE;
  dithered(g, X, Y, [P.sand2, P.sand, P.sand, P.sand1], 30, 2);
  for (let i = 0; i < 3; i++) {
    const sx = X + 2 + Math.floor(hash(x, y, i + 3) * 11), sy = Y + 2 + Math.floor(hash(x, y, i + 8) * 11);
    if (hash(x, y, i + 30) > 0.6) { px(g, sx, sy, 3, 2, P.sand3); px(g, sx, sy, 2, 1, P.sand1); }
    else px(g, sx, sy, 1, 1, P.sand3);
  }
  fringe(g, x, y, edges(x, y, ["path", "plaza"]));
}

function plazaTile(g: G, x: number, y: number) {
  const X = x * TILE, Y = y * TILE;
  px(g, X, Y, TILE, TILE, P.brick3);
  for (let r = 0; r < 4; r++)
    for (let c = -1; c < 3; c++) {
      const bx = X + c * 8 + (r % 2 ? 4 : 0), by = Y + r * 4;
      const n = hash(bx, by, 9);
      const x0 = Math.max(X, bx), w = Math.min(X + 16, bx + 7) - x0;
      if (w <= 0) continue;
      px(g, x0, by, w, 3, n > 0.85 ? "#d0b8a8" : n > 0.45 ? P.brick : P.brick2);
      px(g, x0, by, w, 1, P.brick4);
      if (n < 0.06) px(g, x0 + 1, by + 2, 3, 1, P.g3); // moss in the joints
    }
  const e = edges(x, y, ["plaza", "water"]);
  // kerb stones round the square
  for (let i = 0; i < 16; i += 8) {
    if (e.t) { px(g, X + i, Y, 8, 4, P.brick3); px(g, X + i, Y, 7, 3, "#f0e8d8"); }
    if (e.b) { px(g, X + i, Y + 12, 8, 4, P.brick3); px(g, X + i, Y + 12, 7, 3, "#f0e8d8"); }
    if (e.l) { px(g, X, Y + i, 4, 8, P.brick3); px(g, X, Y + i, 3, 7, "#f0e8d8"); }
    if (e.r) { px(g, X + 12, Y + i, 4, 8, P.brick3); px(g, X + 12, Y + i, 3, 7, "#f0e8d8"); }
  }
}

/** Still water, baked once: pale at the rim, dithered into deep blue. */
function waterBase(g: G, x: number, y: number, k: Kind) {
  const X = x * TILE, Y = y * TILE;
  const land = (xx: number, yy: number) => !isK(Math.floor(xx / TILE), Math.floor(yy / TILE), k);
  for (let j = 0; j < TILE; j += 2)
    for (let i = 0; i < TILE; i += 2) {
      let d = 5;
      for (let r = 1; r < 5; r++) if (land(X + i - r * 4, Y + j) || land(X + i + r * 4, Y + j) || land(X + i, Y + j - r * 4) || land(X + i, Y + j + r * 4)) { d = r; break; }
      const i2 = Math.min(3, Math.floor((d - 1) * 0.75 + bayer((X + i) >> 1, (Y + j) >> 1)));
      px(g, X + i, Y + j, 2, 2, [P.w0, P.w1, P.w1, P.w2][i2]);
    }
  const e = edges(x, y, k);
  if (e.t) { px(g, X, Y, TILE, 4, P.w3); px(g, X, Y + 4, TILE, 1, P.w2); }
  if (e.l) px(g, X, Y, 2, TILE, P.w2);
}

function waterLife(g: G, x: number, y: number, t: number) {
  const X = x * TILE, Y = y * TILE, h = hash(x, y, 1);
  const ph = (t / 1400 + h * 4) % 4;
  if (ph < 1) { const w = 2 + Math.round(Math.sin(ph * Math.PI) * 5); px(g, X + 3 + h * 6, Y + 7, w, 1, P.foam); px(g, X + 5 + h * 4, Y + 9, w - 2, 1, P.w0); }
  if (ph > 2.2 && ph < 2.5) { const sx = X + 4 + h * 8, sy = Y + 11; px(g, sx - 1, sy, 3, 1, "#fff"); px(g, sx, sy - 1, 1, 3, "#fff"); }
}

function flowerTile(g: G, x: number, y: number) {
  grassTile(g, x, y);
  const X = x * TILE, Y = y * TILE;
  const cols = [["#f86878", "#ffd8e0"], ["#f8d030", "#fffac8"], ["#a880f8", "#ecdcff"], ["#ffffff", "#f8d860"], ["#58a8f8", "#d8f0ff"]];
  const [c1, c2] = cols[Math.floor(hash(x, y, 2) * cols.length)];
  for (const [fx, fy] of [[3, 4], [10, 7], [5, 11]]) {
    px(g, X + fx, Y + fy + 2, 1, 3, P.g4);
    px(g, X + fx + 1, Y + fy + 3, 2, 1, P.g3);
    px(g, X + fx - 1, Y + fy, 3, 1, c1);
    px(g, X + fx, Y + fy - 1, 1, 3, c1);
    px(g, X + fx, Y + fy, 1, 1, c2);
  }
}

function tallTile(g: G, x: number, y: number, t: number) {
  const X = x * TILE, Y = y * TILE;
  px(g, X, Y, TILE, TILE, P.g3);
  for (let r = 0; r < 2; r++)
    for (let i = 0; i < 4; i++) {
      const bx = X + i * 4 + (r ? 2 : 0), by = Y + r * 7;
      const sway = Math.round(Math.sin(t / 650 + x * 0.9 + i * 0.6 + r) * 1);
      px(g, bx, by + 4, 3, 5, P.g4);
      px(g, bx + 1, by + 2, 1, 6, P.g2);
      px(g, bx + sway, by + 1, 1, 3, P.g1);
      px(g, bx + 2 + sway, by, 1, 4, P.g0);
    }
}

// ---------------------------------------------------------------- trees & props

const LEAVES = [
  ["#8fd870", "#5cb454", "#3a8c48", "#24603c", "#18402c"],
  ["#a8dc68", "#74b848", "#4c8c3c", "#306030", "#1c4028"],
  ["#ffd8e8", "#f4a0c0", "#d070a0", "#984878", "#582c50"],
];

function tree(g: G, X: number, Y: number, kind: number) {
  oval(g, X + 18, Y + 28, 13, 3, "rgba(20,34,40,0.28)");
  px(g, X + 12, Y + 19, 8, 10, P.trunk2);
  px(g, X + 13, Y + 19, 5, 9, P.trunk);
  px(g, X + 13, Y + 19, 1, 9, "#b07c48");
  px(g, X + 11, Y + 27, 3, 2, P.trunk2); px(g, X + 19, Y + 27, 3, 2, P.trunk2);
  if (kind === 3) { // conifer
    const [a, b, c, d, e] = LEAVES[0];
    for (let i = 0; i < 3; i++) {
      const top = Y - 4 + i * 8, w = 8 + i * 3;
      gable(g, X + 16, top - 1, w + 1, 13, e);
      gable(g, X + 16, top, w, 11, d);
      gable(g, X + 14, top + 1, w - 4, 9, c);
      gable(g, X + 12, top + 3, w - 7, 6, b);
      px(g, X + 13, top + 4, 2, 1, a);
    }
    return;
  }
  const [a, b, c, d, e] = LEAVES[kind];
  const lobes: [number, number, number][] = [[16, 6, 8], [8, 12, 7], [24, 12, 7], [12, 17, 7], [21, 17, 7], [16, 11, 8]];
  for (const [lx, ly, r] of lobes) disc(g, X + lx, Y + ly, r + 1, e);
  for (const [lx, ly, r] of lobes) disc(g, X + lx, Y + ly, r, d);
  for (const [lx, ly, r] of lobes) { disc(g, X + lx - 1, Y + ly - 1, r - 2, c); disc(g, X + lx - 2, Y + ly - 2, r - 4, b); }
  for (let i = 0; i < 16; i++) { // loose leaves catch the light
    const lx = X + 4 + Math.floor(hash(X, i, 41) * 23), ly = Y + 1 + Math.floor(hash(Y, i, 42) * 19);
    px(g, lx, ly, 2, 1, ly < Y + 9 ? a : ly < Y + 14 ? b : d);
  }
  px(g, X + 11, Y + 1, 3, 1, a); px(g, X + 5, Y + 8, 3, 1, a);
}

function lamp(g: G, X: number, Y: number, t: number) {
  oval(g, X + 9, Y + 15, 5, 1, "rgba(20,24,40,0.28)");
  px(g, X + 5, Y + 13, 7, 3, INK); px(g, X + 6, Y + 13, 5, 1, "#70748c");
  px(g, X + 7, Y - 4, 3, 18, INK); px(g, X + 8, Y - 4, 1, 17, "#70748c");
  px(g, X + 6, Y + 4, 5, 1, INK);
  px(g, X + 4, Y - 13, 9, 10, INK);
  px(g, X + 5, Y - 12, 7, 8, Math.sin(t / 240 + X) > -0.8 ? "#ffd870" : "#f8c850");
  px(g, X + 6, Y - 11, 3, 4, "#fffbe0");
  px(g, X + 8, Y - 12, 1, 8, "#a88030");
  px(g, X + 3, Y - 14, 11, 2, INK); px(g, X + 6, Y - 16, 5, 2, INK); px(g, X + 8, Y - 18, 1, 2, INK);
}

function bench(g: G, X: number, Y: number) {
  oval(g, X + 15, Y + 15, 15, 2, "rgba(20,24,40,0.2)");
  px(g, X, Y + 3, 28, 9, INK);
  for (let i = 0; i < 3; i++) { px(g, X + 1, Y + 4 + i * 3, 26, 2, i < 2 ? "#b87440" : "#d89458"); px(g, X + 1, Y + 4 + i * 3, 26, 1, "#e0a468"); }
  px(g, X + 2, Y + 12, 2, 4, INK); px(g, X + 24, Y + 12, 2, 4, INK);
  px(g, X + 2, Y + 3, 1, 9, "#585c74"); px(g, X + 25, Y + 3, 1, 9, "#585c74");
}

function flowerBed(g: G, X: number, Y: number, w: number) {
  px(g, X, Y, w, 15, INK);
  px(g, X + 1, Y + 1, w - 2, 13, "#c47850"); px(g, X + 1, Y + 1, w - 2, 1, "#e8a078"); px(g, X + 1, Y + 11, w - 2, 3, "#a05838");
  for (let i = 5; i < w - 2; i += 8) px(g, X + i, Y + 11, 1, 3, "#804428");
  px(g, X + 3, Y + 3, w - 6, 8, "#50301c");
  for (let i = 4; i < w - 5; i += 5) {
    const c = ["#f86878", "#f8d030", "#a880f8", "#ffffff"][(i / 5) & 3];
    px(g, X + i, Y + 7, 4, 3, P.g4); px(g, X + i + 1, Y + 5, 1, 4, P.g3);
    px(g, X + i, Y + 2, 3, 3, c); px(g, X + i + 1, Y + 3, 1, 1, "#fff8c0");
  }
}

function crate(g: G, X: number, Y: number) {
  px(g, X + 2, Y + 12, 15, 3, "rgba(20,24,40,0.25)");
  px(g, X, Y, 14, 14, INK);
  px(g, X + 1, Y + 1, 12, 12, "#b87c40");
  for (let i = 0; i < 3; i++) px(g, X + 3, Y + 4 + i * 3, 8, 1, "#8a5428");
  line(g, X + 3, Y + 3, X + 10, Y + 10, "#d89c5c", 1);
  px(g, X + 1, Y + 1, 12, 2, "#e0a868"); px(g, X + 1, Y + 11, 12, 2, "#9a6430");
  px(g, X + 1, Y + 1, 2, 12, "#d89c5c"); px(g, X + 11, Y + 1, 2, 12, "#9a6430");
}

function barrel(g: G, X: number, Y: number) {
  px(g, X + 2, Y + 12, 13, 3, "rgba(20,24,40,0.25)");
  px(g, X + 1, Y, 10, 15, INK); px(g, X, Y + 2, 12, 11, INK);
  for (let i = 0; i < 5; i++) px(g, X + 1 + i * 2, Y + 2, 2, 11, ["#8a5428", "#c88850", "#b87440", "#a06030", "#7a4820"][i]);
  px(g, X + 2, Y + 1, 8, 2, "#d8a068"); px(g, X + 3, Y + 1, 6, 1, "#6a4020");
  px(g, X, Y + 4, 12, 1, "#787c94"); px(g, X, Y + 10, 12, 1, "#585c74"); px(g, X + 3, Y + 4, 2, 1, "#c8ccdc");
}

function noticeBoard(g: G, X: number, Y: number) {
  px(g, X + 3, Y + 10, 2, 9, INK); px(g, X + 23, Y + 10, 2, 9, INK);
  px(g, X - 2, Y - 8, 32, 5, INK); px(g, X - 1, Y - 7, 30, 3, "#c04838"); px(g, X - 1, Y - 7, 30, 1, "#e87860");
  px(g, X, Y - 4, 28, 16, INK); px(g, X + 1, Y - 3, 26, 14, "#a86838"); px(g, X + 2, Y - 2, 24, 12, "#d0985c");
  for (const [nx, ny, c] of [[3, -1, "#ffffff"], [10, 0, "#fff4b0"], [17, -1, "#ffffff"], [6, 5, "#d0ecff"], [15, 5, "#ffd8e0"]] as const) {
    px(g, X + nx + 1, Y + ny + 1, 6, 5, "#8a5428"); px(g, X + nx, Y + ny, 6, 5, c);
    px(g, X + nx + 1, Y + ny + 2, 4, 1, "#8890a8"); px(g, X + nx + 1, Y + ny + 4, 3, 1, "#8890a8");
    px(g, X + nx + 2, Y + ny, 1, 1, "#d83838");
  }
}

function stall(g: G, X: number, Y: number, c: string) {
  px(g, X + 3, Y + 15, 30, 3, "rgba(20,24,40,0.25)");
  px(g, X + 1, Y + 6, 2, 10, INK); px(g, X + 27, Y + 6, 2, 10, INK);
  px(g, X, Y + 10, 30, 7, INK); px(g, X + 1, Y + 11, 28, 5, "#b87c40"); px(g, X + 1, Y + 11, 28, 1, "#e0a868");
  for (const [i, f] of [[3, "#f85858"], [8, "#f8d030"], [13, "#68c858"], [19, "#f89838"], [24, "#a880f8"]] as const) { px(g, X + i, Y + 8, 4, 3, f); px(g, X + i, Y + 8, 2, 1, light(f, 0.5)); }
  px(g, X - 2, Y - 1, 34, 8, INK);
  for (let i = 0; i < 32; i += 8) { px(g, X - 1 + i, Y, 4, 6, c); px(g, X + 3 + i, Y, 4, 6, "#f8f4e8"); px(g, X - 1 + i, Y, 4, 1, light(c, 0.4)); px(g, X - 1 + i, Y + 6, 3, 2, c); px(g, X + 3 + i, Y + 6, 3, 2, "#d8d0c0"); }
}

function flag(g: G, X: number, Y: number, t: number, c: string) {
  px(g, X, Y, 2, 44, INK); px(g, X, Y, 1, 43, "#9498b0"); disc(g, X, Y - 2, 2, "#f8d030");
  for (let i = 0; i < 16; i++) {
    const w = Math.round(Math.sin(t / 200 - i * 0.45) * 1.6);
    px(g, X + 2 + i, Y + 1 + w, 1, 11, INK);
    px(g, X + 2 + i, Y + 2 + w, 1, 9, Math.cos(t / 200 - i * 0.45) > 0.2 ? light(c, 0.22) : c);
    px(g, X + 2 + i, Y + 5 + w, 1, 3, "#fff8e0");
  }
}

// ---------------------------------------------------------------- buildings

type Glow = [number, number, number, number];
const GLOWS: Glow[] = []; // window and door rectangles that light up at night

function roof(g: G, X: number, Y: number, w: number, h: number, c: string) {
  const hi = light(c, 0.3), lo = dark(c, 0.3), deep = dark(c, 0.55);
  px(g, X - 5, Y - 1, w + 10, h + 4, INK);
  px(g, X - 4, Y, w + 8, h + 2, lo);
  const rows = Math.ceil(h / 5);
  for (let r = 0; r < rows; r++) {
    const ry = Y + 2 + r * 5, base = mix(hi, c, clamp(r / (rows - 1) + 0.25));
    for (let sx = X - 4 - (r % 2) * 4; sx < X + w + 4; sx += 8) {
      const x0 = Math.max(sx, X - 4), ww = Math.min(sx + 7, X + w + 4) - x0;
      if (ww <= 0) continue;
      const n = hash(sx, r, 14);
      px(g, x0, ry, ww, 4, n > 0.88 ? hi : n < 0.14 ? mix(base, lo, 0.6) : base);
      px(g, x0, ry, ww, 1, light(base, 0.2));
      px(g, x0, ry + 4, ww, 1, deep);
      if (ww > 5) { px(g, x0, ry + 3, 1, 1, deep); px(g, x0 + ww - 1, ry + 3, 1, 1, deep); }
    }
  }
  for (let sx = X - 5; sx < X + w + 5; sx += 6) { px(g, sx, Y - 3, 6, 5, INK); px(g, sx + 1, Y - 2, 4, 3, hi); px(g, sx + 1, Y, 4, 1, c); } // ridge caps
  px(g, X - 5, Y + h + 1, w + 10, 2, deep);
  px(g, X - 5, Y + h, w + 10, 1, "#f0e0c0");
}

function window_(g: G, X: number, Y: number, o: { shutter?: string; box?: boolean } = {}) {
  GLOWS.push([X, Y, 14, 12]);
  if (o.shutter) for (const sx of [X - 5, X + 14]) {
    px(g, sx, Y - 1, 5, 15, INK); px(g, sx + 1, Y, 3, 13, o.shutter);
    for (let i = 1; i < 13; i += 3) px(g, sx + 1, Y + i, 3, 1, dark(o.shutter, 0.35));
    px(g, sx + 1, Y, 1, 13, light(o.shutter, 0.3));
  }
  px(g, X - 1, Y - 1, 16, 15, INK);
  px(g, X, Y, 14, 12, "#5c9cd8"); px(g, X, Y, 14, 5, "#88c4f0"); px(g, X, Y, 14, 2, "#b8e4ff");
  for (let i = 0; i < 4; i++) { px(g, X + 2 + i, Y + 6 - i, 1, 1, "#e8f8ff"); px(g, X + 9 + i, Y + 10 - i, 1, 1, "#c8ecff"); }
  px(g, X + 6, Y, 2, 12, "#f8f4e8"); px(g, X, Y + 5, 14, 1, "#f8f4e8");
  px(g, X - 2, Y - 3, 18, 2, INK); px(g, X - 1, Y - 3, 16, 1, "#f8f4e8");
  px(g, X - 2, Y + 12, 18, 3, INK); px(g, X - 1, Y + 12, 16, 1, "#f8f4e8");
  if (o.box) {
    px(g, X - 1, Y + 13, 16, 5, INK); px(g, X, Y + 14, 14, 3, "#a86038");
    for (let i = 0; i < 14; i += 3) { px(g, X + i, Y + 12, 2, 3, P.g3); px(g, X + i, Y + 11, 2, 2, i % 2 ? "#f86878" : "#fff0f0"); }
  }
}

function door(g: G, cx: number, by: number, c = "#8a5428") {
  GLOWS.push([cx - 5, by - 19, 10, 5]);
  px(g, cx - 10, by - 23, 20, 23, INK); px(g, cx - 8, by - 25, 16, 3, INK);
  px(g, cx - 9, by - 22, 18, 22, "#e8dcc0"); px(g, cx - 7, by - 24, 14, 3, "#e8dcc0");
  px(g, cx - 7, by - 21, 14, 21, INK); px(g, cx - 6, by - 20, 12, 20, c);
  px(g, cx - 5, by - 19, 10, 5, "#88c4f0"); px(g, cx - 1, by - 19, 2, 5, c);
  for (const dx of [-5, 1]) { px(g, cx + dx, by - 12, 4, 9, dark(c, 0.35)); px(g, cx + dx + 1, by - 11, 3, 8, light(c, 0.12)); }
  px(g, cx + 4, by - 9, 1, 2, "#f8d030");
  px(g, cx - 12, by - 1, 24, 2, "#d8d0c4"); px(g, cx - 13, by + 1, 26, 3, INK); px(g, cx - 12, by + 1, 24, 2, "#a8a094");
}

function timber(g: G, X: number, Y: number, w: number, h: number, plaster: string) {
  dithered2(g, X, Y, w, h, plaster);
  const beam = (x: number, y: number, bw: number, bh: number) => { px(g, x, y, bw, bh, "#6a4020"); px(g, x, y, bw > bh ? bw : 1, bw > bh ? 1 : bh, "#9a6838"); };
  beam(X, Y + 2, w, 3); beam(X, Y + h - 12, w, 2);
  for (const bx of [0, 34, w - 37, w - 3]) beam(X + bx, Y, 3, h);
}

function dithered2(g: G, X: number, Y: number, w: number, h: number, c: string) {
  px(g, X, Y, w, h, c);
  for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) if (y / h - 0.35 > bayer(x >> 1, y >> 1)) px(g, X + x, Y + y, 2, 2, dark(c, 0.1));
}

function bricks(g: G, X: number, Y: number, w: number, h: number, c: string, mortar: string) {
  px(g, X, Y, w, h, mortar);
  for (let r = 0; r * 4 < h; r++)
    for (let bx = X - 8 + (r % 2) * 4; bx < X + w; bx += 8) {
      const x0 = Math.max(bx, X), ww = Math.min(bx + 7, X + w) - x0, n = hash(bx, r, 4);
      if (ww <= 0) continue;
      const base = n > 0.75 ? light(c, 0.16) : n < 0.25 ? dark(c, 0.16) : c;
      px(g, x0, Y + r * 4, ww, Math.min(3, h - r * 4), base);
      px(g, x0, Y + r * 4, ww, 1, light(base, 0.18));
    }
}

function foundation(g: G, X: number, Y: number, w: number) {
  px(g, X - 1, Y, w + 2, 9, INK);
  for (let i = 0; i < w; i += 11) { const n = hash(i, Y, 6); px(g, X + i, Y + 1, Math.min(10, w - i), 7, n > 0.5 ? "#9a98a4" : "#888694"); px(g, X + i, Y + 1, Math.min(10, w - i), 2, "#c0bec8"); }
}

function ivy(g: G, X: number, Y: number, w: number, h: number, seed: number) {
  for (let i = 0; i < w * h * 0.16; i++) {
    const fx = hash(i, seed, 51), fy = hash(i, seed, 52) * (1 - fx * 0.75);
    const x = X + fx * w, y = Y + fy * h;
    px(g, x, y, 3, 2, i % 3 ? P.g4 : P.g5); px(g, x, y, 1, 1, P.g1);
  }
}

function plate(g: G, cx: number, y: number, label: string, fontsReady: boolean) {
  if (!fontsReady) return;
  const w = textWidth(g, label) + 14, x = Math.round(cx - w / 2);
  px(g, x - 2, y - 2, w + 4, 16, INK);
  px(g, x - 1, y - 1, w + 2, 14, "#e8b828"); px(g, x, y, w, 12, "#70401c"); px(g, x + 1, y + 1, w - 2, 10, "#94582c"); px(g, x + 1, y + 1, w - 2, 1, "#b87840");
  for (const nx of [x + 2, x + w - 3]) px(g, nx, y + 5, 1, 2, "#f8d860");
  text(g, label, cx, y + 2, "#fff4d8", { align: "center", shadow: "#3c2008" });
}

function building(g: G, b: Building, fontsReady: boolean) {
  const X = b.x * TILE, Y = b.y * TILE, w = b.w * TILE, h = b.h * TILE, cx = X + w / 2;
  px(g, X + 8, Y + h, w, 5, "rgba(20,24,50,0.24)"); px(g, X + w, Y + 24, 7, h - 22, "rgba(20,24,50,0.2)");
  if (b.style === "court") return courthouse(g, X, Y, w, h, b.label, fontsReady);

  const roofH = b.style === "vault" ? 24 : b.style === "jail" ? 24 : 34, wy = Y + roofH, wh = h - roofH;
  px(g, X - 1, wy, w + 2, wh + 1, INK);
  if (b.style === "hall") timber(g, X, wy, w, wh, "#f4e4bc");
  else if (b.style === "exchange") timber(g, X, wy, w, wh, "#fbf0d8");
  else if (b.style === "workshop") bricks(g, X, wy, w, wh, "#c46c4c", "#ecd0b0");
  else if (b.style === "vault") bricks(g, X, wy, w, wh, "#aeb0c4", "#dcdee8");
  else bricks(g, X, wy, w, wh, "#7c88a8", "#a4b0c8");
  foundation(g, X, wy + wh - 8, w);

  if (b.style === "vault" || b.style === "jail") { // parapet
    const c = b.style === "vault" ? "#6474a4" : "#8cb4d8";
    px(g, X - 5, Y, w + 10, roofH + 1, INK);
    px(g, X - 4, Y + 1, w + 8, roofH - 1, c); px(g, X - 4, Y + 1, w + 8, 3, light(c, 0.35)); px(g, X - 4, Y + roofH - 8, w + 8, 1, dark(c, 0.35));
    for (let i = X - 4; i < X + w; i += 14) { px(g, i, Y - 5, 9, 7, INK); px(g, i + 1, Y - 4, 7, 6, c); px(g, i + 1, Y - 4, 7, 2, light(c, 0.35)); }
    if (b.style === "vault") { px(g, X - 4, Y + roofH - 5, w + 8, 4, "#e8b828"); px(g, X - 4, Y + roofH - 5, w + 8, 1, "#fff0a0"); for (let i = X; i < X + w; i += 10) px(g, i, Y + roofH - 3, 3, 1, "#a87810"); }
    else {
      px(g, X - 4, Y + 1, w + 8, 7, "#f4fcff");
      for (let i = X - 3; i < X + w + 3; i += 5) { const n = 3 + hash(i, 3, 3) * 10; px(g, i, Y + 7, 3, n, "#d8f2ff"); px(g, i, Y + 7, 1, n, "#ffffff"); px(g, i + 1, Y + 7 + n, 1, 3, "#c0e4fc"); }
    }
  } else roof(g, X, Y, w, roofH - 3, { hall: "#d8503c", workshop: "#3c78d0", exchange: "#e8a428" }[b.style as "hall"]);
  px(g, X, wy + (b.style === "vault" || b.style === "jail" ? 1 : 0), w, 3, "rgba(30,20,60,0.3)"); // eave shadow

  if (b.style === "workshop" || b.style === "hall") {
    const chx = X + w - 30;
    px(g, chx - 2, Y - 13, 15, 19, INK); bricks(g, chx - 1, Y - 12, 13, 17, "#a45c40", "#d8b090"); px(g, chx - 3, Y - 14, 17, 4, INK); px(g, chx - 2, Y - 13, 15, 2, "#c8c4cc");
  }
  if (b.style === "hall" || b.style === "exchange") { // dormer
    const dx = X + 34;
    px(g, dx - 10, Y + 10, 20, 17, INK); px(g, dx - 9, Y + 11, 18, 16, "#f4e4bc"); gable(g, dx, Y + 1, 15, 11, INK); gable(g, dx, Y + 3, 12, 8, b.style === "hall" ? "#ec7460" : "#f8c860");
    GLOWS.push([dx - 5, Y + 14, 10, 9]); px(g, dx - 6, Y + 13, 12, 11, INK); px(g, dx - 5, Y + 14, 10, 9, "#88c4f0"); px(g, dx - 1, Y + 14, 1, 9, "#f8f4e8"); px(g, dx - 5, Y + 18, 10, 1, "#f8f4e8");
  }

  const winY = wy + 20;
  if (b.style === "jail") {
    for (const wx of [X + 10, X + w - 26]) { px(g, wx - 2, wy + 15, 20, 18, INK); px(g, wx - 1, wy + 16, 18, 16, "#c8d8e8"); px(g, wx, wy + 17, 16, 14, "#202840"); for (let i = 2; i < 16; i += 4) { px(g, wx + i, wy + 17, 2, 14, "#8890ac"); px(g, wx + i, wy + 17, 1, 14, "#d0d8e8"); } }
    door(g, cx, Y + h, "#5c6888");
  } else if (b.style === "vault") {
    const vy = Y + h - 20;
    disc(g, cx, vy, 19, INK); disc(g, cx, vy, 17, "#8c90a8"); disc(g, cx - 1, vy - 1, 15, "#d0d4e4"); disc(g, cx, vy, 12, INK); disc(g, cx, vy, 11, "#c89018"); disc(g, cx - 1, vy - 1, 9, "#f0c030");
    for (let a = 0; a < 8; a++) px(g, cx + Math.round(Math.cos((a * Math.PI) / 4) * 15) - 1, vy + Math.round(Math.sin((a * Math.PI) / 4) * 15) - 1, 2, 2, "#585c74");
    for (let a = 0; a < 3; a++) { const A = (a * Math.PI) / 3; line(g, cx - Math.cos(A) * 7, vy - Math.sin(A) * 7, cx + Math.cos(A) * 7, vy + Math.sin(A) * 7, "#8a5c08", 2); }
    disc(g, cx, vy, 2, "#fff0a0");
    window_(g, X + 14, winY); window_(g, X + w - 28, winY);
    for (const [sx, n] of [[X + 36, 3], [X + w - 48, 4]]) for (let i = 0; i < n; i++) { px(g, sx - 1, Y + h - 4 - i * 4, 13, 5, INK); px(g, sx, Y + h - 3 - i * 4, 11, 3, "#f0c030"); px(g, sx, Y + h - 3 - i * 4, 11, 1, "#fff0a0"); }
  } else {
    const o = b.style === "hall" ? { shutter: "#3c70b8", box: true } : b.style === "exchange" ? { shutter: "#389858", box: true } : {};
    for (const wx of [X + 13, X + w - 27]) window_(g, wx, winY, o);
    if (b.style === "workshop") for (const wx of [X + 36, X + w - 50]) window_(g, wx, winY);
  }
  if (b.style === "workshop") {
    const dy = Y + h - 34;
    px(g, cx - 22, dy, 44, 34, INK); px(g, cx - 21, dy + 1, 42, 33, "#f0c030"); for (let i = 0; i < 42; i += 8) px(g, cx - 21 + i, dy + 1, 4, 3, INK);
    px(g, cx - 18, dy + 4, 36, 30, "#241c34"); GLOWS.push([cx - 18, dy + 14, 36, 20]);
    for (let i = 0; i < 3; i++) { px(g, cx - 18, dy + 4 + i * 4, 36, 3, "#a8acc0"); px(g, cx - 18, dy + 4 + i * 4, 36, 1, "#d8dcec"); }
    px(g, cx - 7, dy + 24, 14, 3, "#8c90a8"); px(g, cx - 9, dy + 23, 5, 2, "#c8ccdc"); px(g, cx - 3, dy + 27, 6, 4, "#686c84"); px(g, cx - 6, dy + 31, 12, 3, "#8c90a8"); // anvil
  } else if (b.style === "hall") {
    door(g, cx, Y + h); ivy(g, X + 1, wy + 3, 26, 44, 3);
  } else if (b.style === "exchange") {
    door(g, cx, Y + h);
    px(g, cx - 34, wy + 17, 68, 18, INK); px(g, cx - 33, wy + 18, 66, 16, "#4a5068"); px(g, cx - 31, wy + 20, 62, 12, "#101828"); // ticker, drawn live
  }
  plate(g, cx, wy + 3, b.label, fontsReady);
}

function courthouse(g: G, X: number, Y: number, w: number, h: number, label: string, fontsReady: boolean) {
  const cx = X + w / 2, top = Y + 34;
  gable(g, cx, Y - 4, w / 2 + 11, 37, INK); gable(g, cx, Y - 1, w / 2 + 7, 33, "#c0c4dc"); gable(g, cx, Y + 1, w / 2 + 3, 30, "#f8f8ff"); gable(g, cx, Y + 7, w / 2 - 12, 22, "#b8bcd8"); gable(g, cx + 1, Y + 9, w / 2 - 14, 20, "#d8dcf0");
  disc(g, cx, Y + 20, 9, "#8a5c08"); disc(g, cx, Y + 20, 8, "#f0c030"); disc(g, cx, Y + 20, 6, "#d8a020");
  px(g, cx, Y + 14, 1, 11, "#fff4c0"); px(g, cx - 5, Y + 16, 11, 1, "#fff4c0"); for (const s of [-5, 5]) { px(g, cx + s, Y + 17, 1, 2, "#fff4c0"); px(g, cx + s - 1, Y + 19, 3, 1, "#fff4c0"); } px(g, cx - 2, Y + 25, 5, 1, "#fff4c0");
  disc(g, cx, Y - 6, 3, INK); disc(g, cx, Y - 6, 2, "#f8d030");
  px(g, X - 10, top - 2, w + 20, 8, INK); px(g, X - 9, top - 1, w + 18, 6, "#e0e4f4"); for (let i = X - 8; i < X + w + 8; i += 5) px(g, i, top + 3, 3, 2, "#a0a4c0"); // dentils
  px(g, X - 1, top + 6, w + 2, h - 42, INK); dithered2(g, X, top + 6, w, h - 44, "#c8cce4"); px(g, X, top + 6, w, 5, "rgba(30,20,70,0.3)");
  px(g, cx - 18, Y + h - 46, 36, 38, INK); px(g, cx - 16, Y + h - 44, 32, 36, "#3c4060"); door(g, cx, Y + h - 9, "#7a4420");
  const col = (x: number) => {
    const y0 = top + 6, y1 = Y + h - 8;
    px(g, x - 1, y0, 14, y1 - y0, INK); px(g, x, y0, 12, y1 - y0, "#e8ebf8");
    px(g, x, y0, 2, y1 - y0, "#ffffff"); for (const fx of [4, 7]) px(g, x + fx, y0, 1, y1 - y0, "#b4b8d4"); px(g, x + 10, y0, 2, y1 - y0, "#9ca0c0");
    for (const yy of [y0, y1 - 5]) { px(g, x - 3, yy, 18, 5, INK); px(g, x - 2, yy + 1, 16, 3, "#f8f8ff"); px(g, x - 2, yy + 3, 16, 1, "#b4b8d4"); }
  };
  for (const c of [4, 31, 56]) { col(X + c); col(X + w - c - 12); }
  for (let s = 0; s < 3; s++) { px(g, X - 6 - s * 2, Y + h - 8 + s * 3, w + 12 + s * 4, 4, INK); px(g, X - 5 - s * 2, Y + h - 8 + s * 3, w + 10 + s * 4, 2, ["#f8f8ff", "#e0e4f4", "#c8cce4"][s]); }
  px(g, cx - 9, Y + h - 8, 18, 9, "#b83038"); px(g, cx - 9, Y + h - 8, 1, 9, "#f0c030"); px(g, cx + 8, Y + h - 8, 1, 9, "#f0c030");
  plate(g, cx, top + 10, label, fontsReady);
}

// ---------------------------------------------------------------- static + animated layers

const TREES: [number, number][] = [];
for (let x = -1; x < COLS; x += 2) { TREES.push([x, 0]); TREES.push([x, 26]); }
for (let y = 2; y < 26; y += 2) { TREES.push([0, y]); TREES.push([46, y]); }
TREES.push([12, 12], [13, 14], [33, 12], [17, 21], [29, 22], [2, 17], [44, 12]);

const LAMPS: [number, number][] = [[3, 11], [8, 11], [13, 11], [34, 11], [39, 11], [44, 11], [17, 11], [30, 11], [17, 18], [30, 18], [3, 23], [44, 23]];

let cache: HTMLCanvasElement | null = null;
let cachedWithFonts = false;

function buildStatic(fontsReady: boolean) {
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  g.imageSmoothingEnabled = false;
  GLOWS.length = 0;
  for (let y = 0; y < ROWS; y++)
    for (let x = 0; x < COLS; x++) {
      const k = grid[y][x];
      if (k === "path") pathTile(g, x, y);
      else if (k === "plaza") plazaTile(g, x, y);
      else if (k === "flower") flowerTile(g, x, y);
      else if (k === "water" || k === "pond") waterBase(g, x, y, k);
      else grassTile(g, x, y);
    }
  // pond: rim stones, lily pads, reeds
  for (let y = 0; y < ROWS; y++)
    for (let x = 0; x < COLS; x++)
      if (grid[y][x] === "pond") {
        const e = edges(x, y, "pond"), X = x * TILE, Y = y * TILE;
        const stone = (sx: number, sy: number) => { const n = hash(sx, sy, 61); oval(g, sx, sy, 4, 3, INK); oval(g, sx, sy, 3, 2, n > 0.5 ? "#b0a890" : "#988e7c"); px(g, sx - 2, sy - 2, 3, 1, "#dcd4c0"); };
        for (let i = 3; i < 16; i += 7) {
          if (e.t) stone(X + i, Y - 1);
          if (e.b) stone(X + i, Y + 16);
          if (e.l) stone(X - 1, Y + i);
          if (e.r) stone(X + 16, Y + i);
        }
      }
  for (const [lx, ly, f] of [[86, 222, 1], [98, 230, 0], [168, 236, 1], [120, 246, 0], [152, 206, 0]]) {
    oval(g, lx, ly, 6, 3, "#2c6038"); oval(g, lx, ly - 1, 5, 2, "#58a850"); px(g, lx, ly - 1, 5, 1, P.w1); px(g, lx - 3, ly - 2, 3, 1, P.g0);
    if (f) { px(g, lx - 2, ly - 5, 5, 3, "#f8a0c0"); px(g, lx - 1, ly - 6, 3, 2, "#ffd8e8"); px(g, lx, ly - 4, 1, 1, "#f8d030"); }
  }
  for (const [rx, ry] of [[70, 238], [74, 236], [184, 200], [188, 203]]) { px(g, rx, ry - 14, 1, 16, P.g4); px(g, rx - 1, ry - 18, 3, 6, "#7a4a24"); px(g, rx + 2, ry - 8, 1, 9, P.g3); }
  // fountain basin: two stone steps
  const fx = 22 * TILE, fy = 13 * TILE, fw = 4 * TILE;
  for (const [o, c] of [[10, INK], [9, "#a8a0b0"], [6, "#e8e4ec"], [2, INK]] as const) {
    px(g, fx - o, fy - o, fw + o * 2, o, c); px(g, fx - o, fy + fw, fw + o * 2, o, c); px(g, fx - o, fy, o, fw, c); px(g, fx + fw, fy, o, fw, c);
  }
  for (const [qx, qy] of [[fx - 9, fy - 9], [fx + fw + 1, fy - 9], [fx - 9, fy + fw + 1], [fx + fw + 1, fy + fw + 1]]) { px(g, qx - 1, qy - 4, 10, 14, INK); px(g, qx, qy - 3, 8, 12, "#c8c4d0"); px(g, qx, qy - 3, 8, 3, "#f4f0f8"); }
  // hedges framing the plaza
  for (const [x0, x1] of [[17, 21], [26, 30]]) {
    const hx = x0 * TILE, hy = 19 * TILE, hw = (x1 - x0 + 1) * TILE;
    px(g, hx, hy + 14, hw + 3, 3, "rgba(20,34,40,0.28)");
    for (let i = 5; i < hw; i += 8) { disc(g, hx + i, hy + 8, 7, LEAVES[0][4]); }
    for (let i = 5; i < hw; i += 8) { disc(g, hx + i, hy + 8, 6, LEAVES[0][3]); disc(g, hx + i - 1, hy + 6, 4, LEAVES[0][2]); disc(g, hx + i - 2, hy + 4, 2, LEAVES[0][1]); if (hash(i, x0, 3) > 0.5) { px(g, hx + i + 1, hy + 8, 2, 2, "#f86878"); px(g, hx + i + 1, hy + 8, 1, 1, "#ffd8e0"); } }
  }
  // fenced garden
  for (const ry of [11 * TILE + 9, 14 * TILE + 7])
    for (let x = 34; x <= 44; x++) {
      px(g, x * TILE, ry, TILE, 3, INK); px(g, x * TILE, ry, TILE, 2, "#c08850"); px(g, x * TILE, ry + 4, TILE, 2, "#8a5a2a");
      px(g, x * TILE + 2, ry - 5, 5, 14, INK); px(g, x * TILE + 3, ry - 4, 3, 12, "#d09860"); px(g, x * TILE + 3, ry - 4, 1, 12, "#f0c088"); px(g, x * TILE + 4, ry - 6, 1, 1, INK);
    }
  for (const b of BUILDINGS) building(g, b, fontsReady);
  noticeBoard(g, 9 * TILE + 4, 8 * TILE - 4);
  crate(g, 34 * TILE + 2, 8 * TILE); crate(g, 35 * TILE + 2, 8 * TILE - 4); crate(g, 34 * TILE + 7, 8 * TILE - 12);
  barrel(g, 43 * TILE, 8 * TILE - 2); barrel(g, 44 * TILE - 2, 8 * TILE);
  stall(g, 3 * TILE + 2, 22 * TILE + 4, "#e04838"); stall(g, 11 * TILE - 4, 22 * TILE + 4, "#3870d0");
  for (const [x, y] of [[18, 11], [27, 11], [18, 17], [27, 17]]) bench(g, x * TILE + 4, y * TILE + 5);
  flowerBed(g, 17 * TILE + 4, 14 * TILE, 26); flowerBed(g, 29 * TILE - 14, 14 * TILE, 26);
  for (const [tx, ty] of [...TREES].sort((a, b) => a[1] - b[1])) {
    const n = hash(tx, ty, 71);
    tree(g, tx * TILE, ty * TILE - 6, n > 0.9 ? 2 : n > 0.68 ? 3 : n > 0.4 ? 1 : 0);
  }
  return c;
}

/** Deterministic smoke: each puff is a pure function of time. */
function smoke(g: G, X: number, Y: number, t: number) {
  for (let i = 0; i < 5; i++) {
    const age = (t / 3600 + i / 5) % 1;
    const r = 2 + age * 5;
    g.globalAlpha = 0.7 * (1 - age);
    disc(g, X + Math.sin(age * 6 + i) * 4 + age * 12, Y - age * 34, r, "#d8dce8");
    disc(g, X - 1 + Math.sin(age * 6 + i) * 4 + age * 12, Y - 1 - age * 34, r * 0.6, "#ffffff");
  }
  g.globalAlpha = 1;
}

/** `ticker` is a list of live P(pass) prices shown on the Exchange's facade. */
export function drawStatic(g: G, t: number, fontsReady: boolean, ticker: number[] = []) {
  if (!cache || (fontsReady && !cachedWithFonts)) {
    cache = buildStatic(fontsReady);
    cachedWithFonts = fontsReady;
  }
  g.drawImage(cache, 0, 0);
  for (let y = 0; y < ROWS; y++)
    for (let x = 0; x < COLS; x++) {
      const k = grid[y][x];
      if (k === "water" || k === "pond") waterLife(g, x, y, t);
      else if (k === "tall") tallTile(g, x, y, t);
    }
  // a duck doing laps of the pond
  const da = t / 5200, dx = 128 + Math.cos(da) * 44, dy = 222 + Math.sin(da) * 12, left = Math.sin(da) > 0;
  oval(g, dx, dy + 2, 7, 2, P.w0); oval(g, dx, dy, 5, 3, INK); oval(g, dx, dy - 0.5, 4, 2, "#fff8e8"); px(g, dx - 1, dy, 3, 1, "#d8c8a8");
  const hx = dx + (left ? -5 : 4); px(g, hx - 1, dy - 6, 5, 5, INK); px(g, hx, dy - 5, 3, 4, "#389858"); px(g, left ? hx - 2 : hx + 3, dy - 3, 2, 1, "#f8a028");
  // fountain: a stone bowl on a column with falling water
  const fx = 24 * TILE, fy = 15 * TILE;
  oval(g, fx, fy + 8, 15, 5, P.w0);
  px(g, fx - 4, fy - 6, 9, 14, INK); px(g, fx - 3, fy - 6, 7, 13, "#b8b4c4"); px(g, fx - 3, fy - 6, 2, 13, "#e8e4f0");
  oval(g, fx, fy - 7, 13, 4, INK); oval(g, fx, fy - 8, 12, 3, "#d0ccd8"); oval(g, fx, fy - 9, 10, 2, P.w1);
  px(g, fx - 1, fy - 22 - Math.round(Math.sin(t / 170) * 2), 3, 14, "#d8f2ff"); px(g, fx, fy - 24 - Math.round(Math.sin(t / 170) * 2), 1, 14, "#ffffff");
  for (let i = 0; i < 16; i++) {
    const f = (t / 800 + i / 16) % 1, a = (i * 2.4) % (Math.PI * 2);
    px(g, fx + Math.cos(a) * (4 + f * 14), fy - 10 - Math.sin(f * Math.PI) * 8 + f * 18 + Math.sin(a) * 4, 1, 2, i % 2 ? "#ffffff" : "#a8dcff");
  }
  for (const b of BUILDINGS) {
    if (b.style === "workshop" || b.style === "hall") smoke(g, b.x * TILE + b.w * TILE - 24, b.y * TILE - 16, t + b.x * 99);
    const cx = b.x * TILE + (b.w * TILE) / 2, by = (b.y + b.h) * TILE;
    if (b.style === "workshop") { // forge light and sparks
      const beat = (t / 900) % 1;
      px(g, cx - 1, by - 13, 3, 2, beat < 0.5 ? "#f89838" : "#e05828");
      if (beat < 0.35) for (let i = 0; i < 6; i++) px(g, cx + Math.cos(i * 1.1 + 3.3) * beat * 40, by - 13 - beat * 20 * Math.abs(Math.sin(i * 2 + 1)), 1, 1, "#ffe890");
    }
    if (b.style === "exchange") {
      const x0 = cx - 31, y0 = b.y * TILE + 34 + 20;
      ticker.slice(-15).forEach((p, i) => { const bh = Math.max(1, Math.round(p * 11)); px(g, x0 + 1 + i * 4, y0 + 12 - bh, 3, bh, p >= 0.5 ? "#50d878" : "#f06050"); px(g, x0 + 1 + i * 4, y0 + 12 - bh, 3, 1, "#ffffff"); });
      for (let i = 0; i < 62; i += 4) px(g, x0 + i, y0 + 6, 2, 1, "#4a5878");
    }
  }
  const court = BUILDINGS.find((b) => b.style === "court")!;
  flag(g, court.x * TILE - 18, court.y * TILE + 30, t, "#d84040"); flag(g, (court.x + court.w) * TILE + 10, court.y * TILE + 30, t, "#3870d0");
  for (const [lx, ly] of LAMPS) lamp(g, lx * TILE, ly * TILE, t);
  // butterflies
  for (let i = 0; i < 4; i++) {
    const bx = 560 + i * 31 + Math.sin(t / 900 + i * 2) * 18, by = 200 + Math.sin(t / 600 + i) * 12, w = Math.floor(t / 110 + i) % 2;
    const c = ["#f8f0ff", "#f8c838", "#78c8f8", "#f898b8"][i];
    px(g, bx - 1 - w, by, 1 + w, 2, c); px(g, bx + 1, by, 1 + w, 2, c); px(g, bx, by, 1, 3, INK);
  }
  // drifting cloud shadows
  for (let i = 0; i < 3; i++) {
    const cx = ((t / 90 + i * 330) % (W + 300)) - 150, cy = 60 + i * 140;
    oval(g, cx, cy, 80, 26, "rgba(30,40,80,0.06)"); oval(g, cx + 46, cy + 10, 56, 20, "rgba(30,40,80,0.06)");
  }
}

// ---------------------------------------------------------------- time of day

export type Sky = "auto" | "day" | "dusk" | "night";
/** 0 = full day, 1 = deep night. "auto" runs a four-minute day. */
export function darkness(sky: Sky, t: number) {
  if (sky !== "auto") return { day: 0, dusk: 0.5, night: 1 }[sky];
  const f = (t % 240000) / 240000;
  return f < 0.55 ? 0 : f < 0.65 ? (f - 0.55) * 10 : f < 0.9 ? 1 : 1 - (f - 0.9) * 10;
}

/** Tints the finished frame and lights windows, lamps and fireflies. */
export function drawSky(g: G, t: number, d: number) {
  if (d <= 0) return;
  g.globalCompositeOperation = "multiply";
  g.globalAlpha = 1;
  px(g, 0, 0, W, H, d < 0.5 ? mix("#ffffff", "#f8b088", d * 2) : mix("#f8b088", "#5460a8", (d - 0.5) * 2));
  g.globalCompositeOperation = "lighter";
  g.globalAlpha = d;
  for (const [x, y, w, h] of GLOWS) { px(g, x, y, w, h, "#a86c20"); px(g, x - 2, y - 2, w + 4, h + 4, "#2c1c08"); }
  for (const [lx, ly] of LAMPS) { const x = lx * TILE + 8, y = ly * TILE - 8; const r = 30 + Math.round(Math.sin(t / 260 + lx) * 1); disc(g, x, y, r, "#241808"); disc(g, x, y, r * 0.66, "#302010"); disc(g, x, y, r * 0.33, "#4c3414"); }
  g.globalCompositeOperation = "source-over";
  for (let i = 0; i < 22; i++) {
    const a = Math.sin(t / 700 + i * 1.9);
    if (a > 0.1) px(g, 40 + hash(i, 1, 81) * 690 + Math.sin(t / 1900 + i) * 14, 40 + hash(i, 2, 82) * 370 + Math.cos(t / 1500 + i) * 9, 1, 1, "#e8ff90");
  }
  g.globalAlpha = 1;
}

export function zonePoint(d: District, seed: number): { x: number; y: number } {
  const z = ZONES[d] ?? ZONES.home;
  for (let i = 0; i < 40; i++) {
    const tx = z.x0 + Math.floor(hash(seed, i, 11) * (z.x1 - z.x0 + 1));
    const ty = z.y0 + Math.floor(hash(seed, i, 13) * (z.y1 - z.y0 + 1));
    const k = grid[ty]?.[tx];
    const nearFountain = tx >= 21 && tx <= 26 && ty >= 12 && ty <= 17;
    if ((k === "path" || k === "plaza") && !nearFountain) {
      return { x: tx * TILE + 8 + Math.round((hash(seed, i, 17) - 0.5) * 6), y: ty * TILE + 12 + Math.round((hash(seed, i, 19) - 0.5) * 4) };
    }
  }
  return { x: (z.x0 + 1) * TILE, y: (z.y0 + 1) * TILE };
}
