/** The demo loader's first questions to a Jira site, and the lock on the back office door. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryStore } from "../src/app/memory";
import { market } from "./fixtures";

const api = await vi.hoisted(async () => {
  const { ApiFake } = await import("./forge-fakes");
  const real = await vi.importActual<typeof import("@forge/api")>("@forge/api");
  return new ApiFake(real.route);
});
const kv = vi.hoisted(() => new Map<string, unknown>());
vi.mock("@forge/api", () => api.module());
vi.mock("@forge/kvs", () => ({
  kvs: {
    get: async (k: string) => kv.get(k),
    set: async (k: string, v: unknown) => void kv.set(k, v),
  },
}));

const { clearShop, demoStart, demoStatus, demoStep } = await import("../src/forge/demoLoader");
const you = { accountId: "acc-1" };
const TYPES = ["Epic", "Task", "Story", "Bug"].map((name, i) => ({
  id: String(i),
  name,
  subtask: false,
}));
const sprintsOf = (id: number) => `/rest/agile/1.0/board/${id}/sprint?state=active,future`;
let store: MemoryStore;
/** Open work in the project's sprints that the demo did not put there. */
let theirs: { key: string }[];

beforeEach(async () => {
  api.reset();
  kv.clear();
  store = new MemoryStore();
  api.on("GET", "/rest/api/3/project/TRY", { body: { id: "1", key: "TRY", issueTypes: TYPES } });
  api.on("GET", "/rest/api/3/myself", { body: { timeZone: "Europe/Paris" } });
  theirs = [];
  api.on("POST", "/rest/api/3/search/jql", () => ({ body: { issues: theirs } }));
  await demoStart("try");
});

const boards = (...values: { id: number; type: string }[]) =>
  api.on("GET", "/rest/agile/1.0/board?projectKeyOrId=TRY", { body: { values } });

describe("checking the project", () => {
  it("takes a team-managed Scrum project, whose board calls itself simple", async () => {
    boards({ id: 70, type: "simple" });
    api.on("GET", sprintsOf(70), { body: { values: [] } });
    const s = await demoStep(store, you);
    expect(s).toMatchObject({ step: 1, boardId: 70, timeZone: "Europe/Paris" });
    expect(s.types).toEqual({ Story: "Story", Bug: "Bug", Task: "Task" });
  });

  it("takes a company-managed Scrum project, past its kanban board", async () => {
    boards({ id: 5, type: "kanban" }, { id: 71, type: "scrum" });
    api.on("GET", sprintsOf(71), { body: { values: [] } });
    expect(await demoStep(store, you)).toMatchObject({ step: 1, boardId: 71 });
  });

  it("keeps its hands off a project whose sprints have real work in them", async () => {
    boards({ id: 70, type: "simple" });
    api.on("GET", sprintsOf(70), { body: { values: [{ id: 3, name: "Sprint 41" }] } });
    theirs = [{ key: "TRY-7" }];
    await expect(demoStep(store, you)).rejects.toThrow("real work in its sprints (TRY-7");
    expect((await demoStatus(store)).state).toMatchObject({ step: 0 });
    expect(api.calls.filter((c) => c.method === "PUT")).toEqual([]);
  });

  it("says what to do about a project with no sprints, and stays on the step", async () => {
    boards({ id: 72, type: "simple" });
    api.on("GET", sprintsOf(72), { status: 400, body: {} });
    await expect(demoStep(store, you)).rejects.toThrow("turn on Sprints");
    expect((await demoStatus(store)).state).toMatchObject({ step: 0 });
  });
});

describe("the book on every work item", () => {
  const PIN = "/rest/api/3/forge/panel/action/bulk/async";
  const empty = () => {
    boards({ id: 70, type: "simple" });
    api.on("GET", sprintsOf(70), { body: { values: [] } });
  };

  it("pins the panel to the demo project, as the admin loading it", async () => {
    empty();
    api.on("POST", PIN, { status: 202, body: { taskId: "1" } });
    await demoStep(store, you);
    const pins = api.calls.filter((c) => c.path === PIN);
    expect(pins).toHaveLength(1);
    expect(pins[0]).toMatchObject({
      identity: "user",
      body: {
        moduleId: "ari:cloud:ecosystem::extension/app-1/env-1/static/pit-panel",
        projectList: [{ projectIdOrKey: "TRY", action: "PIN" }],
      },
    });
  });

  it("carries on when Jira will not pin it", async () => {
    empty();
    api.on("POST", PIN, { status: 403, body: {} });
    expect(await demoStep(store, you)).toMatchObject({ step: 1 });
  });

  it("is left alone on a project the demo refuses", async () => {
    empty();
    theirs = [{ key: "TRY-7" }];
    await expect(demoStep(store, you)).rejects.toThrow("real work");
    expect(api.calls.filter((c) => c.path === PIN)).toEqual([]);
  });
});

describe("your own books", () => {
  it("are counted before the demo sweeps them away", async () => {
    await store.commit({
      markets: [
        { value: market({ id: "mine" }), expected: 0 },
        { value: market({ id: "demo", demo: true }), expected: 0 },
        { value: market({ id: "over", status: "settled" }), expected: 0 },
      ],
    });
    expect((await demoStatus(store)).own).toBe(1);
  });

  it("take their odds with them when the demo moves in", async () => {
    boards({ id: 70, type: "simple" });
    api.on("GET", sprintsOf(70), { body: { values: [] } });
    api.on("GET", "/rest/api/3/field", {
      body: [{ id: "customfield_7", schema: { custom: "x/static/pit-odds" } }],
    });
    api.on("PUT", "/rest/api/3/app/field/customfield_7/value", { status: 204 });
    const on = (id: string, issueKey: string, demo: boolean) => ({
      value: market({ id, demo, subject: { issueId: id, issueKey }, oddsWritten: 33 }),
      expected: 0,
    });
    await store.commit({
      markets: [on("41", "OWN-1", false), on("42", "OLD-1", true), on("43", "TRY-1", true)],
    });
    await demoStep(store, you);
    expect(await demoStep(store, you)).toMatchObject({ step: 2 });
    expect(await store.markets()).toEqual([]);
    const cleared = api.calls.filter((c) => c.method === "PUT").map((c) => c.body);
    expect(cleared).toEqual([
      { updates: [{ issueIds: [41], value: null }] },
      { updates: [{ issueIds: [42], value: null }] },
    ]);
  });

  it("go when the shop shuts, and take their odds off the work items", async () => {
    api.on("GET", "/rest/api/3/field", {
      body: [{ id: "customfield_7", schema: { custom: "x/static/pit-odds" } }],
    });
    api.on("PUT", "/rest/api/3/app/field/customfield_7/value", { status: 204 });
    const on = (id: string, oddsWritten?: number) => ({
      value: market({ id, subject: { issueId: "42", issueKey: "TRY-1" }, oddsWritten }),
      expected: 0,
    });
    await store.commit({ markets: [on("chalked", 33), on("bare")] });
    expect(await clearShop(store)).toEqual({ finished: true });
    expect(await store.markets()).toEqual([]);
    const puts = api.calls.filter((c) => c.method === "PUT");
    expect(puts.map((c) => c.body)).toEqual([{ updates: [{ issueIds: [42], value: null }] }]);
  });
});
