import { describe, expect, it } from "vitest";
import { post, trialBalance } from "../src/core/ledger";
import {
  BOUNTY,
  POTATO,
  acceptPotato,
  bountyTotal,
  bouncePotato,
  expirePotato,
  namingRightsHolder,
  passPotato,
  payBounty,
  postBounty,
  sweeten,
  validReleaseName,
  withdrawBounty,
} from "../src/core/rewards";
import { NOW, counter } from "./fixtures";

const later = (hours: number) => new Date(Date.parse(NOW) + hours * 3_600_000).toISOString();

const bounty = () =>
  postBounty({
    id: "b1",
    issueKey: "BRL-9",
    issueSummary: "Upgrade the 2014 cron server, known as Gerald",
    sponsorId: "acc-1",
    sponsorName: "Priya",
    pence: 4000,
    now: NOW,
    ids: counter("e"),
  });

describe("bounties", () => {
  it("escrows the sponsor's chips", () => {
    const { bounty: b, entries } = bounty();
    expect(b.status).toBe("open");
    expect(entries).toEqual([
      expect.objectContaining({ from: "wallet:acc-1", to: "escrow:bounty:b1", pence: 4000 }),
    ]);
  });

  it.each([500, 30_001, 12.5])("refuses a bounty of %d pence", (pence) => {
    expect(() => postBounty({ ...bountyInput(), pence })).toThrow("between 10 and 300 chips");
  });

  it("is sweetened by the house by 5% a whole day, up to double", () => {
    const { bounty: b } = bounty();
    expect(sweeten(b, later(23), counter()).entries).toEqual([]);
    const day = sweeten(b, later(24), counter());
    expect(day.entries[0]).toEqual(expect.objectContaining({ from: "treasury", pence: 200 }));
    expect(bountyTotal(day.bounty)).toBe(4200);
    const month = sweeten(day.bounty, later(24 * 40), counter());
    expect(month.bounty.sweetened).toBe(4000 * BOUNTY.cap);
    expect(sweeten(month.bounty, later(24 * 45), counter()).entries).toEqual([]);
  });

  it("pays everything in escrow to whoever finishes it", () => {
    const { bounty: b } = bounty();
    const s = sweeten(b, later(48), counter());
    const paid = payBounty(s.bounty, "acc-2", later(49), counter());
    expect(paid.bounty.status).toBe("paid");
    expect(paid.entries[0]).toEqual(expect.objectContaining({ to: "wallet:acc-2", pence: 4400 }));
  });

  it("returns the stake when the sponsor finishes it themselves", () => {
    const paid = payBounty(bounty().bounty, "acc-1", later(1), counter());
    expect(paid.bounty.status).toBe("withdrawn");
    expect(paid.entries[0]).toEqual(expect.objectContaining({ to: "wallet:acc-1", pence: 4000 }));
  });

  it("returns the sweetener to the treasury on withdrawal", () => {
    const s = sweeten(bounty().bounty, later(48), counter());
    const w = withdrawBounty(s.bounty, later(49), counter());
    expect(w.entries.map((e) => [e.to, e.pence])).toEqual([
      ["wallet:acc-1", 4000],
      ["treasury", 400],
    ]);
    expect(() => withdrawBounty(w.bounty, later(50), counter())).toThrow("no longer open");
    expect(payBounty(w.bounty, "acc-2", later(50), counter()).entries).toEqual([]);
    expect(sweeten(w.bounty, later(80), counter()).entries).toEqual([]);
  });

  it("balances to zero from post to payout", () => {
    const ids = counter("z");
    const posted = postBounty({ ...bountyInput(), ids });
    let balances = post({ "wallet:acc-1": 10_000, treasury: -10_000 }, posted.entries);
    const s = sweeten(posted.bounty, later(72), ids);
    balances = post(balances, s.entries);
    balances = post(balances, payBounty(s.bounty, "acc-2", later(73), ids).entries);
    expect(trialBalance(balances)).toBe(0);
    expect(balances["escrow:bounty:b1"]).toBe(0);
  });
});

function bountyInput() {
  return {
    id: "b1",
    issueKey: "BRL-9",
    issueSummary: "Gerald",
    sponsorId: "acc-1",
    sponsorName: "Priya",
    pence: 4000,
    now: NOW,
    ids: counter("e"),
  };
}

const potato = () =>
  passPotato({
    id: "p1",
    issueKey: "BRL-4",
    issueSummary: "Rewrite the invoice PDF",
    fromId: "acc-1",
    fromName: "Priya",
    toId: "acc-2",
    toName: "Tom",
    fee: 2000,
    now: NOW,
    ids: counter("e"),
  });

describe("hot potatoes", () => {
  it("escrows the fee and gives the recipient 24 hours", () => {
    const { potato: p, entries } = potato();
    expect(p.expiresAt).toBe(later(POTATO.hours));
    expect(entries[0]).toEqual(
      expect.objectContaining({ from: "wallet:acc-1", to: "escrow:potato:p1", pence: 2000 }),
    );
  });

  it("pays the fee to the recipient on acceptance", () => {
    const a = acceptPotato(potato().potato, "acc-2", later(2), counter());
    expect(a.potato.status).toBe("accepted");
    expect(a.entries[0]).toEqual(expect.objectContaining({ to: "wallet:acc-2", pence: 2000 }));
  });

  it("bounces back at double the fee, refunding the first", () => {
    const b = bouncePotato(potato().potato, "acc-2", later(1), counter());
    expect(b.potato).toEqual(
      expect.objectContaining({ fromId: "acc-2", toId: "acc-1", fee: 4000, round: 2 }),
    );
    expect(b.entries.map((e) => [e.from, e.to, e.pence])).toEqual([
      ["escrow:potato:p1", "wallet:acc-1", 2000],
      ["wallet:acc-2", "escrow:potato:p1", 4000],
    ]);
  });

  it("stops bouncing at the third round", () => {
    let p = potato().potato;
    p = bouncePotato(p, "acc-2", later(1), counter()).potato;
    p = bouncePotato(p, "acc-1", later(2), counter()).potato;
    expect(p.fee).toBe(8000);
    expect(() => bouncePotato(p, "acc-2", later(3), counter())).toThrow("Somebody take the potato");
  });

  it("goes cold after 24 hours and returns the fee", () => {
    const { potato: p } = potato();
    expect(expirePotato(p, later(23), counter()).entries).toEqual([]);
    const e = expirePotato(p, later(25), counter());
    expect(e.potato.status).toBe("expired");
    expect(e.entries[0]).toEqual(expect.objectContaining({ to: "wallet:acc-1", pence: 2000 }));
    expect(() => acceptPotato(e.potato, "acc-2", later(26), counter())).toThrow("gone cold");
    expect(() => bouncePotato(e.potato, "acc-2", later(26), counter())).toThrow("gone cold");
  });

  it.each([["acc-3", "Only the person it was passed to"]])(
    "refuses an answer from %s",
    (who, message) => {
      expect(() => acceptPotato(potato().potato, who, later(1), counter())).toThrow(message);
      expect(() => bouncePotato(potato().potato, who, later(1), counter())).toThrow(message);
    },
  );

  it("refuses acceptance after expiry, a pass to yourself and fees out of range", () => {
    expect(() => acceptPotato(potato().potato, "acc-2", later(30), counter())).toThrow("expired");
    expect(() => passPotato({ ...potatoInput(), toId: "acc-1" })).toThrow("already yours");
    expect(() => passPotato({ ...potatoInput(), fee: 100 })).toThrow("between 5 and 200 chips");
  });
});

function potatoInput() {
  return {
    id: "p1",
    issueKey: "BRL-4",
    issueSummary: "x",
    fromId: "acc-1",
    fromName: "Priya",
    toId: "acc-2",
    toName: "Tom",
    fee: 2000,
    now: NOW,
    ids: counter(),
  };
}

describe("naming rights", () => {
  it("go to the best calibrated person with at least three settled books", () => {
    expect(
      namingRightsHolder([
        { traderId: "a", kind: "human", settled: 2, brier: 0.01 },
        { traderId: "b", kind: "agent", settled: 9, brier: 0.05 },
        { traderId: "c", kind: "human", settled: 3, brier: 0.3 },
        { traderId: "d", kind: "demo", settled: 5, brier: 0.2 },
      ]),
    ).toBe("d");
  });

  it("go to nobody before anyone qualifies", () => {
    expect(
      namingRightsHolder([{ traderId: "a", kind: "human", settled: 1, brier: 0.1 }]),
    ).toBeNull();
  });

  it("need a sensible name", () => {
    expect(validReleaseName("  Brolly   2.9  ")).toBe("Brolly 2.9");
    expect(() => validReleaseName("x")).toThrow("between 2 and 60");
  });
});
