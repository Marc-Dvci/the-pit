/**
 * What chips buy. Every reward is about the work itself, and none of it forces anything on anyone:
 * - bounties pay whoever finishes a ticket nobody wants, and the house sweetens them daily;
 * - hot potatoes pass a ticket to a colleague with a fee, which they may accept or send back at double;
 * - naming rights let the season's best forecaster name the next release.
 * The sprint draft lives in draft.ts.
 */
import { type Entry, escrow, wallet, PENCE } from "./ledger";
import { daysBetween } from "./time";
import { POTATO_REFUSED_ROUND } from "./copy";

export type Bounty = {
  id: string;
  issueKey: string;
  issueSummary: string;
  sponsorId: string;
  sponsorName: string;
  /** Pence put up by the sponsor. */
  pence: number;
  /** Pence the house has added so far. */
  sweetened: number;
  postedAt: string;
  lastSweetenedAt: string;
  status: "open" | "paid" | "withdrawn";
  paidTo?: string;
  paidAt?: string;
  version: number;
};

export const BOUNTY = {
  min: 10 * PENCE,
  max: 300 * PENCE,
  /** Daily house top-up, as a share of the sponsor's stake. */
  dailyRate: 0.05,
  /** The house adds at most this share of the sponsor's stake in total. */
  cap: 1,
};

export function postBounty(input: {
  id: string;
  issueKey: string;
  issueSummary: string;
  sponsorId: string;
  sponsorName: string;
  pence: number;
  now: string;
  ids: () => string;
}): { bounty: Bounty; entries: Entry[] } {
  const { id, issueKey, issueSummary, sponsorId, sponsorName, pence, now, ids } = input;
  if (!Number.isInteger(pence) || pence < BOUNTY.min || pence > BOUNTY.max)
    throw new Error(`A bounty is between ${BOUNTY.min / PENCE} and ${BOUNTY.max / PENCE} chips`);
  return {
    bounty: {
      id,
      issueKey,
      issueSummary,
      sponsorId,
      sponsorName,
      pence,
      sweetened: 0,
      postedAt: now,
      lastSweetenedAt: now,
      status: "open",
      version: 1,
    },
    entries: [
      {
        id: ids(),
        at: now,
        kind: "bounty",
        from: wallet(sponsorId),
        to: escrow(`bounty:${id}`),
        pence,
        memo: `Bounty on ${issueKey}`,
      },
    ],
  };
}

/** The house's daily top-up for every whole day since the last one, up to the cap. */
export function sweeten(
  bounty: Bounty,
  now: string,
  ids: () => string,
): { bounty: Bounty; entries: Entry[] } {
  if (bounty.status !== "open") return { bounty, entries: [] };
  const wholeDays = Math.floor(daysBetween(bounty.lastSweetenedAt, now));
  if (wholeDays < 1) return { bounty, entries: [] };
  const room = Math.floor(bounty.pence * BOUNTY.cap) - bounty.sweetened;
  const add = Math.min(room, Math.floor(bounty.pence * BOUNTY.dailyRate) * wholeDays);
  const lastSweetenedAt = new Date(
    Date.parse(bounty.lastSweetenedAt) + wholeDays * 86_400_000,
  ).toISOString();
  if (add <= 0) return { bounty: { ...bounty, lastSweetenedAt }, entries: [] };
  return {
    bounty: {
      ...bounty,
      sweetened: bounty.sweetened + add,
      lastSweetenedAt,
      version: bounty.version + 1,
    },
    entries: [
      {
        id: ids(),
        at: now,
        kind: "sweetener",
        from: "treasury",
        to: escrow(`bounty:${bounty.id}`),
        pence: add,
        memo: `The house sweetens the bounty on ${bounty.issueKey}`,
      },
    ],
  };
}

export const bountyTotal = (b: Bounty) => b.pence + b.sweetened;

/** Paid to whoever is assigned when the work item reaches Done. Sponsors cannot claim their own. */
export function payBounty(
  bounty: Bounty,
  assigneeId: string | null,
  now: string,
  ids: () => string,
): { bounty: Bounty; entries: Entry[] } {
  if (bounty.status !== "open") return { bounty, entries: [] };
  if (!assigneeId || assigneeId === bounty.sponsorId)
    return withdrawBounty(bounty, now, ids, "Returned: finished by the sponsor or by nobody");
  return {
    bounty: {
      ...bounty,
      status: "paid",
      paidTo: assigneeId,
      paidAt: now,
      version: bounty.version + 1,
    },
    entries: [
      {
        id: ids(),
        at: now,
        kind: "bounty-paid",
        from: escrow(`bounty:${bounty.id}`),
        to: wallet(assigneeId),
        pence: bountyTotal(bounty),
        memo: `Bounty on ${bounty.issueKey} paid`,
      },
    ],
  };
}

/** The sponsor gets their stake back; the house takes its sweetener back. */
export function withdrawBounty(
  bounty: Bounty,
  now: string,
  ids: () => string,
  memo = "Bounty withdrawn",
): { bounty: Bounty; entries: Entry[] } {
  if (bounty.status !== "open") throw new Error("This bounty is no longer open");
  const entries: Entry[] = [
    {
      id: ids(),
      at: now,
      kind: "refund",
      from: escrow(`bounty:${bounty.id}`),
      to: wallet(bounty.sponsorId),
      pence: bounty.pence,
      memo: `${memo} (${bounty.issueKey})`,
    },
  ];
  if (bounty.sweetened > 0)
    entries.push({
      id: ids(),
      at: now,
      kind: "refund",
      from: escrow(`bounty:${bounty.id}`),
      to: "treasury",
      pence: bounty.sweetened,
      memo: `Sweetener returned to the house (${bounty.issueKey})`,
    });
  return { bounty: { ...bounty, status: "withdrawn", version: bounty.version + 1 }, entries };
}

export type PotatoStatus = "offered" | "accepted" | "expired";

export type Potato = {
  id: string;
  issueKey: string;
  issueSummary: string;
  /** Who holds the ticket and is offering it. */
  fromId: string;
  fromName: string;
  /** Who is being offered it. */
  toId: string;
  toName: string;
  /** Pence attached to the current offer. */
  fee: number;
  /** 1 for the first offer; each bounce adds one. */
  round: number;
  status: PotatoStatus;
  offeredAt: string;
  expiresAt: string;
  history: { at: string; event: string }[];
  version: number;
};

export const POTATO = { minFee: 5 * PENCE, maxFee: 200 * PENCE, maxRounds: 3, hours: 24 };

const expiry = (now: string) => new Date(Date.parse(now) + POTATO.hours * 3_600_000).toISOString();

export function passPotato(input: {
  id: string;
  issueKey: string;
  issueSummary: string;
  fromId: string;
  fromName: string;
  toId: string;
  toName: string;
  fee: number;
  now: string;
  ids: () => string;
}): { potato: Potato; entries: Entry[] } {
  const { id, issueKey, issueSummary, fromId, fromName, toId, toName, fee, now, ids } = input;
  if (fromId === toId)
    throw new Error("You cannot pass a potato to yourself. It is already yours.");
  if (!Number.isInteger(fee) || fee < POTATO.minFee || fee > POTATO.maxFee)
    throw new Error(
      `The fee is between ${POTATO.minFee / PENCE} and ${POTATO.maxFee / PENCE} chips`,
    );
  return {
    potato: {
      id,
      issueKey,
      issueSummary,
      fromId,
      fromName,
      toId,
      toName,
      fee,
      round: 1,
      status: "offered",
      offeredAt: now,
      expiresAt: expiry(now),
      history: [
        {
          at: now,
          event: `${fromName} passed ${issueKey} to ${toName} with ${fee / PENCE} chips attached`,
        },
      ],
      version: 1,
    },
    entries: [
      {
        id: ids(),
        at: now,
        kind: "potato",
        from: wallet(fromId),
        to: escrow(`potato:${id}`),
        pence: fee,
        memo: `Hot potato fee on ${issueKey}`,
      },
    ],
  };
}

/** The recipient takes the ticket and the fee. The caller then reassigns the work item in Jira. */
export function acceptPotato(
  potato: Potato,
  who: string,
  now: string,
  ids: () => string,
): { potato: Potato; entries: Entry[] } {
  if (potato.status !== "offered") throw new Error("This potato has gone cold");
  if (who !== potato.toId) throw new Error("Only the person it was passed to can accept it");
  if (Date.parse(now) > Date.parse(potato.expiresAt)) throw new Error("This offer has expired");
  return {
    potato: {
      ...potato,
      status: "accepted",
      history: [
        ...potato.history,
        {
          at: now,
          event: `${potato.toName} accepted ${potato.issueKey} and ${potato.fee / PENCE} chips`,
        },
      ],
      version: potato.version + 1,
    },
    entries: [
      {
        id: ids(),
        at: now,
        kind: "potato-paid",
        from: escrow(`potato:${potato.id}`),
        to: wallet(potato.toId),
        pence: potato.fee,
        memo: `Accepted the hot potato ${potato.issueKey}`,
      },
    ],
  };
}

/**
 * The recipient sends it back at double the fee, paid from their own wallet; the previous fee goes
 * back to whoever paid it. The ticket stays where it was in Jira.
 */
export function bouncePotato(
  potato: Potato,
  who: string,
  now: string,
  ids: () => string,
): { potato: Potato; entries: Entry[] } {
  if (potato.status !== "offered") throw new Error("This potato has gone cold");
  if (who !== potato.toId) throw new Error("Only the person it was passed to can send it back");
  if (potato.round >= POTATO.maxRounds) throw new Error(POTATO_REFUSED_ROUND);
  const fee = potato.fee * 2;
  return {
    potato: {
      ...potato,
      fromId: potato.toId,
      fromName: potato.toName,
      toId: potato.fromId,
      toName: potato.fromName,
      fee,
      round: potato.round + 1,
      offeredAt: now,
      expiresAt: expiry(now),
      history: [
        ...potato.history,
        { at: now, event: `${potato.toName} sent it back with ${fee / PENCE} chips attached` },
      ],
      version: potato.version + 1,
    },
    entries: [
      {
        id: ids(),
        at: now,
        kind: "refund",
        from: escrow(`potato:${potato.id}`),
        to: wallet(potato.fromId),
        pence: potato.fee,
        memo: `Hot potato fee returned (${potato.issueKey})`,
      },
      {
        id: ids(),
        at: now,
        kind: "potato",
        from: wallet(potato.toId),
        to: escrow(`potato:${potato.id}`),
        pence: fee,
        memo: `Hot potato sent back, fee doubled (${potato.issueKey})`,
      },
    ],
  };
}

/** Unanswered offers lapse: the fee goes back, nothing moves in Jira. */
export function expirePotato(
  potato: Potato,
  now: string,
  ids: () => string,
): { potato: Potato; entries: Entry[] } {
  if (potato.status !== "offered" || Date.parse(now) <= Date.parse(potato.expiresAt))
    return { potato, entries: [] };
  return {
    potato: {
      ...potato,
      status: "expired",
      history: [
        ...potato.history,
        { at: now, event: "Nobody answered. The potato went cold and stays where it was." },
      ],
      version: potato.version + 1,
    },
    entries: [
      {
        id: ids(),
        at: now,
        kind: "refund",
        from: escrow(`potato:${potato.id}`),
        to: wallet(potato.fromId),
        pence: potato.fee,
        memo: `Hot potato expired (${potato.issueKey})`,
      },
    ],
  };
}

/** Naming rights: the best forecaster with at least three settled books names the next release. */
export function namingRightsHolder(
  form: { traderId: string; kind: string; settled: number; brier: number | null }[],
): string | null {
  const eligible = form.filter((f) => f.kind !== "agent" && f.settled >= 3 && f.brier !== null);
  eligible.sort((a, b) => (a.brier ?? 1) - (b.brier ?? 1) || a.traderId.localeCompare(b.traderId));
  return eligible[0]?.traderId ?? null;
}

export function validReleaseName(name: string): string {
  const clean = name.replace(/\s+/g, " ").trim();
  if (clean.length < 2 || clean.length > 60)
    throw new Error("A release name is between 2 and 60 characters");
  return clean;
}
