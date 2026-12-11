/**
 * The accumulator: two to six selections on different books, one stake, every leg must come in.
 * Accumulators are fixed odds against the house, priced from the room's prices when the slip is
 * placed, less Clive's cut. They do not move the room's prices. A void leg drops out and the rest
 * still count; a lost leg loses the lot.
 */
import { type Entry, PENCE, wallet } from "./ledger";
import { prices } from "./lmsr";
import type { Market, Wallet } from "./model";
import { oddsLabel } from "./odds";

export const ACCA = {
  minLegs: 2,
  maxLegs: 6,
  /** Clive's cut on the combined price. */
  cut: 0.1,
  minStake: 1 * PENCE,
  maxStake: 50 * PENCE,
  /** Largest return on one accumulator, in pence. */
  maxReturn: 1000 * PENCE,
  /** Open accumulators one trader may hold at a time. */
  maxOpen: 3,
  /** Largest move of the combined price, as a share, between quote and placement. */
  slippage: 0.1,
} as const;

export type LegResult = "open" | "won" | "lost" | "void";

export type AccaLeg = {
  marketId: string;
  outcome: number;
  question: string;
  label: string;
  /** The room's price of the selection when the slip was placed. */
  p: number;
  result: LegResult;
};

export type AccaStatus = "open" | "won" | "lost" | "void";

export type Acca = {
  id: string;
  traderId: string;
  traderName: string;
  legs: AccaLeg[];
  /** Pence staked. */
  pence: number;
  /** Combined decimal price at placement, after Clive's cut. */
  decimal: number;
  status: AccaStatus;
  placedAt: string;
  settledAt?: string;
  /** Pence paid back: winnings, or the stake on a full void. */
  paid?: number;
  version: number;
};

/** Combined decimal price of selections priced p, after Clive's cut. */
export function combined(ps: number[]): number {
  if (ps.length === 0) return 1;
  for (const p of ps)
    if (!(p > 0 && p < 1)) throw new Error("A price must be strictly between 0 and 1");
  return (1 - ACCA.cut) * ps.reduce((d, p) => d / p, 1);
}

/** "11/2" from the ladder while it reaches, then whole numbers to one: "247/1". */
export function accaOdds(decimal: number): string {
  if (!(decimal > 1)) return "No price";
  return decimal - 1 <= 100 ? oddsLabel(1 / decimal) : `${Math.round(decimal - 1)}/1`;
}

/** Pence an accumulator returns at a decimal price, within the payout cap. */
export const accaReturns = (pence: number, decimal: number) =>
  Math.min(ACCA.maxReturn, Math.floor(pence * decimal));

export type AccaPick = { market: Market; outcome: number };

export type AccaQuote = {
  legs: AccaLeg[];
  decimal: number;
  odds: string;
  pence: number;
  returns: number;
  capped: boolean;
};

/** Prices an accumulator without placing it. Refuses what placement would refuse about the legs. */
export function quoteAcca(
  picks: AccaPick[],
  pence: number,
  now: string,
  trader?: { id: string; principal?: string; insiderOn?: Set<string> },
): AccaQuote {
  if (picks.length < ACCA.minLegs)
    throw new Error("An accumulator needs at least two selections. One is just a bet.");
  if (picks.length > ACCA.maxLegs)
    throw new Error(
      `An accumulator takes at most ${ACCA.maxLegs} selections. Clive has to draw the line somewhere.`,
    );
  const seen = new Set<string>();
  const legs = picks.map(({ market, outcome }) => {
    if (seen.has(market.id)) throw new Error("Each selection must be on a different book.");
    seen.add(market.id);
    if (market.status !== "open" || Date.parse(now) >= Date.parse(market.closesAt))
      throw new Error(`"${market.question}" has closed. Take it off the slip.`);
    if (!Number.isInteger(outcome) || outcome < 0 || outcome >= market.outcomes.length)
      throw new Error("No such outcome on this book");
    if (
      trader &&
      (market.lockedOut.includes(trader.id) ||
        (trader.principal && market.lockedOut.includes(trader.principal)))
    )
      throw new Error(
        "You are working one of these incidents, so it cannot go on your slip. Fix it instead.",
      );
    if (trader?.insiderOn?.has(market.id))
      throw new Error(
        "Your own work cannot go in an accumulator. Bet on it straight, where everyone can see.",
      );
    const p = Math.min(0.99, Math.max(0.01, prices(market.book)[outcome]!));
    return {
      marketId: market.id,
      outcome,
      question: market.question,
      label: market.outcomes[outcome]!.label,
      p,
      result: "open" as const,
    };
  });
  const decimal = combined(legs.map((l) => l.p));
  if (!(decimal > 1.01))
    throw new Error(
      "Clive's cut would eat the whole return. Add a selection with some risk in it.",
    );
  if (!Number.isInteger(pence) || pence <= 0)
    throw new Error("A stake is a positive number of chips");
  const returns = accaReturns(pence, decimal);
  return {
    legs,
    decimal,
    odds: accaOdds(decimal),
    pence,
    returns,
    capped: returns < Math.floor(pence * decimal),
  };
}

/** Takes the stake into the house and records the accumulator at fixed odds. */
export function placeAcca(input: {
  picks: AccaPick[];
  wallet: Wallet;
  pence: number;
  openAccas: number;
  insiderOn: Set<string>;
  /** The combined decimal price the trader saw. */
  seen?: number;
  now: string;
  ids: () => string;
}): { acca: Acca; wallet: Wallet; entries: Entry[]; quote: AccaQuote } {
  const { picks, wallet: purse, pence, openAccas, insiderOn, seen, now, ids } = input;
  if (pence < ACCA.minStake) throw new Error("The minimum stake is one chip");
  if (pence > ACCA.maxStake)
    throw new Error(
      `The most you can put on an accumulator is ${ACCA.maxStake / PENCE} chips. They are meant to be a flutter.`,
    );
  if (pence > purse.pence)
    throw new Error(
      "Insufficient chips. The Pit does not extend credit, on principle and on advice.",
    );
  if (openAccas >= ACCA.maxOpen)
    throw new Error(`You already have ${ACCA.maxOpen} accumulators running. Let one land first.`);
  const q = quoteAcca(picks, pence, now, { id: purse.id, principal: purse.principal, insiderOn });
  if (seen !== undefined && Math.abs(q.decimal - seen) / seen > ACCA.slippage)
    throw new Error(
      "The prices moved while you were deciding. That is markets for you. Have another look.",
    );
  const id = ids();
  const acca: Acca = {
    id,
    traderId: purse.id,
    traderName: purse.name,
    legs: q.legs,
    pence,
    decimal: q.decimal,
    status: "open",
    placedAt: now,
    version: 1,
  };
  const entry: Entry = {
    id: ids(),
    at: now,
    kind: "acca",
    from: wallet(purse.id),
    to: "house",
    pence,
    memo: `${legs(q.legs.length)} at ${q.odds}`,
  };
  return {
    acca,
    wallet: { ...purse, pence: purse.pence - pence, version: purse.version + 1 },
    entries: [entry],
    quote: q,
  };
}

/** "Double", "Treble", "4-fold". */
export function legs(n: number): string {
  return n === 2 ? "Double" : n === 3 ? "Treble" : `${n}-fold accumulator`;
}

function legResult(leg: AccaLeg, m: Market | undefined): LegResult {
  if (!m || m.status === "void") return "void";
  if (m.status === "open") return "open";
  return m.winner === leg.outcome ? "won" : "lost";
}

/**
 * Brings an accumulator up to date with its books. Returns it unchanged while any leg is still open
 * and none has lost; otherwise settles it and returns the entries that pay it.
 */
export function resolveAcca(
  acca: Acca,
  markets: Map<string, Market>,
  now: string,
  ids: () => string,
): { acca: Acca; entries: Entry[] } {
  if (acca.status !== "open") return { acca, entries: [] };
  const next = acca.legs.map((l) => ({ ...l, result: legResult(l, markets.get(l.marketId)) }));
  const changed = next.some((l, i) => l.result !== acca.legs[i]!.result);
  const base = changed ? { ...acca, legs: next, version: acca.version + 1 } : acca;
  if (next.some((l) => l.result === "lost"))
    return {
      acca: { ...base, status: "lost", settledAt: now, paid: 0, version: acca.version + 1 },
      entries: [],
    };
  if (next.some((l) => l.result === "open")) return { acca: base, entries: [] };
  const live = next.filter((l) => l.result === "won");
  const to = wallet(acca.traderId);
  if (live.length === 0)
    return {
      acca: {
        ...base,
        status: "void",
        settledAt: now,
        paid: acca.pence,
        version: acca.version + 1,
      },
      entries: [
        {
          id: ids(),
          at: now,
          kind: "refund",
          from: "house",
          to,
          pence: acca.pence,
          memo: "Accumulator void: every selection was void. Stake returned.",
        },
      ],
    };
  const decimal = live.length === next.length ? acca.decimal : combined(live.map((l) => l.p));
  const paid = Math.max(acca.pence, accaReturns(acca.pence, decimal));
  return {
    acca: { ...base, status: "won", settledAt: now, paid, version: acca.version + 1 },
    entries: [
      {
        id: ids(),
        at: now,
        kind: "acca-paid",
        from: "house",
        to,
        pence: paid,
        memo: `${legs(next.length)} landed at ${accaOdds(acca.decimal)}`,
      },
    ],
  };
}
