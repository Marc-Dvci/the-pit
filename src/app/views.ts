/** What the screens, Rovo and MCP see: plain data built from stored records, with odds and words. */
import { insideViewLine, raceCall, remarks, settleLine } from "../core/copy";
import { insideView } from "../core/house";
import { prices } from "../core/lmsr";
import type { Filing, Market, Position, Trade, Wallet } from "../core/model";
import { oddsLabel, oddsSide, percent } from "../core/odds";
import { costOf } from "../core/lmsr";
import { PENCE } from "../core/ledger";
import { tapeLine } from "../core/trade";

export type OutcomeView = {
  label: string;
  p: number;
  percent: number;
  odds: string;
  side: string;
  house: number;
};

export type MarketCard = {
  id: string;
  kind: Market["kind"];
  question: string;
  status: Market["status"];
  issueKey?: string;
  summary?: string;
  projectKey?: string;
  versionId?: string;
  versionName?: string;
  sprintName?: string;
  closesAt: string;
  outcomes: OutcomeView[];
  inside: { outcome: number; points: number; line: string };
  /** The commentator's call on a two-way book, from its first price to now. */
  call: string;
  houseNote: string;
  volume: number;
  trades: number;
  spark: number[];
  winner?: number;
  settledAt?: string;
  settleLine: string;
  demo: boolean;
  insiders: number;
};

const safeP = (p: number) => Math.min(0.99, Math.max(0.01, p));

/** `status` is the work item's Jira status, when the caller has it, for the commentator. */
export function card(m: Market, status?: string): MarketCard {
  const p = prices(m.book);
  const inside = insideView(p, m.house.p);
  const first = m.history[0]?.p[0] ?? m.house.p[0] ?? p[0]!;
  return {
    id: m.id,
    kind: m.kind,
    question: m.question,
    status: m.status,
    issueKey: m.subject.issueKey,
    summary: m.subject.summary,
    projectKey: m.subject.projectKey,
    versionId: m.subject.versionId,
    versionName: m.subject.versionName,
    sprintName: m.subject.sprintName,
    closesAt: m.closesAt,
    outcomes: m.outcomes.map((o, i) => ({
      label: o.label,
      p: p[i]!,
      percent: percent(p[i]!),
      odds: oddsLabel(safeP(p[i]!)),
      side: oddsSide(safeP(p[i]!)),
      house: m.house.p[i] ?? 0,
    })),
    inside: {
      ...inside,
      line: insideViewLine(
        inside.points,
        m.outcomes[inside.outcome]?.label ?? "",
        remarks(inside.points, m.trades === 0)[0],
      ),
    },
    call:
      m.outcomes.length === 2 && m.status === "open"
        ? raceCall(m.subject.issueKey ?? m.subject.versionName ?? "This one", first, p[0]!, status)
        : "",
    houseNote: m.house.note,
    volume: m.volume,
    trades: m.trades,
    spark: m.history.slice(-40).map((h) => h.p[0] ?? 0),
    winner: m.winner,
    settledAt: m.settledAt,
    settleLine: settleLine(m),
    demo: Boolean(m.demo),
    insiders: m.insiders.length,
  };
}

/** The same cards with a different remark on each row, so a full board never repeats itself early. */
export function varied(cards: MarketCard[]): MarketCard[] {
  const turns = new Map<readonly string[], number>();
  return cards.map((c) => {
    const lines = remarks(c.inside.points, c.trades === 0);
    const turn = turns.get(lines) ?? 0;
    turns.set(lines, turn + 1);
    const label = c.outcomes[c.inside.outcome]?.label ?? "";
    return {
      ...c,
      inside: {
        ...c.inside,
        line: insideViewLine(c.inside.points, label, lines[turn % lines.length]),
      },
    };
  });
}

export type PositionView = {
  shares: number[];
  staked: number;
  returned: number;
  /** Pence the position would fetch if cashed out now. */
  cashValue: number;
  /** Pence each outcome would pay. */
  returns: number[];
  insider: boolean;
};

export function positionView(m: Market, p: Position | null): PositionView | null {
  if (!p || p.trades === 0) return null;
  let value = 0;
  const book = { b: m.book.b, q: m.book.q.slice() };
  p.shares.forEach((s, i) => {
    if (s <= 0 || m.status !== "open") return;
    value += -costOf(book, i, -s);
    book.q[i] = (book.q[i] ?? 0) - s;
  });
  return {
    shares: p.shares,
    staked: p.staked,
    returned: p.returned,
    cashValue: Math.floor(value * PENCE),
    returns: p.shares.map((s) => Math.floor(s * PENCE)),
    insider: p.insider,
  };
}

export type TapeItem = {
  id: string;
  at: string;
  text: string;
  kind: string;
  insider: boolean;
  marketId: string;
};

export function tape(trades: Trade[], markets: Map<string, Market>): TapeItem[] {
  return trades.flatMap((t) => {
    const m = markets.get(t.marketId);
    return m
      ? [
          {
            id: t.id,
            at: t.at,
            text: tapeLine(t, m),
            kind: t.side,
            insider: t.insider,
            marketId: t.marketId,
          },
        ]
      : [];
  });
}

export type WalletView = {
  id: string;
  name: string;
  kind: Wallet["kind"];
  pence: number;
  chips: string;
};

export const walletView = (w: Wallet): WalletView => ({
  id: w.id,
  name: w.name,
  kind: w.kind,
  pence: w.pence,
  chips: (w.pence / PENCE).toLocaleString("en-GB", { maximumFractionDigits: 2 }),
});

export type FilingView = Filing;
