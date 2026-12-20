import { drawBubble, drawPerson, idleFrame, lookFor } from "../city/sprites";
import { bayer, dark, hash, INK, light, oval, px, type G } from "../city/pixel";

export const VW = 384, VH = 224;

/** A scene is a pure function of time, so it can be played, paused, scrubbed and replayed. */
export type Scene = { ms: number; draw: (g: G, t: number) => void; captions: [number, string][] };

export function captionAt(s: Scene, t: number) {
  let out = s.captions[0]?.[1] ?? "";
  for (const [at, text] of s.captions) if (t >= at) out = text;
  return out;
}

type PersonOpts = { scale?: number; dir?: number; seed?: number; tint?: string; ghost?: boolean; frame?: number; say?: string };
export function person(g: G, t: number, x: number, y: number, role: string, o: PersonOpts = {}) {
  const seed = o.seed ?? 3, scale = o.scale ?? 2;
  drawPerson(g, x, y, lookFor(role, seed), o.frame ?? idleFrame(t, seed * 977), o.dir ?? 0, { scale, tint: o.tint, ghost: o.ghost });
  if (o.say) drawBubble(g, x, y - (scale - 1) * 23, o.say);
}

/** Panelled room with a lit floor. */
export function room(g: G, wall: string, floor: string, horizon = 132) {
  px(g, 0, 0, VW, horizon, wall);
  for (let x = 0; x < VW; x += 24) {
    px(g, x, 0, 1, horizon, dark(wall, 0.4)); px(g, x + 1, 0, 1, horizon, light(wall, 0.14));
    px(g, x + 4, horizon - 34, 17, 24, dark(wall, 0.16)); px(g, x + 5, horizon - 33, 16, 23, light(wall, 0.05));
  }
  px(g, 0, horizon - 40, VW, 3, dark(wall, 0.4)); px(g, 0, horizon - 40, VW, 1, light(wall, 0.25));
  px(g, 0, horizon - 6, VW, 6, dark(wall, 0.5)); px(g, 0, horizon - 6, VW, 1, light(wall, 0.2));
  px(g, 0, horizon, VW, VH - horizon, floor);
  for (let y = horizon, r = 0; y < VH; r++) {
    const h = 6 + r * 2;
    px(g, 0, y, VW, 1, dark(floor, 0.3)); px(g, 0, y + 1, VW, 1, light(floor, 0.12));
    for (let x = (r % 2) * 34 - 20; x < VW; x += 68) px(g, x, y, 1, h, dark(floor, 0.3));
    y += h;
  }
  for (let y = 0; y < 26; y += 2) for (let x = 0; x < VW; x += 2) if (1 - y / 26 > bayer(x >> 1, y >> 1) + 0.25) px(g, x, y, 2, 2, "rgba(20,14,50,0.28)");
}

export function nightSky(g: G, t: number, top = "#141a38", bottom = "#2c3468") {
  px(g, 0, 0, VW, VH, top);
  for (let y = 0; y < VH; y += 2) for (let x = 0; x < VW; x += 2) if (y / VH > bayer(x >> 1, y >> 1)) px(g, x, y, 2, 2, bottom);
  for (let i = 0; i < 60; i++) {
    const tw = Math.sin(t / 500 + i * 2.1);
    px(g, hash(i, 1, 5) * VW, hash(i, 2, 6) * VH * 0.8, tw > 0.8 ? 2 : 1, 1, tw > 0 ? "#f8f4d8" : "#8890c0");
  }
}

export function parcel(g: G, x: number, y: number, s = 1) {
  px(g, x - 11 * s, y - 16 * s, 22 * s, 17 * s, INK);
  px(g, x - 10 * s, y - 15 * s, 20 * s, 15 * s, "#c88c50"); px(g, x - 10 * s, y - 15 * s, 20 * s, 3 * s, "#e8b478"); px(g, x + 6 * s, y - 12 * s, 4 * s, 12 * s, "#a86c38");
  px(g, x - 2 * s, y - 15 * s, 4 * s, 15 * s, "#d84848"); px(g, x - 2 * s, y - 15 * s, 1 * s, 15 * s, "#f88878");
}

export function bar(g: G, x: number, y: number, w: number, f: number, c: string, h = 8) {
  px(g, x - 2, y - 2, w + 4, h + 4, INK); px(g, x - 1, y - 1, w + 2, h + 2, "#f8f0d8"); px(g, x, y, w, h, "#3a3c54");
  const n = Math.round(w * Math.max(0, Math.min(1, f)));
  if (n > 0) { px(g, x, y, n, h, c); px(g, x, y, n, 2, light(c, 0.45)); px(g, x, y + h - 1, n, 1, dark(c, 0.35)); }
}

export function tick(g: G, x: number, y: number, ok: boolean) {
  px(g, x - 7, y - 7, 15, 15, INK); px(g, x - 6, y - 6, 13, 13, ok ? "#38a850" : "#d83838"); px(g, x - 6, y - 6, 13, 2, ok ? "#78e088" : "#f88878");
  if (ok) for (const [a, b] of [[-4, 0], [-3, 1], [-2, 2], [-1, 3], [0, 2], [1, 1], [2, 0], [3, -1], [4, -2]]) px(g, x + a, y + b - 1, 1, 2, "#fff");
  else for (let i = -3; i <= 3; i++) { px(g, x + i, y + i, 2, 1, "#fff"); px(g, x + i, y - i, 2, 1, "#fff"); }
}

/** Ice block for frozen wallets. */
export function ice(g: G, x: number, y: number, w: number, h: number) {
  g.globalAlpha = 0.55;
  px(g, x - w / 2, y - h, w, h, "#a8e0f8");
  g.globalAlpha = 1;
  px(g, x - w / 2, y - h, w, 2, "#ffffff"); px(g, x - w / 2, y - h, 2, h, "#e8faff"); px(g, x + w / 2 - 2, y - h, 2, h, "#68a8d8"); px(g, x - w / 2, y - 2, w, 2, "#68a8d8");
  for (let i = 0; i < 4; i++) px(g, x - w / 2 + 6 + i * 2, y - h + 14 - i * 2, 2, 2, "#ffffff");
  oval(g, x, y + 2, w / 2 + 4, 3, "rgba(160,216,248,0.35)");
}
