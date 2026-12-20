import { CityCanvas } from "./city/CityCanvas";
import { Receipt } from "./components/Receipt";
import { SidePanel } from "./components/SidePanel";
import { StatsBar } from "./components/StatsBar";
import { Story } from "./components/Story";
import { set, useStore } from "./store";
import type { Sky } from "./city/map";

const SKIES: Sky[] = ["auto", "day", "dusk", "night"];

export function App() {
  const connected = useStore((s) => s.connected);
  const stats = useStore((s) => s.stats);
  const mode = useStore((s) => s.llmMode);
  const sky = useStore((s) => s.sky);
  return (
    <div className="app">
      <header>
        <div className="brand">
          <span className="logo">▣</span> AGENTROPOLIS
          <small>a city where only bots work · every number is on-chain</small>
        </div>
        <div className="hdr-right">
          <button className="btn danger" onClick={() => { location.hash = "story"; }}>▶ STORY</button>
          <button className="btn" onClick={() => set({ tab: "tour" })}>TOUR</button>
          <button className="btn ghost" title="Time of day in the city" onClick={() => set({ sky: SKIES[(SKIES.indexOf(sky) + 1) % SKIES.length] })}>SKY: {sky.toUpperCase()}</button>
          <span className={`pill ${connected ? "ok" : "bad"}`}>{connected ? "LIVE" : "OFFLINE"}</span>
          <span className="pill">BLOCK {stats?.block ?? "…"}</span>
          <span className="pill">LLM {mode.toUpperCase() || "?"}</span>
          {stats?.scamMode && <span className="pill bad blink">SCAM MODE</span>}
        </div>
      </header>
      <StatsBar />
      <main>
        <section className="left">
          <div className="stage">
            <CityCanvas />
          </div>
        </section>
        <SidePanel />
      </main>
      <Receipt />
      <Story />
    </div>
  );
}
