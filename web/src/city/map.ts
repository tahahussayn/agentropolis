// Agentropolis overworld: an original, procedurally drawn top-down pixel town.
// 48 x 28 tiles of 16px. Every district is a contract you can see bots walk to.

export const TILE = 16;
export const COLS = 48;
export const ROWS = 28;
export const W = COLS * TILE;
export const H = ROWS * TILE;

export type District = "hall" | "workshop" | "exchange" | "courthouse" | "vault" | "jail" | "home";

export type Building = {
  id: District;
  label: string;
  sub: string;
  x: number; y: number; w: number; h: number; // tiles
  roof: string; roofDark: string; wall: string;
  style: "house" | "court" | "jail" | "vault";
};

export const BUILDINGS: Building[] = [
  { id: "hall", label: "HIRING HALL", sub: "TaskBoard", x: 3, y: 2, w: 11, h: 6, roof: "#d04848", roofDark: "#902828", wall: "#f4e4c4", style: "house" },
  { id: "vault", label: "ESCROW VAULT", sub: "JobEscrow", x: 19, y: 2, w: 10, h: 5, roof: "#7890a8", roofDark: "#485868", wall: "#e8e0d0", style: "vault" },
  { id: "workshop", label: "WORKSHOP", sub: "deliverables", x: 34, y: 2, w: 11, h: 6, roof: "#3878d0", roofDark: "#204888", wall: "#f4e4c4", style: "house" },
  { id: "exchange", label: "EXCHANGE", sub: "OutcomeMarket", x: 3, y: 17, w: 11, h: 6, roof: "#e0a020", roofDark: "#a06810", wall: "#f4e4c4", style: "house" },
  { id: "courthouse", label: "COURTHOUSE", sub: "3-tier verdicts", x: 34, y: 16, w: 11, h: 7, roof: "#f0f0f0", roofDark: "#a8a8b8", wall: "#f8f8f8", style: "court" },
  { id: "jail", label: "FROZEN", sub: "kill switch", x: 20, y: 21, w: 8, h: 5, roof: "#606070", roofDark: "#383848", wall: "#9898a8", style: "jail" },
];

// Where bots stand when they are "at" a district (tile rects, inclusive)
export const ZONES: Record<District, { x0: number; y0: number; x1: number; y1: number }> = {
  hall: { x0: 3, y0: 9, x1: 13, y1: 10 },
  vault: { x0: 19, y0: 8, x1: 28, y1: 8 },
  workshop: { x0: 34, y0: 9, x1: 44, y1: 10 },
  exchange: { x0: 3, y0: 24, x1: 13, y1: 25 },
  courthouse: { x0: 34, y0: 24, x1: 44, y1: 25 },
  jail: { x0: 21, y0: 23, x1: 26, y1: 24 },
  home: { x0: 17, y0: 11, x1: 30, y1: 18 },
};

type Kind = "grass" | "path" | "plaza" | "water" | "tree" | "flower" | "fence" | "hedge";

function hash(x: number, y: number, s = 0) {
  let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0;
  h = (h ^ (h >>> 13)) * 1274126177;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

export const grid: Kind[][] = [];
for (let y = 0; y < ROWS; y++) {
  grid.push([]);
  for (let x = 0; x < COLS; x++) grid[y].push("grass");
}
const fill = (x0: number, y0: number, x1: number, y1: number, k: Kind) => {
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (grid[y]?.[x] !== undefined) grid[y][x] = k;
};

// roads
fill(1, 9, 46, 10, "path");
fill(1, 24, 46, 25, "path");
fill(15, 1, 16, 26, "path");
fill(31, 1, 32, 26, "path");
// central plaza with a fountain
fill(17, 11, 30, 19, "plaza");
fill(22, 14, 25, 16, "water");
// vault forecourt
fill(19, 8, 28, 8, "path");
// trees along the border and some clusters
for (let x = 0; x < COLS; x++) {
  if (grid[0][x] === "grass") grid[0][x] = "tree";
  if (grid[ROWS - 1][x] === "grass") grid[ROWS - 1][x] = "tree";
}
for (let y = 0; y < ROWS; y++) {
  if (grid[y][0] === "grass") grid[y][0] = "tree";
  if (grid[y][COLS - 1] === "grass") grid[y][COLS - 1] = "tree";
}
for (const [x, y] of [[2, 12], [3, 13], [2, 14], [12, 13], [13, 14], [44, 12], [45, 13], [36, 12], [35, 14], [8, 14], [41, 14], [18, 22], [29, 22], [18, 25], [29, 25]]) {
  if (grid[y][x] === "grass") grid[y][x] = "tree";
}
// hedges around the plaza
for (let x = 17; x <= 30; x++) {
  if (x < 22 || x > 25) {
    grid[20][x] = grid[20][x] === "grass" ? "hedge" : grid[20][x];
  }
}
// flowers
for (let y = 1; y < ROWS - 1; y++)
  for (let x = 1; x < COLS - 1; x++) if (grid[y][x] === "grass" && hash(x, y, 7) > 0.88) grid[y][x] = "flower";
// jail fence
fill(19, 20, 28, 20, "grass");

const C = {
  grass: "#78c850", grassDark: "#58a838", grassLight: "#98e070",
  path: "#e8d098", pathDark: "#c8a868", plaza: "#d8d0c0", plazaLine: "#b8b0a0",
  water: "#4898f8", waterLight: "#a8d8ff", waterDark: "#2868c8",
  trunk: "#805020", leaf: "#308840", leafLight: "#50b058", leafDark: "#186028",
  ink: "#282838",
};

function drawTile(g: CanvasRenderingContext2D, k: Kind, x: number, y: number, t: number) {
  const px = x * TILE, py = y * TILE;
  // base grass under everything
  g.fillStyle = C.grass;
  g.fillRect(px, py, TILE, TILE);
  if (k === "grass" || k === "flower" || k === "tree" || k === "hedge") {
    for (let i = 0; i < 4; i++) {
      const hx = Math.floor(hash(x, y, i) * 14), hy = Math.floor(hash(x, y, i + 9) * 14);
      g.fillStyle = i % 2 ? C.grassDark : C.grassLight;
      g.fillRect(px + hx, py + hy, 2, 1);
      g.fillRect(px + hx + 1, py + hy - 1, 1, 1);
    }
  }
  if (k === "path") {
    g.fillStyle = C.path;
    g.fillRect(px, py, TILE, TILE);
    for (let i = 0; i < 3; i++) {
      g.fillStyle = C.pathDark;
      g.fillRect(px + Math.floor(hash(x, y, i + 3) * 15), py + Math.floor(hash(x, y, i + 5) * 15), 1, 1);
    }
  }
  if (k === "plaza") {
    g.fillStyle = C.plaza;
    g.fillRect(px, py, TILE, TILE);
    g.fillStyle = C.plazaLine;
    g.fillRect(px, py + 15, TILE, 1);
    g.fillRect(px + ((y % 2) ? 7 : 15), py, 1, TILE);
  }
  if (k === "water") {
    g.fillStyle = C.water;
    g.fillRect(px, py, TILE, TILE);
    const ph = (t / 600 + x * 0.7 + y * 1.3) % 4;
    g.fillStyle = C.waterLight;
    g.fillRect(px + 2 + Math.floor(ph) * 3, py + 4, 4, 1);
    g.fillRect(px + 8 - Math.floor(ph), py + 11, 3, 1);
  }
  if (k === "flower") {
    const col = hash(x, y, 2) > 0.5 ? "#f85858" : "#f8e050";
    for (const [fx, fy] of [[4, 5], [10, 9], [6, 12]]) {
      g.fillStyle = col;
      g.fillRect(px + fx, py + fy, 2, 2);
      g.fillStyle = "#fff";
      g.fillRect(px + fx, py + fy, 1, 1);
    }
  }
  if (k === "hedge") {
    g.fillStyle = C.leafDark;
    g.fillRect(px, py + 3, TILE, 12);
    g.fillStyle = C.leaf;
    g.fillRect(px, py + 2, TILE, 9);
    g.fillStyle = C.leafLight;
    g.fillRect(px + 3, py + 4, 3, 2);
    g.fillRect(px + 10, py + 6, 3, 2);
  }
  if (k === "tree") {
    g.fillStyle = "rgba(0,0,0,0.18)";
    g.fillRect(px + 2, py + 13, 12, 3);
    g.fillStyle = C.trunk;
    g.fillRect(px + 6, py + 10, 4, 5);
    g.fillStyle = C.leafDark;
    g.fillRect(px + 1, py + 2, 14, 10);
    g.fillRect(px + 3, py, 10, 13);
    g.fillStyle = C.leaf;
    g.fillRect(px + 2, py + 2, 12, 8);
    g.fillRect(px + 4, py + 1, 8, 10);
    g.fillStyle = C.leafLight;
    g.fillRect(px + 4, py + 3, 3, 2);
    g.fillRect(px + 9, py + 5, 2, 2);
  }
}

function drawBuilding(g: CanvasRenderingContext2D, b: Building) {
  const px = b.x * TILE, py = b.y * TILE, pw = b.w * TILE, ph = b.h * TILE;
  // shadow
  g.fillStyle = "rgba(0,0,0,0.22)";
  g.fillRect(px + 4, py + ph - 2, pw, 6);
  const roofH = Math.floor(ph * 0.45);
  if (b.style === "court") {
    // pediment roof
    g.fillStyle = b.roofDark;
    g.beginPath();
    g.moveTo(px - 4, py + roofH);
    g.lineTo(px + pw / 2, py);
    g.lineTo(px + pw + 4, py + roofH);
    g.fill();
    g.fillStyle = b.roof;
    g.beginPath();
    g.moveTo(px + 2, py + roofH - 3);
    g.lineTo(px + pw / 2, py + 5);
    g.lineTo(px + pw - 2, py + roofH - 3);
    g.fill();
    g.fillStyle = b.wall;
    g.fillRect(px, py + roofH, pw, ph - roofH);
    g.fillStyle = "#c8c8d8";
    for (let cx = px + 6; cx < px + pw - 6; cx += 18) {
      g.fillRect(cx, py + roofH + 4, 6, ph - roofH - 10);
      g.fillStyle = "#e0e0ec";
      g.fillRect(cx + 1, py + roofH + 4, 2, ph - roofH - 10);
      g.fillStyle = "#c8c8d8";
    }
    g.fillStyle = "#b0b0c0";
    g.fillRect(px - 4, py + ph - 6, pw + 8, 6);
    // scales emblem
    g.fillStyle = "#e0a020";
    g.fillRect(px + pw / 2 - 1, py + 12, 2, 14);
    g.fillRect(px + pw / 2 - 9, py + 15, 18, 2);
    g.fillRect(px + pw / 2 - 11, py + 19, 6, 2);
    g.fillRect(px + pw / 2 + 5, py + 19, 6, 2);
  } else {
    g.fillStyle = b.wall;
    g.fillRect(px, py + roofH - 2, pw, ph - roofH + 2);
    // roof with shingle stripes
    g.fillStyle = b.roofDark;
    g.fillRect(px - 3, py, pw + 6, roofH + 2);
    g.fillStyle = b.roof;
    g.fillRect(px - 1, py + 1, pw + 2, roofH - 3);
    g.fillStyle = b.roofDark;
    for (let ry = py + 6; ry < py + roofH - 2; ry += 6) g.fillRect(px - 1, ry, pw + 2, 1);
    // windows
    if (b.style !== "jail") {
      for (let wx = px + 8; wx < px + pw - 16; wx += 24) {
        if (Math.abs(wx + 6 - (px + pw / 2)) < 14) continue;
        g.fillStyle = "#585870";
        g.fillRect(wx, py + roofH + 6, 14, 12);
        g.fillStyle = "#88c8f8";
        g.fillRect(wx + 1, py + roofH + 7, 12, 10);
        g.fillStyle = "#d8f0ff";
        g.fillRect(wx + 2, py + roofH + 8, 4, 3);
        g.fillStyle = "#585870";
        g.fillRect(wx + 6, py + roofH + 7, 1, 10);
      }
    } else {
      g.fillStyle = "#383848";
      for (let bx = px + 6; bx < px + pw - 4; bx += 6) g.fillRect(bx, py + roofH + 4, 2, ph - roofH - 8);
    }
    if (b.style === "vault") {
      g.fillStyle = "#e0b030";
      g.fillRect(px + pw / 2 - 10, py + roofH + 3, 20, 3);
    }
  }
  // door
  g.fillStyle = "#583818";
  g.fillRect(px + pw / 2 - 8, py + ph - 20, 16, 20);
  g.fillStyle = "#784820";
  g.fillRect(px + pw / 2 - 6, py + ph - 18, 12, 18);
  g.fillStyle = "#f8d030";
  g.fillRect(px + pw / 2 + 3, py + ph - 10, 2, 2);
}

function drawSigns(g: CanvasRenderingContext2D) {
  g.font = "8px 'Press Start 2P'";
  g.textBaseline = "top";
  for (const b of BUILDINGS) {
    const tw = g.measureText(b.label).width;
    const sx = b.x * TILE + (b.w * TILE) / 2 - tw / 2 - 5;
    const sy = (b.y + b.h) * TILE + 2;
    g.fillStyle = C.ink;
    g.fillRect(sx - 1, sy - 1, tw + 12, 13);
    g.fillStyle = "#f8f0d8";
    g.fillRect(sx, sy, tw + 10, 11);
    g.fillStyle = C.ink;
    g.fillText(b.label, sx + 5, sy + 2);
  }
}

let cache: HTMLCanvasElement | null = null;
let cacheReady = false;

/** Static layer (re-rendered once fonts are ready). Water is animated separately. */
export function drawStatic(g: CanvasRenderingContext2D, t: number, fontsReady: boolean) {
  if (!cache || (fontsReady && !cacheReady)) {
    cache = document.createElement("canvas");
    cache.width = W;
    cache.height = H;
    const c = cache.getContext("2d")!;
    c.imageSmoothingEnabled = false;
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) drawTile(c, grid[y][x], x, y, 0);
    for (const b of BUILDINGS) drawBuilding(c, b);
    if (fontsReady) {
      drawSigns(c);
      cacheReady = true;
    }
  }
  g.drawImage(cache, 0, 0);
  for (let y = 14; y <= 16; y++) for (let x = 22; x <= 25; x++) drawTile(g, "water", x, y, t);
  // fountain spout
  const s = Math.sin(t / 200) * 2;
  g.fillStyle = "#d8f0ff";
  g.fillRect(23 * TILE + 6, 14 * TILE + 8 + s, 4, 10);
  g.fillRect(23 * TILE + 2, 14 * TILE + 6 + s, 12, 3);
}

export function zonePoint(d: District, seed: number): { x: number; y: number } {
  const z = ZONES[d] ?? ZONES.home;
  for (let i = 0; i < 20; i++) {
    const tx = z.x0 + Math.floor(hash(seed, i, 11) * (z.x1 - z.x0 + 1));
    const ty = z.y0 + Math.floor(hash(seed, i, 13) * (z.y1 - z.y0 + 1));
    const k = grid[ty]?.[tx];
    if (k === "path" || k === "plaza" || k === "grass" || k === "flower") {
      return { x: tx * TILE + 8 + (hash(seed, i, 17) - 0.5) * 6, y: ty * TILE + 10 + (hash(seed, i, 19) - 0.5) * 4 };
    }
  }
  return { x: (z.x0 + 1) * TILE, y: (z.y0 + 1) * TILE };
}
