import { useState } from "react";
import { FEATURES } from "../features";
import { api, set, useStore } from "../store";
import { SummonButton } from "./Theatre";

/** Every feature in one list: watch it any time, or make it happen on-chain. */
export function Tour() {
  const agents = useStore((s) => s.agents);
  const stats = useStore((s) => s.stats);
  const explorer = useStore((s) => s.explorer);
  const [msg, setMsg] = useState("");
  const run = async (say: string, path: string, body: unknown) => {
    try { await api(path, body); setMsg(`⚡ ${say}`); } catch (e) { setMsg(`That did not work: ${String(e).slice(0, 160)}`); }
  };
  const shock = (say: string, kind: string, param: string | number = 0) => run(say, "/api/shock", { kind, param, note: `tour: ${kind.toLowerCase()}` });
  const rogue = Object.values(agents).find((a) => a.role === "redteam:runaway");
  const hire = () => run("An outside contract compared two bots' scores and hired the better one. See the feed.", "/api/hire", { skill: 0 });
  const live: Record<string, React.ReactNode> = {
    auction: <button className="btn danger" onClick={() => shock("Demand tripled. New auctions open faster.", "DEMAND", 300)}>RUSH OF JOBS</button>,
    court: <SummonButton />,
    score: <button className="btn danger" onClick={hire}>HIRE BY SCORE</button>,
    wallet: <button className="btn danger" disabled={!rogue || rogue.killed} onClick={() => rogue && shock("Rogue-77 is on a spending spree. Watch for CAP!", "RUNAWAY", rogue.address)}>{rogue?.killed ? "ROGUE-77 IS FROZEN" : "RUN LIVE"}</button>,
  };
  return (
    <div className="tour">
      <button className="btn wide" onClick={() => { location.hash = "story"; }}>▶ WATCH THE WHOLE STORY</button>
      <p className="small"><b>WATCH</b> replays a mechanism using real events from this city when there are any. Red buttons make it happen on-chain. You can also click any building.</p>
      {msg && <p className="msg" role="status">{msg}</p>}
      {FEATURES.map((f) => (
        <div className="feature" key={f.id}>
          <span className="ic">{f.icon}</span>
          <div><b>{f.name}</b><small>{f.contract}</small><p>{f.blurb}</p></div>
          <div className="acts"><button className="btn" onClick={() => set({ theatre: f.id })}>WATCH</button>{live[f.id]}</div>
        </div>
      ))}
      <div className="panel-title">SHAKE THE CITY</div>
      <div className="grid2">
        <button className="btn danger" onClick={() => shock("Scammers are undercutting every auction.", "SCAMMER", 1)}>🦹 SCAMMERS IN</button>
        <button className="btn" onClick={() => shock("Scammers out, demand back to normal.", "CALM")}>🕊 CALM</button>
        <button className="btn danger" onClick={() => shock("The protocol fee is now 8%.", "FEE", 800)}>FEE TO 8%</button>
        <button className="btn" onClick={() => shock("The protocol fee is back to 2%.", "FEE", 200)}>FEE TO 2%</button>
      </div>
      <p className="small">Now: fee {((stats?.feeBps ?? 0) / 100).toFixed(1)}%, demand ×{((stats?.demand ?? 100) / 100).toFixed(1)}, scammers {stats?.scamMode ? "active" : "quiet"}.</p>
      <div className="panel-title">LOOK DEEPER</div>
      <div className="grid2">
        <button className="btn" onClick={() => set({ tab: "job" })}>ONE JOB, STEP BY STEP</button>
        <button className="btn" onClick={() => set({ tab: "agents" })}>BOT LEADERBOARD</button>
        <button className="btn" onClick={() => set({ tab: "evidence" })}>SIMULATION RESULTS</button>
        <button className="btn" onClick={() => set({ tab: "console" })}>WRITE YOUR OWN SCAM</button>
        <a className="btn" href={explorer} target="_blank" rel="noreferrer">BLOCK EXPLORER ↗</a>
        <button className="btn" onClick={() => set({ tab: "feed" })}>LIVE EVENTS</button>
      </div>
    </div>
  );
}
