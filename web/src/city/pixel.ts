// Small pixel-art toolkit: everything is drawn with whole-pixel rectangles, never anti-aliased paths.

export type G = CanvasRenderingContext2D;
export const INK = "#1c1c2c";
export const PX_FONT = "'Press Start 2P'";

export function px(g: G, x: number, y: number, w: number, h: number, c: string) {
  g.fillStyle = c;
  g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

export function hash(x: number, y: number, s = 0) {
  let h = (x * 374761393 + y * 668265263 + s * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

export const clamp = (v: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
export const lerp = (a: number, b: number, f: number) => a + (b - a) * f;
export const easeOut = (f: number) => 1 - Math.pow(1 - clamp(f), 3);
/** Progress 0..1 of `t` inside the window [from, from + len]. */
export const span = (t: number, from: number, len: number) => clamp((t - from) / len);

function rgb(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const mixCache = new Map<string, string>();
export function mix(a: string, b: string, f: number) {
  const key = a + b + f;
  let out = mixCache.get(key);
  if (!out) {
    const A = rgb(a), B = rgb(b);
    out = "#" + A.map((v, i) => Math.round(lerp(v, B[i], f)).toString(16).padStart(2, "0")).join("");
    mixCache.set(key, out);
  }
  return out;
}
/** Hue-shifted tones: light leans warm, shade leans blue, which reads richer than plain black/white mixing. */
export const light = (c: string, f = 0.28) => mix(c, "#fff4c8", f);
export const dark = (c: string, f = 0.3) => mix(c, "#20184a", f);

/** Filled ellipse with hard pixel edges. */
export function oval(g: G, cx: number, cy: number, rx: number, ry: number, c: string) {
  g.fillStyle = c;
  cx = Math.round(cx); cy = Math.round(cy);
  for (let dy = -Math.floor(ry); dy <= Math.floor(ry); dy++) {
    const w = Math.round(rx * Math.sqrt(Math.max(0, 1 - (dy * dy) / ((ry + 0.35) * (ry + 0.35)))));
    g.fillRect(cx - w, cy + dy, w * 2 + 1, 1);
  }
}
export const disc = (g: G, cx: number, cy: number, r: number, c: string) => oval(g, cx, cy, r, r, c);

export function line(g: G, x0: number, y0: number, x1: number, y1: number, c: string, w = 1) {
  const n = Math.max(1, Math.round(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
  g.fillStyle = c;
  for (let i = 0; i <= n; i++) g.fillRect(Math.round(lerp(x0, x1, i / n)), Math.round(lerp(y0, y1, i / n)), w, w);
}

/** Isosceles triangle pointing up, row by row. */
export function gable(g: G, cx: number, top: number, halfW: number, h: number, c: string) {
  g.fillStyle = c;
  for (let i = 0; i < h; i++) {
    const w = Math.round((halfW * (i + 1)) / h);
    g.fillRect(Math.round(cx - w), Math.round(top + i), w * 2, 1);
  }
}

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
/** Ordered-dither threshold (0..1) for a pixel. */
export const bayer = (x: number, y: number) => (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16;

export function textWidth(g: G, s: string, size = 8) {
  g.font = `${size}px ${PX_FONT}`;
  return Math.ceil(g.measureText(s).width);
}
export function text(g: G, s: string, x: number, y: number, c = "#f8f0d8", o: { size?: number; align?: "left" | "center" | "right"; shadow?: string } = {}) {
  const size = o.size ?? 8;
  const w = textWidth(g, s, size);
  const X = Math.round(o.align === "center" ? x - w / 2 : o.align === "right" ? x - w : x);
  g.textAlign = "left";
  g.textBaseline = "top";
  if (o.shadow) { g.fillStyle = o.shadow; g.fillText(s, X + 1, Math.round(y) + 1); }
  g.fillStyle = c;
  g.fillText(s, X, Math.round(y));
}

/** Framed panel in the same style as the DOM windows. */
export function frame(g: G, x: number, y: number, w: number, h: number, fill = "#f8f0d8", border = "#283050", inner = "#a8b8e0") {
  px(g, x + 2, y + 2, w, h, "rgba(0,0,0,0.3)");
  px(g, x, y, w, h, border);
  px(g, x + 1, y + 1, w - 2, h - 2, inner);
  px(g, x + 2, y + 2, w - 4, h - 4, fill);
}

export function coin(g: G, x: number, y: number, t = 0) {
  const w = [7, 5, 1, 5][Math.floor(t / 120) % 4];
  const X = Math.round(x - w / 2);
  px(g, X - 1, y - 3, w + 2, 7, "#7a4c08");
  px(g, X, y - 4, w, 9, "#7a4c08");
  px(g, X, y - 3, w, 7, "#f8c828");
  if (w > 2) { px(g, X + 1, y - 2, 1, 5, "#fff4a8"); px(g, X + w - 2, y - 2, 1, 5, "#c88c10"); }
}

export function envelope(g: G, x: number, y: number, open = false) {
  px(g, x - 8, y - 5, 16, 11, INK);
  px(g, x - 7, y - 4, 14, 9, open ? "#e8dcc0" : "#f8f0d8");
  if (open) { px(g, x - 5, y - 9, 10, 8, INK); px(g, x - 4, y - 8, 8, 8, "#ffffff"); px(g, x - 3, y - 6, 6, 1, "#8890a8"); px(g, x - 3, y - 4, 4, 1, "#8890a8"); return; }
  for (let i = 0; i < 6; i++) { px(g, x - 7 + i, y - 4 + i * 0.7, 1, 1, "#b0a080"); px(g, x + 6 - i, y - 4 + i * 0.7, 1, 1, "#b0a080"); }
  px(g, x - 1, y - 1, 3, 3, "#d83838");
  px(g, x - 1, y - 1, 1, 1, "#f89088");
}
