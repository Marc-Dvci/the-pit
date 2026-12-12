import { describe, expect, it, vi } from "vitest";
import {
  cycleSamples,
  lineForCount,
  lineForEver,
  lineForFlash,
  lineForIssue,
  lineForRelease,
  lineForSprint,
  plural,
  promisesKept,
} from "../src/app/lines";
import { FakeJira, emptyWorld, type FakeWorld } from "../src/app/fakeJira";
import type { IssueFacts, Settings } from "../src/app/ports";
import { COUNT_RANGES, SPRINT_RANGES } from "../src/core/oracle";
import { addDays } from "../src/core/time";
import { NOW } from "./fixtures";

const ago = (days: number) => addDays(NOW, -days);

/** An open work item as Jira reports it, unless the overrides say otherwise. */
function item(over: Partial<IssueFacts> = {}): IssueFacts {
  return {
    id: "10000",
    key: "BRL-1",
    summary: "A work item",
    projectKey: "BRL",
    issueType: "Task",
    statusName: "In Progress",
    statusCategory: "indeterminate",
    created: ago(10),
    updated: ago(1),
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

/** A finished work item: `cycle` days from creation to Done, resolved `resolvedAgo` days before now. */
function finished(cycle: number, over: Partial<IssueFacts> = {}, resolvedAgo = 5): IssueFacts {
  return item({
    statusCategory: "done",
    statusName: "Done",
    created: ago(resolvedAgo + cycle),
    updated: ago(resolvedAgo),
    resolutionDate: ago(resolvedAgo),
    ...over,
  });
}

/** Finished work items, one per cycle time in days, all of one type. */
const finishedBugs = (cycles: number[]) =>
  cycles.map((c, i) => finished(c, { id: `b${i}`, key: `BRL-B${i}`, issueType: "Bug" }));

/** A Jira in memory holding these work items, reading the clock as NOW. */
function jiraWith(issues: IssueFacts[], extra: Partial<FakeWorld> = {}) {
  return new FakeJira({ ...emptyWorld(), issues, ...extra }, () => NOW);
}

const plain: Settings = { autoProjects: [], flash: true, zombieProjects: [] };
const withDemo = (demoHistory: Record<string, number[]>): Settings => ({ ...plain, demoHistory });

describe("reading finished work for the base rates", () => {
  it("reads the cycle times, in days, of finished items of the same type", async () => {
    const jira = jiraWith([
      ...finishedBugs([1, 2, 3, 4, 5, 6, 7, 8]),
      finished(30, { issueType: "Task", key: "BRL-T" }),
    ]);
    const got = await cycleSamples(jira, plain, { projectKey: "BRL", issueType: "Bug" });
    expect(got).toEqual({ days: [1, 2, 3, 4, 5, 6, 7, 8], label: "bugs" });
  });

  it("trusts the same-type history once there are eight finished items of it", async () => {
    const jira = jiraWith([
      ...finishedBugs([1, 1, 1, 1, 1, 1, 1, 1]),
      finished(30, { issueType: "Task", key: "BRL-T" }),
    ]);
    const got = await cycleSamples(jira, plain, { projectKey: "BRL", issueType: "Bug" });
    expect(got.days).toHaveLength(8);
    expect(got.label).toBe("bugs");
  });

  it("falls back to every finished item in the project with seven or fewer of the type", async () => {
    const jira = jiraWith([
      ...finishedBugs([1, 1, 1, 1, 1, 1, 1]),
      finished(30, { issueType: "Task", key: "BRL-T1" }),
      finished(40, { issueType: "Task", key: "BRL-T2" }),
    ]);
    const got = await cycleSamples(jira, plain, { projectKey: "BRL", issueType: "Bug" });
    expect(got.days).toHaveLength(9);
    expect(got.label).toBe("work items in BRL");
  });

  it("ignores finished work resolved more than 180 days ago, and keeps work resolved exactly 180 days ago", async () => {
    const jira = jiraWith([
      ...finishedBugs([1, 1, 1, 1, 1, 1, 1]),
      finished(4, { id: "edge", key: "BRL-EDGE", issueType: "Bug" }, 180),
      finished(9, { id: "old", key: "BRL-OLD", issueType: "Bug" }, 181),
    ]);
    const got = await cycleSamples(jira, plain, { projectKey: "BRL", issueType: "Bug" });
    expect(got.days).toEqual([1, 1, 1, 1, 1, 1, 1, 4]);
  });

  it("never reports a negative cycle when a ticket was resolved before it was created", async () => {
    const backwards = item({
      id: "back",
      key: "BRL-BACK",
      issueType: "Bug",
      statusCategory: "done",
      created: ago(2),
      resolutionDate: ago(5),
    });
    const got = await cycleSamples(jiraWith([backwards]), plain, {
      projectKey: "BRL",
      issueType: "Bug",
    });
    expect(got.days).toEqual([0]);
  });

  it("uses the saved demo history for the project in place of Jira, and does not ask Jira at all", async () => {
    const jira = jiraWith(finishedBugs([1, 1, 1, 1, 1, 1, 1, 1]));
    const spy = vi.spyOn(jira, "finished");
    const got = await cycleSamples(jira, withDemo({ "BRL:Bug": [10, 20, 30] }), {
      projectKey: "BRL",
      issueType: "Bug",
    });
    expect(got).toEqual({ days: [10, 20, 30], label: "bugs" });
    expect(spy).not.toHaveBeenCalled();
  });

  it("returns no days, with the project label, when nothing has finished", async () => {
    const got = await cycleSamples(jiraWith([]), plain, { projectKey: "BRL", issueType: "Bug" });
    expect(got).toEqual({ days: [], label: "work items in BRL" });
  });
});

/** Clive's price with no past due date on record: one part cycle times, four parts evens. */
const noPromises = (cycle: number) => 0.2 * cycle + 0.8 * 0.5;

describe("the record of past due dates", () => {
  const due = (type: string, kept: boolean, i: number) =>
    item({
      id: `d${type}${i}`,
      key: `BRL-D${type}${i}`,
      issueType: type,
      dueDate: "2026-12-01",
      resolutionDate: kept ? "2026-12-01T22:00:00.000Z" : "2026-12-03T09:00:00.000Z",
    });

  it("counts the due dates kept on the same type once eight have passed", async () => {
    const jira = jiraWith([
      ...[1, 2, 3, 4, 5, 6].map((i) => due("Bug", true, i)),
      ...[7, 8].map((i) => due("Bug", false, i)),
      due("Task", false, 1),
    ]);
    expect(await promisesKept(jira, plain, { projectKey: "BRL", issueType: "Bug" })).toEqual({
      met: 6,
      of: 8,
    });
  });

  it("reads every type when the same type has fewer than eight", async () => {
    const jira = jiraWith([due("Bug", true, 1), due("Task", false, 1), due("Story", false, 1)]);
    expect(await promisesKept(jira, plain, { projectKey: "BRL", issueType: "Bug" })).toEqual({
      met: 1,
      of: 3,
    });
  });

  it("counts work still open after its due date as a promise broken", async () => {
    const jira = jiraWith([item({ dueDate: "2026-12-01", issueType: "Bug" })]);
    expect(await promisesKept(jira, plain, { projectKey: "BRL", issueType: "Bug" })).toEqual({
      met: 0,
      of: 1,
    });
  });

  it("leaves out due dates still to come, and those more than a year old", async () => {
    const jira = jiraWith([
      item({ key: "BRL-A", dueDate: "2026-12-20" }),
      item({ key: "BRL-B", dueDate: "2025-11-01" }),
    ]);
    expect(await promisesKept(jira, plain, { projectKey: "BRL", issueType: "Task" })).toEqual({
      met: 0,
      of: 0,
    });
  });

  it("is read from Jira once however many items of a release are priced", async () => {
    const jira = jiraWith(finishedBugs([1, 2, 3, 4, 5, 6, 7, 8]));
    const promised = vi.spyOn(jira, "promised");
    const items = [1, 2, 3].map((i) => item({ key: `BRL-${i}`, issueType: "Bug" }));
    await lineForRelease(jira, plain, items, addDays(NOW, 4), NOW);
    expect(promised).toHaveBeenCalledTimes(1);
  });
});

describe("pricing one due date", () => {
  it("prices the chance of finishing in the days left from the finished items that outlasted the item's age", async () => {
    // Ten days old with four days left. Of the five finished bugs that took longer than ten days,
    // three finished within fourteen days: (3 + 1) / (5 + 2). The three quick bugs are history too,
    // but they are no longer open at this age, so they do not count as survivors.
    const open = item({
      key: "BRL-9",
      issueType: "Bug",
      statusCategory: "indeterminate",
      created: ago(10),
    });
    const jira = jiraWith([...finishedBugs([12, 13, 14, 15, 20, 1, 2, 3]), open]);
    const line = await lineForIssue(jira, plain, open, addDays(NOW, 4), NOW);
    expect(line.p[0]).toBeCloseTo(noPromises(4 / 7), 10);
    expect(line.p[1]).toBeCloseTo(1 - noPromises(4 / 7), 10);
    expect(line.sample).toBe(8);
    expect(line.note).toContain("Clive read 8 finished bugs");
    expect(line.note).toContain(
      "Of the 5 that were still open at this age, 3 finished within the 4 days",
    );
    expect(line.at).toBe(NOW);
  });

  it("shades an old ticket down by 30% when fewer than five finished items outlasted it", async () => {
    // Four finished bugs all outlast this ten-day-old item, and none finished in the four days left,
    // so the cycle times say (0 + 1) / (4 + 2) * 0.7.
    const open = item({ key: "BRL-9", issueType: "Bug", created: ago(10) });
    const jira = jiraWith([...finishedBugs([12, 13, 14, 15]), open]);
    const line = await lineForIssue(jira, plain, open, addDays(NOW, 4), NOW);
    expect(line.p[0]).toBeCloseTo(noPromises(0.7 / 6), 10);
    expect(line.note).toContain("shaded it down by 30%");
  });

  it("prices a demo project from its saved history, as it would from Jira", async () => {
    const open = item({ key: "BRL-9", issueType: "Bug", created: ago(10) });
    const line = await lineForIssue(
      jiraWith([]),
      withDemo({ "BRL:Bug": [12, 13, 14, 15, 20] }),
      open,
      addDays(NOW, 4),
      NOW,
    );
    expect(line.p[0]).toBeCloseTo(noPromises(4 / 7), 10);
    expect(line.sample).toBe(5);
  });

  it("marks an item already done at 97 per cent, whatever the history says", async () => {
    const done = finished(3, { key: "BRL-D", issueType: "Bug" });
    const line = await lineForIssue(jiraWith([]), plain, done, addDays(NOW, 4), NOW);
    expect(line.p).toEqual([0.97, 0.03]);
    expect(line.note).toContain("already done");
  });

  it("says the deadline has passed once it is in the past", async () => {
    const open = item({ key: "BRL-9", issueType: "Bug" });
    const line = await lineForIssue(jiraWith([]), plain, open, addDays(NOW, -1), NOW);
    expect(line.p).toEqual([0.03, 0.97]);
    expect(line.note).toContain("has passed");
  });

  it("does not call a deadline that falls exactly now passed", async () => {
    const open = item({ key: "BRL-9", issueType: "Bug" });
    const line = await lineForIssue(jiraWith([]), plain, open, NOW, NOW);
    expect(line.note).not.toContain("has passed");
    expect(line.p).toEqual([0.5, 0.5]);
  });

  it("prices at evens, with a sample of nothing, when there is no history at all", async () => {
    const open = item({ key: "BRL-9", issueType: "Bug" });
    const line = await lineForIssue(jiraWith([]), plain, open, addDays(NOW, 4), NOW);
    expect(line).toMatchObject({ p: [0.5, 0.5], sample: 0 });
    expect(line.note).toContain("no history");
  });
});

describe("pricing a release", () => {
  it("multiplies the lines of the items on it", async () => {
    // A finished item prices at 0.97 and an open item with no history at evens.
    const items = [
      finished(3, { key: "BRL-D", issueType: "Bug" }),
      item({ key: "BRL-O", issueType: "Bug" }),
    ];
    const line = await lineForRelease(jiraWith([]), plain, items, addDays(NOW, 4), NOW);
    expect(line.p[0]).toBeCloseTo(0.97 * 0.5, 10);
    expect(line.sample).toBe(2);
    expect(line.note).toContain("multiplied the odds of the 2 items");
  });

  it("never prices a release below 3 per cent, however many items have already missed", async () => {
    const late = [
      item({ key: "BRL-L1", issueType: "Bug" }),
      item({ key: "BRL-L2", issueType: "Bug" }),
    ];
    const line = await lineForRelease(jiraWith([]), plain, late, addDays(NOW, -1), NOW);
    expect(line.p[0]).toBe(0.03);
  });

  it("prices an empty release at evens, with nothing behind it", async () => {
    const line = await lineForRelease(jiraWith([]), plain, [], addDays(NOW, 4), NOW);
    expect(line).toMatchObject({ p: [0.5, 0.5], sample: 0 });
    expect(line.note).toContain("Nothing is assigned");
  });
});

describe("pricing a count of work items", () => {
  const jql = "project = BRL AND issuetype = Bug";
  const sevenDays = { from: NOW, to: addDays(NOW, 7) };

  /** Two bugs created in each of the eight seven-day windows before this one. */
  const twoPerWindow = () =>
    Array.from({ length: 8 }, (_, k) =>
      [1, 2].map((d) => item({ issueType: "Bug", key: `BRL-W${k}-${d}`, created: ago(k * 7 + d) })),
    ).flat();

  it("prices each range from the counts in the eight windows before this one", async () => {
    const line = await lineForCount(
      jiraWith(twoPerWindow()),
      plain,
      jql,
      sevenDays.from,
      sevenDays.to,
      COUNT_RANGES,
      NOW,
    );
    expect(line.sample).toBe(8);
    expect(line.note).toContain("Clive counted the last 8 windows: 2 on average");
    expect(line.p.reduce((s, x) => s + x, 0)).toBeCloseTo(1, 10);
    expect(line.p[1]).toBeGreaterThan(line.p[0]!);
    expect(line.p[1]).toBeGreaterThan(line.p[2]!);
  });

  it("counts nothing outside the eight windows", async () => {
    const old = [item({ issueType: "Bug", key: "BRL-OLD", created: ago(60) })];
    const line = await lineForCount(
      jiraWith(old),
      plain,
      jql,
      sevenDays.from,
      sevenDays.to,
      COUNT_RANGES,
      NOW,
    );
    expect(line.note).toContain("0 on average");
  });

  it("includes a window's first moment and leaves out the moment it ends", async () => {
    // Created exactly seven days ago starts the first window; created exactly now starts the current one,
    // which is never counted. One count across eight windows is 0.125 a window.
    const edges = [
      item({ issueType: "Bug", key: "BRL-START", created: ago(7) }),
      item({ issueType: "Bug", key: "BRL-END", created: NOW }),
    ];
    const line = await lineForCount(
      jiraWith(edges),
      plain,
      jql,
      sevenDays.from,
      sevenDays.to,
      COUNT_RANGES,
      NOW,
    );
    expect(line.note).toContain("0.1 on average");
  });

  it("takes the saved demo counts for this query, and does not ask Jira", async () => {
    const jira = jiraWith(twoPerWindow());
    const spy = vi.spyOn(jira, "count");
    const line = await lineForCount(
      jira,
      withDemo({ [`count:${jql}`]: [4, 4, 4] }),
      jql,
      sevenDays.from,
      sevenDays.to,
      COUNT_RANGES,
      NOW,
    );
    expect(line.sample).toBe(3);
    expect(line.note).toContain("4 on average");
    expect(spy).not.toHaveBeenCalled();
  });

  it("says it is a guess when the saved counts are empty", async () => {
    const line = await lineForCount(
      jiraWith([]),
      withDemo({ [`count:${jql}`]: [] }),
      jql,
      sevenDays.from,
      sevenDays.to,
      COUNT_RANGES,
      NOW,
    );
    expect(line.sample).toBe(0);
    expect(line.note).toContain("this is a guess");
    expect(line.p.reduce((s, x) => s + x, 0)).toBeCloseTo(1, 10);
  });
});

describe("pricing how much of a sprint gets done", () => {
  const sprintOf = (id: number, state: "active" | "closed" | "future", keys: string[]) => ({
    id,
    name: `Sprint ${id}`,
    state,
    startDate: null,
    endDate: null,
    completeDate: null,
    boardId: 1,
    projectKey: "BRL",
    issueKeys: keys,
  });

  it("reads how much of the current sprint is already done, and rules out ranges it cannot reach", async () => {
    // Four of five items are done, so 80 per cent is already in hand: Under 50% can no longer happen.
    const current = ["C1", "C2", "C3", "C4", "C5"].map((key, i) =>
      i < 4 ? finished(2, { key, id: key, issueType: "Story" }) : item({ key, id: key }),
    );
    const world: Partial<FakeWorld> = {
      sprints: [
        sprintOf(
          12,
          "active",
          current.map((i) => i.key),
        ),
      ],
    };
    const line = await lineForSprint(
      jiraWith(current, world),
      plain,
      "BRL",
      12,
      SPRINT_RANGES,
      NOW,
    );
    expect(line.p[0]).toBeCloseTo(0.01 / 1.02, 10);
  });

  it("leaves every range open when nothing in the sprint is done yet", async () => {
    const current = [item({ key: "C1", id: "C1" })];
    const world: Partial<FakeWorld> = { sprints: [sprintOf(12, "active", ["C1"])] };
    const line = await lineForSprint(
      jiraWith(current, world),
      plain,
      "BRL",
      12,
      SPRINT_RANGES,
      NOW,
    );
    expect(line.p).toEqual(SPRINT_RANGES.map(() => 0.25));
    expect(line.note).toContain("not seen a sprint on this board finish yet");
  });

  it("prices from the six most recent closed sprints on the board at most", async () => {
    const closed = Array.from({ length: 7 }, (_, i) => sprintOf(i + 1, "closed", [`S${i + 1}`]));
    const issues = closed.map((s) =>
      finished(2, { key: `S${s.id}`, id: `S${s.id}`, issueType: "Story" }),
    );
    const world: Partial<FakeWorld> = { sprints: [sprintOf(12, "active", []), ...closed] };
    const line = await lineForSprint(jiraWith(issues, world), plain, "BRL", 12, SPRINT_RANGES, NOW);
    expect(line.sample).toBe(6);
    expect(line.note).toContain(
      "Clive has seen 6 sprints on this board finish, at a median of 100%",
    );
  });

  it("skips closed sprints that held no work", async () => {
    const world: Partial<FakeWorld> = {
      sprints: [
        sprintOf(12, "active", []),
        sprintOf(11, "closed", ["S11"]),
        sprintOf(10, "closed", []),
      ],
    };
    const issues = [finished(2, { key: "S11", id: "S11", issueType: "Story" })];
    const line = await lineForSprint(jiraWith(issues, world), plain, "BRL", 12, SPRINT_RANGES, NOW);
    expect(line.sample).toBe(1);
  });

  it("takes the saved sprint history for the project when there is one", async () => {
    const line = await lineForSprint(
      jiraWith([], { sprints: [sprintOf(12, "active", [])] }),
      withDemo({ "sprint:BRL": [0.5, 0.8] }),
      "BRL",
      12,
      SPRINT_RANGES,
      NOW,
    );
    expect(line.sample).toBe(2);
    expect(line.note).toContain("median of 50%");
  });
});

describe("pricing an incident", () => {
  /** A finished bug (or other type) that was resolved `minutes` after it was raised. */
  const incident = (minutes: number, over: Partial<IssueFacts> = {}, i = minutes) => {
    const created = ago(10);
    return finished(0, {
      id: `i${i}-${minutes}`,
      key: `BRL-I${i}`,
      issueType: "Bug",
      created,
      resolutionDate: new Date(Date.parse(created) + minutes * 60_000).toISOString(),
      ...over,
    });
  };

  it("counts past incidents resolved inside the window, and ignores other types", async () => {
    // Of the three past bugs, two were resolved within 60 minutes: (2 + 1) / (3 + 2).
    const past = [
      incident(30, {}, 1),
      incident(60, {}, 2),
      incident(61, {}, 3),
      incident(5, { issueType: "Task" }, 4),
    ];
    const line = await lineForFlash(jiraWith(past), plain, item({ issueType: "Bug" }), 60, NOW);
    expect(line.p[0]).toBeCloseTo(3 / 5, 10);
    expect(line.sample).toBe(3);
    expect(line.note).toContain("Of 3 past incidents, 2 were resolved within 60 minutes");
  });

  it.each([
    [30, 0.4],
    [60, 0.6],
    [61, 0.8],
  ])(
    "prices a %i-minute window, counting a resolution exactly on the window's edge, at %f",
    async (windowMinutes, expected) => {
      const past = [incident(30, {}, 1), incident(60, {}, 2), incident(61, {}, 3)];
      const line = await lineForFlash(
        jiraWith(past),
        plain,
        item({ issueType: "Bug" }),
        windowMinutes,
        NOW,
      );
      expect(line.p[0]).toBeCloseTo(expected, 10);
    },
  );

  it("takes the saved incident minutes for the project when there are some", async () => {
    const line = await lineForFlash(
      jiraWith([]),
      withDemo({ "flash:BRL": [30, 90] }),
      item({ issueType: "Bug" }),
      60,
      NOW,
    );
    expect(line.p[0]).toBeCloseTo(0.5, 10);
    expect(line.sample).toBe(2);
    expect(line.note).toContain("Of 2 past incidents, 1 were resolved within 60 minutes");
  });

  it("prices at evens when no incident has ever been resolved", async () => {
    const line = await lineForFlash(jiraWith([]), plain, item({ issueType: "Bug" }), 60, NOW);
    expect(line).toMatchObject({ p: [0.5, 0.5], sample: 0 });
  });
});

describe("pricing a long-untouched ticket", () => {
  it("counts a finished ticket as revived only if it took 60 days or more", async () => {
    const jira = jiraWith([finished(60, { key: "BRL-60" }), finished(59, { key: "BRL-59" })]);
    const line = await lineForEver(jira, plain, item(), NOW);
    // One revived out of one left alone: (1 + 1) / (1 + 2).
    expect(line.p[0]).toBeCloseTo(2 / 3, 10);
    expect(line.sample).toBe(1);
  });

  it("looks back a year for finished work, keeping a ticket finished exactly 365 days ago", async () => {
    const jira = jiraWith([
      finished(120, { key: "BRL-OLD" }, 366),
      finished(100, { key: "BRL-YEAR" }, 365),
    ]);
    const line = await lineForEver(jira, plain, item(), NOW);
    expect(line.p[0]).toBeCloseTo(2 / 3, 10);
  });

  it("counts a stale ticket once it has been untouched for exactly 60 days, not before", async () => {
    const jira = jiraWith([
      item({ key: "BRL-AT", updated: ago(60) }),
      item({ key: "BRL-JUST", updated: ago(59) }),
    ]);
    const line = await lineForEver(jira, plain, item(), NOW);
    // None of them was ever finished, and one ticket is stale: (0 + 1) / (1 + 2).
    expect(line.p[0]).toBeCloseTo(1 / 3, 10);
    expect(line.sample).toBe(1);
    expect(line.note).toContain("Of 1 tickets left alone this long, 0 were ever finished");
  });

  it("ignores done tickets and other projects when counting stale ones", async () => {
    const jira = jiraWith([
      finished(1, { key: "BRL-DONE", updated: ago(100) }, 100),
      item({ key: "OPS-1", projectKey: "OPS", updated: ago(100) }),
    ]);
    const line = await lineForEver(jira, plain, item(), NOW);
    expect(line).toMatchObject({ sample: 0 });
    expect(line.p[0]).toBeCloseTo(0.5, 10);
  });

  it("takes the saved revived and stale counts for the project when there are some", async () => {
    const line = await lineForEver(jiraWith([]), withDemo({ "ever:BRL": [3, 10] }), item(), NOW);
    expect(line.p[0]).toBeCloseTo(4 / 12, 10);
    expect(line.sample).toBe(10);
    expect(line.note).toContain("Of 10 tickets left alone this long, 3 were ever finished");
  });

  it("prices at evens when the saved counts are empty", async () => {
    const line = await lineForEver(jiraWith([]), withDemo({ "ever:BRL": [] }), item(), NOW);
    expect(line.p[0]).toBeCloseTo(0.5, 10);
    expect(line.sample).toBe(0);
  });

  it("never prices a ticket above 97 per cent, even when nearly every stale ticket was revived", async () => {
    const line = await lineForEver(
      jiraWith([]),
      withDemo({ "ever:BRL": [1000, 1000] }),
      item(),
      NOW,
    );
    expect(line.p[0]).toBe(0.97);
    expect(line.p[1]).toBeCloseTo(0.03, 10);
  });
});

describe("naming work in Clive's notes", () => {
  it.each([
    ["Story", "stories"],
    ["Bug", "bugs"],
    ["Task", "tasks"],
    ["Bugs", "bugs"],
    ["Day", "days"],
  ])("calls several %s %s", (type, word) => {
    expect(plural(type)).toBe(word);
  });
});
