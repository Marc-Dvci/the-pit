import { describe, expect, it } from "vitest";
import { filingText, insideViewLine, pick, raceCall, settleLine } from "../src/core/copy";
import { brier, formGuide, formNote } from "../src/core/scoring";
import {
  addDays,
  dayIn,
  daysBetween,
  endOfDay,
  isoWeek,
  zoneOffsetMinutes,
} from "../src/core/time";
import { isStale, isZombie, zombieComment, ZOMBIE } from "../src/core/zombie";
import { openBook } from "../src/core/lmsr";
import { emptyPosition, placeBet } from "../src/core/trade";
import type { Trade } from "../src/core/model";
import { NOW, counter, market, purse } from "./fixtures";

describe("the Brier score", () => {
  it.each([
    [[1, 0], 0, 0],
    [[0, 1], 0, 2],
    [[0.5, 0.5], 0, 0.5],
    [[0.7, 0.3], 1, 0.98],
  ])("scores belief %j on outcome %i as %d", (belief, winner, score) => {
    expect(brier(belief, winner)).toBeCloseTo(score, 12);
  });
});

describe("the form guide", () => {
  it("ranks by calibration, counts profit and open books, and flags insiders", () => {
    const settled = market({ id: "s", status: "settled", winner: 0 });
    const open = market({ id: "o" });
    const rows = formGuide({
      wallets: [
        purse({ id: "a", name: "Ann" }),
        purse({ id: "b", name: "Bob" }),
        purse({ id: "c", name: "Cat", kind: "agent" }),
        purse({ id: "d", name: "Dormant" }),
      ],
      markets: [settled, open],
      positions: [
        {
          ...emptyPosition("s", "a", 2),
          shares: [80, 0],
          staked: 5000,
          belief: [0.9, 0.1],
          trades: 1,
        },
        {
          ...emptyPosition("s", "b", 2),
          shares: [0, 60],
          staked: 3000,
          belief: [0.4, 0.6],
          trades: 2,
          insider: true,
        },
        {
          ...emptyPosition("o", "c", 2),
          shares: [20, 0],
          staked: 1000,
          belief: [0.6, 0.4],
          trades: 1,
        },
        { ...emptyPosition("o", "a", 2), trades: 0 },
      ],
    });
    expect(rows.map((r) => r.name)).toEqual(["Ann", "Bob", "Cat"]);
    expect(rows[0]).toEqual(expect.objectContaining({ settled: 1, brier: 0.02, pnl: 3000 }));
    expect(rows[1]).toEqual(expect.objectContaining({ brier: 0.72, pnl: -3000, insiderTrades: 1 }));
    expect(rows[2]).toEqual(expect.objectContaining({ brier: null, open: 1, kind: "agent" }));
  });

  it.each([
    [null, "Unraced"],
    [0.1, "Sharp"],
    [0.3, "Reliable"],
    [0.5, "Better than a coin"],
    [0.9, "Bold"],
  ])("describes a Brier of %s", (b, words) => {
    expect(
      formNote({
        traderId: "x",
        name: "x",
        kind: "human",
        settled: 1,
        brier: b,
        pnl: 0,
        open: 0,
        insiderTrades: 0,
      }),
    ).toContain(words);
  });
});

describe("The Pit's voice", () => {
  it("picks the same line for the same seed", () => {
    expect(pick(["a", "b", "c"], "seed")).toBe(pick(["a", "b", "c"], "seed"));
  });

  it("files an insider trade with the name, role, stake and price move", () => {
    const r = placeBet({
      market: market(),
      wallet: purse(),
      position: emptyPosition("m-1", "acc-1", 2),
      outcome: 1,
      pence: 4000,
      insider: true,
      side: "lay",
      now: NOW,
      ids: counter(),
    });
    const text = filingText(r.trade, r.market, "the assignee");
    expect(text).toMatch(
      /^INSIDER FILING\. Priya, the assignee, laid 40 chips against it\. The market's view of it happening went from 50% to 3\d%\./,
    );
  });

  it("files backs, ranged backs and cash-outs in their own words", () => {
    const base: Trade = {
      id: "t",
      at: NOW,
      marketId: "m-1",
      traderId: "a",
      traderName: "Ann",
      traderKind: "human",
      side: "back",
      outcome: 0,
      pence: 2000,
      shares: 30,
      before: [0.5, 0.5],
      after: [0.6, 0.4],
      insider: true,
    };
    expect(filingText(base, market(), "the assignee")).toContain("backed it with 20 chips");
    expect(filingText({ ...base, side: "cash-out" }, market(), "the assignee")).toContain(
      "cashed out of this book for 20 chips.",
    );
    const ranged = market({ outcomes: [{ label: "0" }, { label: "1+" }, { label: "lots" }] });
    expect(
      filingText(
        { ...base, before: [0.3, 0.3, 0.4], after: [0.4, 0.3, 0.3] },
        ranged,
        "on the rota",
      ),
    ).toContain('backed "0" with 20 chips');
  });

  it("describes a settled, void and unsettled book", () => {
    expect(settleLine(market({ status: "settled", winner: 0 }))).not.toBe("");
    expect(settleLine(market({ status: "void" }))).toContain("very British");
    expect(settleLine(market())).toBe("");
    expect(
      settleLine(
        market({
          status: "settled",
          winner: 1,
          outcomes: [{ label: "a" }, { label: "b" }, { label: "c" }],
          settleNote: "2 matched.",
        }),
      ),
    ).toBe('Settled on "b". 2 matched.');
  });

  it.each([
    [
      0.73,
      0.19,
      "In Progress",
      "BRL-1 is drifting like a shopping trolley, out from 4/11 to 9/2. The ticket still says In Progress.",
    ],
    [0.73, 0.19, undefined, "BRL-1 is drifting like a shopping trolley, out from 4/11 to 9/2."],
    [
      0.5,
      0.38,
      "In Progress",
      "BRL-1 is easing, evens out to 13/8. Somebody in the paddock has seen something.",
    ],
    [0.5, 0.54, "In Progress", "BRL-1 is going nowhere at 5/6. Much like the ticket."],
    [0.4, 0.55, "To Do", "BRL-1 is shortening, 6/4 in to 5/6. Somebody has seen it working."],
    [
      0.3,
      0.8,
      "To Do",
      "BRL-1 is steaming in, 9/4 in to 1/4. The ticket says To Do. The money says done.",
    ],
    [0.3, 0.8, undefined, "BRL-1 is steaming in, 9/4 in to 1/4. The money says done."],
  ])("calls a book that moved from %s to %s like a race (status %s)", (from, to, status, line) => {
    expect(raceCall("BRL-1", from, to, status)).toBe(line);
  });

  it("calls the edges of each band the same way every time", () => {
    expect(raceCall("X", 0.5, 0.25)).toContain("drifting");
    expect(raceCall("X", 0.5, 0.42)).toContain("easing");
    expect(raceCall("X", 0.5, 0.43)).toContain("going nowhere");
    expect(raceCall("X", 0.5, 0.57)).toContain("going nowhere");
    expect(raceCall("X", 0.5, 0.58)).toContain("shortening");
    expect(raceCall("X", 0.5, 0.75)).toContain("steaming in");
    expect(raceCall("X", 0, 1)).toBe("X is steaming in, 100/1 in to 1/100. The money says done.");
  });

  it("reads the inside view in words", () => {
    expect(insideViewLine(2, "Yes")).toContain("agrees with Clive");
    expect(insideViewLine(-30, "Yes")).toContain("far gloomier");
    expect(insideViewLine(12, "Yes")).toContain("rather keener");
  });
});

describe("time", () => {
  it("labels ISO weeks across a year boundary", () => {
    expect(isoWeek("2026-12-14T09:00:00.000Z")).toBe("2026-W51");
    expect(isoWeek("2027-01-01T09:00:00.000Z")).toBe("2026-W53");
    expect(isoWeek("2027-01-04T09:00:00.000Z")).toBe("2027-W01");
  });

  it("finds the end of a due day in the site's time zone, summer and winter", () => {
    expect(endOfDay("2026-12-18", "Europe/London")).toBe("2026-12-18T23:59:59.000Z");
    expect(endOfDay("2026-07-10", "Europe/London")).toBe("2026-07-10T22:59:59.000Z");
    expect(endOfDay("2026-12-18", "America/Los_Angeles")).toBe("2026-12-19T07:59:59.000Z");
    expect(endOfDay("2026-12-18")).toBe("2026-12-18T23:59:59.000Z");
    expect(() => endOfDay("18/12/2026")).toThrow("YYYY-MM-DD");
  });

  it("reads offsets, days and calendar days", () => {
    expect(zoneOffsetMinutes(Date.parse("2026-07-01T12:00:00Z"), "Europe/Paris")).toBe(120);
    expect(dayIn("2026-12-18T23:30:00.000Z", "Europe/Paris")).toBe("2026-12-19");
    expect(addDays(NOW, 2)).toBe("2026-12-16T09:00:00.000Z");
    expect(daysBetween(NOW, "2026-12-15T21:00:00.000Z")).toBe(1.5);
  });
});

describe("the zombie sweep", () => {
  const ever = (over = {}) =>
    market({
      kind: "ever",
      book: openBook([0.03, 0.97], 100),
      openedAt: "2026-11-01T09:00:00.000Z",
      house: { p: [0.03, 0.97], sample: 9, note: "", at: NOW },
      history: [{ t: "2026-11-01T09:00:00.000Z", p: [0.03, 0.97] }],
      ...over,
    });

  it("calls a ticket stale after 60 untouched days", () => {
    expect(isStale(addDays(NOW, -ZOMBIE.staleDays), NOW)).toBe(true);
    expect(isStale(addDays(NOW, -59), NOW)).toBe(false);
  });

  it("flags a book that has stayed under 5% for 14 days", () => {
    expect(isZombie(ever(), NOW)).toBe(true);
  });

  it("leaves alone a book that rose above 5% in the run, a new book, a noticed one and other kinds", () => {
    expect(
      isZombie(
        ever({
          history: [
            { t: "2026-11-01T09:00:00.000Z", p: [0.03, 0.97] },
            { t: "2026-12-10T09:00:00.000Z", p: [0.2, 0.8] },
          ],
        }),
        NOW,
      ),
    ).toBe(false);
    expect(isZombie(ever({ openedAt: "2026-12-10T09:00:00.000Z" }), NOW)).toBe(false);
    expect(isZombie(ever({ zombieNoticeAt: NOW }), NOW)).toBe(false);
    expect(isZombie(ever({ kind: "due" }), NOW)).toBe(false);
    expect(isZombie(ever({ book: openBook([0.4, 0.6], 100) }), NOW)).toBe(false);
  });

  it("proposes closing, with dignity", () => {
    expect(zombieComment(ever())).toContain("closing it, with dignity");
  });
});
