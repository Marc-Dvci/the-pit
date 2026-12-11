import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { fractional, implied, oddsLabel, oddsSide, percent } from "../src/core/odds";

describe("fractional odds", () => {
  it.each([
    [0.5, "Evens"],
    [0.6, "4/6"],
    [0.2, "4/1"],
    [0.75, "1/3"],
    [0.25, "3/1"],
    [0.01, "100/1"],
    [0.99, "1/100"],
    [0.333, "2/1"],
  ])("shows %d as %s", (p, label) => {
    expect(oddsLabel(p)).toBe(label);
  });

  it("stays within a few points of the true price across the ladder", () => {
    fc.assert(
      fc.property(fc.double({ min: 0.02, max: 0.98, noNaN: true }), (p) => {
        expect(Math.abs(implied(fractional(p)) - p)).toBeLessThan(0.04);
      }),
    );
  });

  it("reads implied probability from num/den", () => {
    expect(implied({ num: 5, den: 2 })).toBeCloseTo(2 / 7, 12);
  });

  it.each([0, 1, Number.NaN, -0.2, 1.4])("refuses %d as a price", (p) => {
    expect(() => fractional(p)).toThrow("strictly between 0 and 1");
  });
});

describe("shop-window wording", () => {
  it.each([
    [0.8, "odds-on"],
    [0.5, "evens"],
    [0.3, "odds-against"],
  ])("calls %d %s", (p, side) => {
    expect(oddsSide(p)).toBe(side);
  });

  it("rounds to whole points for the Odds field", () => {
    expect(percent(0.716)).toBe(72);
    expect(percent(0.004)).toBe(0);
  });
});
