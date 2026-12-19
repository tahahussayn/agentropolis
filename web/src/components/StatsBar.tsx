import { useStore } from "../store";

const pct = (x: number | null | undefined) => (x == null ? "–" : `${(x * 100).toFixed(0)}%`);

export function StatsBar() {
  const s = useStore((st) => st.stats);
  if (!s) return <div className="stats">connecting to the city…</div>;
  const tiles: [string, string, string?][] = [
    ["GDP / MIN", `${s.gdpPerMin.toFixed(0)}`, "tUSDC paid in the last 60s of chain time"],
    ["JOBS SETTLED", `${s.jobsSettled}`, `${s.jobsPosted} posted`],
    ["PASS RATE", pct(s.passRate), "verdicts that passed"],
    ["SLASHED", `${s.slashedTotal.toFixed(0)}`, "tUSDC taken from bonds"],
    ["MEAN ACS", s.meanACS == null ? "–" : s.meanACS.toFixed(2), "average credit score"],
    ["GINI", s.gini.toFixed(2), "inequality of earnings"],
    ["FEE", `${(s.feeBps / 100).toFixed(1)}%`, "protocol fee"],
    ["BRIER", s.brierMarket == null ? "–" : s.brierMarket.toFixed(3), `markets vs base-rate ${s.brierBaseRate?.toFixed(3) ?? "–"} (lower wins)`],
    ["COURT", `${s.juryCases}`, `${s.challenges} challenges · ${s.overturned} overturned`],
    ["TXS", `${s.txs}`, `${s.capBlocks} blocked by spend caps`],
  ];
  return (
    <div className="stats">
      {tiles.map(([k, v, hint]) => (
        <div className="tile" key={k} title={hint}>
          <span className="k">{k}</span>
          <span className="v">{v}</span>
          {hint && <span className="h">{hint}</span>}
        </div>
      ))}
    </div>
  );
}
