/**
 * Jira is the oracle. Each function takes facts read from Jira and returns the winning outcome, or null
 * while the question is still open. No person declares a result.
 */
import type { Market, Outcome } from "./model";

export type Verdict = { winner: number; note: string } | null;

const YES = 0;
const NO = 1;
const before = (a: string, b: string) => Date.parse(a) <= Date.parse(b);

/** due, flash and ever: YES when the work item reached Done by the deadline; NO once the deadline passed. */
export function settleByDeadline(
  market: Pick<Market, "subject">,
  facts: { doneAt: string | null },
  now: string,
): Verdict {
  const deadline = market.subject.deadline;
  if (!deadline) throw new Error("This market has no deadline to settle against");
  if (facts.doneAt && before(facts.doneAt, deadline))
    return { winner: YES, note: `Done at ${facts.doneAt}, inside the deadline.` };
  if (before(deadline, now))
    return facts.doneAt
      ? { winner: NO, note: `Done at ${facts.doneAt}, after the deadline.` }
      : { winner: NO, note: "The deadline passed with the work not done." };
  return null;
}

/** release: YES when the version was released by the deadline; NO once the deadline passed. */
export function settleRelease(
  market: Pick<Market, "subject">,
  facts: { released: boolean; releasedAt: string | null },
  now: string,
): Verdict {
  const deadline = market.subject.deadline;
  if (!deadline) throw new Error("This market has no deadline to settle against");
  if (facts.released && facts.releasedAt && before(facts.releasedAt, deadline))
    return { winner: YES, note: `Released at ${facts.releasedAt}.` };
  if (before(deadline, now))
    return { winner: NO, note: "The release date passed without a release." };
  return null;
}

/** The range an observed value falls in. Ranges are inclusive and checked in order. */
export function bucketOf(outcomes: Outcome[], value: number): number {
  const i = outcomes.findIndex(
    (o) => value >= (o.min ?? -Infinity) && (o.max === undefined || value <= o.max),
  );
  if (i < 0) throw new Error(`No range covers ${value}`);
  return i;
}

/** count: settles at the end of the window on the number of matches. */
export function settleCount(
  market: Pick<Market, "subject" | "outcomes">,
  facts: { count: number },
  now: string,
): Verdict {
  const to = market.subject.to;
  if (!to) throw new Error("A count market needs a window");
  if (!before(to, now)) return null;
  const winner = bucketOf(market.outcomes, facts.count);
  return { winner, note: `${facts.count} matched in the window.` };
}

/** sprint: settles at sprint close on the share of committed work that is done, in whole percent. */
export function settleSprint(
  market: Pick<Market, "outcomes">,
  facts: { closed: boolean; done: number; total: number },
): Verdict {
  if (!facts.closed) return null;
  const pct = facts.total ? Math.round((facts.done / facts.total) * 100) : 0;
  return {
    winner: bucketOf(market.outcomes, pct),
    note: `${facts.done} of ${facts.total} done at close (${pct}%).`,
  };
}

/** jql: YES when the query matches at least N items at close. */
export function settleJql(
  market: Pick<Market, "subject" | "closesAt">,
  facts: { count: number },
  now: string,
): Verdict {
  const atLeast = market.subject.atLeast ?? 1;
  if (!before(market.closesAt, now)) return null;
  return facts.count >= atLeast
    ? { winner: YES, note: `${facts.count} matched at close (needed ${atLeast}).` }
    : { winner: NO, note: `${facts.count} matched at close (needed ${atLeast}).` };
}

const jqlInstant = (iso: string) => {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `"${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}"`;
};

/** The JQL a count market is settled on: the base query, created inside the window. */
export function windowJql(jql: string, from: string, to: string): string {
  if (!jql.trim()) throw new Error("A count market needs a JQL query");
  if (/\border\s+by\b/i.test(jql)) throw new Error("Leave ORDER BY out of a market's query");
  return `(${jql.trim()}) AND created >= ${jqlInstant(from)} AND created < ${jqlInstant(to)}`;
}

/** Standard ranges for incident and ticket counts. */
export const COUNT_RANGES: Outcome[] = [
  { label: "0", min: 0, max: 0 },
  { label: "1–2", min: 1, max: 2 },
  { label: "3–5", min: 3, max: 5 },
  { label: "6+", min: 6 },
];

/** Standard ranges for sprint completion, in percent. */
export const SPRINT_RANGES: Outcome[] = [
  { label: "Under 50%", min: 0, max: 49 },
  { label: "50–69%", min: 50, max: 69 },
  { label: "70–84%", min: 70, max: 84 },
  { label: "85% or more", min: 85 },
];
