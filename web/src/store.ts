import { useSyncExternalStore } from "react";
import { INJECTION } from "./judge";
import type { Sky } from "./city/map";
import type { FeatureId } from "./features";
import type { Agent, CityState, FeedItem, JobSummary, Stats, Thought } from "./types";

export type Effect = { id: number; kind: "coin" | "slash" | "bubble" | "ko" | "cap"; agent: string; text?: string; t0: number };

type Store = {
  connected: boolean;
  stats: Stats | null;
  agents: Record<string, Agent>;
  jobs: JobSummary[];
  feed: FeedItem[];
  thoughts: Thought[];
  explorer: string;
  llmMode: string;
  deployment: Record<string, string | number>;
  hires: CityState["hires"];
  tab: "tour" | "feed" | "job" | "agents" | "evidence" | "console";
  selectedJob: number | null;
  selectedAgent: string | null;
  receipt: FeedItem | null;
  battleJob: number | null;
  battleUntil: number;
  theatre: FeatureId | null;
  story: number | null; // slide index while the presentation is open
  sky: Sky;
  trial: { job?: number; error?: string; startedAt: number } | null; // a trial the viewer summoned
  dialog: { text: string; who?: string; severity?: string; key: number } | null;
};

let state: Store = {
  connected: false, stats: null, agents: {}, jobs: [], feed: [], thoughts: [], explorer: "http://localhost:5100",
  llmMode: "", deployment: {}, hires: [], tab: "feed", selectedJob: null, selectedAgent: null, receipt: null,
  battleJob: null, battleUntil: 0, theatre: null, story: null, sky: "auto", trial: null, dialog: null,
};
const listeners = new Set<() => void>();
export const effects: Effect[] = [];
let effectId = 0;

export function get() {
  return state;
}
export function set(patch: Partial<Store>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}
export function useStore<T>(sel: (s: Store) => T): T {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => sel(state),
  );
}

export function pushEffect(kind: Effect["kind"], agent: string | undefined, text?: string) {
  if (!agent) return;
  effects.push({ id: effectId++, kind, agent: agent.toLowerCase(), text, t0: performance.now() });
  if (effects.length > 200) effects.splice(0, effects.length - 200);
}

function applySnapshot(s: CityState) {
  const agents: Record<string, Agent> = {};
  for (const a of s.agents) agents[a.address.toLowerCase()] = a;
  set({ stats: s.stats, agents, jobs: s.jobs, explorer: s.explorer, llmMode: s.llmMode, deployment: s.deployment, hires: s.hires });
}

const DIALOG_TYPES = new Set([
  "Slashed", "Challenged", "Verdict", "JobAwarded", "Shock", "Killed", "CapExceeded", "Hired", "VoteRevealed", "ManagerLiable",
]);

function onEvent(e: FeedItem) {
  const feed = [...state.feed, e].slice(-500);
  const d = e.data as Record<string, string>;
  const patch: Partial<Store> = { feed };
  switch (e.type) {
    case "Paid": pushEffect("coin", d.to, `+${(Number(d.amount) / 1e6).toFixed(1)}`); break;
    case "Slashed": pushEffect("slash", d.agent, `-${(Number(d.amount) / 1e6).toFixed(1)}`); break;
    case "BidCommitted": pushEffect("bubble", d.bidder, "?"); break;
    case "Challenged": pushEffect("bubble", d.challenger, "!"); break;
    case "Trade": pushEffect("bubble", d.trader, "%"); break;
    case "Killed": pushEffect("ko", d.wallet, "K.O."); break;
    case "CapExceeded": pushEffect("cap", d.wallet, "CAP!"); break;
    case "VoteRevealed": pushEffect("bubble", d.juror, (d as unknown as { pass: boolean }).pass ? "✓" : "✗"); break;
    case "JobPosted":
      // the Judge Console always posts a 30 tUSDC WRITE job with no score gate
      if (state.trial && !state.trial.job && Number(d.skill) === 2 && Number(d.budget) === 30e6 && Number(d.minScore) === 0)
        patch.trial = { ...state.trial, job: Number(d.jobId) };
      break;
    case "JurorsDrawn":
      patch.battleJob = Number(d.jobId);
      patch.battleUntil = 0;
      if (state.trial?.job === Number(d.jobId)) { patch.trial = null; patch.theatre = null; } // the summoned case takes the stage
      break;
    case "Verdict":
      if (state.trial?.job === Number(d.jobId)) patch.trial = null; // settled without a jury
      if (state.battleJob === Number(d.jobId)) patch.battleUntil = performance.now() + 6000;
      break;
  }
  if (e.text && DIALOG_TYPES.has(e.type)) {
    patch.dialog = { text: e.text, severity: e.severity, key: e.seq };
  }
  set(patch);
}

export function connect() {
  const proto = location.protocol === "https:" ? "wss" : "ws";
  const ws = new WebSocket(`${proto}://${location.host}/ws`);
  ws.onopen = () => set({ connected: true });
  ws.onclose = () => {
    set({ connected: false });
    setTimeout(connect, 1500);
  };
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    if (msg.kind === "snapshot") {
      applySnapshot(msg.state);
      set({ feed: msg.feed, thoughts: msg.thoughts });
    } else if (msg.kind === "event") {
      onEvent(msg.event);
    } else if (msg.kind === "thought") {
      set({ thoughts: [...state.thoughts, msg.thought].slice(-400) });
    } else if (msg.kind === "stats") {
      const agents = { ...state.agents };
      for (const a of msg.agents as Partial<Agent>[]) {
        const k = a.address!.toLowerCase();
        if (agents[k]) agents[k] = { ...agents[k], ...a };
      }
      set({ stats: msg.stats, agents });
    }
  };
  // full refresh for jobs + scores (cheap, local)
  setInterval(async () => {
    try {
      const r = await fetch("/api/state");
      if (r.ok) applySnapshot(await r.json());
    } catch {
      /* api restarting */
    }
  }, 4000);
}

export async function api<T = unknown>(path: string, body?: unknown): Promise<T> {
  const r = await fetch(path, body === undefined ? undefined : {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error(await r.text());
  return r.json();
}

/** Post a prompt-injection deliverable through the Judge Console: the machine check fails it, its author appeals, a jury sits. */
export async function summonTrial() {
  const startedAt = Date.now();
  set({ trial: { startedAt } });
  try {
    await api("/api/judge", { text: INJECTION });
  } catch (e) {
    set({ trial: { startedAt, error: String(e) } });
  }
  setTimeout(() => { if (state.trial?.startedAt === startedAt) set({ trial: null }); }, 180_000);
}

export const short = (h?: string, n = 6) => (h ? `${h.slice(0, n)}…${h.slice(-4)}` : "");
export const usd = (x?: number | null, d = 2) => (x == null ? "–" : x.toFixed(d));
export function nameOf(addr?: string) {
  if (!addr) return "?";
  return state.agents[addr.toLowerCase()]?.name ?? short(addr);
}
