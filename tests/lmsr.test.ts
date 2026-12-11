import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { cost, costOf, openBook, prices, sharesFor, worstCase } from "../src/core/lmsr";

const book = fc
  .record({
    b: fc.double({ min: 5, max: 500, noNaN: true }),
    q: fc.array(fc.double({ min: -300, max: 300, noNaN: true }), { minLength: 2, maxLength: 6 }),
  })
  .map(({ b, q }) => ({ b, q }));

describe("prices", () => {
  it("are positive and sum to one for any book", () => {
    fc.assert(
      fc.property(book, (k) => {
        const p = prices(k);
        expect(p.every((x) => x > 0)).toBe(true);
        expect(p.reduce((s, x) => s + x, 0)).toBeCloseTo(1, 10);
      }),
    );
  });

  it("stay finite on extreme books", () => {
    const p = prices({ b: 10, q: [5000, 0, -5000] });
    expect(p[0]).toBeCloseTo(1, 12);
    expect(p.every(Number.isFinite)).toBe(true);
  });

  it("start at evens on an empty binary book", () => {
    expect(prices({ b: 100, q: [0, 0] })).toEqual([0.5, 0.5]);
  });
});

describe("openBook", () => {
  it("opens at the prices it is given", () => {
    const p = prices(openBook([0.7, 0.2, 0.1], 80));
    expect(p[0]).toBeCloseTo(0.7, 10);
    expect(p[1]).toBeCloseTo(0.2, 10);
    expect(p[2]).toBeCloseTo(0.1, 10);
  });

  it("clamps certainties so every outcome stays tradeable", () => {
    const p = prices(openBook([1, 0], 100));
    expect(p[0]).toBeCloseTo(0.99, 10);
    expect(p[1]).toBeCloseTo(0.01, 10);
  });

  it.each([
    [[0.5], "at least two outcomes"],
    [[0.5, Number.NaN], "non-negative"],
    [[0.5, -0.1], "non-negative"],
  ])("refuses opening prices %j", (probs, message) => {
    expect(() => openBook(probs, 100)).toThrow(message);
  });

  it("refuses a book with no liquidity", () => {
    expect(() => openBook([0.5, 0.5], 0)).toThrow("Liquidity");
  });
});

describe("trading on the book", () => {
  it("charges exactly the stake for the shares it quotes", () => {
    fc.assert(
      fc.property(book, fc.double({ min: 0.01, max: 500, noNaN: true }), (k, spend) => {
        const i = 0;
        const shares = sharesFor(k, i, spend);
        expect(costOf(k, i, shares)).toBeCloseTo(spend, 6);
      }),
    );
  });

  it("raises the price of what you buy and lowers the rest", () => {
    const k = openBook([0.5, 0.3, 0.2], 100);
    const before = prices(k);
    const s = sharesFor(k, 1, 40);
    const after = prices({ b: k.b, q: k.q.map((x, i) => (i === 1 ? x + s : x)) });
    expect(after[1]).toBeGreaterThan(before[1]!);
    expect(after[0]).toBeLessThan(before[0]!);
    expect(after[2]).toBeLessThan(before[2]!);
  });

  it("moves a 100-liquidity evens book to about 70% on a 50-chip back", () => {
    const k = openBook([0.5, 0.5], 100);
    const s = sharesFor(k, 0, 50);
    expect(prices({ b: 100, q: [k.q[0]! + s, k.q[1]!] })[0]).toBeCloseTo(0.697, 3);
  });

  it("charges the same whichever order two trades arrive in", () => {
    const k = openBook([0.4, 0.6], 120);
    const a = costOf(k, 0, 30) + costOf({ b: k.b, q: [k.q[0]! + 30, k.q[1]!] }, 1, 20);
    const b = costOf(k, 1, 20) + costOf({ b: k.b, q: [k.q[0]!, k.q[1]! + 20] }, 0, 30);
    expect(a).toBeCloseTo(b, 10);
  });

  it("gives back exactly what was paid when shares are sold straight back", () => {
    fc.assert(
      fc.property(book, fc.double({ min: 1, max: 200, noNaN: true }), (k, spend) => {
        const s = sharesFor(k, 1, spend);
        const after = { b: k.b, q: k.q.map((x, i) => (i === 1 ? x + s : x)) };
        expect(-costOf(after, 1, -s)).toBeCloseTo(spend, 6);
      }),
    );
  });

  it("buys nothing for nothing", () => {
    expect(sharesFor(openBook([0.5, 0.5], 100), 0, 0)).toBe(0);
  });

  it.each([
    [2, 10, "No such outcome"],
    [-1, 10, "No such outcome"],
    [0, -5, "positive number of chips"],
    [0, Number.POSITIVE_INFINITY, "positive number of chips"],
  ])("refuses outcome %i with spend %d", (outcome, spend, message) => {
    expect(() => sharesFor(openBook([0.5, 0.5], 100), outcome, spend)).toThrow(message);
  });

  it("refuses non-finite share counts", () => {
    expect(() => costOf(openBook([0.5, 0.5], 100), 0, Number.NaN)).toThrow("finite");
  });

  it("refuses books with non-finite shares", () => {
    expect(() => cost({ b: 10, q: [0, Number.POSITIVE_INFINITY] })).toThrow("finite");
  });
});

describe("the house's worst case", () => {
  it("is b ln 2 on an evens binary book", () => {
    expect(worstCase(openBook([0.5, 0.5], 100))).toBeCloseTo(100 * Math.log(2), 10);
  });

  it("is never exceeded by a trader who backs the winner with everything", () => {
    const k = openBook([0.5, 0.5], 100);
    let q = k.q.slice();
    let paid = 0;
    let shares = 0;
    for (let i = 0; i < 50; i++) {
      const s = sharesFor({ b: 100, q }, 0, 40);
      q = [q[0]! + s, q[1]!];
      paid += 40;
      shares += s;
    }
    expect(shares - paid).toBeLessThanOrEqual(worstCase(k) + 1e-9);
  });
});
