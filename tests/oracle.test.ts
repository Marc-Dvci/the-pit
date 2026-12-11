import { describe, expect, it } from "vitest";
import {
  COUNT_RANGES,
  SPRINT_RANGES,
  bucketOf,
  settleByDeadline,
  settleCount,
  settleJql,
  settleRelease,
  settleSprint,
  windowJql,
} from "../src/core/oracle";
import { market } from "./fixtures";

const due = market();
const deadline = due.subject.deadline!;

describe("settling a due date", () => {
  it("pays Yes when the work is done by the deadline", () => {
    expect(
      settleByDeadline(due, { doneAt: "2026-12-17T15:00:00.000Z" }, "2026-12-17T15:00:01.000Z"),
    ).toEqual({
      winner: 0,
      note: "Done at 2026-12-17T15:00:00.000Z, inside the deadline.",
    });
  });

  it("counts the last second of the due day as on time", () => {
    expect(settleByDeadline(due, { doneAt: deadline }, deadline)?.winner).toBe(0);
  });

  it("waits while the deadline is still ahead", () => {
    expect(settleByDeadline(due, { doneAt: null }, "2026-12-16T09:00:00.000Z")).toBeNull();
  });

  it("pays No once the deadline passes undone", () => {
    expect(settleByDeadline(due, { doneAt: null }, "2026-12-19T00:00:00.000Z")).toEqual({
      winner: 1,
      note: "The deadline passed with the work not done.",
    });
  });

  it("pays No when the work was done late", () => {
    expect(
      settleByDeadline(due, { doneAt: "2026-12-19T10:00:00.000Z" }, "2026-12-19T10:00:00.000Z")
        ?.winner,
    ).toBe(1);
  });

  it("refuses a market without a deadline", () => {
    expect(() => settleByDeadline(market({ subject: {} }), { doneAt: null }, deadline)).toThrow(
      "no deadline",
    );
  });
});

describe("settling a release", () => {
  const release = market({ kind: "release", subject: { versionName: "Brolly 2.8", deadline } });

  it("pays Yes on a release before the deadline", () => {
    expect(
      settleRelease(
        release,
        { released: true, releasedAt: "2026-12-18T12:00:00.000Z" },
        "2026-12-18T12:00:00.000Z",
      )?.winner,
    ).toBe(0);
  });

  it("waits for an unreleased version before the deadline", () => {
    expect(
      settleRelease(release, { released: false, releasedAt: null }, "2026-12-15T12:00:00.000Z"),
    ).toBeNull();
  });

  it("pays No after the deadline", () => {
    expect(
      settleRelease(release, { released: false, releasedAt: null }, "2026-12-20T12:00:00.000Z")
        ?.winner,
    ).toBe(1);
  });

  it("refuses a release market with no deadline", () => {
    expect(() =>
      settleRelease(market({ subject: {} }), { released: true, releasedAt: deadline }, deadline),
    ).toThrow("no deadline");
  });
});

describe("ranges", () => {
  it.each([
    [0, 0],
    [1, 1],
    [2, 1],
    [3, 2],
    [5, 2],
    [6, 3],
    [40, 3],
  ])("puts a count of %i in range %i", (value, index) => {
    expect(bucketOf(COUNT_RANGES, value)).toBe(index);
  });

  it.each([
    [49, 0],
    [50, 1],
    [84, 2],
    [85, 3],
    [100, 3],
  ])("puts %i%% done in range %i", (value, index) => {
    expect(bucketOf(SPRINT_RANGES, value)).toBe(index);
  });

  it("refuses a value no range covers", () => {
    expect(() => bucketOf(COUNT_RANGES, -1)).toThrow("No range covers -1");
  });
});

describe("settling counts, sprints and custom questions", () => {
  const count = market({
    kind: "count",
    outcomes: COUNT_RANGES,
    subject: {
      jql: "project = OPS",
      from: "2026-12-14T00:00:00.000Z",
      to: "2026-12-21T00:00:00.000Z",
    },
  });

  it("waits for the window to close", () => {
    expect(settleCount(count, { count: 9 }, "2026-12-20T23:59:00.000Z")).toBeNull();
  });

  it("settles on the range the count falls in", () => {
    expect(settleCount(count, { count: 4 }, "2026-12-21T00:00:00.000Z")).toEqual({
      winner: 2,
      note: "4 matched in the window.",
    });
  });

  it("refuses a count market with no window", () => {
    expect(() => settleCount(market({ subject: {} }), { count: 1 }, deadline)).toThrow(
      "needs a window",
    );
  });

  it("settles a sprint at close on whole percent done", () => {
    const sprint = market({ kind: "sprint", outcomes: SPRINT_RANGES });
    expect(settleSprint(sprint, { closed: true, done: 7, total: 10 })).toEqual({
      winner: 2,
      note: "7 of 10 done at close (70%).",
    });
    expect(settleSprint(sprint, { closed: false, done: 7, total: 10 })).toBeNull();
    expect(settleSprint(sprint, { closed: true, done: 0, total: 0 })?.winner).toBe(0);
  });

  it("settles a custom question on at least N matches at close", () => {
    const jql = market({ kind: "jql", subject: { jql: "labels = pit", atLeast: 3 } });
    expect(settleJql(jql, { count: 3 }, "2026-12-19T00:00:00.000Z")?.winner).toBe(0);
    expect(settleJql(jql, { count: 2 }, "2026-12-19T00:00:00.000Z")?.winner).toBe(1);
    expect(settleJql(jql, { count: 2 }, "2026-12-15T00:00:00.000Z")).toBeNull();
    expect(
      settleJql(
        market({ kind: "jql", subject: { jql: "x" } }),
        { count: 1 },
        "2026-12-19T00:00:00.000Z",
      )?.winner,
    ).toBe(0);
  });
});

describe("the JQL a count settles on", () => {
  it("wraps the query in the window", () => {
    expect(
      windowJql(
        "project = OPS AND issuetype = Incident",
        "2026-12-14T00:00:00.000Z",
        "2026-12-21T00:00:00.000Z",
      ),
    ).toBe(
      '(project = OPS AND issuetype = Incident) AND created >= "2026-12-14 00:00" AND created < "2026-12-21 00:00"',
    );
  });

  it("refuses ORDER BY and empty queries", () => {
    expect(() => windowJql("project = OPS ORDER BY created", "a", "b")).toThrow("ORDER BY");
    expect(() => windowJql("  ", "a", "b")).toThrow("needs a JQL query");
  });
});
