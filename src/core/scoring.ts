/**
 * The form guide ranks forecasters by calibration, not by wealth. Each trader's belief on a book is
 * the market price straight after their last trade on it; once the book settles, the Brier score
 * Σ (p_i − o_i)² measures how far that belief was from what happened (0 is perfect, 2 is as wrong as
 * possible). Agents trade from their own wallets and are ranked on the same table, with no handicap. None has asked
 * for one, which is either confidence or a missing capability.
 */
import type { Market, Position, TraderKind, Wallet } from "./model";
import { exposure } from "./trade";

export function brier(belief: number[], winner: number): number {
  return belief.reduce((s, p, i) => s + (p - (i === winner ? 1 : 0)) ** 2, 0);
}

export type FormRow = {
  traderId: string;
  name: string;
  kind: TraderKind;
  /** Settled books the trader held a view on. */
  settled: number;
  /** Mean Brier score over settled books; null until one has settled. */
  brier: number | null;
  /** Chips won or lost on settled books, in pence. */
  pnl: number;
  /** Open books with chips at risk. */
  open: number;
  insiderTrades: number;
};

export function formGuide(input: {
  wallets: Wallet[];
  markets: Market[];
  positions: Position[];
}): FormRow[] {
  const byId = new Map(input.markets.map((m) => [m.id, m]));
  const rows = new Map<string, FormRow>();
  for (const w of input.wallets)
    rows.set(w.id, {
      traderId: w.id,
      name: w.name,
      kind: w.kind,
      settled: 0,
      brier: null,
      pnl: 0,
      open: 0,
      insiderTrades: 0,
    });
  const sums = new Map<string, number>();
  for (const p of input.positions) {
    const row = rows.get(p.traderId);
    const market = byId.get(p.marketId);
    if (!row || !market || p.trades === 0) continue;
    if (p.insider) row.insiderTrades += 1;
    if (market.status === "settled" && market.winner !== undefined && p.belief.length) {
      row.settled += 1;
      sums.set(p.traderId, (sums.get(p.traderId) ?? 0) + brier(p.belief, market.winner));
      row.pnl += Math.floor((p.shares[market.winner] ?? 0) * 100) + p.returned - p.staked;
    } else if (market.status === "open" && exposure(p) > 0) row.open += 1;
  }
  for (const [id, total] of sums) {
    const row = rows.get(id)!;
    row.brier = Number((total / row.settled).toFixed(3));
  }
  return [...rows.values()]
    .filter((r) => r.settled > 0 || r.open > 0)
    .sort(
      (a, b) =>
        (a.brier ?? 9) - (b.brier ?? 9) ||
        b.settled - a.settled ||
        b.pnl - a.pnl ||
        a.name.localeCompare(b.name),
    );
}

/** One line on a trader's form, for the form guide. */
export function formNote(row: FormRow): string {
  if (row.brier === null) return "Unraced. All potential.";
  if (row.brier < 0.2) return "Sharp. Suspiciously so.";
  if (row.brier < 0.4) return "Reliable, in a quiet way.";
  if (row.brier < 0.6) return "Better than a coin. Narrowly.";
  return "Bold. Wrong, mostly, but bold.";
}
