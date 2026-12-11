import { describe, expect, it } from "vitest";
import {
  DRAFT,
  assignments,
  ban,
  createDraft,
  draftOrder,
  joinDraft,
  pick,
  preferred,
  snake,
  startDraft,
  type Draft,
} from "../src/core/draft";
import { NOW, counter } from "./fixtures";

const pool = [
  { key: "BRL-1", summary: "Fix the flaky checkout test" },
  { key: "BRL-2", summary: "Migrate billing off Gerald, the 2014 cron server" },
  { key: "BRL-3", summary: "New umbrella colour picker" },
  { key: "BRL-4", summary: "Rewrite the invoice PDF" },
];

function ready(): Draft {
  let d = createDraft({
    id: "d1",
    title: "Sprint 12",
    hostId: "host",
    hostName: "Aoife",
    pool,
    now: NOW,
  });
  d = joinDraft(d, { id: "host", name: "Aoife", kind: "human" }, 0, NOW);
  d = joinDraft(d, { id: "priya", name: "Priya", kind: "human" }, 3000, "2026-12-14T09:01:00.000Z");
  d = joinDraft(d, { id: "tom", name: "Tom", kind: "demo" }, 3000, "2026-12-14T09:02:00.000Z");
  return d;
}

const brier = { host: null, priya: 0.4, tom: 0.2 };

describe("draft order", () => {
  it("is highest bid first, then the better forecaster, then who joined first", () => {
    expect(draftOrder(ready().entrants, brier)).toEqual(["tom", "priya", "host"]);
  });

  it("snakes back and forth until the pool is empty", () => {
    expect(snake(["a", "b", "c"], 7)).toEqual(["a", "b", "c", "c", "b", "a", "a"]);
  });
});

describe("running a draft", () => {
  it("charges every human bid to the house when bidding closes, and bans start with the lowest bidder", () => {
    const { draft, entries } = startDraft(ready(), "host", brier, NOW, counter());
    expect(draft.phase).toBe("bans");
    expect(draft.order).toEqual(["host", "priya", "tom"]);
    expect(entries).toEqual([
      expect.objectContaining({ kind: "draft", from: "wallet:priya", to: "house", pence: 3000 }),
    ]);
  });

  it("sends a banned ticket to the host and charges the ban", () => {
    let { draft } = startDraft(ready(), "host", brier, NOW, counter());
    draft = ban(draft, "host", null, brier, NOW, counter()).draft;
    const r = ban(draft, "priya", "BRL-2", brier, NOW, counter());
    expect(r.entries[0]).toEqual(expect.objectContaining({ kind: "ban", pence: DRAFT.banCost }));
    draft = ban(r.draft, "tom", null, brier, NOW, counter()).draft;
    expect(draft.phase).toBe("picks");
    expect(draft.order).toEqual(["tom", "priya", "host"]);
    draft = pick(draft, "tom", "BRL-3", brier, NOW);
    draft = pick(draft, "priya", "BRL-1", brier, NOW);
    draft = pick(draft, "host", "BRL-4", brier, NOW);
    expect(draft.phase).toBe("done");
    expect(assignments(draft)).toEqual([
      { key: "BRL-1", assigneeId: "priya", via: "pick" },
      { key: "BRL-2", assigneeId: "host", via: "ban" },
      { key: "BRL-3", assigneeId: "tom", via: "pick" },
      { key: "BRL-4", assigneeId: "host", via: "pick" },
    ]);
    expect(draft.log.map((l) => l.text).join(" ")).toContain("builds character");
  });

  it("charges nothing for a demo entrant's ban", () => {
    let { draft } = startDraft(ready(), "host", brier, NOW, counter());
    draft = ban(draft, "host", null, brier, NOW, counter()).draft;
    draft = ban(draft, "priya", null, brier, NOW, counter()).draft;
    expect(ban(draft, "tom", "BRL-4", brier, NOW, counter()).entries).toEqual([]);
  });

  it("ends without picks when every ticket is banned", () => {
    const two = createDraft({
      id: "d2",
      title: "Tiny",
      hostId: "host",
      hostName: "Aoife",
      pool: pool.slice(0, 2),
      now: NOW,
    });
    let d = joinDraft(two, { id: "host", name: "Aoife", kind: "human" }, 0, NOW);
    d = joinDraft(d, { id: "priya", name: "Priya", kind: "human" }, 0, NOW);
    let s = startDraft(d, "host", {}, NOW, counter()).draft;
    s = ban(s, s.order[0]!, "BRL-1", {}, NOW, counter()).draft;
    s = ban(s, s.order[1]!, "BRL-2", {}, NOW, counter()).draft;
    expect(s.phase).toBe("done");
    expect(assignments(s).every((a) => a.assigneeId === "host")).toBe(true);
  });

  it.each([
    [
      "a bid out of range",
      (d: Draft) => joinDraft(d, { id: "x", name: "X", kind: "human" }, DRAFT.maxBid + 1, NOW),
      "A bid is between",
    ],
    [
      "a start by someone else",
      (d: Draft) => startDraft(d, "priya", brier, NOW, counter()),
      "Only whoever opened",
    ],
  ])("refuses %s", (_, act, message) => {
    expect(() => act(ready())).toThrow(message);
  });

  it("refuses out-of-turn bans and picks, repeats and unknown tickets", () => {
    const s = startDraft(ready(), "host", brier, NOW, counter()).draft;
    expect(() => ban(s, "tom", "BRL-1", brier, NOW, counter())).toThrow("not your turn");
    expect(() => pick(s, "host", "BRL-1", brier, NOW)).toThrow("not the pick phase");
    const b = ban(s, "host", "BRL-1", brier, NOW, counter()).draft;
    expect(() => ban(b, "priya", "BRL-1", brier, NOW, counter())).toThrow("already banned");
    expect(() => ban(b, "priya", "BRL-99", brier, NOW, counter())).toThrow("not in this draft");
    let p = ban(b, "priya", null, brier, NOW, counter()).draft;
    p = ban(p, "tom", null, brier, NOW, counter()).draft;
    expect(() => pick(p, "priya", "BRL-2", brier, NOW)).toThrow("not your pick");
    expect(() => pick(p, "tom", "BRL-1", brier, NOW)).toThrow("banned");
    expect(() => pick(p, "tom", "BRL-77", brier, NOW)).toThrow("not in this draft");
    const q = pick(p, "tom", "BRL-2", brier, NOW);
    expect(() => pick(q, "priya", "BRL-2", brier, NOW)).toThrow("got there first");
    expect(() => joinDraft(q, { id: "late", name: "Late", kind: "human" }, 0, NOW)).toThrow(
      "Bidding has closed",
    );
    expect(() => startDraft(q, "host", brier, NOW, counter())).toThrow("already started");
    expect(() => ban(q, "priya", null, brier, NOW, counter())).toThrow("not the ban phase");
  });

  it("refuses drafts that are too small, too big or too empty to start", () => {
    expect(() =>
      createDraft({
        id: "x",
        title: "x",
        hostId: "h",
        hostName: "H",
        pool: pool.slice(0, 1),
        now: NOW,
      }),
    ).toThrow("at least two");
    const big = Array.from({ length: DRAFT.maxPool + 1 }, (_, i) => ({
      key: `K-${i}`,
      summary: "s",
    }));
    expect(() =>
      createDraft({ id: "x", title: "x", hostId: "h", hostName: "H", pool: big, now: NOW }),
    ).toThrow("at most");
    const lonely = joinDraft(
      createDraft({ id: "x", title: "x", hostId: "h", hostName: "H", pool, now: NOW }),
      { id: "h", name: "H", kind: "human" },
      0,
      NOW,
    );
    expect(() => startDraft(lonely, "h", {}, NOW, counter())).toThrow("at least two entrants");
  });

  it("lets an entrant change their bid before the start without joining twice", () => {
    const d = joinDraft(ready(), { id: "priya", name: "Priya", kind: "human" }, 500, NOW);
    expect(d.entrants.filter((e) => e.id === "priya")).toHaveLength(1);
    expect(d.entrants.find((e) => e.id === "priya")!.bid).toBe(500);
  });

  it("returns no assignments before the draft is done", () => {
    expect(assignments(ready())).toEqual([]);
  });
});

describe("how demo entrants choose", () => {
  it("picks the ticket matching their likes and bans the one they dislike", () => {
    const d = ready();
    expect(preferred(d, { likes: ["flaky", "test"], dislikes: [] }, "pick")).toBe("BRL-1");
    expect(preferred(d, { likes: [], dislikes: ["gerald"] }, "ban")).toBe("BRL-2");
  });

  it("bans nothing when nothing offends them", () => {
    expect(preferred(ready(), { likes: [], dislikes: ["kittens"] }, "ban")).toBeNull();
  });

  it("returns nothing from an empty pool", () => {
    const d = { ...ready(), pool: ready().pool.map((t) => ({ ...t, pickedBy: "x" })) };
    expect(preferred(d, { likes: [], dislikes: [] }, "pick")).toBeNull();
  });
});
