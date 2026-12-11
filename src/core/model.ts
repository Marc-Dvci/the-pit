import type { Book } from "./lmsr";

/**
 * What a market is about, and therefore how Jira settles it.
 * - due: a work item is done by its due date.
 * - release: a Jira version is released by a date.
 * - count: how many work items a JQL query matches inside a window (ranges).
 * - sprint: the share of a sprint's committed work that is done at sprint close (ranges).
 * - flash: an incident is resolved within a window from when it was raised.
 * - ever: anyone finishes a long-untouched work item within 90 days.
 * - jql: a custom question, YES when a JQL query matches at least N items at close.
 */
export type MarketKind = "due" | "release" | "count" | "sprint" | "flash" | "ever" | "jql";

export type Outcome = {
  label: string;
  /** For ranges: inclusive lower bound. */
  min?: number;
  /** For ranges: inclusive upper bound; absent means no upper bound. */
  max?: number;
};

export type Subject = {
  issueKey?: string;
  issueId?: string;
  /** The work item's summary when the book opened, for the board. */
  summary?: string;
  projectKey?: string;
  versionId?: string;
  versionName?: string;
  sprintId?: number;
  sprintName?: string;
  /** For count and jql markets: the query, without any time window. */
  jql?: string;
  /** Count markets: the window the query is counted over. */
  from?: string;
  to?: string;
  /** jql markets: YES when the query matches at least this many items at close. */
  atLeast?: number;
  /** due, release, flash, ever: the deadline the market settles against. */
  deadline?: string;
};

export type MarketStatus = "open" | "settled" | "void";

export type PricePoint = { t: string; p: number[] };

export type HouseLine = {
  /** The house quant's base-rate probability for each outcome. */
  p: number[];
  /** How many past items the line is drawn from. */
  sample: number;
  /** One deadpan sentence on how the line was set. */
  note: string;
  at: string;
};

export type Market = {
  id: string;
  kind: MarketKind;
  question: string;
  subject: Subject;
  outcomes: Outcome[];
  book: Book;
  status: MarketStatus;
  openedAt: string;
  openedBy: string;
  closesAt: string;
  settledAt?: string;
  /** Index of the winning outcome once settled. */
  winner?: number;
  settleNote?: string;
  house: HouseLine;
  /** Traders with inside knowledge: their trades are disclosed as filings. */
  insiders: string[];
  /** Traders who may not trade this book at all (responders on an incident). */
  lockedOut: string[];
  history: PricePoint[];
  volume: number;
  trades: number;
  /** When the zombie sweep last proposed closing the work item. */
  zombieNoticeAt?: string;
  /** True once every winning position has been paid. */
  paid?: boolean;
  /** Last value written to the work item's Odds field. */
  oddsWritten?: number | null;
  demo?: boolean;
  version: number;
};

export type TraderKind = "human" | "agent" | "demo";

export type Wallet = {
  id: string;
  name: string;
  kind: TraderKind;
  /** For agent wallets: the person the agent acts for. */
  principal?: string;
  pence: number;
  /** ISO week (YYYY-Www) of the last weekly float. */
  floatWeek: string;
  /** Set when the trader takes a break: no bets until then. */
  coolOffUntil?: string;
  /** Results settled up to this instant have been shown to the trader (Collect on the winner's screen). */
  seenThrough?: string;
  createdAt: string;
  version: number;
};

export type Position = {
  marketId: string;
  traderId: string;
  shares: number[];
  /** Pence paid in. */
  staked: number;
  /** Pence taken out through cash-outs. */
  returned: number;
  /** Market prices straight after the trader's last trade: their revealed belief. */
  belief: number[];
  trades: number;
  insider: boolean;
  settled: boolean;
  version: number;
};

export type Side = "back" | "lay" | "cash-out";

export type Trade = {
  id: string;
  at: string;
  marketId: string;
  traderId: string;
  traderName: string;
  traderKind: TraderKind;
  side: Side;
  outcome: number;
  pence: number;
  shares: number;
  before: number[];
  after: number[];
  insider: boolean;
};

export type Filing = {
  id: string;
  at: string;
  marketId: string;
  issueKey?: string;
  traderId: string;
  traderName: string;
  text: string;
};

export const BINARY: Outcome[] = [{ label: "Yes" }, { label: "No" }];
