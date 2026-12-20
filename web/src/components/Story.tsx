import { useEffect, useMemo, useRef, useState } from "react";
import { captionAt } from "../scenes/kit";
import { slides, type Sim } from "../scenes/story";
import { set, summonTrial, useStore } from "../store";
import { PixelCanvas, usePlayback } from "./Player";

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Full-screen presentation. Linkable: #story or #story/5. */
export function Story() {
  const index = useStore((s) => s.story);
  useEffect(() => {
    const read = () => { const m = location.hash.match(/^#story(?:\/(\d+))?$/); set({ story: m ? Math.max(0, Number(m[1] ?? 1) - 1) : null }); };
    read();
    addEventListener("hashchange", read);
    return () => removeEventListener("hashchange", read);
  }, []);
  return index == null ? null : <Deck index={index} />;
}

const go = (i: number) => { location.replace(`#story/${i + 1}`); };
const leave = () => { history.replaceState(null, "", location.pathname + location.search); set({ story: null }); if (document.fullscreenElement) void document.exitFullscreen(); };

function Deck({ index }: { index: number }) {
  const [sim, setSim] = useState<Sim | null>(null);
  useEffect(() => { fetch("/api/sim").then((r) => (r.ok ? r.json() : null)).then(setSim).catch(() => {}); }, []);
  const all = useMemo(() => slides(sim), [sim]);
  const i = Math.min(index, all.length - 1), s = all[i], last = i === all.length - 1;
  const root = useRef<HTMLDivElement>(null);
  const p = usePlayback(s.ms + 1200, i, !calm(), () => { if (!last) go(i + 1); else p.play(false); });
  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  keys.current = (e) => {
    if (e.key === "ArrowRight" || e.key === "PageDown") { if (!last) go(i + 1); }
    else if (e.key === "ArrowLeft" || e.key === "PageUp") { if (i) go(i - 1); }
    else if (e.key === "Home") go(0);
    else if (e.key === "End") go(all.length - 1);
    else if (e.key === "Escape") leave();
    else if (e.key === " " && !(e.target instanceof HTMLButtonElement)) p.toggle();
    else return;
    e.preventDefault();
  };
  useEffect(() => {
    const on = (e: KeyboardEvent) => keys.current(e);
    addEventListener("keydown", on);
    root.current?.focus();
    return () => removeEventListener("keydown", on);
  }, []);
  const open = (patch: Parameters<typeof set>[0]) => { leave(); set(patch); };
  return (
    <div className="story" ref={root} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Project presentation">
      <div className="story-top">
        <span className="pill">{s.chapter}</span>
        <span className="story-count">{i + 1} / {all.length}</span>
        <button className="btn ghost" onClick={() => (document.fullscreenElement ? document.exitFullscreen() : root.current?.requestFullscreen())}>FULL SCREEN</button>
        <button className="btn ghost" onClick={leave}>CLOSE ×</button>
      </div>
      <div className="story-main">
        <div className="story-stage"><div className="story-art"><PixelCanvas key={i} draw={(g, now) => s.draw(g, Math.min(p.advance(now), last ? Infinity : s.ms))} onClick={p.toggle} /></div>
          <p className="story-cap">{s.captions && <><b>EXAMPLE</b> {captionAt({ ms: s.ms, draw: s.draw, captions: s.captions }, p.t)}</>}</p>
        </div>
        <div className="story-text" key={`t${i}`} aria-live="polite">
          <h2>{s.title}</h2>
          <p>{s.body}</p>
          <ul>{s.points.map((x, k) => <li key={x} style={{ animationDelay: `${0.5 + k * 0.35}s` }}>{x}</li>)}</ul>
          {s.note && <p className="note">{s.note}</p>}
          {last && (
            <div className="row">
              <button className="btn danger" onClick={() => { open({ theatre: "court", tab: "feed" }); void summonTrial(); }}>⚖ SUMMON A LIVE TRIAL</button>
              <button className="btn" onClick={() => open({ tab: "tour" })}>TAKE THE TOUR</button>
              <button className="btn ghost" onClick={() => go(0)}>WATCH AGAIN</button>
            </div>
          )}
        </div>
      </div>
      <div className="story-nav">
        <button className="btn ghost" disabled={!i} onClick={() => go(i - 1)}>◀ BACK</button>
        <button className="btn" onClick={p.toggle} aria-label={p.playing ? "Pause" : "Play"}>{p.playing ? "❚❚" : "▶"}</button>
        <div className="story-dots">
          {all.map((x, k) => (
            <button key={x.chapter} className={k === i ? "on" : k < i ? "past" : ""} title={x.chapter} aria-label={`Slide ${k + 1}: ${x.chapter}`} onClick={() => go(k)}>
              <i style={{ width: k < i ? "100%" : k === i ? `${(p.t / (s.ms + 1200)) * 100}%` : 0 }} />
            </button>
          ))}
        </div>
        <button className="btn" disabled={last} onClick={() => go(i + 1)}>NEXT ▶</button>
      </div>
    </div>
  );
}
