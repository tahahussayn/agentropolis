import { useCallback, useEffect, useRef, useState } from "react";
import type { G } from "../city/pixel";
import { VH, VW, type Scene } from "../scenes/kit";

/** Canvas that renders at native pixel-art size, then scales by a whole number so pixels stay even. */
export function PixelCanvas({ w = VW, h = VH, draw, className = "", ...rest }: { w?: number; h?: number; draw: (g: G, now: number) => void; className?: string } & Omit<React.CanvasHTMLAttributes<HTMLCanvasElement>, "width" | "height">) {
  const ref = useRef<HTMLCanvasElement>(null);
  const fn = useRef(draw);
  fn.current = draw;
  useEffect(() => {
    const out = ref.current!, o = out.getContext("2d")!;
    const buf = document.createElement("canvas");
    buf.width = w; buf.height = h;
    const g = buf.getContext("2d")!;
    g.imageSmoothingEnabled = false;
    let raf = 0;
    const loop = (now: number) => {
      const k = Math.max(1, Math.min(6, Math.ceil((out.clientWidth * devicePixelRatio) / w)));
      if (out.width !== w * k) { out.width = w * k; out.height = h * k; }
      o.imageSmoothingEnabled = false;
      fn.current(g, now);
      o.drawImage(buf, 0, 0, w * k, h * k);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [w, h]);
  return <canvas ref={ref} className={`pixel ${className}`} {...rest} />;
}

/** Playback clock for a scene. `key` restarts it. */
export function usePlayback(ms: number, key: unknown, autoplay = true, onEnd?: () => void) {
  const t = useRef(0), last = useRef(0), run = useRef(autoplay), end = useRef(onEnd);
  end.current = onEnd;
  const [playing, setPlaying] = useState(autoplay);
  const [shown, setShown] = useState(0); // coarse copy of t for the DOM
  const play = useCallback((p: boolean) => { run.current = p; setPlaying(p); }, []);
  const seek = useCallback((v: number) => { t.current = Math.max(0, Math.min(ms, v)); setShown(t.current); }, [ms]);
  useEffect(() => { t.current = 0; last.current = 0; setShown(0); }, [key]);
  const advance = useCallback((now: number) => {
    const dt = last.current ? Math.min(100, now - last.current) : 0;
    last.current = now;
    if (run.current && t.current < ms) {
      t.current = Math.min(ms, t.current + dt);
      if (t.current >= ms) { if (end.current) end.current(); else play(false); }
    }
    return t.current;
  }, [ms, play]);
  useEffect(() => { const id = setInterval(() => setShown(t.current), 100); return () => clearInterval(id); }, []);
  const toggle = useCallback(() => { if (!run.current && t.current >= ms) seek(0); play(!run.current); }, [ms, play, seek]);
  return { t: shown, playing, play, toggle, seek, advance };
}
export type Playback = ReturnType<typeof usePlayback>;

export function Transport({ scene, p }: { scene: Scene; p: Playback }) {
  const stops = scene.captions.map(([at]) => at);
  const prev = [...stops].reverse().find((s) => s < p.t - 400) ?? 0, next = stops.find((s) => s > p.t + 50) ?? scene.ms;
  return (
    <div className="transport">
      <button className="btn ghost" onClick={() => p.seek(0)} aria-label="Restart">⏮</button>
      <button className="btn ghost" onClick={() => p.seek(prev)} aria-label="Previous step">◀</button>
      <button className="btn" onClick={p.toggle} aria-label={p.playing ? "Pause" : "Play"}>{p.playing ? "❚❚" : "▶"}</button>
      <button className="btn ghost" onClick={() => p.seek(next)} aria-label="Next step">▶|</button>
      <div className="scrub">
        <input type="range" min={0} max={scene.ms} value={p.t} step={50} onChange={(e) => p.seek(Number(e.target.value))} aria-label="Position" />
        <div className="stops">{stops.map((s) => <i key={s} style={{ left: `${(s / scene.ms) * 100}%` }} />)}</div>
      </div>
    </div>
  );
}

