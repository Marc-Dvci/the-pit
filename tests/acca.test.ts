import { describe, expect, it } from "vitest";
import {
  ACCA,
  accaOdds,
  accaReturns,
  combined,
  legs,
  placeAcca,
  quoteAcca,
  resolveAcca,
  type Acca,
} from "../src/core/acca";
import { PENCE } from "../src/core/ledger";
import { openBook } from "../src/core/lmsr";
import type { Market } from "../src/core/model";
import { counter, market, NOW, purse } from "./fixtures";

const at = (p: number, id: string, over: Partial<Market> = {}) =>
  market({ id, question: `Book ${id}?`, book: openBook([p, 1 - p], 100), ...over });

describe("pricing an accumulator", () => {
  it("multiplies the decimal prices and takes Clive's ten per cent", () => {
    expect(combined([0.5, 0.5])).toBeCloseTo(0.9 * 4, 10);
    expect(combined([0.25, 0.5, 0.8])).toBeCloseTo(0.9 * 4 * 2 * 1.25, 10);
  });

  it("is one for no selections and refuses a price outside (0, 1)", () => {
    expect(combined([])).toBe(1);
    expect(() => combined([0.5, 1])).toThrow("strictly between 0 and 1");
    expect(() => combined([0])).toThrow("strictly between 0 and 1");
  });

  it.each([
    [2, "Evens"],
    [3.6, "5/2"],
    [101, "100/1"],
    [248.4, "247/1"],
    [1, "No price"],
  ])("shows decimal %s as %s", (decimal, label) => {
    expect(accaOdds(decimal)).toBe(label);
  });

  it("caps the return at a thousand chips", () => {
    expect(accaReturns(50 * PENCE, 4)).toBe(200 * PENCE);
    expect(accaReturns(50 * PENCE, 400)).toBe(ACCA.maxReturn);
  });

  it.each([
    [2, "Double"],
    [3, "Treble"],
    [4, "4-fold accumulator"],
    [6, "6-fold accumulator"],
  ])("calls %s selections a %s", (n, name) => {
    expect(legs(n)).toBe(name);
  });
});

describe("quoting an accumulator", () => {
  const a = at(0.5, "a");
  const b = at(0.4, "b");

  it("prices from the room's current prices and states the return", () => {
    const q = quoteAcca(
      [
        { market: a, outcome: 0 },
        { market: b, outcome: 1 },
      ],
      10 * PENCE,
      NOW,
    );
    expect(q.legs.map((l) => l.label)).toEqual(["Yes", "No"]);
    expect(q.decimal).toBeCloseTo(0.9 * (1 / 0.5) * (1 / 0.6), 6);
    expect(q.returns).toBe(Math.floor(10 * PENCE * q.decimal));
    expect(q.capped).toBe(false);
  });

  it("says when the payout cap bites", () => {
    const long = [0.05, 0.05, 0.05].map((p, i) => ({ market: at(p, `l${i}`), outcome: 0 }));
    const q = quoteAcca(long, 50 * PENCE, NOW);
    expect(q.returns).toBe(ACCA.maxReturn);
    expect(q.capped).toBe(true);
  });

  it.each([
    ["one selection", () => [{ market: a, outcome: 0 }], "at least two"],
    [
      "seven selections",
      () => Array.from({ length: 7 }, (_, i) => ({ market: at(0.5, `s${i}`), outcome: 0 })),
      "at most 6",
    ],
    [
      "the same book twice",
      () => [
        { market: a, outcome: 0 },
        { market: a, outcome: 1 },
      ],
      "different book",
    ],
    [
      "a settled book",
      () => [
        { market: a, outcome: 0 },
        { market: at(0.5, "c", { status: "settled", winner: 0 }), outcome: 0 },
      ],
      "has closed",
    ],
    [
      "a book past its close",
      () => [
        { market: a, outcome: 0 },
        { market: at(0.5, "d", { closesAt: "2026-12-01T00:00:00.000Z" }), outcome: 0 },
      ],
      "has closed",
    ],
    [
      "an outcome the book does not have",
      () => [
        { market: a, outcome: 0 },
        { market: b, outcome: 2 },
      ],
      "No such outcome",
    ],
    [
      "two near-certainties",
      () => [
        { market: at(0.97, "e"), outcome: 0 },
        { market: at(0.97, "f"), outcome: 0 },
      ],
      "Clive's cut would eat",
    ],
  ])("refuses %s", (_name, picks, message) => {
    expect(() => quoteAcca(picks(), 10 * PENCE, NOW)).toThrow(message);
  });

  it("refuses a responder's own incident and an insider's own work", () => {
    const flash = at(0.5, "flash", { lockedOut: ["acc-1"] });
    expect(() =>
      quoteAcca(
        [
          { market: a, outcome: 0 },
          { market: flash, outcome: 0 },
        ],
        10 * PENCE,
        NOW,
        { id: "acc-1" },
      ),
    ).toThrow("working one of these incidents");
    expect(() =>
      quoteAcca(
        [
          { market: a, outcome: 0 },
          { market: b, outcome: 0 },
        ],
        10 * PENCE,
        NOW,
        { id: "acc-1", insiderOn: new Set(["b"]) },
      ),
    ).toThrow("Your own work cannot go in an accumulator");
  });

  it("refuses a stake that is not a positive whole number of pence", () => {
    expect(() =>
      quoteAcca(
        [
          { market: a, outcome: 0 },
          { market: b, outcome: 0 },
        ],
        0,
        NOW,
      ),
    ).toThrow("positive number of chips");
  });
});

describe("placing an accumulator", () => {
  const picks = () => [
    { market: at(0.5, "a"), outcome: 0 },
    { market: at(0.5, "b"), outcome: 0 },
  ];
  const base = { wallet: purse(), openAccas: 0, insiderOn: new Set<string>(), now: NOW };

  it("moves the stake from the wallet to the house and records fixed odds", () => {
    const r = placeAcca({ ...base, picks: picks(), pence: 20 * PENCE, ids: counter("x") });
    expect(r.wallet.pence).toBe(purse().pence - 20 * PENCE);
    expect(r.entries).toEqual([
      expect.objectContaining({
        kind: "acca",
        from: "wallet:acc-1",
        to: "house",
        pence: 20 * PENCE,
      }),
    ]);
    expect(r.acca).toMatchObject({
      status: "open",
      traderId: "acc-1",
      pence: 20 * PENCE,
      version: 1,
    });
    expect(r.acca.decimal).toBeCloseTo(3.6, 6);
    expect(r.entries[0]!.memo).toBe("Double at 5/2");
  });

  it.each([
    ["below a chip", 50, "minimum stake"],
    ["above fifty chips", 51 * PENCE, "accumulator is 50 chips"],
  ])("refuses a stake %s", (_n, pence, message) => {
    expect(() => placeAcca({ ...base, picks: picks(), pence, ids: counter() })).toThrow(message);
  });

  it("refuses more than the wallet holds", () => {
    expect(() =>
      placeAcca({
        ...base,
        wallet: purse({ pence: 5 * PENCE }),
        picks: picks(),
        pence: 10 * PENCE,
        ids: counter(),
      }),
    ).toThrow("Insufficient chips");
  });

  it("refuses a fourth running accumulator", () => {
    expect(() =>
      placeAcca({ ...base, openAccas: 3, picks: picks(), pence: 10 * PENCE, ids: counter() }),
    ).toThrow("Let one land first");
  });

  it("refuses when the combined price moved more than ten per cent since the quote", () => {
    expect(() =>
      placeAcca({ ...base, picks: picks(), pence: 10 * PENCE, seen: 3.0, ids: counter() }),
    ).toThrow("prices moved");
    expect(
      placeAcca({ ...base, picks: picks(), pence: 10 * PENCE, seen: 3.5, ids: counter() }).acca
        .status,
    ).toBe("open");
  });
});

describe("settling an accumulator", () => {
  const ids = () => counter("s");
  function slip(): Acca {
    return placeAcca({
      picks: [
        { market: at(0.5, "a"), outcome: 0 },
        { market: at(0.5, "b"), outcome: 0 },
        { market: at(0.8, "c"), outcome: 1 },
      ],
      wallet: purse(),
      pence: 10 * PENCE,
      openAccas: 0,
      insiderOn: new Set(),
      now: NOW,
      ids: counter("p"),
    }).acca;
  }
  const books = (over: Record<string, Partial<Market>>) =>
    new Map(["a", "b", "c"].map((id) => [id, market({ id, ...(over[id] ?? {}) })]));

  it("waits while a leg is open and none has lost, without a new version", () => {
    const a = slip();
    const r = resolveAcca(a, books({ a: { status: "settled", winner: 0 } }), NOW, ids());
    expect(r.acca.status).toBe("open");
    expect(r.acca.legs.map((l) => l.result)).toEqual(["won", "open", "open"]);
    expect(r.entries).toEqual([]);
    expect(resolveAcca(a, books({}), NOW, ids()).acca).toBe(a);
  });

  it("loses the lot as soon as one leg loses, even with others open", () => {
    const r = resolveAcca(slip(), books({ c: { status: "settled", winner: 0 } }), NOW, ids());
    expect(r.acca.status).toBe("lost");
    expect(r.acca.paid).toBe(0);
    expect(r.entries).toEqual([]);
  });

  it("pays the stake times the fixed price when every leg lands", () => {
    const a = slip();
    const r = resolveAcca(
      a,
      books({
        a: { status: "settled", winner: 0 },
        b: { status: "settled", winner: 0 },
        c: { status: "settled", winner: 1 },
      }),
      NOW,
      ids(),
    );
    expect(r.acca.status).toBe("won");
    expect(r.acca.paid).toBe(Math.floor(a.pence * a.decimal));
    expect(r.entries).toEqual([
      expect.objectContaining({
        kind: "acca-paid",
        from: "house",
        to: "wallet:acc-1",
        pence: r.acca.paid,
      }),
    ]);
  });

  it("drops a void leg and pays the rest at their own prices", () => {
    const a = slip();
    const r = resolveAcca(
      a,
      books({
        a: { status: "settled", winner: 0 },
        b: { status: "void" },
        c: { status: "settled", winner: 1 },
      }),
      NOW,
      ids(),
    );
    expect(r.acca.status).toBe("won");
    expect(r.acca.paid).toBe(
      Math.max(a.pence, Math.floor(a.pence * combined([a.legs[0]!.p, a.legs[2]!.p]))),
    );
    expect(r.acca.legs[1]!.result).toBe("void");
  });

  it("refunds the stake when every leg is void, including a book that no longer exists", () => {
    const a = slip();
    const markets = books({ a: { status: "void" }, b: { status: "void" } });
    markets.delete("c");
    const r = resolveAcca(a, markets, NOW, ids());
    expect(r.acca.status).toBe("void");
    expect(r.entries).toEqual([expect.objectContaining({ kind: "refund", pence: a.pence })]);
  });

  it("never touches an accumulator that has already settled", () => {
    const done = { ...slip(), status: "won" as const };
    expect(resolveAcca(done, books({}), NOW, ids())).toEqual({ acca: done, entries: [] });
  });
});
