/**
 * The Pit's voice. Every line is picked deterministically from a seed, so the same event always reads
 * the same way and tests can pin it.
 */
import { PENCE } from "./ledger";
import type { Market, Trade } from "./model";
import { oddsLabel, percent } from "./odds";

export function pick<T>(lines: readonly T[], seed: string): T {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return lines[Math.abs(h) % lines.length]!;
}

const FILING_CODA = [
  "The Pit takes no view. The Pit is, however, writing it down.",
  "Elsewhere this is a crime. In Jira it is an update.",
  "Nobody is in trouble. Somebody may be in a meeting.",
  "The market thanks them for their candour.",
  "Draw your own conclusions. Everyone else already has.",
  "No further questions. Several further chips.",
  "Read into it what you like. Clive has.",
  "It is the most honest thing anyone has written on this ticket.",
] as const;

/** The insider filing posted on the work item when someone with inside knowledge trades it. */
export function filingText(trade: Trade, market: Market, role: string): string {
  const chips = Math.round(trade.pence / PENCE);
  const label = market.outcomes[trade.outcome]?.label ?? "";
  const from = percent(trade.before[trade.outcome] ?? 0);
  const to = percent(trade.after[trade.outcome] ?? 0);
  const action =
    trade.side === "cash-out"
      ? `cashed out of this book for ${chips} chips`
      : market.outcomes.length === 2
        ? trade.side === "lay"
          ? `laid ${chips} chips against it`
          : `backed it with ${chips} chips`
        : `backed "${label}" with ${chips} chips`;
  const yesFrom = percent(trade.before[0] ?? 0);
  const yesTo = percent(trade.after[0] ?? 0);
  const move =
    trade.side === "cash-out"
      ? ""
      : market.outcomes.length === 2
        ? ` The market's view of it happening went from ${yesFrom}% to ${yesTo}%.`
        : ` The price of "${label}" moved from ${from}% to ${to}%.`;
  return `INSIDER FILING. ${trade.traderName}, ${role}, ${action}.${move} ${pick(FILING_CODA, trade.id)}`;
}

export const EMPTY_FLOOR = [
  "No books open. The room is quiet. Too quiet.",
  "Nothing to bet on. Either everything is on time or nobody has looked.",
  "The board is empty. Clive is reading the paper.",
] as const;

export const SETTLED_YES = [
  "Delivered. Against several people's better judgement.",
  "It shipped. Somebody owes somebody a pint.",
  "Done on time. Nobody saw that coming, except the people who did.",
  "Done on time. An enquiry has been opened.",
] as const;

export const SETTLED_NO = [
  "Not delivered. The market knew. The status field did not.",
  "Missed. The roadmap has been told, and is taking it badly.",
  "Late, as forecast. The Pit takes no pleasure in this. Some pleasure.",
] as const;

export function settleLine(market: Market): string {
  if (market.status === "void")
    return "Stewards' enquiry: the goalposts moved. All stakes refunded. Nobody won, which is very British.";
  if (market.winner === undefined) return "";
  if (market.outcomes.length !== 2)
    return `Settled on "${market.outcomes[market.winner]!.label}". ${market.settleNote ?? ""}`.trim();
  return pick(market.winner === 0 ? SETTLED_YES : SETTLED_NO, market.id);
}

export const AGREED = [
  "The room agrees with Clive. For once.",
  "Clive and the room agree. Nobody knows where to look.",
  "No argument here. Clive is unsettled by it.",
] as const;

export const GLOOMY = [
  "Somebody knows something.",
  "Somebody has read the branch.",
  "Somebody was in that meeting.",
  "Somebody has seen the dependencies.",
  "Nobody has mentioned it at stand-up.",
] as const;

export const KEEN = [
  "Somebody has seen it working.",
  "Somebody has already told a customer.",
  "Somebody is holding a pull request and a smile.",
  "Either it is nearly done or somebody had a very good lunch.",
  "Hope, or information. The price is the same.",
] as const;

/** A book nobody has touched: the price is still Clive's, and Clive knows it. */
export const UNTOUCHED = [
  "No bets yet. Clive is talking to himself.",
  "Clive's opening line. Nobody has argued, which worries him.",
  "Untouched. Either everyone agrees or nobody has looked.",
  "Waiting for somebody who was in the meeting.",
] as const;

/** The remarks a gap can draw, the first one the plainest. */
export const remarks = (points: number, untouched = false): readonly string[] =>
  Math.abs(points) < 5 ? (untouched ? UNTOUCHED : AGREED) : points < 0 ? GLOOMY : KEEN;

/**
 * What the gap between the room and Clive reads as. A two-way book speaks of the work itself; a book of
 * ranges names the range.
 */
export function insideViewLine(
  points: number,
  label: string,
  remark = remarks(points)[0]!,
): string {
  if (Math.abs(points) < 5) return remark;
  const size = Math.abs(points) >= 20 ? "far" : "rather";
  const mood = points > 0 ? "keener" : "gloomier";
  const on = label === "Yes" ? "" : ` on "${label}"`;
  return `The room is ${size} ${mood}${on} than Clive. ${remark}`;
}

const callOdds = (p: number) =>
  oddsLabel(Math.min(0.99, Math.max(0.01, p))).replace("Evens", "evens");

/**
 * The commentator's call on a two-way book: how far the room's price has travelled since the book
 * opened, in whole points, in the language of the rails. `status` is the work item's Jira status, quoted only when the
 * price has run away from it.
 */
export function raceCall(name: string, from: number, to: number, status?: string): string {
  const a = callOdds(from);
  const b = callOdds(to);
  const move = percent(to) - percent(from);
  if (move <= -25)
    return `${name} is drifting like a shopping trolley, out from ${a} to ${b}.${status ? ` The ticket still says ${status}.` : ""}`;
  if (move <= -8)
    return `${name} is easing, ${a} out to ${b}. Somebody in the paddock has seen something.`;
  if (move < 8) return `${name} is going nowhere at ${b}. Much like the ticket.`;
  if (move < 25) return `${name} is shortening, ${a} in to ${b}. Somebody has seen it working.`;
  return `${name} is steaming in, ${a} in to ${b}.${status ? ` The ticket says ${status}. The money says done.` : " The money says done."}`;
}

export const POTATO_REFUSED_ROUND = "The house has seen enough. Somebody take the potato.";

/** Clive's thought for the day on the floor, one per calendar day. */
export const CLIVE_SAYS = [
  "Every ticket is two days from done. It has been two days from done since October.",
  "The base rate does not care how confident the stand-up sounded.",
  "A due date is a forecast that forgot it was a forecast.",
  "I have never once been surprised by a migration. Disappointed, often.",
  "Optimism is free. That is why I price it at nothing.",
  "The status field is written by the person with the least reason to say late.",
  "'Nearly there' is a distance, not a place. I have measured it.",
  "I do not have feelings about your sprint. I have seventeen data points.",
  "Back the work, not the person. The person is lovely. The work is late.",
  "When the room and I disagree, one of us knows something. It is usually the room.",
  "They asked me for a confidence interval. I gave them Thursday to Easter.",
  "I was told to be more of a team player. I asked for the sample size.",
] as const;

export const cliveSays = (day: string) => pick(CLIVE_SAYS, day);

/** How the demo team answers a bet on a demo book. */
export const ROOM_ANSWERS: Record<string, (chips: number, odds: string) => string> = {
  "demo:priya": (n, o) => `Priya lays ${n} straight back at ${o}. She has read the code.`,
  "demo:tom": (n, o) => `Tom backs it for ${n} at ${o}. Tom backs everything. It is his charm.`,
  "demo:aoife": (n, o) => `Aoife follows you in for ${n} at ${o}. She likes a crowd.`,
  "demo:dev": (n, o) =>
    `Dev takes the other side for ${n} at ${o}. He is on call and has a feeling.`,
};

/** The line on a slip that landed. */
export const WON = [
  "Paid in full. Clive has asked for a recount.",
  "Winner. Act like you have been here before.",
  "Right, and early. The most annoying combination.",
  "The market thanks you for your service. The roadmap does not know you exist.",
] as const;

/** The line on a slip that did not. */
export const LOST = [
  "Lost. The chips have gone to a better place: the house.",
  "Not this time. The ticket did exactly what tickets do.",
  "Wrong, but wrong early, which is a kind of right.",
  "Unlucky. Clive had it at the base rate, and is trying not to mention it.",
] as const;

export const BREAK_TAKEN = [
  "Break taken. The tickets will still be there. That is the problem with tickets.",
  "Off you go. The Pit will be here, being right about your sprint.",
  "Very sensible. Clive approves, in so far as Clive approves of anything.",
] as const;

export function coolingOffLine(until: string, timeZone = "UTC"): string {
  const when = new Intl.DateTimeFormat("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
  }).format(new Date(until));
  return `You are on a break until ${when}. The Pit respects that. Your tickets do not.`;
}
