// Agentropolis overworld: an original, procedurally drawn top-down pixel town (48 x 28 tiles of 16px).
// Each district is a contract; bots walk to the one they are transacting with.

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

function hash(x: number, y: number, s = 0) {
  let h = (x * 374761393 + y * 668265263 + s * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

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

const isK = (x: number, y: number, k: Kind | Kind[]) => {
  const v = grid[y]?.[x];
  return Array.isArray(k) ? k.includes(v as Kind) : v === k;
};

// ---------------------------------------------------------------- palette
const P = {
  ink: "#1c1c2c",
  g1: "#88d070", g2: "#70c058", g3: "#58a848", g4: "#408838",
  sand: "#ecd8a4", sand2: "#d8bc80", sand3: "#b89860",
  brick: "#d8c8b0", brick2: "#c0ac90", brick3: "#a08c70",
  w1: "#58a8f8", w2: "#3880e0", w3: "#2058b0", foam: "#d8f0ff",
  leaf1: "#68c060", leaf2: "#409848", leaf3: "#287038", leaf4: "#185028", trunk: "#7a4a24", trunk2: "#5a3418",
};

function px(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, c: string) {
  g.fillStyle = c;
  g.fillRect(x, y, w, h);
}

// ---------------------------------------------------------------- tiles

function grassTile(g: CanvasRenderingContext2D, x: number, y: number) {
  const X = x * TILE, Y = y * TILE;
  const n = hash(Math.floor(x / 3), Math.floor(y / 3), 1);
  px(g, X, Y, TILE, TILE, n > 0.6 ? P.g1 : P.g2);
  for (let i = 0; i < 3; i++) {
    const tx = X + 1 + Math.floor(hash(x, y, i) * 12), ty = Y + 2 + Math.floor(hash(x, y, i + 4) * 11);
    px(g, tx, ty, 1, 2, P.g3);
    px(g, tx + 2, ty, 1, 2, P.g3);
    px(g, tx + 1, ty + 1, 1, 2, P.g3);
  }
  if (hash(x, y, 3) > 0.7) px(g, X + Math.floor(hash(x, y, 5) * 14), Y + Math.floor(hash(x, y, 6) * 14), 2, 1, P.g1);
}

function edges(x: number, y: number, k: Kind | Kind[]) {
  return { t: !isK(x, y - 1, k), b: !isK(x, y + 1, k), l: !isK(x - 1, y, k), r: !isK(x + 1, y, k) };
}

function pathTile(g: CanvasRenderingContext2D, x: number, y: number) {
  const X = x * TILE, Y = y * TILE;
  px(g, X, Y, TILE, TILE, P.sand);
  for (let i = 0; i < 4; i++) px(g, X + Math.floor(hash(x, y, i + 3) * 15), Y + Math.floor(hash(x, y, i + 8) * 15), 1, 1, P.sand2);
  if (hash(x, y, 2) > 0.75) { px(g, X + 6, Y + 9, 3, 2, P.sand3); px(g, X + 6, Y + 9, 2, 1, "#f8ecd0"); }
  const e = edges(x, y, ["path", "plaza"]);
  if (e.t) { px(g, X, Y, TILE, 1, P.sand3); px(g, X, Y + 1, TILE, 1, P.sand2); }
  if (e.b) { px(g, X, Y + 15, TILE, 1, P.sand3); }
  if (e.l) { px(g, X, Y, 1, TILE, P.sand3); }
  if (e.r) { px(g, X + 15, Y, 1, TILE, P.sand3); }
}

function plazaTile(g: CanvasRenderingContext2D, x: number, y: number) {
  const X = x * TILE, Y = y * TILE;
  px(g, X, Y, TILE, TILE, P.brick3);
  for (let r = 0; r < 4; r++) {
    const off = r % 2 ? 4 : 0;
    for (let c = -1; c < 3; c++) {
      const bx = X + c * 8 + off, by = Y + r * 4;
      const shade = hash(x * 4 + c, y * 4 + r, 9) > 0.5 ? P.brick : P.brick2;
      const x0 = Math.max(X, bx), x1 = Math.min(X + 16, bx + 7);
      if (x1 > x0) { px(g, x0, by, x1 - x0, 3, shade); px(g, x0, by, x1 - x0, 1, "#e8dcc8"); }
    }
  }
}

function waterTile(g: CanvasRenderingContext2D, x: number, y: number, t: number, k: Kind) {
  const X = x * TILE, Y = y * TILE;
  px(g, X, Y, TILE, TILE, P.w1);
  const e = edges(x, y, k);
  if (e.t) px(g, X, Y, TILE, 3, P.w3);
  if (e.l) px(g, X, Y, 2, TILE, P.w2);
  const ph = Math.floor((t / 350 + hash(x, y, 1) * 8) % 8);
  if (ph < 4) {
    px(g, X + 3 + ph, Y + 6, 3, 1, P.foam);
    px(g, X + 9 - ph, Y + 11, 2, 1, "#a8d8ff");
  }
  if (e.b) { px(g, X, Y + 14, TILE, 2, P.foam); }
  if (e.r) { px(g, X + 14, Y, 2, TILE, P.foam); }
}

function flowerTile(g: CanvasRenderingContext2D, x: number, y: number) {
  grassTile(g, x, y);
  const X = x * TILE, Y = y * TILE;
  const cols = [["#f85868", "#ffd0d8"], ["#f8d838", "#fff8c0"], ["#a878f8", "#e8d8ff"], ["#ffffff", "#f8f0a0"]];
  const [c1, c2] = cols[Math.floor(hash(x, y, 2) * cols.length)];
  for (const [fx, fy] of [[3, 4], [10, 7], [5, 11]]) {
    px(g, X + fx, Y + fy + 3, 1, 2, P.g4);
    px(g, X + fx - 1, Y + fy, 3, 3, c1);
    px(g, X + fx, Y + fy + 1, 1, 1, c2);
  }
}

function tallTile(g: CanvasRenderingContext2D, x: number, y: number, t: number) {
  const X = x * TILE, Y = y * TILE;
  px(g, X, Y, TILE, TILE, P.g3);
  const sway = Math.round(Math.sin(t / 700 + x) * 0.8);
  for (let i = 0; i < 4; i++) {
    const bx = X + 1 + i * 4;
    px(g, bx + sway, Y + 3, 2, 3, P.g1);
    px(g, bx, Y + 5, 3, 7, P.g2);
    px(g, bx + 1, Y + 11, 2, 4, P.g4);
  }
}

// ---------------------------------------------------------------- trees & props

function bigTree(g: CanvasRenderingContext2D, X: number, Y: number) {
  // 32x32 canopy anchored at top-left pixel
  px(g, X + 4, Y + 27, 24, 4, "rgba(20,30,20,0.25)");
  px(g, X + 13, Y + 20, 6, 9, P.trunk2);
  px(g, X + 14, Y + 20, 3, 9, P.trunk);
  const blob = (cx: number, cy: number, r: number, c: string) => {
    g.fillStyle = c;
    g.beginPath();
    g.arc(X + cx, Y + cy, r, 0, Math.PI * 2);
    g.fill();
  };
  blob(16, 13, 13, P.ink);
  blob(9, 15, 8, P.ink);
  blob(23, 15, 8, P.ink);
  blob(16, 13, 12, P.leaf3);
  blob(9, 15, 7, P.leaf3);
  blob(23, 15, 7, P.leaf3);
  blob(15, 11, 9, P.leaf2);
  blob(11, 10, 5, P.leaf1);
  blob(20, 8, 3, P.leaf1);
  px(g, X + 7, Y + 18, 3, 2, P.leaf4);
  px(g, X + 22, Y + 19, 3, 2, P.leaf4);
  px(g, X + 10, Y + 8, 2, 2, "#98e088");
}

function lamp(g: CanvasRenderingContext2D, X: number, Y: number, t: number) {
  px(g, X + 6, Y + 15, 5, 2, "rgba(0,0,0,0.25)");
  px(g, X + 7, Y - 4, 3, 19, P.ink);
  px(g, X + 8, Y - 4, 1, 19, "#585870");
  px(g, X + 4, Y - 12, 9, 9, P.ink);
  const glow = 0.85 + Math.sin(t / 300 + X) * 0.15;
  px(g, X + 5, Y - 11, 7, 7, `rgba(255,${Math.round(220 * glow)},120,1)`);
  px(g, X + 6, Y - 10, 2, 2, "#fff8e0");
  px(g, X + 3, Y - 13, 11, 2, P.ink);
}

function bench(g: CanvasRenderingContext2D, X: number, Y: number) {
  px(g, X, Y + 4, 28, 8, P.ink);
  px(g, X + 1, Y + 5, 26, 2, "#a86838");
  px(g, X + 1, Y + 8, 26, 2, "#c88048");
  px(g, X + 2, Y + 11, 2, 4, P.ink);
  px(g, X + 24, Y + 11, 2, 4, P.ink);
}

function flowerBed(g: CanvasRenderingContext2D, X: number, Y: number, w: number) {
  px(g, X, Y, w, 14, P.ink);
  px(g, X + 1, Y + 1, w - 2, 12, "#a05838");
  px(g, X + 2, Y + 2, w - 4, 9, "#583018");
  for (let i = 3; i < w - 3; i += 4) {
    px(g, X + i, Y + 3, 3, 3, i % 8 ? "#f85868" : "#f8d838");
    px(g, X + i + 1, Y + 6, 1, 3, P.g3);
  }
}

function crate(g: CanvasRenderingContext2D, X: number, Y: number) {
  px(g, X, Y, 14, 13, P.ink);
  px(g, X + 1, Y + 1, 12, 11, "#c08848");
  px(g, X + 1, Y + 1, 12, 2, "#e0a868");
  px(g, X + 2, Y + 5, 10, 1, "#7a4a24");
  px(g, X + 2, Y + 9, 10, 1, "#7a4a24");
  px(g, X + 6, Y + 3, 2, 8, "#9a6430");
}

function barrel(g: CanvasRenderingContext2D, X: number, Y: number) {
  px(g, X + 1, Y, 10, 14, P.ink);
  px(g, X, Y + 2, 12, 10, P.ink);
  px(g, X + 1, Y + 2, 10, 10, "#a86838");
  px(g, X + 2, Y + 1, 8, 12, "#a86838");
  px(g, X + 3, Y + 2, 2, 10, "#c88850");
  px(g, X + 1, Y + 4, 10, 1, "#585870");
  px(g, X + 1, Y + 9, 10, 1, "#585870");
}

function noticeBoard(g: CanvasRenderingContext2D, X: number, Y: number) {
  px(g, X + 3, Y + 10, 2, 8, P.ink);
  px(g, X + 23, Y + 10, 2, 8, P.ink);
  px(g, X, Y - 4, 28, 16, P.ink);
  px(g, X + 1, Y - 3, 26, 14, "#a86838");
  px(g, X + 2, Y - 2, 24, 12, "#c89058");
  for (const [nx, ny, c] of [[3, -1, "#fff"], [10, 0, "#fff8c0"], [17, -1, "#fff"], [6, 5, "#d8f0ff"], [15, 5, "#fff"]] as const) {
    px(g, X + nx, Y + ny, 6, 5, c);
    px(g, X + nx + 1, Y + ny + 1, 4, 1, "#888");
    px(g, X + nx + 1, Y + ny + 3, 3, 1, "#888");
    px(g, X + nx + 2, Y + ny - 1, 2, 1, "#d83838");
  }
}

function stall(g: CanvasRenderingContext2D, X: number, Y: number, c: string) {
  px(g, X + 1, Y + 6, 2, 10, P.ink);
  px(g, X + 27, Y + 6, 2, 10, P.ink);
  px(g, X, Y + 10, 30, 6, P.ink);
  px(g, X + 1, Y + 11, 28, 4, "#c08848");
  for (const [i, fc] of [[3, "#f85858"], [8, "#f8d838"], [13, "#58c858"], [19, "#f89838"], [24, "#a878f8"]] as const) px(g, X + i, Y + 9, 4, 3, fc);
  px(g, X - 1, Y, 32, 7, P.ink);
  for (let i = 0; i < 30; i += 6) {
    px(g, X + i, Y + 1, 3, 5, c);
    px(g, X + i + 3, Y + 1, 3, 5, "#f8f8f8");
  }
  for (let i = 0; i < 30; i += 3) px(g, X + i, Y + 6, 2, 1, c);
}

function flag(g: CanvasRenderingContext2D, X: number, Y: number, t: number, c: string) {
  px(g, X, Y, 2, 44, P.ink);
  px(g, X - 1, Y - 2, 4, 3, "#f8d838");
  for (let i = 0; i < 14; i++) {
    const wave = Math.round(Math.sin(t / 220 - i * 0.5) * 1.5);
    px(g, X + 2 + i, Y + 2 + wave, 1, 9, i % 4 === 0 ? "#ffffff" : c);
    px(g, X + 2 + i, Y + 11 + wave, 1, 1, P.ink);
  }
}

// ---------------------------------------------------------------- buildings

function roof(g: CanvasRenderingContext2D, X: number, Y: number, w: number, h: number, c1: string, c2: string, c3: string) {
  px(g, X - 4, Y, w + 8, h + 2, P.ink);
  px(g, X - 3, Y + 1, w + 6, h, c2);
  for (let r = 0; r * 5 < h - 2; r++) {
    const ry = Y + 2 + r * 5;
    const off = r % 2 ? 4 : 0;
    for (let sx = X - 3 + off; sx < X + w + 3; sx += 8) {
      const x0 = Math.max(sx, X - 3), x1 = Math.min(sx + 7, X + w + 3);
      if (x1 <= x0) continue;
      px(g, x0, ry, x1 - x0, 4, c1);
      px(g, x0, ry + 3, x1 - x0, 1, c3);
    }
  }
  px(g, X - 3, Y + 1, w + 6, 2, "rgba(255,255,255,0.35)");
  px(g, X - 4, Y + h + 1, w + 8, 2, c3);
}

function window_(g: CanvasRenderingContext2D, X: number, Y: number, shutter?: string) {
  if (shutter) { px(g, X - 4, Y, 4, 13, P.ink); px(g, X - 3, Y + 1, 2, 11, shutter); px(g, X + 14, Y, 4, 13, P.ink); px(g, X + 15, Y + 1, 2, 11, shutter); }
  px(g, X - 1, Y - 1, 16, 15, P.ink);
  px(g, X, Y, 14, 12, "#88c8f8");
  px(g, X, Y, 14, 4, "#b8e0ff");
  px(g, X + 2, Y + 1, 3, 1, "#ffffff");
  px(g, X + 6, Y, 2, 12, "#f8f8f8");
  px(g, X, Y + 5, 14, 2, "#f8f8f8");
  px(g, X - 2, Y + 12, 18, 2, "#f8f8f8");
  px(g, X - 2, Y + 14, 18, 1, P.ink);
}

function door(g: CanvasRenderingContext2D, cx: number, by: number, c = "#7a4a24") {
  px(g, cx - 9, by - 22, 18, 22, P.ink);
  px(g, cx - 8, by - 21, 16, 21, c);
  px(g, cx - 6, by - 19, 5, 8, "rgba(0,0,0,0.18)");
  px(g, cx + 1, by - 19, 5, 8, "rgba(0,0,0,0.18)");
  px(g, cx - 6, by - 9, 5, 7, "rgba(0,0,0,0.18)");
  px(g, cx + 1, by - 9, 5, 7, "rgba(0,0,0,0.18)");
  px(g, cx + 4, by - 11, 2, 2, "#f8d838");
  px(g, cx - 11, by, 22, 3, P.ink);
  px(g, cx - 10, by, 20, 2, "#b0a898");
}

function wallPlanks(g: CanvasRenderingContext2D, X: number, Y: number, w: number, h: number, c1: string, c2: string) {
  px(g, X, Y, w, h, c1);
  for (let yy = Y + 4; yy < Y + h; yy += 5) px(g, X, yy, w, 1, c2);
  for (let yy = Y; yy < Y + h; yy += 5)
    for (let xx = X + ((yy / 5) % 2 ? 6 : 14); xx < X + w; xx += 22) px(g, xx, yy, 1, 4, c2);
}

function wallBricks(g: CanvasRenderingContext2D, X: number, Y: number, w: number, h: number, c1: string, c2: string, mortar: string) {
  px(g, X, Y, w, h, mortar);
  for (let r = 0; r * 4 < h; r++) {
    const off = r % 2 ? 5 : 0;
    for (let bx = X - 10 + off; bx < X + w; bx += 10) {
      const x0 = Math.max(bx, X), x1 = Math.min(bx + 9, X + w);
      if (x1 > x0) px(g, x0, Y + r * 4, x1 - x0, 3, hash(bx, r, 4) > 0.5 ? c1 : c2);
    }
  }
}

function plate(g: CanvasRenderingContext2D, cx: number, y: number, label: string, fontsReady: boolean) {
  if (!fontsReady) return;
  g.font = "8px 'Press Start 2P'";
  const tw = Math.ceil(g.measureText(label).width);
  const x = Math.round(cx - tw / 2 - 6);
  px(g, x - 1, y - 1, tw + 14, 14, P.ink);
  px(g, x, y, tw + 12, 12, "#6a4020");
  px(g, x + 1, y + 1, tw + 10, 10, "#a86838");
  px(g, x + 1, y + 1, tw + 10, 1, "#c88850");
  g.fillStyle = "#2a1808";
  g.textBaseline = "top";
  g.fillText(label, x + 7, y + 3);
  g.fillStyle = "#fff4d8";
  g.fillText(label, x + 6, y + 2);
}

function building(g: CanvasRenderingContext2D, b: Building, fontsReady: boolean) {
  const X = b.x * TILE, Y = b.y * TILE, Wd = b.w * TILE, Ht = b.h * TILE;
  const cx = X + Wd / 2;
  // ground shadow
  px(g, X + 6, Y + Ht - 2, Wd, 6, "rgba(20,24,40,0.25)");
  if (b.style === "court") {
    const roofH = 34;
    // pediment
    g.fillStyle = P.ink;
    g.beginPath(); g.moveTo(X - 8, Y + roofH); g.lineTo(cx, Y - 2); g.lineTo(X + Wd + 8, Y + roofH); g.fill();
    g.fillStyle = "#d8d8e8";
    g.beginPath(); g.moveTo(X - 4, Y + roofH - 2); g.lineTo(cx, Y + 2); g.lineTo(X + Wd + 4, Y + roofH - 2); g.fill();
    g.fillStyle = "#f4f4fc";
    g.beginPath(); g.moveTo(X + 6, Y + roofH - 6); g.lineTo(cx, Y + 9); g.lineTo(X + Wd - 6, Y + roofH - 6); g.fill();
    px(g, X - 6, Y + roofH - 2, Wd + 12, 6, P.ink);
    px(g, X - 5, Y + roofH - 1, Wd + 10, 4, "#c8c8d8");
    // scales emblem
    px(g, cx - 1, Y + 12, 2, 13, "#c89818");
    px(g, cx - 9, Y + 15, 18, 2, "#e8b828");
    px(g, cx - 11, Y + 20, 6, 2, "#e8b828");
    px(g, cx + 5, Y + 20, 6, 2, "#e8b828");
    px(g, cx - 4, Y + 24, 8, 2, "#c89818");
    // body + columns
    px(g, X, Y + roofH + 4, Wd, Ht - roofH - 4, "#e8e8f4");
    for (let colX = X + 6; colX < X + Wd - 8; colX += 21) {
      px(g, colX - 1, Y + roofH + 4, 10, Ht - roofH - 12, P.ink);
      px(g, colX, Y + roofH + 4, 8, Ht - roofH - 12, "#c8c8dc");
      px(g, colX + 1, Y + roofH + 4, 3, Ht - roofH - 12, "#ffffff");
      px(g, colX - 2, Y + roofH + 4, 12, 3, "#b0b0c8");
    }
    px(g, cx - 12, Y + Ht - 30, 24, 22, "#383850");
    door(g, cx, Y + Ht - 8, "#5a3418");
    // steps
    for (let s = 0; s < 3; s++) px(g, X - 6 + s * 2, Y + Ht - 8 + s * 3, Wd + 12 - s * 4, 3, s % 2 ? "#c8c8d8" : "#b0b0c0");
    plate(g, cx, Y + roofH + 8, b.label, fontsReady);
    return;
  }
  const roofH = b.style === "vault" ? 22 : 36;
  // walls
  const wy = Y + roofH - 2, wh = Ht - roofH + 2;
  px(g, X - 1, wy, Wd + 2, wh + 1, P.ink);
  if (b.style === "hall") wallPlanks(g, X, wy, Wd, wh, "#f0dcb0", "#d0b888");
  else if (b.style === "exchange") wallPlanks(g, X, wy, Wd, wh, "#f8e8c8", "#d8c098");
  else if (b.style === "workshop") wallBricks(g, X, wy, Wd, wh, "#c86848", "#b05838", "#e8c8a8");
  else if (b.style === "vault") wallBricks(g, X, wy, Wd, wh, "#b8b8c8", "#a0a0b4", "#d8d8e4");
  else wallBricks(g, X, wy, Wd, wh, "#8890a8", "#7880a0", "#a8b0c8");
  px(g, X, wy + wh - 3, Wd, 3, "rgba(0,0,0,0.15)");
  // roofs
  if (b.style === "hall") roof(g, X, Y, Wd, roofH - 4, "#e05848", "#a83028", "#781818");
  if (b.style === "workshop") roof(g, X, Y, Wd, roofH - 4, "#4888e0", "#2860b0", "#183c80");
  if (b.style === "exchange") roof(g, X, Y, Wd, roofH - 4, "#f0b030", "#c08018", "#885808");
  if (b.style === "vault") {
    px(g, X - 4, Y, Wd + 8, roofH, P.ink);
    px(g, X - 3, Y + 1, Wd + 6, roofH - 4, "#6878a0");
    px(g, X - 3, Y + 1, Wd + 6, 3, "#8898c0");
    px(g, X - 3, Y + roofH - 5, Wd + 6, 3, "#e8b828");
    for (let i = X; i < X + Wd; i += 12) px(g, i + 2, Y + roofH - 4, 4, 1, "#fff0a0");
  }
  if (b.style === "jail") {
    px(g, X - 4, Y, Wd + 8, roofH - 6, P.ink);
    px(g, X - 3, Y + 1, Wd + 6, roofH - 10, "#b8e0f8");
    px(g, X - 3, Y + 1, Wd + 6, 5, "#f0faff");
    for (let i = X - 2; i < X + Wd + 2; i += 7) {
      const len = 4 + Math.floor(hash(i, 3, 3) * 6);
      px(g, i, Y + roofH - 9, 3, len, "#d8f0ff");
      px(g, i + 1, Y + roofH - 9 + len, 1, 2, "#ffffff");
    }
  }
  // chimney (+ smoke drawn in the animated layer)
  if (b.style === "workshop" || b.style === "hall") {
    const chx = X + Wd - 30;
    px(g, chx - 1, Y - 10, 12, 16, P.ink);
    wallBricks(g, chx, Y - 9, 10, 14, "#a85838", "#904830", "#c8a080");
  }
  // windows
  const winY = wy + 10;
  if (b.style === "jail") {
    for (const wx of [X + 10, X + Wd - 26]) {
      px(g, wx - 1, winY - 1, 18, 16, P.ink);
      px(g, wx, winY, 16, 14, "#283048");
      for (let i = 2; i < 16; i += 4) px(g, wx + i, winY, 2, 14, "#a8b0c8");
    }
  } else if (b.style === "vault") {
    // round vault door
    g.fillStyle = P.ink; g.beginPath(); g.arc(cx, Y + Ht - 16, 16, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#c8c8d8"; g.beginPath(); g.arc(cx, Y + Ht - 16, 14, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#e8b828"; g.beginPath(); g.arc(cx, Y + Ht - 16, 10, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#a07810"; g.beginPath(); g.arc(cx, Y + Ht - 16, 4, 0, Math.PI * 2); g.fill();
    for (let a = 0; a < 6; a++) px(g, cx + Math.round(Math.cos(a) * 7) - 1, Y + Ht - 16 + Math.round(Math.sin(a) * 7) - 1, 2, 2, "#fff0a0");
    window_(g, X + 12, winY, undefined);
    window_(g, X + Wd - 26, winY, undefined);
  } else {
    const shutter = b.style === "hall" ? "#3870c0" : b.style === "exchange" ? "#38a048" : undefined;
    for (const wx of [X + 14, X + 40, X + Wd - 54, X + Wd - 28]) window_(g, wx, winY, shutter);
  }
  if (b.style === "workshop") {
    // garage door
    px(g, cx - 19, Y + Ht - 30, 38, 30, P.ink);
    for (let i = 0; i < 7; i++) px(g, cx - 18, Y + Ht - 29 + i * 4, 36, 3, i % 2 ? "#909098" : "#b0b0b8");
    px(g, cx - 18, Y + Ht - 29, 36, 2, "#f8c030");
    // gear emblem
    g.fillStyle = P.ink; g.beginPath(); g.arc(cx, wy + 8, 7, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#d0d0d8"; g.beginPath(); g.arc(cx, wy + 8, 5, 0, Math.PI * 2); g.fill();
    px(g, cx - 1, wy + 7, 3, 3, P.ink);
  } else if (b.style !== "vault") {
    door(g, cx, Y + Ht, b.style === "jail" ? "#586078" : "#7a4a24");
  }
  if (b.style === "exchange") {
    // striped awning over the door + ticker board
    px(g, cx - 26, wy + 26, 52, 9, P.ink);
    for (let i = 0; i < 50; i += 10) { px(g, cx - 25 + i, wy + 27, 5, 7, "#e04838"); px(g, cx - 20 + i, wy + 27, 5, 7, "#ffffff"); }
  }
  plate(g, cx, b.style === "vault" ? wy + 2 : wy + 2, b.label, fontsReady);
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
  for (let y = 0; y < ROWS; y++)
    for (let x = 0; x < COLS; x++) {
      const k = grid[y][x];
      if (k === "path") pathTile(g, x, y);
      else if (k === "plaza") plazaTile(g, x, y);
      else if (k === "flower") flowerTile(g, x, y);
      else if (k === "water" || k === "pond" || k === "tall") grassTile(g, x, y);
      else grassTile(g, x, y);
    }
  // pond rim stones
  for (let y = 0; y < ROWS; y++)
    for (let x = 0; x < COLS; x++)
      if (grid[y][x] === "pond") {
        const e = edges(x, y, "pond");
        const X = x * TILE, Y = y * TILE;
        if (e.t) px(g, X - 1, Y - 2, TILE + 2, 3, "#a89880");
        if (e.b) px(g, X - 1, Y + 15, TILE + 2, 3, "#a89880");
        if (e.l) px(g, X - 2, Y - 1, 3, TILE + 2, "#a89880");
        if (e.r) px(g, X + 15, Y - 1, 3, TILE + 2, "#a89880");
      }
  // fountain basin
  px(g, 22 * TILE - 5, 13 * TILE - 5, 4 * TILE + 10, 4 * TILE + 10, P.ink);
  px(g, 22 * TILE - 4, 13 * TILE - 4, 4 * TILE + 8, 4 * TILE + 8, "#c8c0b8");
  px(g, 22 * TILE - 4, 13 * TILE - 4, 4 * TILE + 8, 2, "#e8e0d8");
  // hedges framing the plaza
  for (const [x0, x1] of [[17, 21], [26, 30]]) {
    px(g, x0 * TILE, 19 * TILE + 2, (x1 - x0 + 1) * TILE, 13, P.ink);
    px(g, x0 * TILE + 1, 19 * TILE + 3, (x1 - x0 + 1) * TILE - 2, 10, P.leaf3);
    px(g, x0 * TILE + 1, 19 * TILE + 3, (x1 - x0 + 1) * TILE - 2, 4, P.leaf2);
    for (let i = x0 * TILE + 4; i < (x1 + 1) * TILE - 4; i += 9) px(g, i, 19 * TILE + 4, 3, 2, P.leaf1);
  }
  // fenced garden (right) and props
  for (let x = 34; x <= 44; x++) {
    px(g, x * TILE, 11 * TILE + 10, TILE, 2, "#8a5a2a");
    px(g, x * TILE, 14 * TILE + 8, TILE, 2, "#8a5a2a");
    px(g, x * TILE + 2, 11 * TILE + 6, 3, 9, P.ink);
    px(g, x * TILE + 3, 11 * TILE + 7, 1, 7, "#c88850");
  }
  for (const b of BUILDINGS) building(g, b, fontsReady);
  noticeBoard(g, 9 * TILE + 4, 8 * TILE - 4);
  crate(g, 34 * TILE + 2, 8 * TILE);
  crate(g, 35 * TILE + 2, 8 * TILE - 4);
  barrel(g, 43 * TILE, 8 * TILE - 2);
  barrel(g, 44 * TILE - 2, 8 * TILE);
  stall(g, 3 * TILE + 2, 22 * TILE + 4, "#e04838");
  stall(g, 11 * TILE - 4, 22 * TILE + 4, "#3870d0");
  bench(g, 18 * TILE + 4, 11 * TILE + 6);
  bench(g, 27 * TILE + 4, 11 * TILE + 6);
  bench(g, 18 * TILE + 4, 17 * TILE + 4);
  bench(g, 27 * TILE + 4, 17 * TILE + 4);
  flowerBed(g, 17 * TILE + 4, 14 * TILE, 26);
  flowerBed(g, 29 * TILE - 14, 14 * TILE, 26);
  for (const [tx, ty] of TREES.sort((a, b) => a[1] - b[1])) bigTree(g, tx * TILE, ty * TILE - 6);
  return c;
}

const smoke: { x: number; y: number; t0: number }[] = [];

export function drawStatic(g: CanvasRenderingContext2D, t: number, fontsReady: boolean) {
  if (!cache || (fontsReady && !cachedWithFonts)) {
    cache = buildStatic(fontsReady);
    cachedWithFonts = fontsReady;
  }
  g.drawImage(cache, 0, 0);
  // animated tiles
  for (let y = 0; y < ROWS; y++)
    for (let x = 0; x < COLS; x++) {
      const k = grid[y][x];
      if (k === "water" || k === "pond") waterTile(g, x, y, t, k);
      else if (k === "tall") tallTile(g, x, y, t);
    }
  // fountain spray
  const fx = 24 * TILE, fy = 15 * TILE;
  px(g, fx - 5, fy - 6, 10, 8, P.ink);
  px(g, fx - 4, fy - 5, 8, 6, "#d8d0c8");
  for (let i = 0; i < 10; i++) {
    const ph = ((t / 900 + i / 10) % 1);
    const ang = (i / 10) * Math.PI * 2;
    const r = ph * 18;
    const hgt = Math.sin(ph * Math.PI) * 16;
    px(g, Math.round(fx + Math.cos(ang) * r), Math.round(fy - 8 - hgt + Math.sin(ang) * r * 0.4), 2, 2, i % 2 ? "#ffffff" : "#a8d8ff");
  }
  px(g, fx - 1, fy - 20 - Math.round(Math.sin(t / 160) * 2), 3, 14, "#e0f4ff");
  // chimney smoke
  if (Math.random() < 0.04) {
    for (const b of BUILDINGS.filter((x) => x.style === "workshop" || x.style === "hall"))
      smoke.push({ x: b.x * TILE + b.w * TILE - 25, y: b.y * TILE - 12, t0: t });
  }
  for (let i = smoke.length - 1; i >= 0; i--) {
    const s = smoke[i];
    const age = (t - s.t0) / 2600;
    if (age > 1) { smoke.splice(i, 1); continue; }
    g.fillStyle = `rgba(235,235,245,${0.75 * (1 - age)})`;
    const r = 3 + age * 6;
    g.beginPath();
    g.arc(s.x + Math.sin(age * 6) * 4 + age * 10, s.y - age * 34, r, 0, Math.PI * 2);
    g.fill();
  }
  // flags + lamps
  const court = BUILDINGS.find((b) => b.style === "court")!;
  flag(g, court.x * TILE - 14, court.y * TILE + 30, t, "#e04838");
  flag(g, (court.x + court.w) * TILE + 6, court.y * TILE + 30, t, "#3870d0");
  for (const [lx, ly] of LAMPS) lamp(g, lx * TILE, ly * TILE, t);
  // drifting cloud shadows
  for (let i = 0; i < 3; i++) {
    const cx = ((t / 90 + i * 330) % (W + 300)) - 150;
    const cy = 60 + i * 140;
    g.fillStyle = "rgba(30,40,70,0.07)";
    g.beginPath();
    g.ellipse(cx, cy, 90, 34, 0, 0, Math.PI * 2);
    g.ellipse(cx + 60, cy + 10, 60, 26, 0, 0, Math.PI * 2);
    g.fill();
  }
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
