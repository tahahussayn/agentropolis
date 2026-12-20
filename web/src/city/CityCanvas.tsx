import { useEffect, useRef, useState } from "react";
import { Battle } from "../components/Battle";
import { effects, get, set, useStore } from "../store";
import type { Agent } from "../types";
import { Theatre } from "../components/Theatre";
import { BUILDING_FEATURE, FEATURES } from "../features";
import { buildingAt, darkness, drawSky, drawStatic, H, TILE, W, zonePoint, type Building, type District } from "./map";
import { INK, px, text } from "./pixel";
import { drawBubble, drawPerson, idleFrame, lookFor, walkFrame } from "./sprites";

type Pt = { x: number; y: number };
type Walker = { x: number; y: number; tx: number; ty: number; path: Pt[]; dir: number; frame: number; district: string; seed: number; idleAt: number };

const AVENUES = [15.5 * 16, 31.5 * 16];
const inPlaza = (p: Pt) => p.x > 17 * 16 && p.x < 31 * 16 && p.y > 11 * 16 && p.y < 19 * 16;

/** Walk along the roads: over to the best north-south avenue, along it, then into the district. */
function route(w: Walker, p: Pt) {
  if (inPlaza(w) && inPlaza(p)) {
    w.path = [p];
  } else {
    const vx = AVENUES.reduce((a, b) => (Math.abs(w.x - a) + Math.abs(p.x - a) <= Math.abs(w.x - b) + Math.abs(p.x - b) ? a : b));
    w.path = [{ x: vx, y: w.y }, { x: vx, y: p.y }, p];
  }
  w.tx = w.path[0].x;
  w.ty = w.path[0].y;
}

const SPEED = 0.045; // px per ms

function seedOf(addr: string) {
  return parseInt(addr.slice(2, 10), 16);
}

export function CityCanvas() {
  const ref = useRef<HTMLCanvasElement>(null);
  const walkers = useRef(new Map<string, Walker>());
  const [hover, setHover] = useState<{ a: Agent; x: number; y: number } | null>(null);
  const fontsReady = useRef(false);
  const [over, setOver] = useState<Building | null>(null);
  const overRef = useRef<Building | null>(null);
  overRef.current = over;

  useEffect(() => {
    document.fonts.ready.then(() => (fontsReady.current = true));
    // draw at native size, then scale by a whole number so every art pixel stays the same size
    const out = ref.current!, o = out.getContext("2d")!;
    const buf = document.createElement("canvas");
    buf.width = W; buf.height = H;
    const g = buf.getContext("2d")!;
    g.imageSmoothingEnabled = false;
    let raf = 0;
    let last = performance.now();
    const loop = (t: number) => {
      const dt = Math.min(64, t - last);
      last = t;
      const st = get();
      drawStatic(g, t, fontsReady.current, st.jobs.slice(0, 15).flatMap((j) => (j.priceYes == null ? [] : [j.priceYes])).reverse());
      const ws = walkers.current;
      // sync walkers with agents
      for (const a of Object.values(st.agents)) {
        const k = a.address.toLowerCase();
        let w = ws.get(k);
        const district = (a.killed ? "jail" : a.district || "home") as District;
        if (!w) {
          const s = seedOf(k);
          const p = zonePoint("home", s);
          w = { x: p.x, y: p.y, tx: p.x, ty: p.y, path: [], dir: 0, frame: 0, district: "home", seed: s, idleAt: t };
          ws.set(k, w);
        }
        if (w.district !== district) {
          w.district = district;
          route(w, zonePoint(district, w.seed + Math.floor(t / 1000)));
          w.idleAt = t;
        } else if (district !== "home" && district !== "jail" && t - w.idleAt > 18000) {
          w.district = "home";
          route(w, zonePoint("home", w.seed + Math.floor(t / 1000)));
          w.idleAt = t;
          a.district = "home";
        } else if (district === "home" && !w.path.length && Math.abs(w.x - w.tx) < 1 && Math.abs(w.y - w.ty) < 1 && Math.random() < 0.002) {
          route(w, zonePoint("home", w.seed + Math.floor(t)));
        }
        // move: x first, then y (feels like grid movement)
        const step = SPEED * dt * (district === "home" ? 0.5 : 1);
        if (Math.abs(w.x - w.tx) > 0.5) {
          w.dir = w.tx > w.x ? 3 : 2;
          w.x += Math.sign(w.tx - w.x) * Math.min(step, Math.abs(w.tx - w.x));
          w.frame = walkFrame(t + w.seed % 440);
        } else if (Math.abs(w.y - w.ty) > 0.5) {
          w.dir = w.ty > w.y ? 0 : 1;
          w.y += Math.sign(w.ty - w.y) * Math.min(step, Math.abs(w.ty - w.y));
          w.frame = walkFrame(t + w.seed % 440);
        } else if (w.path.length > 1) {
          w.path.shift();
          w.tx = w.path[0].x;
          w.ty = w.path[0].y;
        } else {
          w.path = [];
          w.frame = 0;
          if (w.dir !== 0 && Math.random() < 0.01) w.dir = 0;
        }
      }
      // draw sorted by y
      const sorted = [...ws.entries()].sort((a, b) => a[1].y - b[1].y);
      const sel = st.selectedAgent?.toLowerCase();
      for (const [k, w] of sorted) {
        const a = st.agents[k];
        if (!a) continue;
        if (k === sel) {
          const bounce = Math.floor(t / 250) % 2;
          g.fillStyle = "#1c1c2c";
          g.fillRect(Math.round(w.x) - 3, Math.round(w.y) - 34 - bounce, 7, 4);
          g.fillStyle = "#f8d030";
          g.fillRect(Math.round(w.x) - 2, Math.round(w.y) - 34 - bounce, 5, 2);
          g.fillRect(Math.round(w.x) - 1, Math.round(w.y) - 32 - bounce, 3, 1);
        }
        drawPerson(g, w.x, w.y, lookFor(a.role, w.seed), w.path.length ? w.frame : idleFrame(t, w.seed), w.dir, {
          ghost: a.bond < 20 && !a.killed,
          tint: a.killed ? "rgba(140,200,255,0.55)" : undefined,
        });
      }
      drawSky(g, t, darkness(st.sky, t));
      const hb = overRef.current;
      if (hb) { // marching corners round the building under the cursor
        const m = 5 + Math.round(Math.sin(t / 160)), x0 = hb.x * TILE - m, y0 = hb.y * TILE - m, x1 = (hb.x + hb.w) * TILE + m, y1 = (hb.y + hb.h) * TILE + m;
        for (const [x, y, sx, sy] of [[x0, y0, 1, 1], [x1, y0, -1, 1], [x0, y1, 1, -1], [x1, y1, -1, -1]]) {
          px(g, sx > 0 ? x - 1 : x - 13, y - 1 - (sy < 0 ? 3 : 0), 14, 5, INK); px(g, x - 1 - (sx < 0 ? 3 : 0), sy > 0 ? y - 1 : y - 13, 5, 14, INK);
          px(g, sx > 0 ? x : x - 12, y - (sy < 0 ? 3 : 0), 12, 3, "#f8d030"); px(g, x - (sx < 0 ? 3 : 0), sy > 0 ? y : y - 12, 3, 12, "#f8d030");
        }
        const label = `▶ ${FEATURES.find((f) => f.id === BUILDING_FEATURE[hb.id])!.name.toUpperCase()}`;
        text(g, label, (hb.x + hb.w / 2) * TILE, Math.max(4, y0 - 13), "#f8d030", { align: "center", shadow: INK });
      }
      // effects
      for (let i = effects.length - 1; i >= 0; i--) {
        const e = effects[i];
        const age = t - e.t0;
        const w = ws.get(e.agent);
        if (!w || age > 2200) {
          if (age > 2200) effects.splice(i, 1);
          continue;
        }
        const rise = age / 60;
        if (e.kind === "coin") {
          g.fillStyle = "#f8d030";
          g.fillRect(w.x - 3, w.y - 30 - rise, 6, 6);
          g.fillStyle = "#a07010";
          g.fillRect(w.x - 1, w.y - 29 - rise, 2, 4);
          g.font = "8px 'Press Start 2P'";
          g.fillStyle = "#186028";
          g.fillText(e.text ?? "", w.x + 5, w.y - 32 - rise);
        } else if (e.kind === "slash") {
          if (Math.floor(age / 120) % 2 === 0) {
            g.fillStyle = "rgba(248,56,56,0.55)";
            g.fillRect(w.x - 9, w.y - 25, 18, 25);
          }
          g.font = "8px 'Press Start 2P'";
          g.fillStyle = "#c01818";
          g.fillText(e.text ?? "", w.x + 6, w.y - 30 - rise);
        } else if (e.kind === "ko" || e.kind === "cap") {
          drawBubble(g, w.x, w.y, e.text ?? "!", "#f8f8f8", "#c01818");
        } else {
          drawBubble(g, w.x, w.y, e.text ?? "!");
        }
      }
      const k = Math.max(1, Math.min(4, Math.ceil((out.clientWidth * devicePixelRatio) / W)));
      if (out.width !== W * k) { out.width = W * k; out.height = H * k; }
      o.imageSmoothingEnabled = false;
      o.drawImage(buf, 0, 0, W * k, H * k);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  const at = (ev: React.MouseEvent) => {
    const r = ref.current!.getBoundingClientRect();
    return { r, x: ((ev.clientX - r.left) / r.width) * W, y: ((ev.clientY - r.top) / r.height) * H };
  };
  const pick = (ev: React.MouseEvent) => {
    const { r, x, y } = at(ev);
    let best: [string, number] | null = null;
    for (const [k, w] of walkers.current) {
      const d = Math.hypot(w.x - x, w.y - 11 - y);
      if (d < 12 && (!best || d < best[1])) best = [k, d];
    }
    return best ? { k: best[0], sx: ev.clientX - r.left, sy: ev.clientY - r.top } : null;
  };

  return (
    <>
    <div className="city-wrap">
      <canvas
        ref={ref}
        className="city"
        style={{ cursor: over ? "pointer" : undefined }}
        onMouseMove={(e) => {
          const p = pick(e);
          const a = p && get().agents[p.k];
          setHover(a && p ? { a, x: p.sx, y: p.sy } : null);
          const m = at(e);
          setOver(a ? null : buildingAt(m.x, m.y) ?? null);
        }}
        onMouseLeave={() => { setHover(null); setOver(null); }}
        onClick={(e) => {
          const p = pick(e);
          const m = at(e), b = buildingAt(m.x, m.y);
          if (p) set({ selectedAgent: p.k, tab: "agents" });
          else if (b) set({ theatre: BUILDING_FEATURE[b.id] });
        }}
      />
      {hover && (
        <div className="tooltip" style={{ left: hover.x + 14, top: hover.y - 10 }}>
          <b>{hover.a.name}</b>
          <span>{hover.a.role}</span>
          <span>BOND {hover.a.bond.toFixed(1)} · EARNED {hover.a.earned.toFixed(1)}</span>
          {Object.entries(hover.a.scores).map(([s, v]) => (
            <span key={s}>ACS {s} {v.score.toFixed(2)} (n={v.n})</span>
          ))}
          {hover.a.killed && <span className="bad">WALLET FROZEN</span>}
        </div>
      )}
    </div>
    <DialogBox />
      <Battle />
      <Theatre />
    </>
  );
}

function DialogBox() {
  const d = useStore((s) => s.dialog);
  const [shown, setShown] = useState("");
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!d) return;
    setVisible(true);
    const hide = setTimeout(() => setVisible(false), 6500);
    let i = 0;
    const id = setInterval(() => {
      i += 2;
      setShown(d.text.slice(0, i));
      if (i >= d.text.length) clearInterval(id);
    }, 18);
    return () => { clearInterval(id); clearTimeout(hide); };
  }, [d?.key]);
  if (!d) return <div className="dialog city-dialog"><p>Welcome to Agentropolis. Every bot here is bonded, every payment is escrowed, every verdict is on-chain.</p></div>;
  return (
    <div className={`dialog city-dialog ${visible ? d.severity ?? "" : ""}`}>
      <p>{shown}</p>
      <span className="arrow">▼</span>
    </div>
  );
}
