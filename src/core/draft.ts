/**
 * The sprint draft. Sprint planning run as a draft: entrants bid chips for draft order (the house keeps
 * every bid), each may pay to ban one ticket (banned tickets go to whoever opened the draft), then
 * everyone picks the tickets they want, in snake order, until the pool is empty.
 */
import { type Entry, wallet, PENCE } from "./ledger";

export type DraftEntrant = {
  id: string;
  name: string;
  kind: "human" | "demo";
  bid: number;
  joinedAt: string;
  banned?: string;
  picks: string[];
};

export type DraftTicket = {
  key: string;
  summary: string;
  points?: number;
  bannedBy?: string;
  pickedBy?: string;
};

export type DraftPhase = "bids" | "bans" | "picks" | "done";

export type Draft = {
  id: string;
  title: string;
  sprintId?: number;
  hostId: string;
  hostName: string;
  phase: DraftPhase;
  entrants: DraftEntrant[];
  pool: DraftTicket[];
  /** Entrant ids in turn order for the current phase. */
  order: string[];
  turn: number;
  log: { at: string; text: string }[];
  createdAt: string;
  version: number;
};

export const DRAFT = { maxBid: 100 * PENCE, banCost: 25 * PENCE, maxPool: 40, maxEntrants: 12 };

export function createDraft(input: {
  id: string;
  title: string;
  sprintId?: number;
  hostId: string;
  hostName: string;
  pool: DraftTicket[];
  now: string;
}): Draft {
  if (input.pool.length < 2) throw new Error("A draft needs at least two unassigned tickets");
  if (input.pool.length > DRAFT.maxPool)
    throw new Error(`A draft holds at most ${DRAFT.maxPool} tickets`);
  return {
    id: input.id,
    title: input.title,
    sprintId: input.sprintId,
    hostId: input.hostId,
    hostName: input.hostName,
    phase: "bids",
    entrants: [],
    pool: input.pool.map((t) => ({ key: t.key, summary: t.summary, points: t.points })),
    order: [],
    turn: 0,
    log: [{ at: input.now, text: `${input.hostName} opened the draft for ${input.title}.` }],
    createdAt: input.now,
    version: 1,
  };
}

export function joinDraft(
  draft: Draft,
  entrant: { id: string; name: string; kind: "human" | "demo" },
  bid: number,
  now: string,
): Draft {
  if (draft.phase !== "bids") throw new Error("Bidding has closed. The draft is under way.");
  if (!Number.isInteger(bid) || bid < 0 || bid > DRAFT.maxBid)
    throw new Error(`A bid is between 0 and ${DRAFT.maxBid / PENCE} chips`);
  const others = draft.entrants.filter((e) => e.id !== entrant.id);
  if (others.length >= DRAFT.maxEntrants) throw new Error("The draft is full");
  const existing = draft.entrants.find((e) => e.id === entrant.id);
  return {
    ...draft,
    entrants: [...others, { ...entrant, bid, joinedAt: existing?.joinedAt ?? now, picks: [] }],
    log: [...draft.log, { at: now, text: `${entrant.name} is in, with a sealed bid.` }],
    version: draft.version + 1,
  };
}

/** Draft order: highest bid first; ties go to the better forecaster, then to whoever joined first. */
export function draftOrder(
  entrants: DraftEntrant[],
  brier: Record<string, number | null>,
): string[] {
  return [...entrants]
    .sort(
      (a, b) =>
        b.bid - a.bid ||
        (brier[a.id] ?? 1) - (brier[b.id] ?? 1) ||
        a.joinedAt.localeCompare(b.joinedAt) ||
        a.id.localeCompare(b.id),
    )
    .map((e) => e.id);
}

/** Snake order over enough rounds to empty a pool of `size` tickets. */
export function snake(order: string[], size: number): string[] {
  const out: string[] = [];
  for (let round = 0; out.length < size; round++) {
    const leg = round % 2 === 0 ? order : [...order].reverse();
    for (const id of leg) {
      if (out.length >= size) break;
      out.push(id);
    }
  }
  return out;
}

/** Closes bidding: every bid goes to the house, and bans start with the lowest bidder. */
export function startDraft(
  draft: Draft,
  who: string,
  brier: Record<string, number | null>,
  now: string,
  ids: () => string,
): { draft: Draft; entries: Entry[] } {
  if (who !== draft.hostId) throw new Error("Only whoever opened the draft can start it");
  if (draft.phase !== "bids") throw new Error("The draft has already started");
  if (draft.entrants.length < 2) throw new Error("A draft needs at least two entrants");
  const order = draftOrder(draft.entrants, brier);
  const names = order.map((id) => draft.entrants.find((e) => e.id === id)!.name);
  const entries: Entry[] = draft.entrants
    .filter((e) => e.bid > 0 && e.kind === "human")
    .map((e) => ({
      id: ids(),
      at: now,
      kind: "draft" as const,
      from: wallet(e.id),
      to: "house" as const,
      pence: e.bid,
      memo: `Sealed bid for ${draft.title}. Bids are not refunded. Neither is dignity.`,
    }));
  return {
    draft: {
      ...draft,
      phase: "bans",
      order: [...order].reverse(),
      turn: 0,
      log: [...draft.log, { at: now, text: `Bids opened. Draft order: ${names.join(", ")}.` }],
      version: draft.version + 1,
    },
    entries,
  };
}

const current = (draft: Draft) => draft.order[draft.turn];

function advance(draft: Draft, brier: Record<string, number | null>, now: string): Draft {
  const turn = draft.turn + 1;
  if (draft.phase === "bans" && turn >= draft.order.length) {
    const open = draft.pool.filter((t) => !t.bannedBy && !t.pickedBy).length;
    const order = snake(draftOrder(draft.entrants, brier), open);
    return open === 0
      ? { ...draft, phase: "done", order: [], turn: 0 }
      : {
          ...draft,
          phase: "picks",
          order,
          turn: 0,
          log: [...draft.log, { at: now, text: "Bans are in. Picks begin." }],
        };
  }
  if (draft.phase === "picks" && turn >= draft.order.length)
    return {
      ...draft,
      phase: "done",
      turn,
      log: [...draft.log, { at: now, text: "The draft is done." }],
    };
  return { ...draft, turn };
}

/** A ban (or a pass, with no key). Banned tickets go to the host when the draft is done. */
export function ban(
  draft: Draft,
  who: string,
  key: string | null,
  brier: Record<string, number | null>,
  now: string,
  ids: () => string,
): { draft: Draft; entries: Entry[] } {
  if (draft.phase !== "bans") throw new Error("This is not the ban phase");
  if (current(draft) !== who) throw new Error("It is not your turn to ban");
  const entrant = draft.entrants.find((e) => e.id === who)!;
  if (key === null)
    return {
      draft: advance(
        {
          ...draft,
          log: [...draft.log, { at: now, text: `${entrant.name} bans nothing. Magnanimous.` }],
          version: draft.version + 1,
        },
        brier,
        now,
      ),
      entries: [],
    };
  const ticket = draft.pool.find((t) => t.key === key);
  if (!ticket) throw new Error("That ticket is not in this draft");
  if (ticket.bannedBy) throw new Error("Somebody has already banned that one");
  const pool = draft.pool.map((t) => (t.key === key ? { ...t, bannedBy: who } : t));
  const entrants = draft.entrants.map((e) => (e.id === who ? { ...e, banned: key } : e));
  const entries: Entry[] =
    entrant.kind === "human"
      ? [
          {
            id: ids(),
            at: now,
            kind: "ban",
            from: wallet(who),
            to: "house",
            pence: DRAFT.banCost,
            memo: `Banned ${key} from ${draft.title}`,
          },
        ]
      : [];
  return {
    draft: advance(
      {
        ...draft,
        pool,
        entrants,
        log: [
          ...draft.log,
          {
            at: now,
            text: `${entrant.name} bans ${key}. It goes to ${draft.hostName}, who has been told it builds character.`,
          },
        ],
        version: draft.version + 1,
      },
      brier,
      now,
    ),
    entries,
  };
}

export function pick(
  draft: Draft,
  who: string,
  key: string,
  brier: Record<string, number | null>,
  now: string,
): Draft {
  if (draft.phase !== "picks") throw new Error("This is not the pick phase");
  if (current(draft) !== who) throw new Error("It is not your pick");
  const ticket = draft.pool.find((t) => t.key === key);
  if (!ticket) throw new Error("That ticket is not in this draft");
  if (ticket.bannedBy) throw new Error("That ticket is banned. It belongs to the host now.");
  if (ticket.pickedBy) throw new Error("Somebody got there first");
  const entrant = draft.entrants.find((e) => e.id === who)!;
  const next: Draft = {
    ...draft,
    pool: draft.pool.map((t) => (t.key === key ? { ...t, pickedBy: who } : t)),
    entrants: draft.entrants.map((e) => (e.id === who ? { ...e, picks: [...e.picks, key] } : e)),
    log: [...draft.log, { at: now, text: `${entrant.name} picks ${key}.` }],
    version: draft.version + 1,
  };
  if (next.pool.every((t) => t.bannedBy || t.pickedBy))
    return {
      ...next,
      phase: "done",
      log: [...next.log, { at: now, text: "The pool is empty. The draft is done." }],
    };
  return advance(next, brier, now);
}

/** Who each ticket goes to once the draft is done: the picker, or the host for banned tickets. */
export type Assignment = { key: string; assigneeId: string; via: "pick" | "ban" };

export function assignments(draft: Draft): Assignment[] {
  if (draft.phase !== "done") return [];
  return draft.pool.flatMap((t): Assignment[] =>
    t.pickedBy
      ? [{ key: t.key, assigneeId: t.pickedBy, via: "pick" }]
      : t.bannedBy
        ? [{ key: t.key, assigneeId: draft.hostId, via: "ban" }]
        : [],
  );
}

/**
 * How a demo entrant chooses: the ticket whose summary matches most of their likes and fewest of
 * their dislikes, ties to the pool order. For bans, the reverse.
 */
export function preferred(
  draft: Draft,
  taste: { likes: string[]; dislikes: string[] },
  mode: "pick" | "ban",
): string | null {
  const open = draft.pool.filter((t) => !t.bannedBy && !t.pickedBy);
  if (open.length === 0) return null;
  const score = (t: DraftTicket) => {
    const s = t.summary.toLowerCase();
    const like = taste.likes.filter((w) => s.includes(w)).length;
    const dislike = taste.dislikes.filter((w) => s.includes(w)).length;
    return like - dislike;
  };
  const ranked = open
    .map((t, i) => ({ t, i, s: score(t) }))
    .sort((a, b) => (mode === "pick" ? b.s - a.s : a.s - b.s) || a.i - b.i);
  if (mode === "ban" && ranked[0]!.s >= 0) return null;
  return ranked[0]!.t.key;
}
