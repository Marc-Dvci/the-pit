import { beforeEach, describe, expect, it } from "vitest";
import type { FakeWorld } from "../src/app/fakeJira";
import type { MemoryStore } from "../src/app/memory";
import { Pit } from "../src/app/pit";
import { loadedReplay, YOU } from "../src/app/replayWorld";
import type { Trade } from "../src/core/model";
import {
  doubted,
  doubter,
  flagText,
  forecast,
  frontPage,
  headline,
  smallAds,
  type Story,
} from "../src/core/paper";
import { addDays } from "../src/core/time";
import { NOW, counter } from "./fixtures";

const story = (over: Partial<Story> = {}): Story => ({
  marketId: "m-1",
  kind: "due",
  name: "BRL-7",
  issueKey: "BRL-7",
  summary: "Page someone when the stock API returns the word 'umbrella'",
  status: "In Progress",
  flaggedAt: null,
  warningDays: null,
  first: 0.7,
  price: 0.3,
  clive: 0.68,
  closesAt: "2026-12-18T23:59:59.000Z",
  spark: [0.7, 0.3],
  doubter: null,
  ...over,
});

const page = (stories: Story[], over: Partial<Parameters<typeof frontPage>[0]> = {}) =>
  frontPage({
    now: NOW,
    timeZone: "Europe/London",
    date: "2026-12-14",
    since: "2026-12-04T09:00:00.000Z",
    stories,
    results: [],
    vacancies: [],
    clive: "A due date is a forecast that forgot it was a forecast.",
    ...over,
  });

const lay = (over: Partial<Trade> = {}): Trade => ({
  id: "t-1",
  at: "2026-12-08T09:00:00.000Z",
  marketId: "m-1",
  traderId: "acc-priya",
  traderName: "Priya",
  traderKind: "human",
  side: "lay",
  outcome: 1,
  pence: 7000,
  shares: 100,
  before: [0.87, 0.13],
  after: [0.43, 0.57],
  insider: false,
  ...over,
});

describe("the headline", () => {
  it.each([
    [0.73, 0.19, "In Progress", "‘In Progress’, claims ticket"],
    [0.73, 0.48, "To Do", "‘To Do’, claims ticket"],
    [0.73, 0.19, undefined, "BRL-7 drifts. Nobody meets its eye"],
    [0.6, 0.5, "In Progress", "BRL-7 eases. Sources look at shoes"],
    [0.5, 0.5, "In Progress", "Nothing happens, twice"],
    [0.5, 0.6, "In Progress", "BRL-7 firms up. Witnesses describe progress"],
    [0.5, 0.9, "In Progress", "Shock as ticket nearly finished"],
  ])("from %d to %d with status %s reads %j", (first, price, status, expected) => {
    expect(headline(story({ first, price, status }))).toBe(expected);
  });
});

describe("who to ask", () => {
  it("is the insider who laid it, over a bigger lay by anyone else", () => {
    const d = doubter(
      [
        lay({ id: "a", traderName: "Dev", traderId: "acc-dev", pence: 9000 }),
        lay({ id: "b", insider: true, pence: 4000 }),
      ],
      "acc-you",
    );
    expect(d).toMatchObject({ name: "Priya", chips: 40, insider: true, from: 87, to: 43 });
  });

  it("is nobody when the book has only backs and cash-outs", () => {
    expect(
      doubter([lay({ side: "back", outcome: 0 }), lay({ side: "cash-out" })], "acc-you"),
    ).toBeNull();
  });

  it("is you, when you did it", () => {
    const d = doubter([lay({ traderId: "acc-you", traderName: "You" })], "acc-you");
    const p = page([story({ doubter: d })]);
    expect(p.chase[0]!.ask).toBe("Ask yourself. You laid 70.");
  });

  it("starts with the assignee when nobody has put chips behind the doubt", () => {
    expect(page([story({ assignee: "Aoife" })]).chase[0]!.ask).toBe(
      "Nobody has bet against it yet. Ask Aoife, whose name is on it.",
    );
  });

  it("points out that nobody is assigned, when nobody is", () => {
    expect(page([story()]).chase[0]!.ask).toContain("Those may be related.");
  });
});

describe("the first edition, before anyone has bet", () => {
  const quiet = story({ untraded: true, first: 0.4, price: 0.4, clive: 0.4, spark: [0.4, 0.4] });

  it("gives the price to Clive, not to a room that has said nothing", () => {
    const p = page([quiet]);
    expect(p.lead!.headline).toBe("Ticket late, says man who has never met it");
    expect(p.lead!.standfirst).toBe(
      "Clive opens it at 40%. Nobody has argued with him yet, and it shows.",
    );
    expect(JSON.stringify(p)).not.toContain("The room says");
    expect(p.standup).toContain("BRL-7: Clive says 40%, and nobody has argued yet.");
  });

  it("keeps its head when Clive is keen", () => {
    expect(headline({ ...quiet, price: 0.8, clive: 0.8 })).toBe("No bets yet. Ticket calm");
  });

  it("says the same on the flag", () => {
    const text = flagText(quiet, "You");
    expect(text).toContain("Clive gives this 40%, from past work alone, and nobody in the room");
    expect(text).not.toContain("against Clive's");
  });

  it("leads with the lowest price when every gap is the same", () => {
    const calm = story({ ...quiet, name: "BRL-1", issueKey: "BRL-1", price: 0.6, clive: 0.6 });
    expect(page([calm, quiet]).lead!.issueKey).toBe("BRL-7");
  });
});

describe("what Jira has not heard", () => {
  it.each([
    [0.49, 0.5, true],
    [0.5, 0.5, false],
    [0.55, 0.7, true],
    [0.56, 0.7, false],
    [0.9, 0.5, false],
  ])("a price of %d against Clive's %d is doubted: %s", (price, clive, expected) => {
    expect(doubted({ price, clive })).toBe(expected);
  });

  it("lists doubted work with no flag, lowest price first", () => {
    const p = page([
      story({ name: "BRL-4", issueKey: "BRL-4", marketId: "m-4", price: 0.4 }),
      story({ name: "BRL-5", issueKey: "BRL-5", marketId: "m-5", price: 0.2 }),
      story({ name: "BRL-6", issueKey: "BRL-6", marketId: "m-6", price: 0.9, clive: 0.6 }),
      story({
        name: "BRL-1",
        issueKey: "BRL-1",
        marketId: "m-1",
        price: 0.1,
        flaggedAt: "2026-12-10T09:00:00.000Z",
      }),
    ]);
    expect(p.chase.map((c) => c.issueKey)).toEqual(["BRL-5", "BRL-4"]);
  });

  it("stops the press for a flag raised in the last day, with how long it took", () => {
    const p = page([
      story({ marketId: "top", name: "BRL-1", issueKey: "BRL-1", price: 0.05 }),
      story({
        name: "BRL-4",
        issueKey: "BRL-4",
        flaggedAt: addDays(NOW, -0.1),
        warningDays: 8.9,
      }),
      story({
        name: "BRL-5",
        issueKey: "BRL-5",
        flaggedAt: addDays(NOW, -3),
        warningDays: 2,
      }),
    ]);
    expect(p.stopPress).toEqual(["BRL-4 has been flagged. It only took 8.9 days."]);
  });
});

describe("the rest of the page", () => {
  it.each([
    [0.1, "Persistent scope"],
    [0.33, "Outbreaks of scope"],
    [0.6, "Bright spells"],
    [0.9, "Clear skies"],
  ])("a release at %d is %s", (p, words) => {
    expect(forecast(p)).toContain(words);
  });

  it("corrects Clive both ways, and only when he was wrong", () => {
    const p = page([], {
      results: [
        { name: "BRL-11", won: false, clive: 0.55 },
        { name: "BRL-8", won: true, clive: 0.45 },
        { name: "BRL-10", won: true, clive: 0.62 },
      ],
    });
    expect(p.corrections).toHaveLength(2);
    expect(p.corrections[0]).toBe(
      "Clive had BRL-11 at 55%. It was late. He stands by the arithmetic.",
    );
    expect(p.corrections[1]).toContain("he is fine");
  });

  it("runs every small ad in four days, then starts again", () => {
    const days = ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17"].flatMap(smallAds);
    expect(new Set(days).size).toBe(12);
    expect(smallAds("2026-12-18")).toEqual(smallAds("2026-12-14"));
  });

  it("numbers the edition from the day the first book opened", () => {
    expect(page([]).edition).toBe(11);
    expect(page([], { since: null }).edition).toBe(1);
  });

  it("has no lead when no book is open", () => {
    const p = page([]);
    expect(p.lead).toBeNull();
    expect(p.standup).toContain("No books open.");
  });
});

describe("the paper on the demo company", () => {
  let world: FakeWorld;
  let store: MemoryStore;
  let pit: Pit;
  const me = { accountId: YOU.accountId };

  beforeEach(async () => {
    const ids = counter("id");
    const r = loadedReplay(NOW, ids);
    world = r.world;
    store = r.store;
    await store.load(r.seed.change);
    pit = new Pit({
      store,
      jira: r.jira(() => NOW),
      bus: { publish: async () => undefined },
      clock: { now: () => NOW },
      ids,
    });
  });

  it("leads on the payment bug, 6.1 days before Jira's flag", async () => {
    const p = await pit.paper(me);
    expect(p.lead).toMatchObject({
      name: "BRL-1",
      headline: "‘In Progress’, claims ticket",
      percent: 19,
      clive: 73,
      odds: "9/2",
    });
    expect(p.lead!.body.join(" ")).toContain("Priya, who has worked on it, laid 70 chips");
    expect(p.lead!.body.join(" ")).toContain("6.1 days after the room stopped believing");
  });

  it("sends you after the two tickets the room doubts and Jira does not", async () => {
    const p = await pit.paper(me);
    expect(p.chase.map((c) => [c.issueKey, c.percent, c.ask])).toEqual([
      ["BRL-4", 33, "Ask Dev, who laid 35 and has worked on it."],
      ["BRL-5", 53, "Ask Priya, who laid 35."],
    ]);
    expect(p.outlook).toMatchObject({ name: "Brolly 2.8", percent: 28 });
    expect(p.deaths[0]).toContain("BRL-9");
    expect(p.vacancies[0]).toMatchObject({ issueKey: "BRL-4", chips: 69 });
    expect(p.standup.split("\n")).toHaveLength(5);
  });

  it("raises Jira's flag with the odds in a comment, and moves the ticket to stop press", async () => {
    const r = await pit.raiseFlag(me, { issueKey: "BRL-4" });
    expect(world.flagged["BRL-4"]).toBe(NOW);
    const posted = world.comments.find((c) => c.key === "BRL-4")!.text;
    expect(posted).toBe(r.text);
    expect(posted).toContain(
      "FLAG RAISED by You, from The Pit. The room has this at 33%, against Clive's 47%",
    );
    expect(posted).toContain("Dev, who has worked on it, laid 35 chips against it.");
    const p = await pit.paper(me);
    expect(p.chase.map((c) => c.issueKey)).toEqual(["BRL-5"]);
    expect(p.stopPress[0]).toMatch(/^BRL-4 has been flagged/);
  });

  it("asks for a flag on the book of doubted work, and stops asking once it is up", async () => {
    expect((await pit.market(me, { issueKey: "BRL-4" })).market!.untold).toBe(true);
    await pit.raiseFlag(me, { issueKey: "BRL-4" });
    expect((await pit.market(me, { issueKey: "BRL-4" })).market!.untold).toBe(false);
    expect((await pit.market(me, { issueKey: "BRL-1" })).market!.untold).toBe(false);
    expect((await pit.market(me, { issueKey: "BRL-8" })).market!.untold).toBe(false);
  });

  it("dates the early warning on a book from the flag the paper raised", async () => {
    delete world.flagged["BRL-1"];
    const before = await pit.market(me, { issueKey: "BRL-1" });
    expect(before.market!.earlyWarning).toMatchObject({ flaggedAt: null, days: null });
    await pit.raiseFlag(me, { issueKey: "BRL-1" });
    const after = await pit.market(me, { issueKey: "BRL-1" });
    expect(after.market!.earlyWarning!.days).toBe(6.1);
  });

  it("signs an agent's flag as the agent's", async () => {
    const r = await pit.raiseFlag({ ...me, agent: true }, { issueKey: "BRL-5" });
    expect(r.text).toContain("FLAG RAISED by You's agent");
  });

  it.each([
    ["BRL-1", "already has a flag"],
    ["BRL-10", "is done"],
    ["BRL-13", "no open book"],
    ["NOPE-1", "cannot see"],
  ])("refuses to flag %s: %s", async (issueKey, why) => {
    await expect(pit.raiseFlag(me, { issueKey })).rejects.toThrow(why);
    expect(world.comments).toHaveLength(0);
  });

  it("leaves out work that is done, and work the reader cannot see", async () => {
    world.issues.find((i) => i.key === "BRL-1")!.statusCategory = "done";
    world.issues.splice(
      world.issues.findIndex((i) => i.key === "BRL-4"),
      1,
    );
    const p = await pit.paper(me);
    expect(p.lead!.name).not.toBe("BRL-1");
    expect(p.chase.map((c) => c.issueKey)).not.toContain("BRL-4");
  });
});

describe("the comment on the work item", () => {
  it("states the price, Clive's line and the status, with no name when nobody laid it", () => {
    const text = flagText(story(), "Marc");
    expect(text).toContain("FLAG RAISED by Marc");
    expect(text).toContain("at 30%, against Clive's 68%. Jira says In Progress.");
    expect(text).not.toContain("chips against it");
  });
});
