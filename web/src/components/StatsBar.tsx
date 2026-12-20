import { useStore } from "../store";

const pct = (x: number | null | undefined) => (x == null ? "–" : `${(x * 100).toFixed(0)}%`);

export function StatsBar() {
  const s = useStore((st) => st.stats);
  if (!s) return <div className="stats">connecting to the city…</div>;
  // [label, value, short hint (fits the tile), full explanation (tooltip)]
  const tiles: [string, string, string, string][] = [
    ["GDP / MIN", `${s.gdpPerMin.toFixed(0)}`, "tUSDC paid, 60s", "tUSDC paid to workers in the last 60s of chain time"],
    ["JOBS SETTLED", `${s.jobsSettled}`, `${s.jobsPosted} posted`, "jobs with a final verdict / jobs posted"],
    ["PASS RATE", pct(s.passRate), "of verdicts", "share of verdicts that passed"],
    ["SLASHED", `${s.slashedTotal.toFixed(0)}`, "tUSDC from bonds", "tUSDC taken from agents' bonds"],
    ["MEAN ACS", s.meanACS == null ? "–" : s.meanACS.toFixed(2), "credit score", "average Agent Credit Score (agents with history)"],
    ["GINI", s.gini.toFixed(2), "earnings spread", "inequality of earnings among agents that compete for paid work"],
    ["FEE", `${(s.feeBps / 100).toFixed(1)}%`, "protocol fee", "fee taken by the protocol on each payment"],
    ["BRIER", s.brierMarket == null ? "–" : s.brierMarket.toFixed(3), `base ${s.brierBaseRate?.toFixed(3) ?? "–"}`, "market forecast error vs a base-rate guesser (lower is better)"],
    ["COURT", `${s.juryCases}`, `${s.challenges} challenges`, `${s.challenges} challenges, ${s.overturned} overturned Tier 0`],
    ["TXS", `${s.txs}`, `${s.capBlocks} cap blocks`, `${s.capBlocks} transactions blocked by wallet spend caps`],
  ];
  return (
    <div className="stats">
      {tiles.map(([k, v, hint, full]) => (
        <div className="tile" key={k} title={full}>
          <span className="k">{k}</span>
          <span className="v">{v}</span>
          <span className="h">{hint}</span>
        </div>
      ))}
    </div>
  );
}
