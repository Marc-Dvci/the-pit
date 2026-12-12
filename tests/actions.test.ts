/** The Rovo and MCP entry points, called the way Forge calls them, over the loaded demo company. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FakeWorld } from "../src/app/fakeJira";
import { loadedReplay, YOU } from "../src/app/replayWorld";
import { counter } from "./fixtures";

const site = vi.hoisted(() => ({ store: null as unknown, jira: null as unknown }));
vi.mock("../src/forge/store", () => ({
  ForgeStore: class {
    constructor() {
      return new Proxy(this, {
        get: (_t, name) => {
          const target = site.store as Record<PropertyKey, unknown>;
          const value = target[name];
          return typeof value === "function" ? value.bind(target) : value;
        },
      });
    }
  },
}));
vi.mock("../src/forge/jira", () => ({
  ForgeJira: class {
    constructor() {
      return site.jira as object;
    }
  },
}));
vi.mock("../src/forge/demoLoader", () => ({}));
vi.mock("@forge/realtime", () => ({ publishGlobal: async () => undefined }));
vi.mock("@forge/resolver", () => ({
  default: class {
    define() {}
    getDefinitions() {
      return {};
    }
  },
}));

const actions = await import("../src/index");
const context = { principal: { accountId: YOU.accountId } };
let world: FakeWorld;

beforeEach(async () => {
  const r = loadedReplay(new Date().toISOString(), counter("id"));
  world = r.world;
  await r.store.load(r.seed.change);
  site.store = r.store;
  site.jira = r.jira(() => new Date().toISOString());
});

const run = (fn: (p: never, c: never) => Promise<unknown>, payload: object = {}) =>
  fn(payload as never, context as never) as Promise<any>;

describe("Get the odds", () => {
  it("answers on the work item the agent was opened from", async () => {
    const r = await run(actions.quoteAction, { context: { jira: { issueKey: "BRL-1" } } });
    expect(r.odds[0]).toEqual({ outcome: "Yes", percent: 19, fractional: "9/2", clive: 73 });
    expect(r.earlyWarning.days).toBe(6.1);
    expect(r.filings[0].text).toContain("Priya, then the assignee, laid 70 chips");
  });

  it("lists the open books, widest inside view first, when no work item is named", async () => {
    const r = await run(actions.quoteAction, { limit: 3 });
    expect(r).toHaveLength(3);
    expect(r[0]).toMatchObject({ workItem: "BRL-1", points: -54 });
  });
});

describe("Read the Late Edition", () => {
  it("names what Jira has no flag on and who to ask, with the release odds", async () => {
    const r = await run(actions.paperAction);
    expect(r.headline).toBe("‘In Progress’, claims ticket");
    expect(r.notFlaggedInJira.map((x: any) => [x.workItem, x.whoToAsk])).toEqual([
      ["BRL-4", "Ask Dev, who laid 35 and has worked on it."],
      ["BRL-5", "Ask Priya, who laid 35."],
    ]);
    expect(r.release).toMatchObject({ name: "Brolly 2.8", percent: 28 });
  });
});

describe("Flag it in Jira", () => {
  it("raises the flag as the person's agent, and says what it posted", async () => {
    const r = await run(actions.flagAction, { issueKey: "brl-4" });
    expect(world.flagged["BRL-4"]).toBeTruthy();
    expect(r.text).toContain("FLAG RAISED by You's agent, from The Pit");
  });

  it("relays a refusal as a sentence the agent can repeat", async () => {
    expect(await run(actions.flagAction, { issueKey: "BRL-1" })).toEqual({
      error: "BRL-1 already has a flag on it. For once, Jira got there first.",
    });
    expect(await run(actions.flagAction)).toEqual({ error: "Name the work item to flag." });
  });
});

describe("Place a bet", () => {
  it("bets from the agent's own wallet and files it for the assignee", async () => {
    const r = await run(actions.betAction, { issueKey: "BRL-1", side: "lay", chips: 10 });
    expect(r.trader).toBe("You's agent");
    expect(r.slip.filed).toContain("acting for the assignee");
    expect(world.comments.at(-1)!.key).toBe("BRL-1");
  });

  it("refuses a side it does not know", async () => {
    expect(await run(actions.betAction, { issueKey: "BRL-1", side: "sideways" })).toEqual({
      error: "Side is back or lay.",
    });
  });
});

describe("Read the form guide", () => {
  it("returns as many rows as asked for, best forecaster first", async () => {
    const r = await run(actions.formAction, { limit: 2 });
    expect(r.table.map((x: any) => x.name)).toEqual(["Priya", "Tom"]);
    expect(r.namingRights).toBe("demo:priya");
    expect(r.you).toBe("You are not on this table yet. Chips are free, and talk is not evidence.");
  });

  it("tells an agent with chips down where it stands", async () => {
    await run(actions.betAction, { issueKey: "BRL-4", side: "lay", chips: 10 });
    const r = await run(actions.formAction);
    expect(r.you).toMatch(/^You are \d+ of \d+ on this table\./);
  });
});

describe("the odds on Clive", () => {
  it("are declined, on the grounds of inside information", async () => {
    const r = await run(actions.quoteAction, { issueKey: "clive-1" });
    expect(r.clive).toContain("inside information");
  });

  it("give way to a real work item of that name", async () => {
    world.issues.push({ ...world.issues[0]!, id: "99", key: "CLIVE-1", dueDate: null });
    const r = await run(actions.quoteAction, { issueKey: "CLIVE-1" });
    expect(r.message).toBe("There is no book on CLIVE-1 yet.");
  });
});

describe("a caller nobody can name", () => {
  it("is asked to sign in", async () => {
    const r = await actions.paperAction({} as never, {} as never);
    expect(r).toEqual({
      error: "The Pit needs to know who you are. Sign in to Jira and try again.",
    });
  });
});
