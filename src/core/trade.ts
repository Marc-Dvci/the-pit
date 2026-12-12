/**
 * Placing a bet, cashing out, settling and voiding: pure functions from the current state to the next
 * state plus the ledger entries that move the chips. The house (the market maker) is always the other
 * side, so a single trader can always trade.
 */
import { costOf, prices, sharesFor } from "./lmsr";
import { type Entry, wallet, PENCE } from "./ledger";
import type { Market, Position, Trade, Wallet, Side } from "./model";
import { oddsLabel, percent } from "./odds";

export const LIMITS = {
  /** Smallest stake, in pence. */
  minStake: 1 * PENCE,
  /** Largest single stake, in pence. */
  maxStake: 200 * PENCE,
  /** Most a trader may have at risk on one book, in pence. */
  maxExposure: 300 * PENCE,
  /** Most an insider may have at risk on their own work, in pence. */
  maxInsiderExposure: 150 * PENCE,
  /** Largest price move a trader accepts between quote and bet, in probability. */
  slippage: 0.03,
  /** Price points kept per market for its chart. */
  historyPoints: 240,
};

export type Quote = {
  outcome: number;
  pence: number;
  shares: number;
  /** Pence the shares pay if the outcome wins. */
  returns: number;
  before: number[];
  after: number[];
  odds: string;
};

export function emptyPosition(marketId: string, traderId: string, n: number): Position {
  return {
    marketId,
    traderId,
    shares: Array.from({ length: n }, () => 0),
    staked: 0,
    returned: 0,
    belief: [],
    trades: 0,
    insider: false,
    settled: false,
    version: 0,
  };
}

/** Pence a trader still has at risk on a book: paid in minus taken out, never below zero. */
export const exposure = (p: Position) => Math.max(0, p.staked - p.returned);

/** On a two-outcome book, "back" buys Yes and "lay" buys No. On ranges, a trader backs one range. */
export function outcomeFor(market: Market, side: Side, outcome?: number): number {
  if (market.outcomes.length === 2 && outcome === undefined) {
    if (side === "back") return 0;
    if (side === "lay") return 1;
  }
  if (outcome === undefined || !Number.isInteger(outcome))
    throw new Error("Pick the range you are backing");
  if (outcome < 0 || outcome >= market.outcomes.length)
    throw new Error("No such outcome on this book");
  return outcome;
}

export function quote(market: Market, outcome: number, pence: number): Quote {
  if (!Number.isInteger(pence) || pence <= 0)
    throw new Error("A stake is a positive number of chips");
  const before = prices(market.book);
  const shares = sharesFor(market.book, outcome, pence / PENCE);
  const q = market.book.q.slice();
  q[outcome] = (q[outcome] ?? 0) + shares;
  const after = prices({ b: market.book.b, q });
  return {
    outcome,
    pence,
    shares,
    returns: Math.floor(shares * PENCE),
    before,
    after,
    odds: oddsLabel(pence / PENCE / shares),
  };
}

export type BetInput = {
  market: Market;
  wallet: Wallet;
  position: Position;
  outcome: number;
  pence: number;
  /** The price the trader saw. Refused when the market has moved by more than the slippage limit. */
  seen?: number;
  insider: boolean;
  side: Side;
  now: string;
  ids: () => string;
};

export type BetResult = {
  market: Market;
  wallet: Wallet;
  position: Position;
  entries: Entry[];
  trade: Trade;
  quote: Quote;
};

function appendHistory(market: Market, t: string, p: number[]) {
  const history = [...market.history, { t, p }];
  if (history.length <= LIMITS.historyPoints) return history;
  // Thin the oldest half by keeping every other point, so the chart keeps its shape.
  const half = Math.floor(history.length / 2);
  return [...history.slice(0, half).filter((_, i) => i % 2 === 0), ...history.slice(half)];
}

export function placeBet(input: BetInput): BetResult {
  const { market, wallet: purse, position, outcome, pence, seen, insider, side, now, ids } = input;
  if (market.status !== "open")
    throw new Error("This book is closed. The Pit admires your persistence.");
  if (Date.parse(now) >= Date.parse(market.closesAt))
    throw new Error("Betting has closed on this one. The result is being weighed.");
  if (
    market.lockedOut.includes(purse.id) ||
    (purse.principal && market.lockedOut.includes(purse.principal))
  )
    throw new Error("You are working this incident, so you may not bet on it. Fix it instead.");
  if (pence < LIMITS.minStake) throw new Error("The minimum stake is one chip");
  if (pence > LIMITS.maxStake)
    throw new Error(
      `The maximum stake is ${LIMITS.maxStake / PENCE} chips. The Pit is not a casino. Technically.`,
    );
  if (pence > purse.pence)
    throw new Error(
      "Insufficient chips. The Pit does not extend credit, on principle and on advice.",
    );
  const cap = insider ? LIMITS.maxInsiderExposure : LIMITS.maxExposure;
  if (exposure(position) + pence > cap)
    throw new Error(
      insider
        ? `Insiders may have at most ${cap / PENCE} chips on their own work. Your keenness has been noted.`
        : `You may have at most ${cap / PENCE} chips on one book.`,
    );
  const q = quote(market, outcome, pence);
  if (seen !== undefined && Math.abs((q.before[outcome] ?? 0) - seen) > LIMITS.slippage + 1e-9)
    throw new Error(
      "The price moved while you were deciding. That is markets for you. Have another look.",
    );
  const book = { b: market.book.b, q: market.book.q.slice() };
  book.q[outcome] = (book.q[outcome] ?? 0) + q.shares;
  const nextMarket: Market = {
    ...market,
    book,
    history: appendHistory(market, now, q.after),
    volume: market.volume + pence,
    trades: market.trades + 1,
    version: market.version + 1,
  };
  const shares = position.shares.slice();
  shares[outcome] = (shares[outcome] ?? 0) + q.shares;
  const nextPosition: Position = {
    ...position,
    shares,
    staked: position.staked + pence,
    belief: q.after,
    trades: position.trades + 1,
    insider: position.insider || insider,
    version: position.version + 1,
  };
  const entry: Entry = {
    id: ids(),
    at: now,
    kind: "stake",
    from: wallet(purse.id),
    to: "house",
    pence,
    memo: `${side === "lay" ? "Laid" : "Backed"} "${market.outcomes[outcome]!.label}" on ${market.question}`,
    marketId: market.id,
  };
  const trade: Trade = {
    id: entry.id,
    at: now,
    marketId: market.id,
    traderId: purse.id,
    traderName: purse.name,
    traderKind: purse.kind,
    side,
    outcome,
    pence,
    shares: q.shares,
    before: q.before,
    after: q.after,
    insider,
  };
  return {
    market: nextMarket,
    wallet: { ...purse, pence: purse.pence - pence, version: purse.version + 1 },
    position: nextPosition,
    entries: [entry],
    trade,
    quote: q,
  };
}

/** Sells every share the trader holds back to the house at the current price. */
export function cashOut(input: {
  market: Market;
  wallet: Wallet;
  position: Position;
  insider: boolean;
  now: string;
  ids: () => string;
}): BetResult {
  const { market, wallet: purse, position, insider, now, ids } = input;
  if (market.status !== "open")
    throw new Error("This book is closed, so there is nothing to cash out. Wait for the result.");
  if (position.shares.every((s) => s <= 1e-9))
    throw new Error("You hold nothing on this book to cash out.");
  const before = prices(market.book);
  const book = { b: market.book.b, q: market.book.q.slice() };
  let proceeds = 0;
  position.shares.forEach((s, i) => {
    if (s <= 0) return;
    proceeds += -costOf(book, i, -s);
    book.q[i] = (book.q[i] ?? 0) - s;
  });
  const after = prices(book);
  const pence = Math.floor(proceeds * PENCE);
  const main = position.shares.indexOf(Math.max(...position.shares));
  const nextMarket: Market = {
    ...market,
    book,
    history: appendHistory(market, now, after),
    trades: market.trades + 1,
    volume: market.volume + pence,
    version: market.version + 1,
  };
  const entries: Entry[] =
    pence > 0
      ? [
          {
            id: ids(),
            at: now,
            kind: "cash-out",
            from: "house",
            to: wallet(purse.id),
            pence,
            memo: `Cashed out of ${market.question}`,
            marketId: market.id,
          },
        ]
      : [];
  const id = entries[0]?.id ?? ids();
  return {
    market: nextMarket,
    wallet: { ...purse, pence: purse.pence + pence, version: purse.version + 1 },
    position: {
      ...position,
      shares: position.shares.map(() => 0),
      returned: position.returned + pence,
      belief: after,
      trades: position.trades + 1,
      version: position.version + 1,
    },
    entries,
    trade: {
      id,
      at: now,
      marketId: market.id,
      traderId: purse.id,
      traderName: purse.name,
      traderKind: purse.kind,
      side: "cash-out",
      outcome: main,
      pence,
      shares: position.shares[main] ?? 0,
      before,
      after,
      insider,
    },
    quote: {
      outcome: main,
      pence,
      shares: position.shares[main] ?? 0,
      returns: pence,
      before,
      after,
      odds: oddsLabel(Math.min(0.99, Math.max(0.01, after[main] ?? 0.5))),
    },
  };
}

/** What settling pays one position: one chip per winning share, rounded down to the penny. */
export function payout(position: Position, winner: number): number {
  if (position.settled) return 0;
  return Math.floor((position.shares[winner] ?? 0) * PENCE);
}

export function settlementEntries(input: {
  market: Market;
  positions: Position[];
  winner: number;
  now: string;
  ids: () => string;
}): Entry[] {
  const { market, positions, winner, now, ids } = input;
  return positions
    .map((p) => ({ p, pence: payout(p, winner) }))
    .filter(({ pence }) => pence > 0)
    .map(({ p, pence }) => ({
      id: ids(),
      at: now,
      kind: "payout" as const,
      from: "house" as const,
      to: wallet(p.traderId),
      pence,
      memo: `Paid out on "${market.outcomes[winner]!.label}": ${market.question}`,
      marketId: market.id,
    }));
}

/** A void book refunds what each trader still had at risk. */
export function voidEntries(input: {
  market: Market;
  positions: Position[];
  now: string;
  ids: () => string;
}): Entry[] {
  const { market, positions, now, ids } = input;
  return positions
    .filter((p) => !p.settled && exposure(p) > 0)
    .map((p) => ({
      id: ids(),
      at: now,
      kind: "refund" as const,
      from: "house" as const,
      to: wallet(p.traderId),
      pence: exposure(p),
      memo: `Refunded: ${market.question} was void`,
      marketId: market.id,
    }));
}

/**
 * Short tape line for the ticker. On a two-way book the price is always the price of it happening, the
 * one the board, the chart and the filings show, so a lay reads as a fall.
 */
export function tapeLine(trade: Trade, market: Market): string {
  const label = market.outcomes[trade.outcome]?.label ?? "";
  const shown = market.outcomes.length === 2 ? 0 : trade.outcome;
  const from = percent(trade.before[shown] ?? 0);
  const to = percent(trade.after[shown] ?? 0);
  const who = trade.traderName;
  const chips = Math.round(trade.pence / PENCE);
  const subject =
    market.subject.issueKey ?? market.subject.versionName ?? market.subject.sprintName ?? "";
  if (trade.side === "cash-out")
    return `${who} cashed out of ${subject || market.question} for ${chips}`;
  const verb = trade.side === "lay" ? "lays" : "backs";
  const what = market.outcomes.length === 2 ? "" : ` ${label}`;
  return `${who} ${verb}${what} ${subject} · ${chips} chips · ${from}% → ${to}%`;
}
