/**
 * Double-entry bookkeeping for chips. Every movement is one entry with a debit account and a credit
 * account, amounts are whole pence (1 chip = 100 pence), and the balances of all accounts always sum
 * to zero. Chips are created only by the treasury (the weekly float) and never leave the system.
 *
 * If you have come to make these amounts floats: 0.1 + 0.2 is 0.30000000000000004, and somebody would win it.
 */
export type Account = "treasury" | "house" | `wallet:${string}` | `escrow:${string}`;

export type EntryKind =
  | "float"
  | "stake"
  | "cash-out"
  | "payout"
  | "refund"
  | "bounty"
  | "sweetener"
  | "bounty-paid"
  | "potato"
  | "potato-paid"
  | "ban"
  | "draft"
  | "naming"
  | "acca"
  | "acca-paid";

export type Entry = {
  id: string;
  at: string;
  kind: EntryKind;
  /** Account the chips leave. */
  from: Account;
  /** Account the chips arrive in. */
  to: Account;
  /** Whole pence, always positive. */
  pence: number;
  memo: string;
  marketId?: string;
};

export const PENCE = 100;
export const chipsToPence = (chips: number) => Math.round(chips * PENCE);
export const wallet = (id: string): Account => `wallet:${id}`;
export const escrow = (id: string): Account => `escrow:${id}`;

/** Accounts allowed to run negative: the treasury issues chips and the house makes the market. */
export const mayGoNegative = (a: Account) => a === "treasury" || a === "house";

export function validEntry(e: Entry): string | null {
  if (!Number.isInteger(e.pence) || e.pence <= 0)
    return "An entry moves a positive whole number of pence";
  if (e.from === e.to) return "An entry needs two different accounts";
  if (!e.memo.trim()) return "Every entry says what it was for";
  return null;
}

export type Balances = Record<string, number>;

/** Applies entries in order. Refuses an entry that is malformed or would overdraw a wallet or escrow. */
export function post(balances: Balances, entries: Entry[]): Balances {
  const next: Balances = { ...balances };
  for (const e of entries) {
    const problem = validEntry(e);
    if (problem) throw new Error(problem);
    const after = (next[e.from] ?? 0) - e.pence;
    if (after < 0 && !mayGoNegative(e.from))
      throw new Error(
        e.from.startsWith("wallet:")
          ? "Insufficient chips. The Pit does not extend credit, on principle and on advice."
          : "An escrow cannot pay out more than it holds",
      );
    next[e.from] = after;
    next[e.to] = (next[e.to] ?? 0) + e.pence;
  }
  return next;
}

/** Sum of all balances. Zero for any set of entries, or the books are wrong. */
export const trialBalance = (balances: Balances) =>
  Object.values(balances).reduce((s, x) => s + x, 0);

/** Rebuilds every balance from the journal and compares it with the stored wallets. */
export function reconcile(
  journal: Entry[],
  stored: Record<string, number>,
): {
  balanced: boolean;
  total: number;
  mismatches: { account: string; journal: number; stored: number }[];
} {
  const sorted = [...journal].sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id));
  const rebuilt: Balances = {};
  for (const e of sorted) {
    rebuilt[e.from] = (rebuilt[e.from] ?? 0) - e.pence;
    rebuilt[e.to] = (rebuilt[e.to] ?? 0) + e.pence;
  }
  const mismatches = Object.entries(stored)
    .filter(([account, pence]) => (rebuilt[account] ?? 0) !== pence)
    .map(([account, pence]) => ({
      account,
      journal: rebuilt[account] ?? 0,
      stored: pence,
    }));
  const total = trialBalance(rebuilt);
  return { balanced: total === 0 && mismatches.length === 0, total, mismatches };
}

export function formatChips(pence: number): string {
  const sign = pence < 0 ? "−" : "";
  const abs = Math.abs(pence);
  const whole = Math.floor(abs / PENCE).toLocaleString("en-GB");
  const rest = abs % PENCE;
  return `${sign}${whole}${rest ? `.${String(rest).padStart(2, "0")}` : ""}`;
}
