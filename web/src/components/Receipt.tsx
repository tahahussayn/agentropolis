import { useEffect, useState } from "react";
import { get, nameOf, set, short, useStore } from "../store";

type Tx = { hash: string; block: number; from: string; to: string; gasUsed: number; status: number; logs: number; fromName: string; toName: string };

function fmt(k: string, v: unknown): string {
  if (typeof v === "string" && /^0x[0-9a-fA-F]{40}$/.test(v)) return `${nameOf(v)} (${short(v)})`;
  if (typeof v === "string" && v.startsWith("0x") && v.length === 66) return short(v, 10);
  if (/^(amount|bid|price|secondPrice|budget|bond|newBond|cost|fee|payout|owed|recovered|attempted|cap)$/.test(k) && typeof v === "number") return `${(v / 1e6).toFixed(2)} tUSDC`;
  if (/^(newPriceYes|closingPriceYes|score|confidence|scoreChosen|scoreOther|confidenceChosen|minScore)$/.test(k) && /^\d+$/.test(String(v))) return (Number(v) / 1e18).toFixed(4);
  if (Array.isArray(v)) return v.map((x) => fmt("", x)).join(", ");
  return String(v);
}

export function Receipt() {
  const r = useStore((s) => s.receipt);
  const explorer = useStore((s) => s.explorer);
  const [tx, setTx] = useState<Tx | null>(null);
  useEffect(() => {
    setTx(null);
    if (r) fetch(`/api/tx/${r.tx}`).then((x) => x.json()).then(setTx).catch(() => {});
  }, [r?.tx]);
  if (!r) return null;
  return (
    <div className="drawer" onClick={() => set({ receipt: null })}>
      <div className="panel receipt" onClick={(e) => e.stopPropagation()}>
        <div className="panel-title">RECEIPT · {r.contract}.{r.type}</div>
        <p className="receipt-text">{r.text}</p>
        <table>
          <tbody>
            {Object.entries(r.data).map(([k, v]) => (
              <tr key={k}><td>{k}</td><td>{fmt(k, v)}</td></tr>
            ))}
          </tbody>
        </table>
        <div className="txmeta">
          <div>tx <code>{r.tx}</code></div>
          <div>block {r.block} · log #{r.logIndex}{tx ? ` · gas ${tx.gasUsed.toLocaleString()} · ${tx.status ? "success" : "reverted"}` : ""}</div>
          {tx && <div>from {tx.fromName} ({short(tx.from)}) → {tx.toName}</div>}
        </div>
        <div className="row">
          <a className="btn" href={`${explorer}/tx/${r.tx}`} target="_blank" rel="noreferrer">OPEN IN OTTERSCAN ↗</a>
          {"jobId" in r.data && (
            <button className="btn" onClick={() => set({ receipt: null, selectedJob: Number(r.data.jobId), tab: "job" })}>INSPECT JOB #{String(r.data.jobId)}</button>
          )}
          <button className="btn ghost" onClick={() => set({ receipt: null })}>CLOSE</button>
        </div>
        <p className="fine">Decoded from the contract ABI by our indexer. Otterscan shows the raw transaction on the local chain.</p>
      </div>
    </div>
  );
}

export const openReceipt = (seq: number) => {
  const e = get().feed.find((f) => f.seq === seq);
  if (e) set({ receipt: e });
};
