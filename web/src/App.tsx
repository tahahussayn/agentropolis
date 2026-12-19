import { CityCanvas } from "./city/CityCanvas";
import { Battle } from "./components/Battle";
import { Receipt } from "./components/Receipt";
import { SidePanel } from "./components/SidePanel";
import { StatsBar } from "./components/StatsBar";
import { useStore } from "./store";

export function App() {
  const connected = useStore((s) => s.connected);
  const stats = useStore((s) => s.stats);
  const mode = useStore((s) => s.llmMode);
  return (
    <div className="app">
      <header>
        <div className="brand">
          <span className="logo">▣</span> AGENTROPOLIS
          <small>a city where only bots work · every number is on-chain</small>
        </div>
        <div className="hdr-right">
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
            <Battle />
          </div>
        </section>
        <SidePanel />
      </main>
      <Receipt />
    </div>
  );
}
