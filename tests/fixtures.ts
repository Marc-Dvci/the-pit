import { openBook } from "../src/core/lmsr";
import type { Market, Outcome, Wallet } from "../src/core/model";
import { BINARY } from "../src/core/model";

export const NOW = "2026-12-14T09:00:00.000Z";

export function counter(prefix = "id") {
  let n = 0;
  return () => `${prefix}-${++n}`;
}

export function market(over: Partial<Market> = {}): Market {
  const outcomes: Outcome[] = over.outcomes ?? BINARY;
  const p = over.house?.p ?? outcomes.map(() => 1 / outcomes.length);
  return {
    id: "m-1",
    kind: "due",
    question: "Will BRL-7 be done by Fri 18 Dec?",
    subject: { issueKey: "BRL-7", deadline: "2026-12-18T23:59:59.000Z" },
    outcomes,
    book: openBook(p, 100),
    status: "open",
    openedAt: "2026-12-10T09:00:00.000Z",
    openedBy: "acc-host",
    closesAt: "2026-12-18T23:59:59.000Z",
    house: { p, sample: 10, note: "Clive", at: "2026-12-10T09:00:00.000Z" },
    insiders: [],
    lockedOut: [],
    history: [{ t: "2026-12-10T09:00:00.000Z", p }],
    volume: 0,
    trades: 0,
    version: 1,
    ...over,
  };
}

export function purse(over: Partial<Wallet> = {}): Wallet {
  return {
    id: "acc-1",
    name: "Priya",
    kind: "human",
    pence: 100_000,
    floatWeek: "2026-W51",
    createdAt: "2026-12-01T09:00:00.000Z",
    version: 1,
    ...over,
  };
}
