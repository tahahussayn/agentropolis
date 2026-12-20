import { useCallback, useEffect, useState } from "react";
import { FEATURES, type FeatureId, type Loaded, type Option } from "../features";
import { caseAt } from "../scenes/court";
import { captionAt } from "../scenes/kit";
import { set, summonTrial, useStore } from "../store";
import { CourtOverlay } from "./Battle";
import { PixelCanvas, Transport, usePlayback } from "./Player";

export function Theatre() {
  const id = useStore((s) => s.theatre);
  return id ? <Stage key={id} id={id} /> : null;
}

function Stage({ id }: { id: FeatureId }) {
  const f = FEATURES.find((x) => x.id === id)!;
  const [options, setOptions] = useState<Option[]>([]);
  const [pick, setPick] = useState<string | undefined>();
  const [show, setShow] = useState<Loaded | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(async (which?: string) => {
    setPick(which);
    try { setShow(await f.load(which)); setError(""); } catch { setError("Could not load that one. Pick another."); }
  }, [f]);
  useEffect(() => {
    let alive = true;
    f.options().catch(() => []).then((o) => { if (alive) { setOptions(o); load(o[0]?.id); } });
    return () => { alive = false; };
  }, [f, load]);
  return (
    <div className="battle theatre" role="dialog" aria-label={f.name}>
      <div className="theatre-bar">
        <b>{f.icon} {f.name.toUpperCase()}</b>
        <span className={`badge ${show?.real ? "real" : ""}`}>{show?.real ? "REPLAY OF REAL EVENTS" : "ILLUSTRATION"}</span>
        {options.length > 0 && (
          <select value={pick} onChange={(e) => load(e.target.value)} aria-label="Choose an example">
            {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </select>
        )}
        {id === "court" && <SummonButton />}
        {error && <span className="badge live">{error}</span>}
        <button className="btn ghost" aria-label="Close" onClick={() => set({ theatre: null })}>×</button>
      </div>
      {show ? <Show key={pick ?? "example"} show={show} /> : <div className="screen-fit" />}
    </div>
  );
}

function Show({ show }: { show: Loaded }) {
  const { scene, court } = show;
  const p = usePlayback(scene.ms, scene);
  return (
    <>
      <div className="screen-fit"><div className="screen">
        <PixelCanvas draw={(g, now) => scene.draw(g, p.advance(now))} onClick={p.toggle} />
        {court && <CourtOverlay j={caseAt(court, p.t).job} />}
      </div></div>
      <div className="dialog in-battle">
        <p>{captionAt(scene, p.t)}</p>
        <Transport scene={scene} p={p} />
      </div>
    </>
  );
}

/** Starts a genuine on-chain case; the courtroom opens by itself when the jury is drawn. */
export function SummonButton({ wide }: { wide?: boolean }) {
  const trial = useStore((s) => s.trial);
  const jobs = useStore((s) => s.jobs);
  const phase = trial?.job ? jobs.find((j) => j.id === trial.job)?.phase : undefined;
  const label = !trial ? "⚖ SUMMON A LIVE TRIAL" : trial.error ? "FAILED, TRY AGAIN"
    : !trial.job ? "POSTING THE JOB…" : `JOB #${trial.job}: ${({ bidding: "AUCTION", revealing: "REVEALING BIDS", awarded: "WORKING", delivered: "MACHINE CHECK", window: "CHALLENGE WINDOW", jury: "DRAWING JURY" } as Record<string, string>)[phase ?? ""] ?? "STARTING"}…`;
  return <button className={`btn danger ${wide ? "wide" : ""}`} disabled={!!trial && !trial.error} onClick={summonTrial} title={trial?.error}>{label}</button>;
}
