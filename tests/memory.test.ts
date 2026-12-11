import { describe, expect, it, vi } from "vitest";
import { MemoryStore, emptySnapshot } from "../src/app/memory";
import { Conflict, DEFAULT_SETTINGS, type Settings } from "../src/app/ports";
import type { Entry } from "../src/core/ledger";
import type { Filing, Trade } from "../src/core/model";
import { emptyPosition } from "../src/core/trade";
import { NOW, market, purse } from "./fixtures";

const NEWER = "2026-12-14T10:00:00.000Z";
const OLDER = "2026-12-01T09:00:00.000Z";

const trade = (over: Partial<Trade> = {}): Trade => ({
  id: "t-1",
  at: NOW,
  marketId: "m-1",
  traderId: "acc-1",
  traderName: "Priya",
  traderKind: "human",
  side: "back",
  outcome: 0,
  pence: 500,
  shares: 5,
  before: [0.5, 0.5],
  after: [0.6, 0.4],
  insider: false,
  ...over,
});

const filing = (over: Partial<Filing> = {}): Filing => ({
  id: "f-1",
  at: NOW,
  marketId: "m-1",
  traderId: "acc-1",
  traderName: "Priya",
  text: "INSIDER FILING. Priya, the assignee, backed it with 5 chips.",
  ...over,
});

const entry = (over: Partial<Entry> = {}): Entry => ({
  id: "e-1",
  at: NOW,
  kind: "stake",
  from: "wallet:acc-1",
  to: "house",
  pence: 500,
  memo: "Backed BRL-7",
  ...over,
});

const settings: Settings = {
  autoProjects: ["BRL"],
  flash: false,
  zombieProjects: ["OPS"],
  timeZone: "Europe/London",
};

describe("committing a change", () => {
  it("writes every record in the change when every expected version matches", async () => {
    const store = new MemoryStore();
    await store.commit({
      markets: [{ value: market({ id: "m-1" }), expected: 0 }],
      wallets: [{ value: purse(), expected: 0 }],
      entries: [entry()],
      trades: [trade()],
      filings: [filing()],
    });
    expect((await store.market("m-1"))?.id).toBe("m-1");
    expect((await store.wallet("acc-1"))?.name).toBe("Priya");
    expect(await store.journal()).toEqual([entry()]);
    expect(await store.trades(10)).toEqual([trade()]);
    expect(await store.filings(10)).toEqual([filing()]);
  });

  it("refuses a change with one stale version and writes none of it", async () => {
    const store = new MemoryStore();
    await store.commit({
      markets: [{ value: market({ id: "m-1", question: "Original?" }), expected: 0 }],
    });
    const change = {
      markets: [
        { value: market({ id: "m-2" }), expected: 0 },
        { value: market({ id: "m-1", question: "Changed?", version: 2 }), expected: 0 },
      ],
      wallets: [{ value: purse(), expected: 0 }],
      entries: [entry()],
      trades: [trade()],
      filings: [filing()],
    };
    const attempt = store.commit(change);
    await expect(attempt).rejects.toBeInstanceOf(Conflict);
    await expect(attempt).rejects.toThrow("Someone else got there first");
    expect(await store.market("m-2")).toBeNull();
    expect((await store.market("m-1"))?.question).toBe("Original?");
    expect(await store.wallet("acc-1")).toBeNull();
    expect(await store.journal()).toEqual([]);
    expect(await store.trades(10)).toEqual([]);
    expect(await store.filings(10)).toEqual([]);
  });

  it("accepts the first write of a new record, which expects version zero", async () => {
    const store = new MemoryStore();
    await expect(
      store.commit({ wallets: [{ value: purse(), expected: 0 }] }),
    ).resolves.toBeUndefined();
    expect((await store.wallet("acc-1"))?.pence).toBe(100_000);
  });

  it("refuses a first write of a new record that expects some other version", async () => {
    const store = new MemoryStore();
    await expect(
      store.commit({ wallets: [{ value: purse(), expected: 1 }] }),
    ).rejects.toBeInstanceOf(Conflict);
    expect(await store.wallet("acc-1")).toBeNull();
  });

  it("moves a record's version forward on each write, so a second writer holding the old one is refused", async () => {
    const store = new MemoryStore();
    await store.commit({ markets: [{ value: market({ id: "m-1", version: 1 }), expected: 0 }] });
    await store.commit({
      markets: [
        { value: market({ id: "m-1", version: 2, question: "First writer" }), expected: 1 },
      ],
    });
    await expect(
      store.commit({
        markets: [
          { value: market({ id: "m-1", version: 2, question: "Second writer" }), expected: 1 },
        ],
      }),
    ).rejects.toBeInstanceOf(Conflict);
    expect((await store.market("m-1"))?.question).toBe("First writer");
  });

  it("keeps the settings until a change sets them", async () => {
    const store = new MemoryStore();
    await store.commit({ settings });
    await store.commit({ markets: [{ value: market({ id: "m-1" }), expected: 0 }] });
    expect(await store.settings()).toEqual(settings);
  });

  it("falls back to the default settings before anything is committed", async () => {
    expect(await new MemoryStore().settings()).toEqual(DEFAULT_SETTINGS);
  });
});

describe("reading back", () => {
  it("hands out copies, so changing what a read returns leaves the store alone", async () => {
    const store = new MemoryStore();
    await store.commit({ markets: [{ value: market({ id: "m-1" }), expected: 0 }] });
    const got = (await store.market("m-1"))!;
    got.question = "Changed by a reader";
    got.history.push({ t: NOW, p: [0.9, 0.1] });
    const again = (await store.market("m-1"))!;
    expect(again.question).toBe("Will BRL-7 be done by Fri 18 Dec?");
    expect(again.history).toHaveLength(1);
  });

  it("returns a snapshot that is a deep copy: mutating it does not change the store", async () => {
    const store = new MemoryStore();
    await store.commit({ markets: [{ value: market({ id: "m-1" }), expected: 0 }], settings });
    const snap = store.snapshot();
    snap.markets["m-1"]!.question = "Changed in the snapshot";
    snap.trades.push(trade());
    snap.settings.flash = true;
    expect((await store.market("m-1"))?.question).toBe("Will BRL-7 be done by Fri 18 Dec?");
    expect(await store.trades(10)).toEqual([]);
    expect((await store.settings()).flash).toBe(false);
  });

  it("shows what has been committed in the snapshot", async () => {
    const store = new MemoryStore();
    await store.commit({
      markets: [{ value: market({ id: "m-1" }), expected: 0 }],
      wallets: [{ value: purse(), expected: 0 }],
    });
    const snap = store.snapshot();
    expect(Object.keys(snap.markets)).toEqual(["m-1"]);
    expect(Object.keys(snap.wallets)).toEqual(["acc-1"]);
  });
});

describe("trades and filings, newest first", () => {
  /** Committed out of order on purpose, so the order comes from the store and not from insertion. */
  const tradeSet = () => [
    trade({ id: "t-old", at: OLDER }),
    trade({ id: "t-a", at: NOW }),
    trade({ id: "t-new", at: NEWER }),
    trade({ id: "t-b", at: NOW }),
  ];

  it("lists trades newest first, with ties broken by the later id", async () => {
    const store = new MemoryStore();
    await store.commit({ trades: tradeSet() });
    expect((await store.trades(10)).map((t) => t.id)).toEqual(["t-new", "t-b", "t-a", "t-old"]);
  });

  it.each([
    [0, []],
    [1, ["t-new"]],
    [2, ["t-new", "t-b"]],
    [10, ["t-new", "t-b", "t-a", "t-old"]],
  ])("returns %i trades at most, keeping the newest", async (limit, ids) => {
    const store = new MemoryStore();
    await store.commit({ trades: tradeSet() });
    expect((await store.trades(limit)).map((t) => t.id)).toEqual(ids);
  });

  it("lists only one market's trades when a market is named", async () => {
    const store = new MemoryStore();
    await store.commit({
      trades: [
        trade({ id: "t-1", marketId: "m-1", at: OLDER }),
        trade({ id: "t-2", marketId: "m-2", at: NEWER }),
        trade({ id: "t-3", marketId: "m-2", at: NOW }),
      ],
    });
    expect((await store.trades(10, "m-2")).map((t) => t.id)).toEqual(["t-2", "t-3"]);
    expect(await store.trades(10, "m-9")).toEqual([]);
  });

  it("lists filings newest first, respects the limit, and filters by market", async () => {
    const store = new MemoryStore();
    await store.commit({
      filings: [
        filing({ id: "f-old", at: OLDER }),
        filing({ id: "f-other", at: NEWER, marketId: "m-2" }),
        filing({ id: "f-new", at: NEWER }),
      ],
    });
    expect((await store.filings(10)).map((f) => f.id)).toEqual(["f-other", "f-new", "f-old"]);
    expect((await store.filings(1)).map((f) => f.id)).toEqual(["f-other"]);
    expect((await store.filings(10, "m-1")).map((f) => f.id)).toEqual(["f-new", "f-old"]);
  });
});

describe("loading without version checks", () => {
  it("writes records whatever their expected versions say, replacing what is stored", async () => {
    const store = new MemoryStore();
    await store.commit({
      markets: [{ value: market({ id: "m-1", question: "Before" }), expected: 0 }],
    });
    await store.load({
      markets: [{ value: market({ id: "m-1", question: "Loaded", version: 7 }), expected: 99 }],
      wallets: [{ value: purse({ version: 3 }), expected: 0 }],
    });
    expect(await store.market("m-1")).toMatchObject({ question: "Loaded", version: 7 });
    expect((await store.wallet("acc-1"))?.version).toBe(3);
  });

  it("appends journal entries, trades and filings rather than replacing them", async () => {
    const store = new MemoryStore();
    await store.commit({ entries: [entry({ id: "e-1" })], trades: [trade({ id: "t-1" })] });
    await store.load({
      entries: [entry({ id: "e-2" })],
      trades: [trade({ id: "t-2" })],
      filings: [filing()],
    });
    expect((await store.journal()).map((e) => e.id)).toEqual(["e-1", "e-2"]);
    expect((await store.trades(10)).map((t) => t.id).sort()).toEqual(["t-1", "t-2"]);
    expect(await store.filings(10)).toHaveLength(1);
  });
});

describe("wiping", () => {
  it("empties every table and restores the default settings", async () => {
    const store = new MemoryStore();
    await store.commit({
      markets: [{ value: market({ id: "m-1" }), expected: 0 }],
      wallets: [{ value: purse(), expected: 0 }],
      positions: [{ value: emptyPosition("m-1", "acc-1", 2), expected: 0 }],
      entries: [entry()],
      trades: [trade()],
      filings: [filing()],
      settings,
    });
    await store.wipe();
    expect(store.snapshot()).toEqual(emptySnapshot());
    expect(await store.markets()).toEqual([]);
    expect(await store.wallets()).toEqual([]);
    expect(await store.allPositions()).toEqual([]);
    expect(await store.journal()).toEqual([]);
    expect(await store.trades(10)).toEqual([]);
    expect(await store.filings(10)).toEqual([]);
    expect(await store.settings()).toEqual(DEFAULT_SETTINGS);
  });
});

describe("the commit callback", () => {
  it("is called once with the new snapshot after each successful commit", async () => {
    const onCommit = vi.fn();
    const store = new MemoryStore(emptySnapshot(), onCommit);
    await store.commit({ markets: [{ value: market({ id: "m-1" }), expected: 0 }] });
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit.mock.calls[0]![0].markets["m-1"]).toMatchObject({ id: "m-1" });
  });

  it("is not called for a refused commit", async () => {
    const onCommit = vi.fn();
    const store = new MemoryStore(emptySnapshot(), onCommit);
    await expect(
      store.commit({ wallets: [{ value: purse({ version: 2 }), expected: 1 }] }),
    ).rejects.toBeInstanceOf(Conflict);
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("is called on load and on wipe as well", async () => {
    const onCommit = vi.fn();
    const store = new MemoryStore(emptySnapshot(), onCommit);
    await store.load({ markets: [{ value: market({ id: "m-1" }), expected: -1 }] });
    await store.wipe();
    expect(onCommit).toHaveBeenCalledTimes(2);
    expect(onCommit.mock.calls[1]![0].markets).toEqual({});
  });
});
