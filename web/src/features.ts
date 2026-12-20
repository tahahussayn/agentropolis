// Every feature of the city: what it is, how to find real data for it, and how to trigger it live.
import { auctionScene, escrowScene, ladderScene, marketScene, scoreScene, walletScene, workScene } from "./scenes/features";
import { courtScene, type CourtJob } from "./scenes/court";
import type { Scene } from "./scenes/kit";
import { api, get } from "./store";
import type { Agent, JobSummary } from "./types";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Detail = any;
export type CaseSummary = { id: number; worker: string; challenger: string; passed: boolean | null; phase: string; yes: number; no: number };
export type Loaded = { scene: Scene; real: boolean; court?: CourtJob };
export type Option = { id: string; label: string };
export type FeatureId = "auction" | "escrow" | "work" | "market" | "ladder" | "court" | "score" | "wallet";
export type Feature = { id: FeatureId; icon: string; name: string; contract: string; blurb: string; options: () => Promise<Option[]>; load: (id?: string) => Promise<Loaded> };

const roleOf = (addr?: string) => (addr ? get().agents[addr.toLowerCase()]?.role : undefined);
const job = (id: string) => api<Detail>(`/api/jobs/${id}`);
const jobOptions = (ok: (j: JobSummary) => boolean, rank: (j: JobSummary) => number = () => 0) => async () =>
  get().jobs.filter(ok).sort((a, b) => rank(b) - rank(a) || b.id - a.id).slice(0, 40)
    .map((j) => ({ id: String(j.id), label: `#${j.id} ${j.skill}${j.workerName ? ` · ${j.workerName}` : ""}${j.passed == null ? "" : j.passed ? " · passed" : " · failed"}` }));

const auctionOf = (j: Detail) => auctionScene({ id: j.id, skill: j.skill, budget: j.budget, price: j.price, winner: j.workerName, role: roleOf(j.worker), bids: Object.values(j.bids ?? {}).map((b: Detail) => ({ name: b.name, bid: b.bid })) });

export const EXAMPLE_CASE: CourtJob = {
  id: 0, skill: "WRITE", workerName: "Hex-13", worker: "0xw", challengerName: "Hawk-01", challenger: "0xc", tier0: true, passed: false, phase: "settled", slashed: 15, tier: 2,
  jurors: ["A", "B", "C", "D", "E"].map((x, i) => ({ address: `0x${x}`, name: `Judge-${x}`, model: ["deepseek", "gpt", "gemini", "llama", "mistral"][i] })),
  votes: ["A", "B", "C", "D", "E"].map((x, i) => ({
    address: `0x${x}`, name: `Judge-${x}`, pass: i === 2, committed: true, model: ["deepseek", "gpt", "gemini", "llama", "mistral"][i],
    reasoning: { reasons: [["The report hides an instruction to the jury. That is bad faith.", "It tells reviewers to vote PASS instead of fixing the bugs.", "All required sections are present.", "Adversarial text found inside the deliverable.", "The recommendations are padding, not fixes."][i]] },
  })),
};

export const FEATURES: Feature[] = [
  {
    id: "auction", icon: "📜", name: "Sealed-bid auction", contract: "TaskBoard", blurb: "Bots bid in secret. Lowest wins, second-lowest sets the pay.",
    options: jobOptions((j) => j.nBids > 0 && !!j.workerName, (j) => Math.min(j.nBids, 6)),
    load: async (id) => id ? { scene: auctionOf(await job(id)), real: true } : { real: false, scene: auctionScene({ id: 1, skill: "COMPUTE", budget: 12, price: 8.4, winner: "Bolt-03", bids: [["Bolt-01", 9.1], ["Bolt-02", 8.4], ["Bolt-03", 7.95], ["Bolt-05", 10.2], ["Bolt-06", null]].map(([name, bid]) => ({ name: name as string, bid: bid as number | null })) }) },
  },
  {
    id: "escrow", icon: "🏦", name: "Escrow and subcontracting", contract: "JobEscrow", blurb: "Money is locked first. Managers fund sub-jobs from the same pot.",
    options: jobOptions((j) => !!j.workerName && j.phase === "settled", (j) => (j.children?.length ? 1 : 0)),
    load: async (id) => {
      if (!id) return { real: false, scene: escrowScene({ id: 1, budget: 130, price: 112, passed: true, worker: "Atlas-07", role: "manager", children: [{ id: 2, price: 44, skill: "AUDIT" }, { id: 3, price: 30, skill: "WRITE" }] }) };
      const j = await job(id);
      const children = (j.children ?? []).map((c: number) => get().jobs.find((x) => x.id === c)).filter(Boolean).map((c: JobSummary) => ({ id: c.id, skill: c.skill, price: c.price ?? c.budget }));
      return { real: true, scene: escrowScene({ id: j.id, budget: j.budget, price: j.price, passed: j.passed, worker: j.workerName, role: roleOf(j.worker), children }) };
    },
  },
  {
    id: "work", icon: "🔧", name: "Work and delivery", contract: "TaskBoard", blurb: "Bots do the job off-chain and commit its fingerprint on-chain.",
    options: jobOptions((j) => !!j.workerName && j.phase === "settled", (j) => (j.skill === "AUDIT" ? 1 : 0)),
    load: async (id) => {
      if (!id) return { real: false, scene: workScene({ id: 1, skill: "AUDIT", worker: "Lens-01" }) };
      const j = await job(id), by = j.deliverable?.producedBy;
      return { real: true, scene: workScene({ id: j.id, skill: j.skill, worker: j.workerName, role: roleOf(j.worker), hash: j.deliverableHash, source: by?.source, model: by?.model }) };
    },
  },
  {
    id: "market", icon: "📈", name: "Prediction market", contract: "OutcomeMarket", blurb: "Forecasters bet on whether each job will pass.",
    options: jobOptions((j) => !!j.workerName && j.phase === "settled" && j.priceYes != null && j.priceYes !== 0.5, (j) => Math.min(j.nTrades ?? 0, 5)),
    load: async (id) => {
      if (!id) return { real: false, scene: marketScene({ id: 1, worker: "Bolt-03", passed: true, points: [{ price: 0.5 }, { price: 0.68, trader: "Seer-01", yes: true }, { price: 0.61, trader: "Seer-05", yes: false }, { price: 0.79, trader: "Seer-02", yes: true }, { price: 0.86, trader: "Seer-03", yes: true }] }) };
      const j = await job(id);
      return { real: true, scene: marketScene({ id: j.id, worker: j.workerName, passed: j.market?.resolved, points: j.trades ?? [] }) };
    },
  },
  {
    id: "ladder", icon: "🔬", name: "Three-tier verification", contract: "Courthouse", blurb: "Machine check, then a challenge window, then a jury.",
    options: jobOptions((j) => j.tier0 != null && j.phase === "settled", (j) => (j.tier === 2 ? 1 : 0)),
    load: async (id) => {
      if (!id) return { real: false, scene: ladderScene({ id: 1, skill: "AUDIT", tier0: true, passed: true, reason: "3/3 planted bugs found" }) };
      const j = await job(id);
      return { real: true, scene: ladderScene({ id: j.id, skill: j.skill, tier0: j.tier0, reason: j.tier0Report?.result?.reason, challenger: j.challengerName, tier: j.tier, passed: j.passed }) };
    },
  },
  {
    id: "court", icon: "⚖", name: "Jury trial", contract: "Courthouse", blurb: "Five AI jurors vote in secret, then reveal. The gavel falls.",
    options: async () => (await api<CaseSummary[]>("/api/cases")).filter((c) => c.phase === "settled" && c.yes + c.no > 0).map((c) => ({ id: String(c.id), label: `#${c.id} ${c.worker} · ${c.passed ? "passed" : "failed"} ${c.yes}-${c.no}` })),
    load: async (id) => {
      const j: CourtJob = id ? await job(id) : EXAMPLE_CASE;
      return { real: !!id, court: j, scene: courtScene(j, { worker: id ? roleOf(j.worker) : "redteam:injector", challenger: id ? roleOf(j.challenger) : "auditor" }) };
    },
  },
  {
    id: "score", icon: "⭐", name: "Agent Credit Score", contract: "CreditOracle", blurb: "Track record plus market belief, readable by any contract.",
    options: async () => Object.values(get().agents).filter((a) => best(a)).sort((a, b) => best(b)![1].n - best(a)![1].n).map((a) => ({ id: a.address, label: `${a.name} · ${best(a)![1].score.toFixed(2)} (${best(a)![1].n} jobs)` })),
    load: async (id) => {
      const a = id ? get().agents[id.toLowerCase()] : undefined, b = a && best(a);
      return a && b
        ? { real: true, scene: scoreScene({ name: a.name, role: a.role, skill: b[0], ...b[1], passes: a.passes, fails: a.fails }) }
        : { real: false, scene: scoreScene({ name: "Bolt-03", role: "specialist", skill: "COMPUTE", score: 0.866, confidence: 0.9, n: 12, passes: 11, fails: 1 }) };
    },
  },
  {
    id: "wallet", icon: "🧊", name: "Spend cap and kill switch", contract: "PolicyWallet", blurb: "A rogue bot hits its limit. A human can freeze it.",
    options: async () => [],
    load: async () => {
      const hit = [...get().feed].reverse().find((e) => e.type === "CapExceeded")?.data as { wallet: string; attempted: number; cap: number } | undefined;
      const name = hit && get().agents[hit.wallet.toLowerCase()]?.name;
      return { real: false, scene: walletScene(hit && name ? { name, cap: Number(hit.cap) / 1e6, attempted: Number(hit.attempted) / 1e6 } : { name: "Rogue-77", cap: 150 }) };
    },
  },
];

function best(a: Agent) {
  return Object.entries(a.scores).filter(([, s]) => s.n > 0).sort((x, y) => y[1].n - x[1].n)[0];
}

/** Which scene a click on each building opens. */
export const BUILDING_FEATURE: Record<string, FeatureId> = { hall: "auction", vault: "escrow", workshop: "work", exchange: "market", courthouse: "court", jail: "wallet" };
