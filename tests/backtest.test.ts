/**
 * Clive against 4,109 real tickets from the held-out half of the Public Jira Dataset, as recorded by
 * scripts/backtest.mjs: the share his cycle times gave, the due dates kept so far, and whether it landed.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { weighed } from "../src/core/house";

const rows = readFileSync(new URL("./heldout.csv", import.meta.url), "utf8")
  .trim()
  .split("\n")
  .slice(1)
  .map((line) => line.split(",").map(Number) as [number, number, number, number])
  .map(([cycle, met, of, landed]) => ({ cycle, promises: { met, of }, landed }));
const report = JSON.parse(
  readFileSync(new URL("../docs/backtest.json", import.meta.url), "utf8"),
) as {
  books: number;
  met: number;
  missed: number;
  moved: number;
  jiraSaid: { notMet: number; silence: { daysBefore: number; share: number }[] };
  clive: { priced: number; brier: Record<string, number> };
};

type Row = (typeof rows)[number];
const brier = (f: (r: Row) => number) =>
  rows.reduce((s, r) => s + (f(r) - r.landed) ** 2, 0) / rows.length;
const clive = (r: Row) => weighed(r.cycle, r.promises);

describe("Clive on real tickets he had not seen", () => {
  it("scores what the report says he scores", () => {
    expect(rows).toHaveLength(report.clive.priced);
    expect(brier(clive)).toBeCloseTo(report.clive.brier.clive!, 3);
    expect(brier((r) => weighed(r.cycle))).toBeCloseTo(report.clive.brier.cycleTimesOnly!, 3);
  });

  it("beats a coin, his old self, and the due date taken at its word", () => {
    expect(brier(clive)).toBeLessThan(0.22);
    expect(brier(clive)).toBeLessThan(brier(() => 0.5));
    expect(brier(clive)).toBeLessThan(brier((r) => weighed(r.cycle)));
    expect(brier(() => 1)).toBeGreaterThan(0.6);
    const average = rows.reduce((s, r) => s + r.landed, 0) / rows.length;
    expect(brier(() => average)).toBeCloseTo(report.clive.brier.averageWithHindsight!, 3);
    expect(brier(clive)).toBeLessThan(brier(() => average));
  });

  it("means what he says: from 10% to 70%, each band lands within eight points of its price", () => {
    for (let band = 1; band < 7; band++) {
      const inBand = rows.filter((r) => Math.floor(clive(r) * 10) === band);
      const said = inBand.reduce((s, r) => s + clive(r), 0) / inBand.length;
      const landed = inBand.reduce((s, r) => s + r.landed, 0) / inBand.length;
      expect(Math.abs(said - landed), `band ${band}0%`).toBeLessThan(0.08);
    }
  });
});

describe("what Jira said about the dates that were not met", () => {
  it("was nothing, the day before, on more than nine in ten", () => {
    const eve = report.jiraSaid.silence.find((s) => s.daysBefore === 1)!;
    expect(report.met + report.missed + report.moved).toBe(report.books);
    expect(report.jiraSaid.notMet).toBe(6228);
    expect(eve.share).toBeGreaterThan(0.93);
  });
});
