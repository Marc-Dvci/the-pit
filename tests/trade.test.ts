import { describe, expect, it } from "vitest";
import { post, trialBalance } from "../src/core/ledger";
import { prices } from "../src/core/lmsr";
import { COUNT_RANGES } from "../src/core/oracle";
import {
  LIMITS,
  cashOut,
  emptyPosition,
  exposure,
  outcomeFor,
  payout,
  placeBet,
  quote,
  settlementEntries,
  tapeLine,
  voidEntries,
} from "../src/core/trade";
import { NOW, counter, market, purse } from "./fixtures";

const bet = (over: Partial<Parameters<typeof placeBet>[0]> = {}) =>
  placeBet({
    market: market(),
    wallet: purse(),
    position: emptyPosition("m-1", "acc-1", 2),
    outcome: 0,
    pence: 5000,
    insider: false,
    side: "back",
    now: NOW,
    ids: counter("e"),
    ...over,
  });

describe("placing a bet", () => {
  it("takes the stake from the wallet and gives it to the house", () => {
    const r = bet();
    expect(r.wallet.pence).toBe(95_000);
    expect(r.entries).toEqual([
      expect.objectContaining({
        kind: "stake",
        from: "wallet:acc-1",
        to: "house",
        pence: 5000,
        marketId: "m-1",
      }),
    ]);
  });

  it("moves the price towards what was backed and records it on the chart", () => {
    const r = bet();
    expect(prices(r.market.book)[0]).toBeCloseTo(0.697, 3);
    expect(r.market.history.at(-1)).toEqual({ t: NOW, p: r.trade.after });
    expect(r.market.volume).toBe(5000);
    expect(r.market.trades).toBe(1);
    expect(r.market.version).toBe(2);
  });

  it("records the trader's revealed belief and shares on the position", () => {
    const r = bet();
    expect(r.position.shares[0]).toBeCloseTo(r.quote.shares, 12);
    expect(r.position.belief).toEqual(r.trade.after);
    expect(r.position.staked).toBe(5000);
  });

  it("lays by buying the other side", () => {
    const r = bet({ outcome: 1, side: "lay" });
    expect(prices(r.market.book)[1]).toBeGreaterThan(0.6);
    expect(r.entries[0]!.memo).toContain('Laid "No"');
  });

  it("quotes a return of one chip per share", () => {
    const q = quote(market(), 0, 5000);
    expect(q.returns).toBe(Math.floor(q.shares * 100));
    expect(q.odds).toMatch(/\//);
  });

  it.each([
    [{ market: market({ status: "settled" }) }, "This book is closed"],
    [{ now: "2026-12-19T00:00:00.000Z" }, "Betting has closed"],
    [{ market: market({ lockedOut: ["acc-1"] }) }, "working this incident"],
    [
      {
        market: market({ lockedOut: ["acc-1"] }),
        wallet: purse({ id: "agent:acc-1", kind: "agent", principal: "acc-1" }),
      },
      "working this incident",
    ],
    [{ pence: 50 }, "minimum stake"],
    [{ pence: 20_001 }, "maximum stake"],
    [{ wallet: purse({ pence: 100 }) }, "does not extend credit"],
    [
      {
        pence: 1500,
        position: { ...emptyPosition("m-1", "acc-1", 2), staked: 14_000 },
        insider: true,
      },
      "Insiders may have at most 150",
    ],
    [
      { pence: 1500, position: { ...emptyPosition("m-1", "acc-1", 2), staked: 29_000 } },
      "at most 300 chips on one book",
    ],
    [{ seen: 0.6 }, "price moved"],
  ])("refuses %j", (over, message) => {
    expect(() => bet(over as Partial<Parameters<typeof placeBet>[0]>)).toThrow(message);
  });

  it("accepts a bet when the price is still within the slippage limit", () => {
    expect(() => bet({ seen: 0.5 + LIMITS.slippage })).not.toThrow();
  });

  it("refuses a stake that is not a whole number of pence", () => {
    expect(() => quote(market(), 0, 10.5)).toThrow("positive number of chips");
  });

  it("marks an insider position for the form guide", () => {
    expect(bet({ insider: true }).position.insider).toBe(true);
  });

  it("thins old chart points instead of growing without limit", () => {
    const history = Array.from({ length: LIMITS.historyPoints }, (_, i) => ({
      t: new Date(Date.parse("2026-12-01T00:00:00.000Z") + i * 60_000).toISOString(),
      p: [0.5, 0.5],
    }));
    const r = bet({ market: market({ history }) });
    expect(r.market.history.length).toBeLessThan(LIMITS.historyPoints);
    expect(r.market.history.at(-1)!.t).toBe(NOW);
  });
});

describe("cashing out", () => {
  it("returns the stake, less rounding, when the price has not moved", () => {
    const first = bet();
    const out = cashOut({
      market: first.market,
      wallet: first.wallet,
      position: first.position,
      insider: false,
      now: NOW,
      ids: counter("c"),
    });
    expect(out.entries[0]!.pence).toBeGreaterThanOrEqual(4999);
    expect(out.entries[0]!.pence).toBeLessThanOrEqual(5000);
    expect(out.position.shares).toEqual([0, 0]);
    expect(exposure(out.position)).toBeLessThanOrEqual(1);
    expect(prices(out.market.book)[0]).toBeCloseTo(0.5, 9);
  });

  it("returns more after the room has come round to your view", () => {
    const first = bet();
    const crowd = placeBet({
      market: first.market,
      wallet: purse({ id: "acc-2", name: "Tom" }),
      position: emptyPosition("m-1", "acc-2", 2),
      outcome: 0,
      pence: 10_000,
      insider: false,
      side: "back",
      now: NOW,
      ids: counter("t"),
    });
    const out = cashOut({
      market: crowd.market,
      wallet: first.wallet,
      position: first.position,
      insider: false,
      now: NOW,
      ids: counter("c"),
    });
    expect(out.entries[0]!.pence).toBeGreaterThan(5000);
  });

  it("refuses with nothing held or on a closed book", () => {
    const empty = emptyPosition("m-1", "acc-1", 2);
    expect(() =>
      cashOut({
        market: market(),
        wallet: purse(),
        position: empty,
        insider: false,
        now: NOW,
        ids: counter(),
      }),
    ).toThrow("nothing on this book");
    expect(() =>
      cashOut({
        market: market({ status: "void" }),
        wallet: purse(),
        position: empty,
        insider: false,
        now: NOW,
        ids: counter(),
      }),
    ).toThrow("closed");
  });
});

describe("settling and voiding", () => {
  it("pays one chip per winning share and nothing on the losing side", () => {
    const a = bet();
    const b = placeBet({
      market: a.market,
      wallet: purse({ id: "acc-2", name: "Tom" }),
      position: emptyPosition("m-1", "acc-2", 2),
      outcome: 1,
      pence: 3000,
      insider: false,
      side: "lay",
      now: NOW,
      ids: counter("t"),
    });
    const entries = settlementEntries({
      market: b.market,
      positions: [a.position, b.position],
      winner: 0,
      now: NOW,
      ids: counter("p"),
    });
    expect(entries).toHaveLength(1);
    expect(entries[0]).toEqual(
      expect.objectContaining({ to: "wallet:acc-1", from: "house", pence: payout(a.position, 0) }),
    );
  });

  it("never pays a position twice", () => {
    expect(payout({ ...bet().position, settled: true }, 0)).toBe(0);
  });

  it("refunds what was still at risk when a book is void", () => {
    const a = bet();
    expect(
      voidEntries({ market: a.market, positions: [a.position], now: NOW, ids: counter() }),
    ).toEqual([expect.objectContaining({ kind: "refund", to: "wallet:acc-1", pence: 5000 })]);
  });

  it("keeps the books at zero through a full life: float, bets, cash-out, settlement", () => {
    const ids = counter("z");
    let balances = post({}, [
      {
        id: ids(),
        at: NOW,
        kind: "float",
        from: "treasury",
        to: "wallet:acc-1",
        pence: 100_000,
        memo: "Float",
      },
      {
        id: ids(),
        at: NOW,
        kind: "float",
        from: "treasury",
        to: "wallet:acc-2",
        pence: 100_000,
        memo: "Float",
      },
    ]);
    const a = bet({ ids });
    balances = post(balances, a.entries);
    const b = placeBet({
      market: a.market,
      wallet: purse({ id: "acc-2" }),
      position: emptyPosition("m-1", "acc-2", 2),
      outcome: 1,
      pence: 8000,
      insider: false,
      side: "lay",
      now: NOW,
      ids,
    });
    balances = post(balances, b.entries);
    const c = cashOut({
      market: b.market,
      wallet: b.wallet,
      position: b.position,
      insider: false,
      now: NOW,
      ids,
    });
    balances = post(balances, c.entries);
    balances = post(
      balances,
      settlementEntries({
        market: c.market,
        positions: [a.position, c.position],
        winner: 0,
        now: NOW,
        ids,
      }),
    );
    expect(trialBalance(balances)).toBe(0);
    expect(balances["wallet:acc-1"]).toBe(a.wallet.pence + payout(a.position, 0));
  });
});

describe("which side is which", () => {
  it("backs Yes and lays No on a two-outcome book", () => {
    expect(outcomeFor(market(), "back")).toBe(0);
    expect(outcomeFor(market(), "lay")).toBe(1);
  });

  it("needs a range on a ranged book", () => {
    const ranged = market({
      outcomes: COUNT_RANGES,
      house: { p: [0.25, 0.25, 0.25, 0.25], sample: 0, note: "", at: NOW },
    });
    expect(outcomeFor(ranged, "back", 2)).toBe(2);
    expect(() => outcomeFor(ranged, "back")).toThrow("Pick the range");
    expect(() => outcomeFor(ranged, "back", 9)).toThrow("No such outcome");
  });
});

describe("the ticker", () => {
  it("reads like a betting shop tape", () => {
    const r = bet();
    expect(tapeLine(r.trade, r.market)).toBe("Priya backs BRL-7 · 50 chips · 50% → 70%");
  });

  it("shows a lay as a fall in the price the board shows", () => {
    const r = bet({ outcome: 1, side: "lay" });
    expect(tapeLine(r.trade, r.market)).toBe("Priya lays BRL-7 · 50 chips · 50% → 30%");
  });

  it("names the range on a ranged book and cash-outs plainly", () => {
    const ranged = market({
      outcomes: COUNT_RANGES,
      subject: { sprintName: "Sprint 12" },
      house: { p: [0.25, 0.25, 0.25, 0.25], sample: 0, note: "", at: NOW },
    });
    const r = bet({ market: ranged, position: emptyPosition("m-1", "acc-1", 4), outcome: 2 });
    expect(tapeLine(r.trade, r.market)).toContain("backs 3–5 Sprint 12");
    const out = cashOut({
      market: r.market,
      wallet: r.wallet,
      position: r.position,
      insider: false,
      now: NOW,
      ids: counter(),
    });
    expect(tapeLine(out.trade, out.market)).toContain("cashed out of Sprint 12");
  });
});
