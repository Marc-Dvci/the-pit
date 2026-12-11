import { describe, expect, it } from "vitest";
import { dispatch } from "../src/app/dispatch";
import { FLOAT, Pit } from "../src/app/pit";
import { loadedReplay, YOU } from "../src/app/replayWorld";
import type { FakeWorld } from "../src/app/fakeJira";
import { PENCE } from "../src/core/ledger";
import { NOW, counter } from "./fixtures";

/** A Pit over the loaded demo company, the way the service tests build one. Fresh for every test. */
async function setup() {
  const ids = counter("id");
  const replay = loadedReplay(NOW, ids);
  const store = replay.store;
  await store.load(replay.seed.change);
  const jira = replay.jira(() => NOW);
  const pit = new Pit({
    store,
    jira,
    bus: { publish: async () => undefined },
    clock: { now: () => NOW },
    ids,
  });
  const world: FakeWorld = replay.world;
  const viewer = { accountId: YOU.accountId };
  const key = (ref: string) => world.issues.find((i) => i.summary.toLowerCase().includes(ref))!.key;
  return { pit, jira, viewer, key };
}

type Ctx = Awaited<ReturnType<typeof setup>>;
/**
 * Calls a screen method by name. dispatch returns a different shape for each method, so the reads
 * below use the fields each test expects. Validation errors are thrown synchronously, before the call.
 */
const call = (
  ctx: Ctx,
  method: string,
  payload: Record<string, unknown> = {},
  issueKey?: string,
): Promise<any> =>
  Promise.resolve(dispatch(ctx.pit, ctx.jira, ctx.viewer, method, payload, issueKey));

describe("an unknown method", () => {
  it.each(["launch-missiles", "toString", "__proto__"])(
    "refuses %s by name, without reaching the service",
    async (method) => {
      const ctx = await setup();
      expect(() => call(ctx, method)).toThrow(`The Pit does not know "${method}"`);
    },
  );
});

describe("input that is missing or malformed", () => {
  it.each([
    {
      method: "quote",
      why: "no market id",
      payload: { side: "back", chips: 5 },
      message: "The book is required",
    },
    {
      method: "quote",
      why: "a market id that is a number",
      payload: { marketId: 42, side: "back", chips: 5 },
      message: "The book is required",
    },
    {
      method: "quote",
      why: "a market id of spaces",
      payload: { marketId: "   ", side: "back", chips: 5 },
      message: "The book is required",
    },
    {
      method: "quote",
      why: "a side that is neither",
      payload: { marketId: "m-1", side: "sideways", chips: 5 },
      message: "Side is back or lay",
    },
    {
      method: "quote",
      why: "no stake",
      payload: { marketId: "m-1", side: "back" },
      message: "The stake must be a number",
    },
    {
      method: "bet",
      why: "a stake in words",
      payload: { marketId: "m-1", side: "back", chips: "lots" },
      message: "The stake must be a number",
    },
    {
      method: "bet",
      why: "an empty stake",
      payload: { marketId: "m-1", side: "back", chips: "" },
      message: "The stake must be a number",
    },
    {
      method: "bet",
      why: "a null stake",
      payload: { marketId: "m-1", side: "back", chips: null },
      message: "The stake must be a number",
    },
    {
      method: "open-due",
      why: "no work item in the URL or the payload",
      payload: {},
      message: "The work item is required",
    },
    { method: "open-release", why: "no release", payload: {}, message: "The release is required" },
    {
      method: "open-count",
      why: "an empty question",
      payload: { question: "", jql: "project = BRL", days: 7 },
      message: "The question is required",
    },
    {
      method: "open-count",
      why: "a blank query",
      payload: { question: "How many?", jql: "   ", days: 7 },
      message: "The JQL is required",
    },
    {
      method: "open-count",
      why: "no number of days",
      payload: { question: "How many?", jql: "project = BRL" },
      message: "The days must be a number",
    },
    {
      method: "open-sprint",
      why: "a sprint id in words",
      payload: { sprintId: "twelve", projectKey: "BRL" },
      message: "The sprint must be a number",
    },
    {
      method: "open-sprint",
      why: "no project",
      payload: { sprintId: 12 },
      message: "The project is required",
    },
    {
      method: "open-jql",
      why: "no threshold",
      payload: { question: "Any tea?", jql: "labels = tea", days: 3 },
      message: "At least must be a number",
    },
    {
      method: "open-jql",
      why: "no number of days",
      payload: { question: "Any tea?", jql: "labels = tea", atLeast: 1 },
      message: "The days must be a number",
    },
    { method: "releases", why: "no project", payload: {}, message: "The project is required" },
    { method: "sprints", why: "no project", payload: {}, message: "The project is required" },
    { method: "people", why: "no work item", payload: {}, message: "The work item is required" },
    {
      method: "post-bounty",
      why: "no bounty amount",
      payload: { issueKey: "BRL-1" },
      message: "The bounty must be a number",
    },
    {
      method: "withdraw-bounty",
      why: "no bounty id",
      payload: {},
      message: "The bounty is required",
    },
    { method: "take-bounty", why: "no bounty id", payload: {}, message: "The bounty is required" },
    {
      method: "pass-potato",
      why: "a blank colleague",
      payload: { issueKey: "BRL-1", toAccountId: "  ", chips: 5 },
      message: "The colleague is required",
    },
    {
      method: "pass-potato",
      why: "a fee in words",
      payload: { issueKey: "BRL-1", toAccountId: "demo:tom", chips: "x" },
      message: "The fee must be a number",
    },
    {
      method: "accept-potato",
      why: "no potato id",
      payload: {},
      message: "The potato is required",
    },
    {
      method: "bounce-potato",
      why: "no potato id",
      payload: {},
      message: "The potato is required",
    },
    { method: "draft", why: "no project", payload: {}, message: "The project is required" },
    {
      method: "join-draft",
      why: "no bid",
      payload: { projectKey: "BRL" },
      message: "The bid must be a number",
    },
    {
      method: "draft-pick",
      why: "no ticket",
      payload: { projectKey: "BRL" },
      message: "The ticket is required",
    },
    {
      method: "name-release",
      why: "a name of spaces",
      payload: { versionId: "10100", name: " " },
      message: "The name is required",
    },
  ])('$method refuses $why with "$message"', async ({ method, payload, message }) => {
    const ctx = await setup();
    expect(() => call(ctx, method, payload)).toThrow(message);
  });

  it("reads a numeric string as a number, so a stake typed in a form still prices", async () => {
    const ctx = await setup();
    const floor = await call(ctx, "floor");
    const q = await call(ctx, "quote", {
      marketId: floor.markets[0]!.id,
      side: "back",
      chips: "25",
    });
    expect(q.pence).toBe(2500);
  });
});

describe("valid calls reaching the service", () => {
  it("floor opens the viewer's wallet with the opening float", async () => {
    const ctx = await setup();
    const floor = await call(ctx, "floor");
    expect(floor.me.pence).toBe(FLOAT.opening);
    expect(floor.markets.length).toBeGreaterThan(0);
  });

  it("market reads the work item named in the URL when the payload names none", async () => {
    const ctx = await setup();
    const k = ctx.key("double-charge");
    const view = await call(ctx, "market", {}, k);
    expect(view.issue?.key).toBe(k);
    expect(view.market?.issueKey).toBe(k);
  });

  it("bet places the stake, debits the wallet and returns the slip", async () => {
    const ctx = await setup();
    const floor = await call(ctx, "floor");
    const r = await call(ctx, "bet", { marketId: floor.markets[0]!.id, side: "back", chips: 10 });
    expect(r.slip.chips).toBe(10);
    expect(r.me.pence).toBe(FLOAT.opening - 10 * PENCE);
  });

  it("cash-out pays exactly the cash value the position showed just before it", async () => {
    // A bet on a demo book can draw a counter-bet from the demo team, so the price the screen shows
    // after the bet is the one the cash-out must honour, not the price the bet itself saw.
    const ctx = await setup();
    const k = ctx.key("flaky");
    const marketId = (await call(ctx, "market", {}, k)).market.id;
    await call(ctx, "bet", { marketId, side: "back", chips: 40 });
    const shown = (await call(ctx, "market", {}, k)).market.position.cashValue;
    const out = await call(ctx, "cash-out", { marketId });
    expect(out.chips).toBeGreaterThan(0);
    expect(out.chips * PENCE).toBe(shown);
  });

  it("open-due takes its work item from the URL and is refused by the service when it has no due date", async () => {
    const ctx = await setup();
    await expect(call(ctx, "open-due", {}, ctx.key("gift"))).rejects.toThrow("no due date");
  });

  it("releases lists only the project's unreleased versions", async () => {
    const ctx = await setup();
    const versions = await call(ctx, "releases", { projectKey: "BRL" });
    expect(versions.map((v: { id: string }) => v.id)).toContain("10100");
    expect(versions.every((v: { released: boolean }) => !v.released)).toBe(true);
  });

  it("sprints lists the project's sprints, newest first", async () => {
    const ctx = await setup();
    const sprints = await call(ctx, "sprints", { projectKey: "BRL" });
    expect(sprints.map((s: { id: number }) => s.id)).toEqual([13, 12]);
  });

  it("people finds the people who can take a work item, by name", async () => {
    const ctx = await setup();
    const found = await call(ctx, "people", { issueKey: ctx.key("double-charge"), query: "priya" });
    expect(found).toEqual([
      expect.objectContaining({ accountId: "demo:priya", displayName: "Priya" }),
    ]);
  });

  it("save-settings cleans the project keys, and settings reads them back", async () => {
    const ctx = await setup();
    const saved = await call(ctx, "save-settings", {
      autoProjects: ["brl", " ops "],
      flash: false,
    });
    expect(saved.autoProjects).toEqual(["BRL", "OPS"]);
    expect(await call(ctx, "settings")).toMatchObject({
      autoProjects: ["BRL", "OPS"],
      flash: false,
    });
  });

  it("audit reports that the books balance to the penny", async () => {
    const ctx = await setup();
    await call(ctx, "floor");
    expect((await call(ctx, "audit")).balanced).toBe(true);
  });

  it("sweep runs the settlement pass and reports what it did", async () => {
    const ctx = await setup();
    const report = await call(ctx, "sweep");
    expect(report).toMatchObject({
      settled: expect.any(Number),
      zombies: expect.any(Number),
      expired: expect.any(Number),
    });
  });

  it("open-release opens a book on the release's ship date, with the release's name in the question", async () => {
    const ctx = await setup();
    const card = await call(ctx, "open-release", { versionId: "10100" });
    expect(card.question).toContain("Brolly 2.8");
    expect(card.kind).toBe("release");
  });

  it("open-count opens a count book with the standard ranges", async () => {
    const ctx = await setup();
    const card = await call(ctx, "open-count", {
      question: "How many bugs get raised this week?",
      jql: "project = BRL AND issuetype = Bug",
      days: 7,
    });
    expect(card.outcomes.map((o: { label: string }) => o.label)).toEqual(["0", "1–2", "3–5", "6+"]);
  });

  it("open-sprint opens a book on an active sprint", async () => {
    const ctx = await setup();
    const card = await call(ctx, "open-sprint", { sprintId: 12, projectKey: "BRL" });
    expect(card.question).toContain("Sprint 12");
    expect(card.kind).toBe("sprint");
  });

  it("open-jql opens a custom question, which Clive declines to price", async () => {
    const ctx = await setup();
    const card = await call(ctx, "open-jql", {
      question: "Will anyone label a ticket 'tea'?",
      jql: "labels = tea",
      atLeast: 1,
      days: 5,
    });
    expect(card.houseNote).toContain("not his sort of thing");
  });

  it("open-draft opens the sprint draft with the demo team as entrants", async () => {
    const ctx = await setup();
    await call(ctx, "floor");
    const draft = await call(ctx, "open-draft", { projectKey: "BRL" });
    expect(draft.pool).toHaveLength(6);
    expect(draft.entrants.map((e: { name: string }) => e.name)).toEqual([
      "You",
      "Priya",
      "Tom",
      "Dev",
    ]);
  });

  it("post-bounty takes the bounty's chips from the wallet", async () => {
    const ctx = await setup();
    await call(ctx, "floor");
    const bounty = await call(ctx, "post-bounty", { issueKey: ctx.key("flaky"), chips: 20 });
    expect(bounty.issueKey).toBe(ctx.key("flaky"));
    expect((await call(ctx, "floor")).me.pence).toBe(FLOAT.opening - 20 * PENCE);
  });
});

describe("numbers the screens send", () => {
  it.each([
    ["a word for the price seen", { seen: "cheap" }, "The price you saw must be a number"],
    ["true for the stake", { chips: true }, "The stake must be a number"],
    ["spaces for the stake", { chips: "   " }, "The stake must be a number"],
  ])("refuses %s, so the slippage guard cannot be skipped", async (_case, over, message) => {
    const ctx = await setup();
    const m = (await ctx.pit.floor(ctx.viewer)).markets.find(
      (x) => x.issueKey === ctx.key("flaky"),
    )!;
    expect(() =>
      dispatch(ctx.pit, ctx.jira, ctx.viewer, "bet", {
        marketId: m.id,
        side: "back",
        chips: 10,
        ...over,
      }),
    ).toThrow(message);
  });

  it("refuses a non-numeric price on an accumulator too", async () => {
    const ctx = await setup();
    const legs = (await ctx.pit.floor(ctx.viewer)).markets
      .slice(1, 3)
      .map((m) => ({ marketId: m.id, outcome: 0 }));
    expect(() =>
      dispatch(ctx.pit, ctx.jira, ctx.viewer, "acca", { legs, chips: 10, seen: "whatever" }),
    ).toThrow("The price you saw must be a number");
  });

  it("routes an accumulator quote, a placement and a break to the service", async () => {
    const ctx = await setup();
    const legs = [ctx.key("flaky"), ctx.key("colour picker")].map((k) => ({ marketId: "", k }));
    const floor = await ctx.pit.floor(ctx.viewer);
    const real = legs.map((l) => ({
      marketId: floor.markets.find((m) => m.issueKey === l.k)!.id,
      outcome: 0,
    }));
    const q = await call(ctx, "quote-acca", { legs: real, chips: 10 });
    expect(q.name).toBe("Double");
    const placed = await call(ctx, "acca", { legs: real, chips: 10, seen: q.decimal });
    expect(placed.me.pence).toBe(FLOAT.opening - 10 * PENCE);
    const rest = await call(ctx, "cool-off", { hours: 1 });
    expect(rest.until).toBe(new Date(Date.parse(NOW) + 3_600_000).toISOString());
    expect(() =>
      dispatch(ctx.pit, ctx.jira, ctx.viewer, "acca", { legs: "BRL-1", chips: 10 }),
    ).toThrow("The selections are a list");
  });
});
