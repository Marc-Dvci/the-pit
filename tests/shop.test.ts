/** An ordinary project on somebody else's Jira: no demo company, a real team, dates where they remembered. */
import { beforeEach, describe, expect, it } from "vitest";
import { FakeJira, emptyWorld, type FakeWorld } from "../src/app/fakeJira";
import { MemoryStore } from "../src/app/memory";
import { Pit, SHOP, shopLine } from "../src/app/pit";
import type { IssueFacts } from "../src/app/ports";
import { ZOMBIE } from "../src/core/zombie";
import { addDays, dayIn } from "../src/core/time";
import { counter } from "./fixtures";

const ana = { accountId: "acc-ana" };
const ben = { accountId: "acc-ben" };
let clock: string;
let world: FakeWorld;
let store: MemoryStore;
let pit: Pit;

const day = (n: number) => dayIn(addDays(clock, n), "Europe/Paris");

function ticket(n: number, over: Partial<IssueFacts> = {}): IssueFacts {
  return {
    id: String(500 + n),
    key: `OPS-${n}`,
    summary: `Ticket ${n}`,
    projectKey: "OPS",
    issueType: "Task",
    statusName: "To Do",
    statusCategory: "new",
    created: addDays(clock, -10),
    updated: addDays(clock, -1),
    resolutionDate: null,
    dueDate: null,
    assigneeId: null,
    assigneeName: null,
    priority: null,
    labels: [],
    fixVersions: [],
    ...over,
  };
}

beforeEach(() => {
  clock = "2026-12-14T09:00:00.000Z";
  world = emptyWorld();
  world.timeZone = "Europe/Paris";
  world.people.push(
    { accountId: "acc-ana", displayName: "Ana" },
    { accountId: "acc-ben", displayName: "Ben" },
  );
  world.issues.push(
    ticket(1, { dueDate: day(2), assigneeId: "acc-ben", assigneeName: "Ben" }),
    ticket(2, { dueDate: day(5), fixVersions: [{ id: "77", name: "4.1" }] }),
    ticket(3),
    ticket(4),
    ticket(5, { dueDate: day(-3) }),
    ticket(6, { dueDate: day(1), statusCategory: "done", resolutionDate: clock }),
  );
  world.versions.push(
    { id: "77", name: "4.1", projectKey: "OPS", released: false, releaseDate: day(6) },
    { id: "78", name: "4.0", projectKey: "OPS", released: true, releaseDate: day(-9) },
  );
  world.sprints.push({
    id: 31,
    name: "Sprint 31",
    state: "active",
    startDate: addDays(clock, -4),
    endDate: addDays(clock, 8),
    completeDate: null,
    boardId: 3,
    projectKey: "OPS",
    issueKeys: ["OPS-1", "OPS-3"],
  });
  store = new MemoryStore();
  pit = new Pit({
    store,
    jira: new FakeJira(world, () => clock),
    bus: { publish: async () => undefined },
    clock: { now: () => clock },
    ids: counter("id"),
  });
});

const open = async () => (await store.markets()).filter((m) => m.status === "open");
const bookOn = async (key: string) => (await open()).find((m) => m.subject.issueKey === key);

describe("opening the shop on a real project", () => {
  it("opens the dated work, the dated release, the sprint, and the sprint's undated work", async () => {
    const r = await pit.openShop(ana, { projectKey: "ops" });
    expect((await open()).map((m) => m.question).sort()).toEqual([
      "How much of Sprint 31 gets done?",
      "Will 4.1 ship by Sun 20 Dec?",
      "Will OPS-1 be done by Wed 16 Dec?",
      "Will OPS-2 be done by Sat 19 Dec?",
      "Will OPS-3 be done by Tue 22 Dec, the end of Sprint 31?",
    ]);
    expect(r).toMatchObject({ finished: true, opened: 5, work: 3, releases: 1, sprints: 1 });
    expect(r.line).toBe(
      "Open for business on OPS: 3 work items, 1 release, 1 sprint. 2 open tickets have no due date. The Pit admires the honesty.",
    );
  });

  it("keeps the project on the books, so new dated work joins by itself", async () => {
    await pit.openShop(ana, { projectKey: "OPS" });
    expect(await store.settings()).toMatchObject({
      autoProjects: ["OPS"],
      zombieProjects: ["OPS"],
    });
    world.issues.push(ticket(7, { dueDate: day(3) }));
    await pit.onIssueCreated("OPS-7");
    expect(await bookOn("OPS-7")).toBeTruthy();
    world.sprints[0]!.issueKeys.push("OPS-4");
    expect((await pit.sweep()).opened).toBe(1);
    expect((await bookOn("OPS-4"))!.question).toContain("the end of Sprint 31");
  });

  it("opens nothing twice", async () => {
    await pit.openShop(ana, { projectKey: "OPS" });
    expect(await pit.openShop(ben, { projectKey: "OPS" })).toMatchObject({ opened: 0, work: 3 });
    expect(await open()).toHaveLength(5);
  });

  it("stops when its time is up and carries on when called again", async () => {
    for (let n = 10; n < 30; n++) world.issues.push(ticket(n, { dueDate: day(4) }));
    const first = await pit.openShop(ana, { projectKey: "OPS", budgetMs: 0 });
    expect(first.finished).toBe(false);
    const second = await pit.openShop(ana, { projectKey: "OPS" });
    expect(second).toMatchObject({ finished: true, work: 23 });
  });

  it("takes the nearest deadlines when a project has more than it can price", async () => {
    for (let n = 100; n < 100 + SHOP.work + 5; n++)
      world.issues.push(ticket(n, { dueDate: day(9) }));
    await pit.openShop(ana, { projectKey: "OPS" });
    const work = (await open()).filter((m) => m.kind === "due");
    expect(work).toHaveLength(SHOP.work);
    expect(work.some((m) => m.subject.issueKey === "OPS-1")).toBe(true);
  });

  it("says so when nothing has a date, and refuses a key that is not one", async () => {
    world.issues.push(ticket(1, { projectKey: "IDEAS", key: "IDEAS-1" }));
    const r = await pit.openShop(ana, { projectKey: "IDEAS" });
    expect(r.line).toContain("there is nothing to be late for");
    await expect(pit.openShop(ana, { projectKey: "not a key" })).rejects.toThrow("for example OPS");
  });

  it("counts one of each in the singular", () => {
    const r = { projectKey: "OPS", opened: 1, work: 1, releases: 0, sprints: 0, undated: 1 };
    expect(shopLine({ ...r, finished: true, line: "" })).toBe(
      "Open for business on OPS: 1 work item. 1 open ticket has no due date. The Pit admires the honesty.",
    );
  });
});

describe("a real team on it", () => {
  beforeEach(() => pit.openShop(ana, { projectKey: "OPS" }));

  it("files the assignee's lay for a colleague to read, and prints it as who to ask", async () => {
    const m = (await bookOn("OPS-1"))!;
    const r = await pit.bet(ben, { marketId: m.id, side: "lay", chips: 60 });
    expect(r.slip.filed).toContain("Ben, the assignee, laid 60 chips against it");
    expect(r.answer).toBeNull();
    expect(world.comments).toEqual([
      expect.objectContaining({ key: "OPS-1", text: expect.stringContaining("INSIDER FILING") }),
    ]);
    const page = await pit.paper(ana);
    expect(page.lead!.issueKey).toBe("OPS-1");
    expect(page.chase.find((c) => c.issueKey === "OPS-1")!.ask).toBe(
      "Ask Ben, who laid 60 and has worked on it.",
    );
  });

  it("lets one person flag it and everyone see that", async () => {
    await pit.raiseFlag(ana, { issueKey: "OPS-1" });
    expect(world.flagged["OPS-1"]).toBeTruthy();
    const page = await pit.paper(ben);
    expect(page.chase.some((c) => c.issueKey === "OPS-1")).toBe(false);
  });

  it("pays the winner when Jira says Done, and tells the ticket once", async () => {
    const m = (await bookOn("OPS-1"))!;
    await pit.bet(ana, { marketId: m.id, side: "back", chips: 20 });
    const before = (await pit.wallet(ana)).pence;
    Object.assign(world.issues[0]!, { statusCategory: "done", resolutionDate: clock });
    await pit.onIssueChanged("OPS-1");
    await pit.onIssueChanged("OPS-1");
    expect((await pit.wallet(ana)).pence).toBeGreaterThan(before + 2000);
    expect(world.comments.filter((c) => c.text.startsWith("THE PIT. Settled"))).toHaveLength(1);
    expect((await pit.audit()).balanced).toBe(true);
  });

  it("settles and voids books nobody traded without a word on the ticket", async () => {
    Object.assign(world.issues[0]!, { statusCategory: "done", resolutionDate: clock });
    await pit.onIssueChanged("OPS-1");
    world.issues[1]!.dueDate = day(12);
    await pit.onIssueChanged("OPS-2");
    expect((await store.markets()).filter((m) => m.status !== "open")).toHaveLength(2);
    expect(world.comments).toEqual([]);
  });

  it("voids the sprint's date when somebody gives the ticket one of its own", async () => {
    const m = (await bookOn("OPS-3"))!;
    world.issues[2]!.dueDate = day(3);
    await pit.onIssueChanged("OPS-3");
    expect((await store.market(m.id))!.status).toBe("void");
    expect((await bookOn("OPS-3"))!.question).toBe("Will OPS-3 be done by Thu 17 Dec?");
  });

  it("keeps one clock, whoever opens the floor and wherever they are", async () => {
    await pit.floor(ana);
    world.timeZone = "America/New_York";
    await pit.floor(ben);
    expect((await store.settings()).timeZone).toBe("Europe/Paris");
  });

  it("chases the lowest prices first, however many tickets are in doubt", async () => {
    for (let n = 40; n < 60; n++) world.issues.push(ticket(n, { dueDate: day(10) }));
    await pit.openShop(ana, { projectKey: "OPS" });
    const m = (await bookOn("OPS-55"))!;
    await pit.bet(ana, { marketId: m.id, side: "lay", chips: 40 });
    const { chase } = await pit.paper(ben);
    expect(chase).toHaveLength(5);
    expect(chase[0]!.issueKey).toBe("OPS-55");
  });
});

describe("the backlog", () => {
  it("gets five zombie watches a project, however dead it is", async () => {
    for (let n = 200; n < 230; n++)
      world.issues.push(
        ticket(n, { created: addDays(clock, -400), updated: addDays(clock, -300) }),
      );
    await pit.openShop(ana, { projectKey: "OPS" });
    await pit.sweep();
    await pit.sweep();
    expect((await open()).filter((m) => m.kind === "ever")).toHaveLength(ZOMBIE.watches);
  });

  it("fills the draft when the next sprint is empty", async () => {
    world.sprints.push({
      ...world.sprints[0]!,
      id: 32,
      name: "Sprint 32",
      state: "future",
      issueKeys: [],
    });
    const d = await pit.openDraft(ana, { projectKey: "OPS" });
    expect(d.title).toBe("OPS backlog");
    expect(d.pool.length).toBeGreaterThanOrEqual(2);
  });

  it("explains itself when there is nothing to draft", async () => {
    for (const i of world.issues) i.assigneeId = "acc-ben";
    await expect(pit.openDraft(ana, { projectKey: "OPS" })).rejects.toThrow(
      "at least two unassigned tickets, and OPS has none",
    );
  });
});
