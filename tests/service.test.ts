import { beforeEach, describe, expect, it } from "vitest";
import { Pit, FLOAT } from "../src/app/pit";
import { loadedReplay, YOU } from "../src/app/replayWorld";
import type { FakeWorld } from "../src/app/fakeJira";
import type { MemoryStore } from "../src/app/memory";
import type { Market } from "../src/core/model";
import { prices } from "../src/core/lmsr";
import { PENCE } from "../src/core/ledger";
import { addDays } from "../src/core/time";

let clock = "2026-12-14T09:00:00.000Z";
let world: FakeWorld;
let store: MemoryStore;
let pit: Pit;
let published: string[];
const me = { accountId: YOU.accountId };
const agent = { accountId: YOU.accountId, agent: true };

const key = (ref: string) => world.issues.find((i) => i.summary.toLowerCase().includes(ref))!.key;
const issue = (k: string) => world.issues.find((i) => i.key === k)!;
const marketOn = async (k: string) =>
  (await store.markets()).find((m) => m.subject.issueKey === k && m.status === "open") as Market;

beforeEach(async () => {
  clock = "2026-12-14T09:00:00.000Z";
  let n = 0;
  const ids = () => `id-${String(++n).padStart(5, "0")}`;
  const r = loadedReplay(clock, ids);
  world = r.world;
  store = r.store;
  await store.load(r.seed.change);
  published = [];
  pit = new Pit({
    store,
    jira: r.jira(() => clock),
    bus: { publish: async (channel) => void published.push(channel) },
    clock: { now: () => clock },
    ids,
  });
});

describe("the floor", () => {
  it("opens a wallet with the float and lists the open books, biggest inside view first", async () => {
    const floor = await pit.floor(me);
    expect(floor.me.pence).toBe(FLOAT.opening);
    expect(floor.markets.length).toBe(12);
    const gaps = floor.markets.map((m) => Math.abs(m.inside.points));
    expect(gaps).toEqual([...gaps].sort((a, b) => b - a));
    expect(floor.markets[0]!.issueKey).toBe(key("double-charge"));
    expect(floor.settled).toHaveLength(3);
    expect(floor.tape[0]!.text).toMatch(/·/);
    expect(floor.form[0]!.name).toBe("Priya");
    expect(floor.namingRights).toBe("demo:priya");
    expect(floor.bounties[0]!.issueKey).toBe(key("gerald"));
    expect(floor.potatoes[0]!.toId).toBe("you");
  });

  it("has the commentator call Clive's nap against the work item's Jira status", async () => {
    const floor = await pit.floor(me);
    const k = key("double-charge");
    expect(floor.commentary).toMatch(new RegExp(`^${k} is drifting like a shopping trolley`));
    expect(floor.commentary).toContain(`The ticket still says ${issue(k).statusName}.`);
  });

  it("stops calling the race once the work item is done", async () => {
    const k = key("double-charge");
    issue(k).statusCategory = "done";
    issue(k).statusName = "Done";
    expect((await pit.floor(me)).commentary).not.toContain("still says");
  });

  it("tops a wallet up once a week, never past the ceiling", async () => {
    await pit.floor(me);
    clock = addDays(clock, 7);
    expect((await pit.wallet(me)).pence).toBe(FLOAT.opening + FLOAT.weekly);
    clock = addDays(clock, 7);
    clock = addDays(clock, 7);
    await pit.wallet(me);
    clock = addDays(clock, 7);
    expect((await pit.wallet(me)).pence).toBe(FLOAT.ceiling);
  });
});

describe("a book on a work item", () => {
  it("shows the crash: the room fell below evens six days before Jira flagged it", async () => {
    const view = await pit.market(me, { issueKey: key("double-charge") });
    expect(view.market!.outcomes[0]!.percent).toBe(19);
    expect(view.market!.call).toContain("drifting like a shopping trolley");
    expect(view.market!.call).toContain("to 9/2. The ticket still says In Progress.");
    expect(view.market!.inside.points).toBeLessThan(-40);
    expect(view.market!.earlyWarning!.days).toBeGreaterThanOrEqual(5.9);
    expect(view.market!.filings[0]!.text).toContain("Priya, then the assignee, laid 70 chips");
    expect(view.market!.insider).toBe(true);
    expect(view.market!.role).toBe("the assignee");
  });

  it("offers to open a book on a work item with a due date and no book", async () => {
    const it = issue(key("double-charge"));
    world.issues.push({
      ...it,
      id: "99999",
      key: "BRL-99",
      summary: "Something new",
      dueDate: "2026-12-20",
    });
    const view = await pit.market(me, { issueKey: "BRL-99" });
    expect(view.market).toBeNull();
    expect(view.canOpen).toBe(true);
    const card = await pit.openDue(me, "BRL-99");
    expect(card.question).toBe("Will BRL-99 be done by Sun 20 Dec?");
    expect(await pit.openDue(me, "BRL-99")).toEqual(card);
  });

  it("refuses work items you cannot see, with no due date, done, or overdue", async () => {
    await expect(pit.market(me, { issueKey: "NOPE-1" })).rejects.toThrow("cannot see");
    await expect(pit.openDue(me, key("gift"))).rejects.toThrow("no due date");
    await expect(pit.openDue(me, key("cache the weather"))).rejects.toThrow("already done");
    const it = issue(key("double-charge"));
    world.issues.push({ ...it, id: "99998", key: "BRL-98", dueDate: "2026-12-01" });
    await expect(pit.openDue(me, "BRL-98")).rejects.toThrow("has passed");
  });
});

describe("betting", () => {
  it("files an insider trade, posts it on the work item, writes the Odds field and tells the floor", async () => {
    const k = key("double-charge");
    const m = await marketOn(k);
    const r = await pit.bet(me, {
      marketId: m.id,
      side: "back",
      chips: 50,
      seen: prices(m.book)[0],
    });
    expect(r.slip.insider).toBe(true);
    expect(r.slip.filed).toContain("INSIDER FILING. You, the assignee, backed it with 50 chips.");
    expect(world.comments.at(-1)).toEqual(expect.objectContaining({ key: k, text: r.slip.filed }));
    expect(world.odds[issue(k).id]).toBe(r.market.outcomes[0]!.percent);
    expect(published).toContain("pit-floor");
    expect(r.me.pence).toBe(FLOAT.opening - 50 * PENCE);
  });

  it("does not file an outsider's trade", async () => {
    const m = await marketOn(key("flaky"));
    const r = await pit.bet(me, { marketId: m.id, side: "lay", chips: 20 });
    expect(r.slip.insider).toBe(false);
    expect(r.slip.filed).toBeNull();
    expect(world.comments).toHaveLength(0);
  });

  it("gives an agent its own wallet, name and filings, acting for its person", async () => {
    const m = await marketOn(key("double-charge"));
    const r = await pit.bet(agent, { marketId: m.id, side: "lay", chips: 10 });
    expect(r.me.name).toBe("You's agent");
    expect(r.slip.filed).toContain("You's agent, acting for the assignee, laid");
    expect((await pit.wallet(me)).pence).toBe(FLOAT.opening);
  });

  it("cashes out for exactly the value the book showed", async () => {
    const m = await marketOn(key("flaky"));
    await pit.bet(me, { marketId: m.id, side: "back", chips: 40 });
    const shown = (await pit.market(me, { marketId: m.id })).market!.position!.cashValue;
    const out = await pit.cashOut(me, { marketId: m.id });
    expect(Math.round(out.chips * PENCE)).toBe(shown);
    expect(out.chips).toBeGreaterThan(30);
    expect(out.chips).toBeLessThanOrEqual(40);
  });

  it("quotes before betting", async () => {
    const m = await marketOn(key("flaky"));
    const q = await pit.quote(me, { marketId: m.id, side: "back", chips: 25 });
    expect(q.pence).toBe(2500);
    expect(q.after[0]).toBeGreaterThan(q.before[0]!);
  });

  it("refuses bets on unknown books and nonsense stakes", async () => {
    await expect(pit.bet(me, { marketId: "nope", side: "back", chips: 5 })).rejects.toThrow(
      "No such book",
    );
    const m = await marketOn(key("flaky"));
    await expect(pit.bet(me, { marketId: m.id, side: "back", chips: Number.NaN })).rejects.toThrow(
      "number of chips",
    );
    await expect(pit.cashOut(me, { marketId: m.id })).rejects.toThrow("nothing on this book");
  });
});

describe("settlement by Jira", () => {
  it("pays winners when the work item reaches Done before its due date, and says so on the work item", async () => {
    const k = key("double-charge");
    const m = await marketOn(k);
    await pit.bet(me, { marketId: m.id, side: "back", chips: 100 });
    const before = (await pit.wallet(me)).pence;
    Object.assign(issue(k), { statusCategory: "done", statusName: "Done", resolutionDate: clock });
    await pit.onIssueChanged(k);
    const settled = (await store.market(m.id))!;
    expect(settled.status).toBe("settled");
    expect(settled.winner).toBe(0);
    expect(settled.paid).toBe(true);
    expect((await pit.wallet(me)).pence).toBeGreaterThan(before + 200 * PENCE);
    expect(world.comments.at(-1)!.text).toMatch(/^THE PIT\. Settled: Yes\./);
    expect(world.odds[issue(k).id]).toBe(100);
    expect((await pit.audit()).balanced).toBe(true);
  });

  it("voids the book when the due date moves, refunding stakes", async () => {
    const k = key("flaky");
    const m = await marketOn(k);
    await pit.bet(me, { marketId: m.id, side: "back", chips: 30 });
    issue(k).dueDate = "2026-12-30";
    await pit.onIssueChanged(k);
    expect((await store.market(m.id))!.status).toBe("void");
    expect((await pit.wallet(me)).pence).toBe(FLOAT.opening);
    expect(world.comments.at(-1)!.text).toContain("goalposts moved");
    expect((await pit.audit()).balanced).toBe(true);
  });

  it("settles No in the sweep once the deadline passes undone", async () => {
    const k = key("rename");
    clock = addDays(clock, 2);
    const report = await pit.sweep();
    const m = (await store.markets()).find((x) => x.subject.issueKey === k)!;
    expect(m.status).toBe("settled");
    expect(m.winner).toBe(1);
    expect(report.settled).toBeGreaterThanOrEqual(1);
  });

  it("settles the release when the version ships", async () => {
    const v = world.versions[0]!;
    v.released = true;
    await pit.onVersionChanged(v.id);
    const m = (await store.markets()).find((x) => x.kind === "release")!;
    expect(m.status).toBe("settled");
    expect(m.winner).toBe(0);
  });

  it("settles the sprint at close on the share done", async () => {
    world.sprints[0]!.state = "closed";
    await pit.onSprintClosed(12);
    const m = (await store.markets()).find((x) => x.kind === "sprint")!;
    expect(m.status).toBe("settled");
    expect(m.settleNote).toMatch(/of \d+ done at close/);
  });

  it("settles the incident count at the end of its window", async () => {
    clock = addDays(clock, 8);
    await pit.sweep();
    const m = (await store.markets()).find((x) => x.kind === "count")!;
    expect(m.status).toBe("settled");
    expect(m.winner).toBe(0);
  });

  it("keeps the books balanced after a week of everything", async () => {
    const m = await marketOn(key("flaky"));
    await pit.bet(me, { marketId: m.id, side: "lay", chips: 40 });
    clock = addDays(clock, 10);
    await pit.sweep();
    const audit = await pit.audit();
    expect(audit.balanced).toBe(true);
    expect(audit.line).toContain("balance to the penny");
  });
});

describe("opening other books", () => {
  it("opens a release, a count and a custom question with Clive's line", async () => {
    world.versions.push({
      id: "10101",
      name: "Brolly 2.9",
      projectKey: "BRL",
      released: false,
      releaseDate: "2026-12-30",
    });
    world.issues[1]!.fixVersions.push({ id: "10101", name: "Brolly 2.9" });
    const release = await pit.openRelease(me, { versionId: "10101" });
    expect(release.question).toBe("Will Brolly 2.9 ship by Wed 30 Dec?");
    expect(release.houseNote).toContain("never met your team");
    const count = await pit.openCount(me, {
      question: "How many bugs get raised this week?",
      jql: "project = BRL AND issuetype = Bug",
      days: 7,
    });
    expect(count.outcomes.map((o) => o.label)).toEqual(["0", "1–2", "3–5", "6+"]);
    const custom = await pit.openJql(me, {
      question: "Will anyone label a ticket 'tea'?",
      jql: "labels = tea",
      atLeast: 1,
      days: 5,
    });
    expect(custom.houseNote).toContain("not his sort of thing");
  });

  it("refuses badly formed books", async () => {
    await expect(pit.openRelease(me, { versionId: "nope" })).rejects.toThrow("No such release");
    await expect(
      pit.openCount(me, { question: "Short?", jql: "project = BRL", days: 7 }),
    ).rejects.toThrow("between 8 and 140");
    await expect(
      pit.openCount(me, { question: "A long enough question", jql: "project = BRL", days: 90 }),
    ).rejects.toThrow("1 to 31 days");
    await expect(
      pit.openJql(me, {
        question: "A long enough question",
        jql: "project = BRL ORDER BY created",
        atLeast: 1,
        days: 3,
      }),
    ).rejects.toThrow("without ORDER BY");
    await expect(pit.openSprint(me, { sprintId: 13, projectKey: "BRL" })).rejects.toThrow(
      "active sprint",
    );
  });
});

describe("incidents and zombies", () => {
  it("opens a flash book on a new incident and locks the responder out", async () => {
    const base = issue(key("double-charge"));
    world.issues.push({
      ...base,
      id: "88888",
      key: "BRL-88",
      issueType: "Bug",
      labels: ["incident"],
      created: clock,
      statusCategory: "new",
      dueDate: null,
    });
    const m = await pit.onIssueCreated("BRL-88");
    expect(m!.question).toBe("Will BRL-88 be resolved within 60 minutes?");
    await expect(pit.bet(me, { marketId: m!.id, side: "back", chips: 10 })).rejects.toThrow(
      "working this incident",
    );
  });

  it("proposes closing a ticket the market has written off", async () => {
    const m = await marketOn(key("gift"));
    await store.commit({
      markets: [
        {
          value: {
            ...m,
            book: { b: m.book.b, q: [m.book.q[0]! - 200, m.book.q[1]!] },
            history: [{ t: m.openedAt, p: [0.02, 0.98] }],
            version: m.version + 1,
          },
          expected: m.version,
        },
      ],
    });
    const report = await pit.sweep();
    expect(report.zombies).toBe(1);
    expect(world.comments.at(-1)!.text).toContain("closing it with dignity");
    expect((await pit.sweep()).zombies).toBe(0);
  });
});

describe("rewards", () => {
  it("lets you take a bounty, then pays it when the work is done", async () => {
    const floor = await pit.floor(me);
    const b = floor.bounties[0]!;
    await pit.takeBounty(me, { id: b.id });
    expect(issue(b.issueKey).assigneeId).toBe("you");
    Object.assign(issue(b.issueKey), { statusCategory: "done", resolutionDate: clock });
    await pit.onIssueChanged(b.issueKey);
    expect((await pit.wallet(me)).pence).toBe(FLOAT.opening + b.total);
    expect((await pit.audit()).balanced).toBe(true);
  });

  it("posts and withdraws a bounty", async () => {
    await pit.floor(me);
    const b = await pit.postBounty(me, { issueKey: key("flaky"), chips: 20 });
    expect((await pit.wallet(me)).pence).toBe(FLOAT.opening - 20 * PENCE);
    await expect(pit.postBounty(me, { issueKey: key("flaky"), chips: 20 })).rejects.toThrow(
      "already a bounty",
    );
    await pit.withdrawBounty(me, { id: b.id });
    expect((await pit.wallet(me)).pence).toBe(FLOAT.opening);
    await expect(
      pit.takeBounty(agent, { id: (await pit.floor(me)).bounties[0]!.id }),
    ).rejects.toThrow("Agents may not take bounties");
  });

  it("accepts a hot potato: the fee arrives and Jira reassigns the work", async () => {
    const p = (await pit.floor(me)).potatoes[0]!;
    await pit.acceptPotato(me, { id: p.id });
    expect(issue(p.issueKey).assigneeId).toBe("you");
    expect((await pit.wallet(me)).pence).toBe(FLOAT.opening + 40 * PENCE);
  });

  it("bounces a hot potato back to the demo team, who accept it with a remark", async () => {
    const p = (await pit.floor(me)).potatoes[0]!;
    const back = await pit.bouncePotato(me, { id: p.id });
    expect(back.status).toBe("accepted");
    expect(back.history.at(-1)!.event).toContain("It is not fine.");
    expect((await pit.wallet(me)).pence).toBe(FLOAT.opening - 80 * PENCE);
    expect((await pit.audit()).balanced).toBe(true);
  });

  it("passes your own ticket to a colleague, and refuses tickets you do not hold", async () => {
    await pit.floor(me);
    const p = await pit.passPotato(me, {
      issueKey: key("stock api"),
      toAccountId: "demo:tom",
      chips: 15,
    });
    expect(p.status).toBe("offered");
    await expect(
      pit.passPotato(me, { issueKey: key("stock api"), toAccountId: "demo:tom", chips: 15 }),
    ).rejects.toThrow("already a potato");
    await expect(
      pit.passPotato(me, { issueKey: key("flaky"), toAccountId: "demo:tom", chips: 15 }),
    ).rejects.toThrow("be the assignee first");
    clock = addDays(clock, 2);
    expect((await pit.sweep()).expired).toBe(2);
    expect((await pit.audit()).balanced).toBe(true);
  });

  it("runs the sprint draft with the demo team and assigns your picks in Jira", async () => {
    await pit.floor(me);
    let d = await pit.openDraft(me, { projectKey: "BRL" });
    expect(d.pool).toHaveLength(6);
    expect(d.entrants.map((e) => e.name)).toEqual(["You", "Priya", "Tom", "Dev"]);
    await pit.joinDraft(me, { projectKey: "BRL", chips: 50 });
    d = await pit.startDraft(me, { projectKey: "BRL" });
    expect(d.phase).toBe("bans");
    expect(d.order[d.turn]).toBe("you");
    d = await pit.draftBan(me, { projectKey: "BRL", issueKey: null });
    expect(d.phase).toBe("picks");
    expect(d.order[d.turn]).toBe("you");
    const mine = d.pool.find((t) => !t.bannedBy && !t.pickedBy)!.key;
    d = await pit.draftPick(me, { projectKey: "BRL", issueKey: mine });
    while (d.phase === "picks") {
      const next = d.pool.find((t) => !t.bannedBy && !t.pickedBy)!.key;
      d = await pit.draftPick(me, { projectKey: "BRL", issueKey: next });
    }
    expect(d.phase).toBe("done");
    expect(issue(mine).assigneeId).toBe("you");
    expect(d.log.at(-1)!.text).toContain("Assigned in Jira");
    expect((await pit.wallet(me)).pence).toBe(FLOAT.opening - 50 * PENCE);
    expect((await pit.audit()).balanced).toBe(true);
  });

  it("keeps naming rights for the best forecaster", async () => {
    await expect(pit.nameRelease(me, { versionId: "10100", name: "Damp Squib" })).rejects.toThrow(
      "Naming rights belong",
    );
  });
});

describe("settings and agents", () => {
  it("cleans project keys in settings", async () => {
    const s = await pit.saveSettings({
      autoProjects: ["brl", " ops ", "not a key!"],
      flash: false,
    });
    expect(s.autoProjects).toEqual(["BRL", "OPS"]);
    expect(s.flash).toBe(false);
  });

  it("gives agents the open books with the widest inside view first", async () => {
    const board = await pit.board({ limit: 3 });
    expect(board).toHaveLength(3);
    expect(board[0]!.issueKey).toBe(key("double-charge"));
  });
});
