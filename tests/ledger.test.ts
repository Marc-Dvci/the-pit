import { describe, expect, it } from "vitest";
import fc from "fast-check";
import {
  type Entry,
  chipsToPence,
  formatChips,
  post,
  reconcile,
  trialBalance,
  validEntry,
  wallet,
} from "../src/core/ledger";

const entry = (over: Partial<Entry> = {}): Entry => ({
  id: "e1",
  at: "2026-12-14T09:00:00.000Z",
  kind: "stake",
  from: wallet("a"),
  to: "house",
  pence: 500,
  memo: "Backed it",
  ...over,
});

describe("posting entries", () => {
  it("moves pence from one account to another", () => {
    const b = post({ "wallet:a": 1000 }, [entry()]);
    expect(b["wallet:a"]).toBe(500);
    expect(b.house).toBe(500);
  });

  it("keeps the trial balance at zero for any sequence of floats and stakes", () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            who: fc.constantFrom("a", "b", "c"),
            pence: fc.integer({ min: 1, max: 5000 }),
          }),
          {
            maxLength: 40,
          },
        ),
        (moves) => {
          let balances = {};
          for (const [i, m] of moves.entries()) {
            balances = post(balances, [
              entry({
                id: `f${i}`,
                kind: "float",
                from: "treasury",
                to: wallet(m.who),
                pence: m.pence,
                memo: "Float",
              }),
              entry({ id: `s${i}`, from: wallet(m.who), pence: Math.ceil(m.pence / 2) }),
            ]);
          }
          expect(trialBalance(balances)).toBe(0);
        },
      ),
    );
  });

  it("refuses to overdraw a wallet, with a line about credit", () => {
    expect(() => post({ "wallet:a": 100 }, [entry()])).toThrow("does not extend credit");
  });

  it("refuses to overdraw an escrow", () => {
    expect(() =>
      post({}, [entry({ from: "escrow:bounty:1", to: wallet("a"), memo: "Bounty paid" })]),
    ).toThrow("escrow cannot pay out more than it holds");
  });

  it("lets the house and the treasury run negative", () => {
    const b = post({}, [
      entry({ from: "house", to: wallet("a"), memo: "Payout" }),
      entry({ id: "e2", from: "treasury", to: wallet("a"), memo: "Float" }),
    ]);
    expect(b.house).toBe(-500);
    expect(b.treasury).toBe(-500);
  });

  it.each([
    [{ pence: 0 }, "positive whole number"],
    [{ pence: 10.5 }, "positive whole number"],
    [{ to: wallet("a") }, "two different accounts"],
    [{ memo: "  " }, "says what it was for"],
  ])("refuses a malformed entry %j", (over, message) => {
    expect(validEntry(entry(over as Partial<Entry>))).toContain(message);
    expect(() => post({ "wallet:a": 10_000 }, [entry(over as Partial<Entry>)])).toThrow(message);
  });
});

describe("reconciling the books", () => {
  const journal = [
    entry({
      id: "1",
      kind: "float",
      from: "treasury",
      to: wallet("a"),
      pence: 1000,
      memo: "Float",
    }),
    entry({ id: "2", at: "2026-12-14T10:00:00.000Z" }),
  ];

  it("balances when the stored wallets match the journal", () => {
    const r = reconcile(journal, { "wallet:a": 500 });
    expect(r).toEqual({ balanced: true, total: 0, mismatches: [] });
  });

  it("names the account that disagrees with the journal", () => {
    const r = reconcile(journal, { "wallet:a": 700 });
    expect(r.balanced).toBe(false);
    expect(r.mismatches).toEqual([{ account: "wallet:a", journal: 500, stored: 700 }]);
  });

  it("reads entries in time order whatever order they are stored in", () => {
    expect(reconcile([...journal].reverse(), { "wallet:a": 500 }).balanced).toBe(true);
  });
});

describe("formatting chips", () => {
  it.each([
    [0, "0"],
    [100, "1"],
    [123456, "1,234.56"],
    [-250, "−2.50"],
  ])("shows %d pence as %s", (pence, text) => {
    expect(formatChips(pence)).toBe(text);
  });

  it("converts chips to whole pence", () => {
    expect(chipsToPence(12.345)).toBe(1235);
  });
});
