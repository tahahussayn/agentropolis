export type Stats = {
  block: number; chainTime: number; gdpPerMin: number; jobsPosted: number; jobsSettled: number;
  passRate: number | null; slashedTotal: number; paidTotal: number; refundedTotal: number; feesTotal: number;
  meanACS: number | null; gini: number; feeBps: number; brierMarket: number | null; brierBaseRate: number | null;
  marketsResolved: number; challenges: number; overturned: number; juryCases: number; trades: number;
  volume: number; txs: number; capBlocks: number; agents: number; killed: number; scamMode: boolean; demand: number;
};

export type Score = { score: number; confidence: number; n: number };

export type Agent = {
  address: string; id: number; name: string; role: string; model: string; skills: string[];
  bond: number; earned: number; slashed: number; jobs_won: number; passes: number; fails: number;
  scores: Record<string, Score>; killed: boolean; cap_hits: number; district: string; registered_at: number;
};

export type JobSummary = {
  id: number; phase: string; skill: string; budget: number; price?: number; posterName?: string;
  workerName?: string; parent?: number | null; passed?: boolean; tier?: number; tier0?: boolean;
  postedAt?: number; settledAt?: number; children?: number[]; priceYes?: number | null; nBids: number; nTrades?: number;
};

export type FeedItem = {
  seq: number; type: string; contract: string; block: number; tx: string; logIndex: number; ts: number;
  data: Record<string, unknown>; offchain: boolean; text?: string; severity?: "good" | "bad" | "warn";
};

export type Thought = {
  type: "Thought"; offchain: true; ts: number; agent: string; name: string; text: string; job?: number | null;
  role?: string; llm?: string; model?: string;
};

export type CityState = {
  stats: Stats; agents: Agent[]; jobs: JobSummary[]; hires: Hire[]; shocks: unknown[];
  deployment: Record<string, string | number>; explorer: string; llmMode: string;
};

export type Hire = { chosen: string; other: string; skill: string; scoreChosen: number; scoreOther: number; tx: string };
