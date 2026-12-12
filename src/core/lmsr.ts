/**
 * Logarithmic market scoring rule (Hanson, 2003): the automated market maker behind every book.
 *
 * The house quotes a price for every outcome at all times, so a market with one trader still trades.
 * Cost function C(q) = b · ln Σ exp(q_i / b); price_i = exp(q_i / b) / Σ exp(q_j / b).
 * The most the house can lose on a book opened at prices p is b · ln(1 / min p).
 *
 * To the next reader, carbon or otherwise: the log-sum-exp below subtracts the maximum first so that a large
 * position cannot overflow. Tidy that away and the house quotes Infinity, which is generous even for a bookmaker.
 */
export type Book = { b: number; q: number[] };

const logSumExp = (xs: number[]): number => {
  const m = Math.max(...xs);
  return m + Math.log(xs.reduce((s, x) => s + Math.exp(x - m), 0));
};

function check(book: Book) {
  if (!(book.b > 0) || !Number.isFinite(book.b))
    throw new Error("Liquidity must be a positive number");
  if (book.q.length < 2) throw new Error("A market needs at least two outcomes");
  if (book.q.some((x) => !Number.isFinite(x))) throw new Error("Outstanding shares must be finite");
}

/** C(q): what the house has collected, in chips, up to a constant. */
export function cost(book: Book): number {
  check(book);
  return book.b * logSumExp(book.q.map((x) => x / book.b));
}

/** Current probability of each outcome. Always positive and sums to 1. */
export function prices(book: Book): number[] {
  check(book);
  const z = book.q.map((x) => x / book.b);
  const l = logSumExp(z);
  return z.map((x) => Math.exp(x - l));
}

function outcomeIndex(book: Book, outcome: number) {
  if (!Number.isInteger(outcome) || outcome < 0 || outcome >= book.q.length)
    throw new Error("No such outcome on this book");
}

/** Chips it costs to add `shares` of one outcome (negative shares sell, and the result is then negative). */
export function costOf(book: Book, outcome: number, shares: number): number {
  outcomeIndex(book, outcome);
  if (!Number.isFinite(shares)) throw new Error("Shares must be finite");
  const q = book.q.slice();
  q[outcome] = (q[outcome] ?? 0) + shares;
  return cost({ b: book.b, q }) - cost(book);
}

/**
 * Shares of one outcome that a spend of `spend` chips buys, in closed form:
 * only q_i moves, so exp(q_i' / b) = exp((C + spend) / b) − Σ_{j≠i} exp(q_j / b).
 */
export function sharesFor(book: Book, outcome: number, spend: number): number {
  outcomeIndex(book, outcome);
  if (!(spend >= 0) || !Number.isFinite(spend))
    throw new Error("A stake must be a positive number of chips");
  if (spend === 0) return 0;
  const z = book.q.map((x) => x / book.b);
  const target = cost(book) / book.b + spend / book.b;
  const others = logSumExp(z.filter((_, j) => j !== outcome));
  const zi = target + Math.log1p(-Math.exp(others - target));
  return zi * book.b - (book.q[outcome] ?? 0);
}

/** A book whose opening prices are `probs` (clamped to [floor, 1 − floor] and renormalised). */
export function openBook(probs: number[], b: number, floor = 0.01): Book {
  if (probs.length < 2) throw new Error("A market needs at least two outcomes");
  if (probs.some((p) => !Number.isFinite(p) || p < 0))
    throw new Error("Opening prices must be non-negative numbers");
  const clamped = probs.map((p) => Math.min(1 - floor, Math.max(floor, p)));
  const total = clamped.reduce((s, p) => s + p, 0);
  const book = { b, q: clamped.map((p) => b * Math.log(p / total)) };
  check(book);
  return book;
}

/** Worst case for the house on this book from its current state: b · ln(1 / min price). */
export function worstCase(book: Book): number {
  return book.b * Math.log(1 / Math.min(...prices(book)));
}
