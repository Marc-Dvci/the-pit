import { describe, expect, it } from "vitest";
import { SETTLED_NO, SETTLED_YES } from "../src/core/copy";
import { openBook } from "../src/core/lmsr";
import { COUNT_RANGES } from "../src/core/oracle";
import type { Market, Position } from "../src/core/model";
import { emptyPosition, cashOut, placeBet, tapeLine } from "../src/core/trade";
import { card, positionView, tape, varied, walletView } from "../src/app/views";
import { NOW, counter, market, purse } from "./fixtures";

/** A back of `pence` on the first outcome of a market, placed the way the service places one. */
const bet = (m: Market, over: Partial<Parameters<typeof placeBet>[0]> = {}) =>
  placeBet({
    market: m,
    wallet: purse(),
    position: emptyPosition(m.id, "acc-1", m.outcomes.length),
    outcome: 0,
    pence: 5000,
    insider: false,
    side: "back",
    now: NOW,
    ids: counter("e"),
    ...over,
  });

const history = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ t: NOW, p: [i / 100, 1 - i / 100] }));

describe("a market card", () => {
  it.each([
    [0.5, "Evens", "evens"],
    [0.2, "4/1", "odds-against"],
    [0.8, "1/4", "odds-on"],
  ])("shows a %f price as %s, which is %s", (p, odds, side) => {
    const c = card(
      market({
        book: openBook([p, 1 - p], 100),
        house: { p: [p, 1 - p], sample: 10, note: "Clive", at: NOW },
      }),
    );
    expect(c.outcomes[0]).toMatchObject({ label: "Yes", percent: Math.round(p * 100), odds, side });
    expect(c.outcomes[0]!.p).toBeCloseTo(p, 10);
  });

  it("shows Clive's line next to each outcome", () => {
    const c = card(
      market({
        book: openBook([0.5, 0.5], 100),
        house: { p: [0.3, 0.7], sample: 10, note: "Clive", at: NOW },
      }),
    );
    expect(c.outcomes.map((o) => o.house)).toEqual([0.3, 0.7]);
  });

  it("gives each row of the floor its own remark until the remarks run out", () => {
    const gloomy = Array.from({ length: 5 }, (_, i) =>
      card(
        market({
          id: `m-${i}`,
          book: openBook([0.3, 0.7], 100),
          house: { p: [0.7, 0.3], sample: 10, note: "Clive", at: NOW },
        }),
      ),
    );
    const lines = varied(gloomy).map((c) => c.inside.line);
    expect(new Set(lines).size).toBe(5);
    expect(lines[0]).toBe(gloomy[0]!.inside.line);
  });

  it("reports the room against Clive on the outcome where they disagree most, as keener", () => {
    // The room prices Yes at 50 per cent and Clive at 30: twenty points keener on Yes.
    const c = card(
      market({
        book: openBook([0.5, 0.5], 100),
        house: { p: [0.3, 0.7], sample: 10, note: "Clive", at: NOW },
      }),
    );
    expect(c.inside.outcome).toBe(0);
    expect(c.inside.points).toBe(20);
    expect(c.inside.line).toContain("far keener than Clive");
  });

  it("reports the room as gloomier when it prices an outcome below Clive", () => {
    const c = card(
      market({
        book: openBook([0.5, 0.5], 100),
        house: { p: [0.7, 0.3], sample: 10, note: "Clive", at: NOW },
      }),
    );
    expect(c.inside.points).toBe(-20);
    expect(c.inside.line).toContain("gloomier");
  });

  it("says the room agrees with Clive when the gap is under five points", () => {
    const c = card(
      market({
        book: openBook([0.5, 0.5], 100),
        house: { p: [0.48, 0.52], sample: 10, note: "Clive", at: NOW },
        trades: 3,
      }),
    );
    expect(Math.abs(c.inside.points)).toBeLessThan(5);
    expect(c.inside.line).toBe("The room agrees with Clive. For once.");
  });

  it("does not claim the room agrees when nobody in it has bet", () => {
    const c = card(market({ trades: 0 }));
    expect(c.inside.line).toBe("No bets yet. Clive is talking to himself.");
  });

  it("charts the last forty price points, and all of them when there are fewer", () => {
    const long = card(market({ history: history(50) }));
    expect(long.spark).toHaveLength(40);
    expect(long.spark).toEqual(Array.from({ length: 40 }, (_, i) => (i + 10) / 100));
    expect(card(market({ history: history(5) })).spark).toHaveLength(5);
  });

  it.each([
    ["a settled Yes", { status: "settled" as const, winner: 0, settledAt: NOW }, SETTLED_YES],
    ["a settled No", { status: "settled" as const, winner: 1, settledAt: NOW }, SETTLED_NO],
  ])("gives %s a settle line from the room's own wording", (_name, over, lines) => {
    const c = card(market(over));
    expect(lines).toContain(c.settleLine);
    expect(c.winner).toBe(over.winner);
    expect(c.settledAt).toBe(NOW);
  });

  it("names the winning range on a settled range market, with its note", () => {
    const c = card(
      market({
        outcomes: COUNT_RANGES,
        status: "settled",
        winner: 2,
        settleNote: "Counted 4.",
        settledAt: NOW,
      }),
    );
    expect(c.settleLine).toBe('Settled on "3–5". Counted 4.');
  });

  it("says a voided book refunded everyone", () => {
    const c = card(market({ status: "void" }));
    expect(c.settleLine).toBe(
      "Stewards' enquiry: the goalposts moved. All stakes refunded. Nobody won, which is very British.",
    );
  });

  it("gives an open book no settle line", () => {
    expect(card(market()).settleLine).toBe("");
  });

  it("carries the subject, volume and demo flag through to the card", () => {
    const c = card(
      market({
        kind: "release",
        subject: {
          versionId: "10100",
          versionName: "Brolly 2.8",
          projectKey: "BRL",
          deadline: NOW,
        },
        volume: 12_000,
        trades: 4,
        demo: true,
        insiders: ["acc-1", "acc-2"],
      }),
    );
    expect(c).toMatchObject({
      kind: "release",
      versionName: "Brolly 2.8",
      projectKey: "BRL",
      volume: 12_000,
      trades: 4,
      demo: true,
      insiders: 2,
    });
    expect(c.houseNote).toBe("Clive");
  });
});

describe("a position", () => {
  it("is null when there is no position or it has never traded", () => {
    const m = market();
    expect(positionView(m, null)).toBeNull();
    expect(positionView(m, emptyPosition(m.id, "acc-1", 2))).toBeNull();
  });

  it("values an open position at what cashing out would pay, above zero and below what it pays if it wins", () => {
    const r = bet(market());
    const view = positionView(r.market, r.position)!;
    expect(view.cashValue).toBeGreaterThan(0);
    expect(view.cashValue).toBeLessThan(Math.max(...view.returns));
    const out = cashOut({
      market: r.market,
      wallet: r.wallet,
      position: r.position,
      insider: false,
      now: NOW,
      ids: counter("c"),
    });
    expect(view.cashValue).toBe(out.trade.pence);
  });

  it("is worth nothing to cash out once its book has settled", () => {
    const r = bet(market());
    const view = positionView({ ...r.market, status: "settled", winner: 0 }, r.position)!;
    expect(view.cashValue).toBe(0);
    expect(view.returns[0]).toBe(Math.floor(r.position.shares[0]! * 100));
  });

  it("says what each outcome pays, rounded down to the penny, and carries the stakes", () => {
    const position: Position = {
      ...emptyPosition("m-1", "acc-1", 2),
      shares: [12.3456, 0],
      staked: 1000,
      returned: 200,
      trades: 1,
      insider: true,
    };
    const view = positionView(market(), position)!;
    expect(view.returns).toEqual([1234, 0]);
    expect(view.staked).toBe(1000);
    expect(view.returned).toBe(200);
    expect(view.insider).toBe(true);
    expect(view.shares).toEqual([12.3456, 0]);
  });
});

describe("the tape", () => {
  it("keeps trades on known markets and drops the rest", () => {
    const m = market();
    const r1 = bet(m);
    const r2 = bet(market({ id: "gone" }));
    const items = tape([r1.trade, r2.trade], new Map([[m.id, m]]));
    expect(items).toEqual([
      {
        id: r1.trade.id,
        at: NOW,
        text: tapeLine(r1.trade, m),
        kind: "back",
        insider: false,
        marketId: m.id,
      },
    ]);
    expect(items[0]!.text).toContain("Priya backs BRL-7 · 50 chips");
  });

  it("returns nothing when none of the trades' markets is known", () => {
    const r = bet(market());
    expect(tape([r.trade], new Map())).toEqual([]);
  });

  it("marks an insider's trade as one", () => {
    const m = market();
    const r = bet(m, { insider: true });
    expect(tape([r.trade], new Map([[m.id, m]]))[0]!.insider).toBe(true);
  });
});

describe("a wallet for the screens", () => {
  it("shows the chips and keeps the id, name and kind", () => {
    expect(walletView(purse())).toEqual({
      id: "acc-1",
      name: "Priya",
      kind: "human",
      pence: 100_000,
      chips: "1,000",
    });
  });

  it.each([
    [100_000, "1,000"],
    [100_050, "1,000.5"],
    [12_345, "123.45"],
    [123_456_789, "1,234,567.89"],
    [50, "0.5"],
    [1, "0.01"],
    [0, "0"],
  ])("shows %i pence as %s chips", (pence, chips) => {
    expect(walletView(purse({ pence })).chips).toBe(chips);
  });

  it("keeps an agent's kind", () => {
    expect(walletView(purse({ kind: "agent", principal: "acc-1" })).kind).toBe("agent");
  });
});
