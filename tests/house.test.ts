import { describe, expect, it } from "vitest";
import {
  countLine,
  dueLine,
  everLine,
  flashLine,
  insideView,
  noLine,
  poisson,
  releaseLine,
  sprintLine,
} from "../src/core/house";
import { COUNT_RANGES, SPRINT_RANGES } from "../src/core/oracle";
import { NOW } from "./fixtures";

const cycles = [2, 3, 4, 5, 6, 8, 9, 10, 12, 15, 20, 30];

describe("Clive's line on a due date", () => {
  it("counts finished items that were still open at this age and finished in the time left", () => {
    // Open at 5 days: survivors 6, 8, 9, 10, 12, 15, 20, 30 (8). Finished by 5 + 5 = 10: 6, 8, 9, 10 (4).
    const line = dueLine({
      cycleDays: cycles,
      elapsedDays: 5,
      remainingDays: 5,
      done: false,
      label: "stories",
      at: NOW,
    });
    expect(line.p[0]).toBeCloseTo(5 / 10, 10);
    expect(line.p[0]! + line.p[1]!).toBeCloseTo(1, 12);
    expect(line.sample).toBe(12);
    expect(line.note).toContain("Of the 8 that were still open at this age, 4 finished");
  });

  it("weighs the cycle times one part to four against the due dates kept", () => {
    const line = dueLine({
      cycleDays: cycles,
      promises: { met: 3, of: 12 },
      elapsedDays: 5,
      remainingDays: 5,
      done: false,
      label: "stories",
      at: NOW,
    });
    expect(line.p[0]).toBeCloseTo(0.2 * 0.5 + (0.8 * 5) / 16, 10);
    expect(line.note).toContain("Due dates kept on stories: 3 of 12.");
  });

  it("prices from the due dates alone when nothing has finished yet", () => {
    const line = dueLine({
      cycleDays: [],
      promises: { met: 0, of: 6 },
      elapsedDays: 1,
      remainingDays: 3,
      done: false,
      label: "stories",
      at: NOW,
    });
    expect(line.p[0]).toBeLessThan(0.3);
  });

  it("is near certain once the work is done", () => {
    expect(
      dueLine({
        cycleDays: cycles,
        elapsedDays: 3,
        remainingDays: 2,
        done: true,
        label: "stories",
        at: NOW,
      }).p[0],
    ).toBe(0.97);
  });

  it("gives up once the deadline has passed", () => {
    const line = dueLine({
      cycleDays: cycles,
      elapsedDays: 9,
      remainingDays: -1,
      done: false,
      label: "stories",
      at: NOW,
    });
    expect(line.p[0]).toBe(0.03);
    expect(line.note).toContain("stopped hoping");
  });

  it("prices evens, under protest, with no history", () => {
    const line = dueLine({
      cycleDays: [],
      elapsedDays: 1,
      remainingDays: 3,
      done: false,
      label: "stories",
      at: NOW,
    });
    expect(line.p).toEqual([0.5, 0.5]);
    expect(line.sample).toBe(0);
  });

  it("shades an item older than its peers down by 30%", () => {
    // Older than all but 30: one survivor, so fall back to all items finished within 4 days: 2, 3, 4.
    const line = dueLine({
      cycleDays: cycles,
      elapsedDays: 25,
      remainingDays: 4,
      done: false,
      label: "stories",
      at: NOW,
    });
    expect(line.p[0]).toBeCloseTo(((3 + 1) / 14) * 0.7, 10);
    expect(line.note).toContain("shaded it down by 30%");
  });

  it("never prices below 3% or above 97% while the question is open", () => {
    const fast = dueLine({
      cycleDays: Array(40).fill(1),
      elapsedDays: 0,
      remainingDays: 30,
      done: false,
      label: "bugs",
      at: NOW,
    });
    expect(fast.p[0]).toBe(0.97);
  });
});

describe("Clive's line on a count", () => {
  it("uses a Poisson rate from past windows", () => {
    const line = countLine({ pastCounts: [2, 2, 2, 2], outcomes: COUNT_RANGES, at: NOW });
    expect(line.p[0]).toBeCloseTo(poisson(0, 2), 2);
    expect(line.p.reduce((s, x) => s + x, 0)).toBeCloseTo(1, 12);
    expect(line.note).toContain("2 on average");
  });

  it("gives the open-ended range the whole tail", () => {
    const line = countLine({ pastCounts: [9, 10, 11], outcomes: COUNT_RANGES, at: NOW });
    expect(line.p[3]).toBeGreaterThan(0.9);
  });

  it("assumes one a window with no history, and says so", () => {
    const line = countLine({ pastCounts: [], outcomes: COUNT_RANGES, at: NOW });
    expect(line.sample).toBe(0);
    expect(line.note).toContain("guess");
  });

  it("has Poisson probabilities that sum to one", () => {
    let s = 0;
    for (let k = 0; k < 60; k++) s += poisson(k, 4.2);
    expect(s).toBeCloseTo(1, 10);
  });
});

describe("Clive's line on a sprint", () => {
  it("counts how past sprints ended, smoothed", () => {
    const line = sprintLine({
      pastShares: [0.6, 0.65, 0.8, 0.9],
      outcomes: SPRINT_RANGES,
      doneShare: 0,
      at: NOW,
    });
    expect(line.p[1]).toBeCloseTo(3 / 8, 10);
    expect(line.note).toContain("median of 65%");
  });

  it("rules out ranges already passed", () => {
    const line = sprintLine({
      pastShares: [0.6, 0.65, 0.8, 0.9],
      outcomes: SPRINT_RANGES,
      doneShare: 0.72,
      at: NOW,
    });
    expect(line.p[0]).toBeLessThan(0.02);
    expect(line.p[1]).toBeLessThan(0.02);
    expect(line.p[2]! + line.p[3]!).toBeGreaterThan(0.96);
  });

  it("admits when it has never seen a sprint end", () => {
    expect(
      sprintLine({ pastShares: [], outcomes: SPRINT_RANGES, doneShare: 0, at: NOW }).note,
    ).toContain("fingers");
  });
});

describe("Clive's other lines", () => {
  it("multiplies the items on a release", () => {
    const line = releaseLine({ itemP: [0.9, 0.8, 0.5], at: NOW });
    expect(line.p[0]).toBeCloseTo(0.36, 10);
    expect(line.note).toContain("never met your team");
  });

  it("prices an empty release at evens", () => {
    expect(releaseLine({ itemP: [], at: NOW }).p).toEqual([0.5, 0.5]);
  });

  it("prices an incident window from past resolution times", () => {
    const line = flashLine({ pastMinutes: [20, 45, 70, 200], windowMinutes: 60, at: NOW });
    expect(line.p[0]).toBeCloseTo(3 / 6, 10);
  });

  it("prices a revival from how often old tickets came back", () => {
    expect(everLine({ revived: 1, stale: 18, at: NOW }).p[0]).toBeCloseTo(0.1, 10);
  });

  it("declines to price a custom question", () => {
    const line = noLine(2, NOW);
    expect(line.p).toEqual([0.5, 0.5]);
    expect(line.note).toContain("not his sort of thing");
  });
});

describe("the inside view", () => {
  it("is the widest gap between the room and the line, in points", () => {
    expect(insideView([0.18, 0.82], [0.64, 0.36])).toEqual({ outcome: 0, points: -46 });
  });

  it("is zero when the room agrees with Clive", () => {
    expect(insideView([0.5, 0.5], [0.5, 0.5])).toEqual({ outcome: 0, points: 0 });
  });

  it("finds the range the room disagrees about most", () => {
    expect(insideView([0.1, 0.2, 0.6, 0.1], [0.3, 0.3, 0.3, 0.1])).toEqual({
      outcome: 2,
      points: 30,
    });
  });
});
