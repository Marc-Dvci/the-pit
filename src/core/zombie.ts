/**
 * The zombie sweep. A work item nobody has touched for a long time gets an "ever" book: will anyone
 * finish it within 90 days? If that book trades below 5% for 14 days running, The Pit proposes closing
 * the item, once, in a comment. Nothing is closed automatically.
 */
import type { Market } from "./model";
import { prices } from "./lmsr";
import { addDays } from "./time";

export const ZOMBIE = { staleDays: 60, horizonDays: 90, threshold: 0.05, runDays: 14, watches: 5 };

export const isStale = (updatedAt: string, now: string) =>
  Date.parse(updatedAt) <= Date.parse(addDays(now, -ZOMBIE.staleDays));

/** True when the Yes price has stayed under the threshold for the whole run, ending now. */
export function isZombie(market: Market, now: string): boolean {
  if (market.kind !== "ever" || market.status !== "open" || market.zombieNoticeAt) return false;
  if ((prices(market.book)[0] ?? 1) >= ZOMBIE.threshold) return false;
  const start = Date.parse(addDays(now, -ZOMBIE.runDays));
  if (Date.parse(market.openedAt) > start) return false;
  const before = market.history.filter((h) => Date.parse(h.t) <= start);
  const during = market.history.filter((h) => Date.parse(h.t) > start);
  const opening = before.at(-1)?.p[0] ?? market.house.p[0] ?? 1;
  return opening < ZOMBIE.threshold && during.every((h) => (h.p[0] ?? 1) < ZOMBIE.threshold);
}

export function zombieComment(market: Market): string {
  const p = Math.max(1, Math.round((prices(market.book)[0] ?? 0) * 100));
  return `THE PIT. The market gives this ticket a ${p}% chance of ever being finished, and has done for ${ZOMBIE.runDays} days. The Pit proposes closing it, with dignity. No flowers, and no follow-up ticket.`;
}
