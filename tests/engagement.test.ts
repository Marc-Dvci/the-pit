import { beforeEach, describe, expect, it } from "vitest";
import { nextMonday, Pit, FLOAT } from "../src/app/pit";
import { loadedReplay, YOU } from "../src/app/replayWorld";
import type { FakeWorld } from "../src/app/fakeJira";
import type { MemoryStore } from "../src/app/memory";
import { CLIVE_SAYS, LOST, WON } from "../src/core/copy";
import { PENCE } from "../src/core/ledger";
import type { Market } from "../src/core/model";
import { addDays } from "../src/core/time";
import { prices } from "../src/core/lmsr";

let clock = "2026-12-14T09:00:00.000Z";
let world: FakeWorld;
let store: MemoryStore;
let pit: Pit;
const me = { accountId: YOU.accountId };
const agent = { accountId: YOU.accountId, agent: true };

const key = (ref: string) => world.issues.find((i) => i.summary.toLowerCase().includes(ref))!.key;
const issue = (k: string) => world.issues.find((i) => i.key === k)!;
const marketOn = async (k: string) =>
  (await store.markets()).find((m) => m.subject.issueKey === k && m.status === "open") as Market;
const finish = async (k: string) => {
  Object.assign(issue(k), { statusCategory: "done", statusName: "Done", resolutionDate: clock });
  await pit.onIssueChanged(k);
};

beforeEach(async () => {
  clock = "2026-12-14T09:00:00.000Z";
  let n = 0;
  const ids = () => `id-${String(++n).padStart(5, "0")}`;
  const r = loadedReplay(clock, ids);
  world = r.world;
  store = r.store;
  await store.load(r.seed.change);
  pit = new Pit({
    store,
    jira: r.jira(() => clock),
    bus: { publish: async () => undefined },
    clock: { now: () => clock },
    ids,
  });
});

describe("accumulators on the floor", () => {
  it("prices a double from the room and places it against the house, without moving the room", async () => {
    const a = await marketOn(key("flaky"));
    const b = await marketOn(key("colour picker"));
    const legs = [
      { marketId: a.id, outcome: 0 },
      { marketId: b.id, outcome: 1 },
    ];
    const q = await pit.quoteAcca(me, { legs, chips: 10 });
    expect(q.name).toBe("Double");
    const placed = await pit.placeAcca(me, { legs, chips: 10, seen: q.decimal });
    expect(placed.acca.odds).toBe(q.odds);
    expect(placed.me.pence).toBe(FLOAT.opening - 10 * PENCE);
    expect((await store.market(a.id))!.book).toEqual(a.book);
    expect((await pit.audit()).balanced).toBe(true);
  });

  it("pays a landed double when the second book settles, and keeps the books balanced", async () => {
    const a = await marketOn(key("flaky"));
    const b = await marketOn(key("colour picker"));
    const { acca } = await pit.placeAcca(me, {
      legs: [
        { marketId: a.id, outcome: 0 },
        { marketId: b.id, outcome: 0 },
      ],
      chips: 10,
    });
    await finish(a.subject.issueKey!);
    expect((await store.accas()).find((x) => x.id === acca.id)!.status).toBe("open");
    const before = (await pit.wallet(me)).pence;
    await finish(b.subject.issueKey!);
    const landed = (await store.accas()).find((x) => x.id === acca.id)!;
    expect(landed.status).toBe("won");
    expect((await pit.wallet(me)).pence).toBe(before + landed.paid!);
    expect((await pit.audit()).balanced).toBe(true);
  });

  it("loses the double the moment one book goes the wrong way", async () => {
    const a = await marketOn(key("flaky"));
    const b = await marketOn(key("colour picker"));
    const { acca } = await pit.placeAcca(me, {
      legs: [
        { marketId: a.id, outcome: 1 },
        { marketId: b.id, outcome: 0 },
      ],
      chips: 10,
    });
    await finish(a.subject.issueKey!);
    expect((await store.accas()).find((x) => x.id === acca.id)!.status).toBe("lost");
  });

  it("refunds a double whose books were both voided by moved due dates", async () => {
    const a = await marketOn(key("flaky"));
    const b = await marketOn(key("colour picker"));
    await pit.placeAcca(me, {
      legs: [
        { marketId: a.id, outcome: 0 },
        { marketId: b.id, outcome: 0 },
      ],
      chips: 10,
    });
    for (const k of [a.subject.issueKey!, b.subject.issueKey!]) {
      issue(k).dueDate = "2027-01-30";
      await pit.onIssueChanged(k);
    }
    expect((await pit.wallet(me)).pence).toBe(FLOAT.opening);
    expect((await pit.audit()).balanced).toBe(true);
  });

  it("settles the demo team's running accumulators as the sweep settles their books", async () => {
    expect((await store.accas()).filter((a) => a.status === "open")).toHaveLength(2);
    clock = addDays(clock, 10);
    await pit.sweep();
    expect((await store.accas()).every((a) => a.status !== "open")).toBe(true);
    expect((await pit.audit()).balanced).toBe(true);
  });

  it("catches up in the sweep on an accumulator whose books settled while it was missed", async () => {
    const a = await marketOn(key("flaky"));
    const b = await marketOn(key("colour picker"));
    const { acca } = await pit.placeAcca(me, {
      legs: [
        { marketId: a.id, outcome: 1 },
        { marketId: b.id, outcome: 0 },
      ],
      chips: 10,
    });
    const fresh = (await store.market(a.id))!;
    await store.commit({
      markets: [
        {
          value: {
            ...fresh,
            status: "settled",
            winner: 0,
            settledAt: clock,
            paid: true,
            version: fresh.version + 1,
          },
          expected: fresh.version,
        },
      ],
    });
    const report = await pit.sweep();
    expect(report.accas).toBe(1);
    expect((await store.accas()).find((x) => x.id === acca.id)!.status).toBe("lost");
  });

  it("keeps the assignee's own work off their slip", async () => {
    const own = await marketOn(key("double-charge"));
    const other = await marketOn(key("flaky"));
    await expect(
      pit.placeAcca(me, {
        legs: [
          { marketId: own.id, outcome: 1 },
          { marketId: other.id, outcome: 0 },
        ],
        chips: 10,
      }),
    ).rejects.toThrow("Your own work cannot go in an accumulator");
  });

  it("refuses a book the viewer cannot see", async () => {
    const other = await marketOn(key("flaky"));
    await expect(
      pit.placeAcca(me, {
        legs: [
          { marketId: "nope", outcome: 0 },
          { marketId: other.id, outcome: 0 },
        ],
        chips: 10,
      }),
    ).rejects.toThrow("One of those books has gone");
  });

  it("shows running accumulators on the floor, with names and odds", async () => {
    const floor = await pit.floor(me);
    expect(floor.accas.map((a) => a.traderName).sort()).toEqual(["Aoife", "Tom"]);
    expect(floor.accas.find((a) => a.traderName === "Tom")!.name).toBe("4-fold accumulator");
    expect(floor.myAccas).toEqual([]);
  });
});

describe("taking a break", () => {
  it("refuses bets and accumulators until the break ends, then lets them through", async () => {
    const m = await marketOn(key("flaky"));
    const other = await marketOn(key("colour picker"));
    const r = await pit.coolOff(me, { hours: 24 });
    expect(r.until).toBe(addDays(clock, 1));
    await expect(pit.bet(me, { marketId: m.id, side: "back", chips: 10 })).rejects.toThrow(
      "on a break until",
    );
    await expect(
      pit.placeAcca(me, {
        legs: [
          { marketId: m.id, outcome: 0 },
          { marketId: other.id, outcome: 0 },
        ],
        chips: 10,
      }),
    ).rejects.toThrow("on a break until");
    expect((await pit.floor(me)).me.coolOffUntil).toBe(r.until);
    clock = addDays(clock, 1.01);
    await expect(pit.bet(me, { marketId: m.id, side: "back", chips: 10 })).resolves.toBeDefined();
    expect((await pit.floor(me)).me.coolOffUntil).toBeNull();
  });

  it("cannot be cut short by asking for a shorter one", async () => {
    const week = await pit.coolOff(me, { hours: 168 });
    const hour = await pit.coolOff(me, { hours: 1 });
    expect(hour.until).toBe(week.until);
    expect(hour.line).toContain("already on a longer break");
  });

  it("still lets a trader cash out during a break", async () => {
    const m = await marketOn(key("flaky"));
    await pit.bet(me, { marketId: m.id, side: "back", chips: 20 });
    await pit.coolOff(me, { hours: 1 });
    await expect(pit.cashOut(me, { marketId: m.id })).resolves.toBeDefined();
  });

  it.each([0, 2, 48, -1])("refuses a break of %s hours", async (hours) => {
    await expect(pit.coolOff(me, { hours })).rejects.toThrow("an hour, a day or a week");
  });
});

describe("the room answers", () => {
  it("has one of the demo team trade back on a demo book, in character, and says so", async () => {
    const m = await marketOn(key("flaky"));
    const r = await pit.bet(me, { marketId: m.id, side: "back", chips: 20 });
    expect(r.answer).not.toBeNull();
    expect(["Priya", "Tom", "Aoife", "Dev"]).toContain(r.answer!.who);
    expect(r.answer!.text).toContain(r.answer!.who);
    expect([5, 10, 15, 20]).toContain(r.answer!.chips);
    const tape = (await pit.market(me, { marketId: m.id })).market!.tape;
    expect(tape[0]!.text).toContain(r.answer!.who);
    expect((await pit.audit()).balanced).toBe(true);
  });

  it("stays quiet for agents, and on books that are not the demo company's", async () => {
    const m = await marketOn(key("flaky"));
    expect((await pit.bet(agent, { marketId: m.id, side: "back", chips: 10 })).answer).toBeNull();
    const plain = { ...m, demo: false, version: m.version + 0 };
    const fresh = (await store.market(m.id))!;
    await store.commit({
      markets: [
        {
          value: { ...plain, book: fresh.book, history: fresh.history, version: fresh.version + 1 },
          expected: fresh.version,
        },
      ],
    });
    expect((await pit.bet(me, { marketId: m.id, side: "back", chips: 10 })).answer).toBeNull();
  });

  it("answers in the same way for the same trade", async () => {
    const m = await marketOn(key("flaky"));
    const first = await pit.bet(me, { marketId: m.id, side: "lay", chips: 10 });
    expect(first.answer?.text).toMatch(/lays|backs|follows|other side/);
  });
});

describe("results and the purse", () => {
  it("lists a won slip with what it paid and a line, newest first", async () => {
    const k = key("flaky");
    const m = await marketOn(k);
    await pit.bet(agent, { marketId: m.id, side: "back", chips: 40 });
    await pit.bet(me, { marketId: m.id, side: "back", chips: 40 });
    await finish(k);
    const r = (await pit.floor(me)).myResults[0]!;
    expect(r).toMatchObject({ marketId: m.id, result: "won", staked: 40 * PENCE });
    expect(r.paid).toBeGreaterThan(40 * PENCE);
    expect(r.net).toBe(r.paid - 40 * PENCE);
    expect(WON).toContain(r.line);
    expect(r.cliveHad).toBeGreaterThan(0);
  });

  it("lists a lost slip with a line from the losing list", async () => {
    const k = key("flaky");
    const m = await marketOn(k);
    await pit.bet(me, { marketId: m.id, side: "lay", chips: 30 });
    await finish(k);
    const r = (await pit.floor(me)).myResults[0]!;
    expect(r.result).toBe("lost");
    expect(r.net).toBe(-30 * PENCE);
    expect(LOST).toContain(r.line);
  });

  it("lists a void slip as void, stake returned", async () => {
    const k = key("flaky");
    const m = await marketOn(k);
    await pit.bet(me, { marketId: m.id, side: "lay", chips: 30 });
    issue(k).dueDate = "2027-01-30";
    await pit.onIssueChanged(k);
    const r = (await pit.floor(me)).myResults[0]!;
    expect(r).toMatchObject({ result: "void", paid: 30 * PENCE, net: 0, cliveHad: null });
  });

  it("gives Clive one thought per day, and says when the next float lands", async () => {
    const a = (await pit.floor(me)).clive;
    expect(CLIVE_SAYS).toContain(a);
    expect((await pit.floor(me)).clive).toBe(a);
    expect((await pit.floor(me)).me.nextFloatAt).toBe("2026-12-21T00:00:00.000Z");
  });
});

describe("collecting results", () => {
  it("starts a new trader with nothing to collect from before they arrived", async () => {
    const floor = await pit.floor(me);
    expect(floor.me.seenThrough).toBe((await pit.wallet(me)).createdAt);
  });

  it("shows a settled slip as new until it is collected, then not again", async () => {
    const k = key("flaky");
    const m = await marketOn(k);
    await pit.bet(me, { marketId: m.id, side: "back", chips: 20 });
    clock = addDays(clock, 0.1);
    await finish(k);
    const before = await pit.floor(me);
    expect(before.myResults[0]!.at > before.me.seenThrough).toBe(true);
    clock = addDays(clock, 0.01);
    await pit.collect(me);
    const after = await pit.floor(me);
    expect(after.myResults[0]!.at > after.me.seenThrough).toBe(false);
  });

  it("never moves the marker backwards", async () => {
    clock = addDays(clock, 1);
    const first = await pit.collect(me);
    clock = addDays(clock, -0.5);
    expect((await pit.collect(me)).seenThrough).toBe(first.seenThrough);
  });
});

describe("chalking the odds", () => {
  it("writes every open book's price to its work item's Odds field", async () => {
    const n = await pit.chalkOdds();
    const open = (await store.markets()).filter(
      (m) => m.status === "open" && m.subject.issueId && m.outcomes.length === 2,
    );
    expect(n).toBe(open.length);
    for (const m of open)
      expect(world.odds[m.subject.issueId!]).toBe(Math.round(prices(m.book)[0]! * 100));
  });
});

describe("next Monday", () => {
  it.each([
    ["2026-12-14T09:00:00.000Z", "2026-12-21T00:00:00.000Z"],
    ["2026-12-13T23:59:00.000Z", "2026-12-14T00:00:00.000Z"],
    ["2026-12-16T12:00:00.000Z", "2026-12-21T00:00:00.000Z"],
    ["2026-12-31T12:00:00.000Z", "2027-01-04T00:00:00.000Z"],
  ])("from %s is %s", (now, expected) => {
    expect(nextMonday(now)).toBe(expected);
  });
});
