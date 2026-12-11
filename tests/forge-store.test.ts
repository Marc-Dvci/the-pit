import { beforeEach, describe, expect, it, vi } from "vitest";
import { ForgeStore } from "../src/forge/store";
import { Conflict, DEFAULT_SETTINGS, type Commit } from "../src/app/ports";
import type { Entry } from "../src/core/ledger";
import type { Filing, Position, Trade } from "../src/core/model";
import type { Bounty, Potato } from "../src/core/rewards";
import type { Draft } from "../src/core/draft";
import type { Acca } from "../src/core/acca";
import { market, purse } from "./fixtures";

const kvs = await vi.hoisted(async () => {
  const { KvsFake } = await import("./forge-fakes");
  return new KvsFake();
});
vi.mock("@forge/kvs", () => kvs.module());

const T0 = Date.parse("2026-12-10T09:00:00.000Z");
const at = (minute: number) => new Date(T0 + minute * 60_000).toISOString();

const position = (over: Partial<Position> = {}): Position => ({
  marketId: "m-1",
  traderId: "acc-1",
  shares: [0, 0],
  staked: 0,
  returned: 0,
  belief: [0.5, 0.5],
  trades: 0,
  insider: false,
  settled: false,
  version: 1,
  ...over,
});

const trade = (id: string, minute: number, marketId = "m-1"): Trade => ({
  id,
  at: at(minute),
  marketId,
  traderId: "acc-1",
  traderName: "Priya",
  traderKind: "human",
  side: "back",
  outcome: 0,
  pence: 100,
  shares: 2,
  before: [0.5, 0.5],
  after: [0.6, 0.4],
  insider: false,
});

const filing = (id: string, minute: number, marketId = "m-1"): Filing => ({
  id,
  at: at(minute),
  marketId,
  traderId: "acc-1",
  traderName: "Priya",
  text: "Done on my side",
});

const entry = (id: string, minute: number): Entry => ({
  id,
  at: at(minute),
  kind: "float",
  from: "treasury",
  to: "wallet:acc-1",
  pence: 100,
  memo: "weekly float",
});

const trades = (n: number, prefix = "t", marketId = "m-1") =>
  Array.from({ length: n }, (_, i) => trade(`${prefix}-${i + 1}`, i, marketId));
const markets = (n: number) => Array.from({ length: n }, (_, i) => market({ id: `m-${i + 1}` }));
const entries = (n: number) => Array.from({ length: n }, (_, i) => entry(`e-${i + 1}`, i));

let store: ForgeStore;

beforeEach(() => {
  kvs.reset();
  store = new ForgeStore();
});

/** Market m-1 at version 1 and wallet acc-1 at version 1, committed as creations. */
async function seedMarketAndWallet() {
  await store.commit({
    markets: [{ value: market({ id: "m-1" }), expected: 0 }],
    wallets: [{ value: purse({ id: "acc-1" }), expected: 0 }],
  });
  kvs.transactions.length = 0; // the log starts after setup
}

const slip = (id: string, minute: number): Acca => ({
  id,
  traderId: "acc-1",
  traderName: "Priya",
  legs: [],
  pence: 500,
  decimal: 2.5,
  status: "open",
  placedAt: at(minute),
  version: 1,
});

describe("ForgeStore reads back what it committed", () => {
  it("reads a market, wallet and position written in one commit", async () => {
    const m = market({ id: "m-1" });
    const w = purse({ id: "acc-1" });
    const p = position({ marketId: "m-1", traderId: "acc-1", staked: 500 });

    await store.commit({
      markets: [{ value: m, expected: 0 }],
      wallets: [{ value: w, expected: 0 }],
      positions: [{ value: p, expected: 0 }],
    });

    expect(await store.market("m-1")).toEqual(m);
    expect(await store.wallet("acc-1")).toEqual(w);
    expect(await store.position("m-1", "acc-1")).toEqual(p);
    expect(await store.markets()).toEqual([m]);
    expect(await store.wallets()).toEqual([w]);
    expect(await store.allPositions()).toEqual([p]);
    expect(await store.positions("m-1")).toEqual([p]);
  });

  it("an accumulator slip reads back under accas()", async () => {
    await store.commit({ accas: [{ value: slip("a-1", 3), expected: 0 }] });

    expect(await store.accas()).toEqual([slip("a-1", 3)]);
  });

  it("an update lands when the expected version is the stored one, and the stored version moves on", async () => {
    await seedMarketAndWallet();

    await store.commit({
      markets: [{ value: market({ id: "m-1", version: 2, volume: 40 }), expected: 1 }],
    });

    expect(await store.market("m-1")).toMatchObject({ version: 2, volume: 40 });
  });

  it.each<[string, (s: ForgeStore) => Promise<unknown>]>([
    ["market", (s) => s.market("m-404")],
    ["wallet", (s) => s.wallet("acc-404")],
    ["position", (s) => s.position("m-1", "acc-404")],
    ["draft", (s) => s.draft("d-404")],
  ])("a %s that was never written reads as null", async (_name, read) => {
    expect(await read(store)).toBeNull();
  });
});

describe("version checks", () => {
  it("a stale expected version throws Conflict and writes nothing, not even the other records in the commit", async () => {
    await seedMarketAndWallet();
    const change: Commit = {
      markets: [{ value: market({ id: "m-1", version: 2, volume: 500 }), expected: 1 }],
      wallets: [{ value: purse({ id: "acc-1", version: 2, pence: 1 }), expected: 7 }],
      trades: [trade("t-1", 1)],
      entries: [entry("e-1", 1)],
    };

    await expect(store.commit(change)).rejects.toBeInstanceOf(Conflict);

    expect(await store.market("m-1")).toEqual(market({ id: "m-1" }));
    expect(await store.wallet("acc-1")).toEqual(purse({ id: "acc-1" }));
    expect(await store.trades(10)).toEqual([]);
    expect(await store.journal()).toEqual([]);
  });

  it("the Conflict says what the player sees", async () => {
    await seedMarketAndWallet();

    await expect(
      store.commit({ wallets: [{ value: purse({ version: 2 }), expected: 5 }] }),
    ).rejects.toThrow("Someone else got there first");
  });

  it.each([0, 2, 9])(
    "expected version %i against a stored version 1 throws Conflict and leaves the record alone",
    async (expected) => {
      await seedMarketAndWallet();

      await expect(
        store.commit({
          markets: [{ value: market({ id: "m-1", version: 2, volume: 9 }), expected }],
        }),
      ).rejects.toBeInstanceOf(Conflict);

      expect(await store.market("m-1")).toEqual(market({ id: "m-1" }));
    },
  );

  it("expected version 0 creates a record that must not exist yet", async () => {
    await store.commit({ markets: [{ value: market({ id: "m-9" }), expected: 0 }] });

    expect(await store.market("m-9")).toMatchObject({ id: "m-9", version: 1 });
  });

  it("expected version 0 refuses to overwrite a record that already exists", async () => {
    await seedMarketAndWallet();

    await expect(
      store.commit({ markets: [{ value: market({ id: "m-1", volume: 99 }), expected: 0 }] }),
    ).rejects.toBeInstanceOf(Conflict);

    expect((await store.market("m-1"))?.volume).toBe(0);
  });
});

describe("batching into 25-operation transactions", () => {
  it("a commit of 25 operations goes in one transaction", async () => {
    await store.commit({
      markets: [
        { value: market({ id: "m-1" }), expected: 0 },
        { value: market({ id: "m-2" }), expected: 0 },
      ],
      trades: trades(23),
    });

    expect(kvs.transactions).toHaveLength(1);
    expect(kvs.transactions[0]).toMatchObject({ operations: 25, committed: true });
  });

  it("a commit above 25 operations writes the checked records first and spills the append-only ones into later batches", async () => {
    await store.commit({
      markets: [
        { value: market({ id: "m-1" }), expected: 0 },
        { value: market({ id: "m-2" }), expected: 0 },
      ],
      trades: trades(30),
      entries: entries(5),
    });

    expect(kvs.transactions.map((t) => t.operations)).toEqual([25, 12]);
    const [first, second] = kvs.transactions;
    expect(first!.ops.filter((o) => o.conditioned).map((o) => `${o.entity}:${o.key}`)).toEqual([
      "market:m-1",
      "market:m-2",
    ]);
    expect(first!.ops.filter((o) => o.entity === "trade")).toHaveLength(23);
    expect(second!.ops.filter((o) => o.entity === "trade")).toHaveLength(7);
    expect(second!.ops.filter((o) => o.entity === null)).toHaveLength(5);
    expect(await store.trades(100)).toHaveLength(30);
    expect(await store.journal()).toHaveLength(5);
  });

  it("retries a spilled batch after an outage, so no ledger line is lost once the records moved", async () => {
    kvs.failing.add(2);
    await store.commit({
      markets: [{ value: market({ id: "m-1" }), expected: 0 }],
      trades: trades(30),
      entries: entries(5),
    });
    expect(kvs.attempts).toBe(3);
    expect(await store.trades(100)).toHaveLength(30);
    expect(await store.journal()).toHaveLength(5);
  });

  it("gives up on a spilled batch after three failed attempts and says so", async () => {
    [2, 3, 4].forEach((n) => kvs.failing.add(n));
    await expect(
      store.commit({
        markets: [{ value: market({ id: "m-1" }), expected: 0 }],
        trades: trades(30),
      }),
    ).rejects.toThrow("Service unavailable");
    expect(kvs.attempts).toBe(4);
  });

  it("when a checked record conflicts, no spilled record is written", async () => {
    await seedMarketAndWallet();

    await expect(
      store.commit({
        markets: [{ value: market({ id: "m-1", version: 2 }), expected: 3 }],
        trades: trades(30),
        entries: entries(5),
      }),
    ).rejects.toBeInstanceOf(Conflict);

    expect(kvs.transactions.map((t) => t.committed)).toEqual([false]);
    expect(await store.trades(100)).toEqual([]);
    expect(await store.journal()).toEqual([]);
  });

  it("more than 25 checked records is refused before any transaction is attempted", async () => {
    await expect(
      store.commit({ markets: markets(26).map((m) => ({ value: m, expected: 0 })) }),
    ).rejects.toThrow("too large");

    expect(kvs.transactions).toHaveLength(0);
    expect(await store.markets()).toEqual([]);
  });

  it("load() writes everything in batches of 25 without any version check", async () => {
    await store.load({ markets: markets(60).map((m) => ({ value: m, expected: 7 })) });

    expect(kvs.transactions.map((t) => t.operations)).toEqual([25, 25, 10]);
    expect(kvs.transactions.flatMap((t) => t.ops).every((o) => !o.conditioned)).toBe(true);
    expect(await store.markets()).toHaveLength(60);
  });

  it("load() overwrites a stored record whatever version it is at", async () => {
    await seedMarketAndWallet();

    await store.load({ markets: [{ value: market({ id: "m-1", version: 5 }), expected: 9 }] });

    expect((await store.market("m-1"))?.version).toBe(5);
  });
});

describe("trades and filings", () => {
  it.each<[number, string[]]>([
    [2, ["t-3", "t-5"]],
    [4, ["t-3", "t-5", "t-1", "t-4"]],
  ])("trades(%i) returns the newest first", async (limit, expected) => {
    // Written out of time order, so the order comes from the index and not from insertion.
    await store.commit({
      trades: [trade("t-1", 3), trade("t-2", 1), trade("t-3", 5), trade("t-4", 2), trade("t-5", 4)],
    });

    expect((await store.trades(limit)).map((t) => t.id)).toEqual(expected);
  });

  it("trades(limit, marketId) reads only that market through the by-market index, newest first", async () => {
    await store.commit({
      trades: [
        trade("t-1", 1, "m-1"),
        trade("t-2", 9, "m-2"),
        trade("t-3", 4, "m-1"),
        trade("t-4", 6, "m-1"),
      ],
    });

    expect((await store.trades(10, "m-1")).map((t) => t.id)).toEqual(["t-4", "t-3", "t-1"]);
    expect(kvs.queries).toContainEqual(
      expect.objectContaining({
        entity: "trade",
        index: "by-market",
        partition: ["m-1"],
        sort: "DESC",
      }),
    );
  });

  it("trades(limit) caps the page at 100 rows and always asks for at least one", async () => {
    await store.load({ trades: trades(120) });

    expect(await store.trades(500)).toHaveLength(100);
    expect(await store.trades(0)).toHaveLength(1);
  });

  it("filings(limit) without a market reads the by-time index, newest first", async () => {
    await store.commit({ filings: [filing("f-1", 2), filing("f-2", 7, "m-2"), filing("f-3", 5)] });

    expect((await store.filings(2)).map((f) => f.id)).toEqual(["f-2", "f-3"]);
    expect(kvs.queries).toContainEqual(
      expect.objectContaining({
        entity: "filing",
        index: "by-time",
        partition: ["all"],
        sort: "DESC",
      }),
    );
  });

  it("filings(limit, marketId) returns only that market's filings, newest first", async () => {
    await store.commit({
      filings: [filing("f-1", 2, "m-1"), filing("f-2", 7, "m-2"), filing("f-3", 5, "m-1")],
    });

    expect((await store.filings(10, "m-1")).map((f) => f.id)).toEqual(["f-3", "f-1"]);
  });

  it("positions(marketId) queries the marketId index and returns only that market's positions", async () => {
    await store.commit({
      positions: [
        { value: position({ marketId: "m-1", traderId: "acc-1" }), expected: 0 },
        { value: position({ marketId: "m-1", traderId: "acc-2" }), expected: 0 },
        { value: position({ marketId: "m-2", traderId: "acc-3" }), expected: 0 },
      ],
    });

    const found = await store.positions("m-1");

    expect(found.map((p) => p.traderId).sort()).toEqual(["acc-1", "acc-2"]);
    expect(kvs.queries.find((q) => q.entity === "position")).toMatchObject({
      index: "marketId",
      where: { condition: "EQUAL_TO", values: ["m-1"] },
    });
  });
});

describe("paging", () => {
  it.each<[number, number]>([
    [0, 1],
    [1, 1],
    [100, 1],
    [101, 2],
    [250, 3],
  ])("markets() reads %i records in %i page(s), following the cursor", async (count, pages) => {
    await store.load({ markets: markets(count).map((m) => ({ value: m, expected: 0 })) });

    expect(await store.markets()).toHaveLength(count);
    expect(kvs.queries.filter((q) => q.entity === "market")).toHaveLength(pages);
  });

  it("journal() reads every jr: key across pages and ignores other keys", async () => {
    await store.commit({ entries: entries(230), settings: { ...DEFAULT_SETTINGS, flash: false } });
    kvs.seed(null, "other:thing", { not: "a journal entry" });

    const journal = await store.journal();

    expect(journal).toHaveLength(230);
    expect(new Set(journal.map((e) => e.id)).size).toBe(230);
    expect(kvs.queries.filter((q) => q.prefix === "jr:")).toHaveLength(3);
  });
});

describe("settings", () => {
  it("returns DEFAULT_SETTINGS when nothing is stored", async () => {
    expect(await store.settings()).toEqual(DEFAULT_SETTINGS);
  });

  it("merges stored settings over DEFAULT_SETTINGS", async () => {
    kvs.seed(null, "settings", { autoProjects: ["BRL"] });

    expect(await store.settings()).toEqual({
      autoProjects: ["BRL"],
      flash: true,
      zombieProjects: [],
    });
  });

  it("writes the settings under one plain key that a commit replaces", async () => {
    await store.commit({ settings: { ...DEFAULT_SETTINGS, zombieProjects: ["BRL"] } });

    expect(kvs.plainKeys()).toEqual(["settings"]);
    expect(await store.settings()).toMatchObject({ zombieProjects: ["BRL"] });
  });
});

describe("wipe()", () => {
  it("removes every record, trade, filing, journal key and the settings", async () => {
    await store.commit({
      markets: [{ value: market({ id: "m-1" }), expected: 0 }],
      wallets: [{ value: purse({ id: "acc-1" }), expected: 0 }],
      positions: [{ value: position(), expected: 0 }],
      bounties: [
        {
          value: { id: "b-1", issueKey: "BRL-7", status: "open", version: 1 } as Bounty,
          expected: 0,
        },
      ],
      potatoes: [
        {
          value: { id: "p-1", issueKey: "BRL-7", status: "offered", version: 1 } as Potato,
          expected: 0,
        },
      ],
      drafts: [
        {
          value: { id: "d-1", title: "Sprint 9", phase: "bids", version: 1 } as Draft,
          expected: 0,
        },
      ],
      accas: [{ value: slip("a-1", 1), expected: 0 }],
      trades: [trade("t-1", 1)],
      filings: [filing("f-1", 1)],
      entries: [entry("e-1", 1)],
      settings: { ...DEFAULT_SETTINGS, flash: false },
    });

    await store.wipe();

    expect(await store.markets()).toEqual([]);
    expect(await store.wallets()).toEqual([]);
    expect(await store.allPositions()).toEqual([]);
    expect(await store.bounties()).toEqual([]);
    expect(await store.potatoes()).toEqual([]);
    expect(await store.drafts()).toEqual([]);
    expect(await store.accas()).toEqual([]);
    expect(await store.trades(10)).toEqual([]);
    expect(await store.filings(10)).toEqual([]);
    expect(await store.journal()).toEqual([]);
    expect(await store.settings()).toEqual(DEFAULT_SETTINGS);
    expect(kvs.plainKeys()).toEqual([]);
  });

  it("clears a journal that spans several pages", async () => {
    await store.load({ entries: entries(230) });

    await store.wipe();

    expect(await store.journal()).toEqual([]);
    expect(kvs.plainKeys().filter((k) => k.startsWith("jr:"))).toEqual([]);
  });

  it("deletes in transactions of at most 25 and says it finished", async () => {
    await store.load({ entries: entries(60), trades: trades(10) });
    const before = kvs.transactions.length;

    expect(await store.wipe()).toBe(true);

    const deletes = kvs.transactions.slice(before);
    expect(deletes.map((t) => t.operations)).toEqual([25, 25, 20]);
    expect(deletes.every((t) => t.committed && t.ops.every((o) => o.kind === "delete"))).toBe(true);
  });

  it("stops when its time is up, says so, and finishes on the next call", async () => {
    await store.load({ entries: entries(30) });

    expect(await store.wipe(-1)).toBe(false);
    expect(await store.journal()).toHaveLength(30);
    expect(await store.wipe()).toBe(true);
    expect(await store.journal()).toEqual([]);
  });
});

describe("the KVS fake itself", () => {
  it("builds the same clauses and sort values as the real @forge/kvs", async () => {
    const real = await vi.importActual<typeof import("@forge/kvs")>("@forge/kvs");
    const fake = kvs.module();

    expect(fake.FilterConditions.equalTo(3)).toEqual(real.FilterConditions.equalTo(3));
    expect(fake.FilterConditions.notExists()).toEqual(real.FilterConditions.notExists());
    expect(fake.WhereConditions.beginsWith("jr:")).toEqual(real.WhereConditions.beginsWith("jr:"));
    expect(fake.WhereConditions.equalTo("all")).toEqual(real.WhereConditions.equalTo("all"));
    expect(fake.Sort).toEqual(real.Sort);
    expect(new fake.Filter().and("version", fake.FilterConditions.notExists()).filters()).toEqual(
      new real.Filter<{ version: number }>()
        .and("version", real.FilterConditions.notExists())
        .filters(),
    );
  });

  it("refuses a transaction over the 25-operation limit and accepts one at the limit", async () => {
    const over = kvs.api.transact();
    for (let i = 0; i < 26; i++) over.set(`k-${i}`, i);
    await expect(over.execute()).rejects.toThrow("The limit is 25");
    expect(kvs.plainKeys()).toEqual([]);

    const atLimit = kvs.api.transact();
    for (let i = 0; i < 25; i++) atLimit.set(`k-${i}`, i);
    await expect(atLimit.execute()).resolves.toBeUndefined();
    expect(kvs.plainKeys()).toHaveLength(25);
  });
});
