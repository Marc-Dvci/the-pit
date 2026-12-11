/**
 * The Forge key-value store. Records that change (markets, wallets, positions, bounties, potatoes,
 * drafts) are custom entities with a version attribute, written in one KVS transaction whose
 * conditions check every expected version, so two sessions can never both spend the same chip.
 * Trades and filings are entities indexed by time; ledger entries are plain keys.
 */
import { kvs, Filter, FilterConditions, Sort, WhereConditions } from "@forge/kvs";
import type { Acca } from "../core/acca";
import type { Draft } from "../core/draft";
import type { Entry } from "../core/ledger";
import type { Filing, Market, Position, Trade, Wallet } from "../core/model";
import type { Bounty, Potato } from "../core/rewards";
import {
  type Commit,
  Conflict,
  DEFAULT_SETTINGS,
  type Settings,
  type StorePort,
  type Versioned,
} from "../app/ports";

type Row<T> = {
  version: number;
  scope: string;
  data: T;
  marketId?: string;
  traderId?: string;
  at?: string;
};

const SCOPE = "all";
const MAX_OPS = 25;
const posKey = (marketId: string, traderId: string) => `pos:${marketId}:${traderId}`;

async function all<T>(entity: string): Promise<T[]> {
  const out: T[] = [];
  let cursor: string | undefined;
  do {
    const q = kvs
      .entity<Row<T>>(entity)
      .query()
      .index("scope")
      .where(WhereConditions.equalTo(SCOPE))
      .limit(100);
    const page = await (cursor ? q.cursor(cursor) : q).getMany();
    out.push(...page.results.map((r) => r.value.data));
    cursor = page.nextCursor;
  } while (cursor);
  return out;
}

async function byIndex<T>(entity: string, index: string, value: string): Promise<T[]> {
  const out: T[] = [];
  let cursor: string | undefined;
  do {
    const q = kvs
      .entity<Row<T>>(entity)
      .query()
      .index(index)
      .where(WhereConditions.equalTo(value))
      .limit(100);
    const page = await (cursor ? q.cursor(cursor) : q).getMany();
    out.push(...page.results.map((r) => r.value.data));
    cursor = page.nextCursor;
  } while (cursor);
  return out;
}

async function newest<T>(
  entity: string,
  index: string,
  partition: string,
  limit: number,
): Promise<T[]> {
  const page = await kvs
    .entity<Row<T>>(entity)
    .query()
    .index(index, { partition: [partition] })
    .sort(Sort.DESC)
    .limit(Math.min(100, Math.max(1, limit)))
    .getMany();
  return page.results.map((r) => r.value.data);
}

async function get<T>(entity: string, key: string): Promise<T | null> {
  const row = await kvs.entity<Row<T>>(entity).get(key);
  return row ? row.data : null;
}

type Op =
  | { kind: "entity"; entity: string; key: string; row: Row<unknown>; expected: number | null }
  | { kind: "plain"; key: string; value: unknown };

function versioned<T extends { version: number }>(
  entity: string,
  rows: Versioned<T>[] | undefined,
  key: (v: T) => string,
  extra: (v: T) => Partial<Row<T>> = () => ({}),
): Op[] {
  return (rows ?? []).map(({ value, expected }) => ({
    kind: "entity",
    entity,
    key: key(value),
    row: { version: value.version, scope: SCOPE, data: value, ...extra(value) } as Row<unknown>,
    expected,
  }));
}

function ops(change: Commit, check: boolean): Op[] {
  const x = <T extends { version: number }>(rows?: Versioned<T>[]) =>
    check ? rows : rows?.map((r) => ({ ...r, expected: -1 }));
  const list: Op[] = [
    ...versioned("market", x(change.markets), (m) => m.id),
    ...versioned("wallet", x(change.wallets), (w) => w.id),
    ...versioned(
      "position",
      x(change.positions),
      (p) => posKey(p.marketId, p.traderId),
      (p) => ({ marketId: p.marketId, traderId: p.traderId }),
    ),
    ...versioned("bounty", x(change.bounties), (b) => b.id),
    ...versioned("potato", x(change.potatoes), (p) => p.id),
    ...versioned("draft", x(change.drafts), (d) => d.id),
    ...versioned("acca", x(change.accas), (a) => a.id),
  ];
  for (const t of change.trades ?? [])
    list.push({
      kind: "entity",
      entity: "trade",
      key: `tr:${t.id}`,
      row: { version: 1, scope: SCOPE, data: t, marketId: t.marketId, at: t.at },
      expected: null,
    });
  for (const f of change.filings ?? [])
    list.push({
      kind: "entity",
      entity: "filing",
      key: `fl:${f.id}`,
      row: { version: 1, scope: SCOPE, data: f, marketId: f.marketId, at: f.at },
      expected: null,
    });
  for (const e of change.entries ?? [])
    list.push({ kind: "plain", key: `jr:${e.at}:${e.id}`, value: e });
  if (change.settings) list.push({ kind: "plain", key: "settings", value: change.settings });
  return list;
}

async function run(batch: Op[]) {
  const tx = kvs.transact();
  for (const op of batch) {
    if (op.kind === "plain") tx.set(op.key, op.value);
    else if (op.expected === null || op.expected < 0)
      tx.set(op.key, op.row, { entityName: op.entity });
    else
      tx.set(op.key, op.row, {
        entityName: op.entity,
        conditions: new Filter<Row<unknown>>().and(
          "version",
          op.expected === 0 ? FilterConditions.notExists() : FilterConditions.equalTo(op.expected),
        ),
      });
  }
  await tx.execute();
}

async function again(fn: () => Promise<void>, tries = 3) {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (e) {
      if (i >= tries) throw e;
    }
  }
}

export class ForgeStore implements StorePort {
  market(id: string) {
    return get<Market>("market", id);
  }
  markets() {
    return all<Market>("market");
  }
  wallet(id: string) {
    return get<Wallet>("wallet", id);
  }
  wallets() {
    return all<Wallet>("wallet");
  }
  position(marketId: string, traderId: string) {
    return get<Position>("position", posKey(marketId, traderId));
  }
  positions(marketId: string) {
    return byIndex<Position>("position", "marketId", marketId);
  }
  allPositions() {
    return all<Position>("position");
  }
  trades(limit: number, marketId?: string) {
    return marketId
      ? newest<Trade>("trade", "by-market", marketId, limit)
      : newest<Trade>("trade", "by-time", SCOPE, limit);
  }
  filings(limit: number, marketId?: string) {
    return marketId
      ? newest<Filing>("filing", "by-market", marketId, limit)
      : newest<Filing>("filing", "by-time", SCOPE, limit);
  }
  async journal() {
    const out: Entry[] = [];
    let cursor: string | undefined;
    do {
      const q = kvs.query().where("key", WhereConditions.beginsWith("jr:")).limit(100);
      const page = await (cursor ? q.cursor(cursor) : q).getMany<Entry>();
      out.push(...page.results.map((r) => r.value));
      cursor = page.nextCursor;
    } while (cursor);
    return out;
  }
  bounties() {
    return all<Bounty>("bounty");
  }
  potatoes() {
    return all<Potato>("potato");
  }
  draft(id: string) {
    return get<Draft>("draft", id);
  }
  drafts() {
    return all<Draft>("draft");
  }
  accas() {
    return all<Acca>("acca");
  }
  async settings(): Promise<Settings> {
    return { ...DEFAULT_SETTINGS, ...((await kvs.get<Settings>("settings")) ?? {}) };
  }

  /** One transaction when the change fits in 25 operations; append-only records spill into later batches. */
  async commit(change: Commit) {
    const list = ops(change, true);
    const checked = list.filter((o) => o.kind === "entity" && o.expected !== null);
    const rest = list.filter((o) => !(o.kind === "entity" && o.expected !== null));
    if (checked.length > MAX_OPS) throw new Error("This change is too large for one transaction");
    const first = [...checked, ...rest.slice(0, MAX_OPS - checked.length)];
    try {
      await run(first);
    } catch (e) {
      const text = String((e as Error)?.message ?? e);
      if (/condition|conflict|precondition/i.test(text)) throw new Conflict();
      throw e;
    }
    // The checked records are in. What spills over is append-only (trades, filings, journal entries) and
    // keyed by id, so writing a batch twice is harmless: retry it rather than lose a ledger line.
    for (let i = MAX_OPS - checked.length; i < rest.length; i += MAX_OPS)
      await again(() => run(rest.slice(i, i + MAX_OPS)));
  }

  async load(change: Commit) {
    const list = ops(change, false);
    for (let i = 0; i < list.length; i += MAX_OPS) await run(list.slice(i, i + MAX_OPS));
  }

  /** Deletes every record, 25 to a transaction, until done or out of time. */
  async wipe(budgetMs = Number.POSITIVE_INFINITY) {
    const until = Date.now() + budgetMs;
    const doomed: { key: string; entity?: string }[] = [];
    for (const entity of ["market", "wallet", "bounty", "potato", "draft", "acca"])
      for (const r of await all<{ id: string }>(entity)) doomed.push({ key: r.id, entity });
    for (const p of await all<Position>("position"))
      doomed.push({ key: posKey(p.marketId, p.traderId), entity: "position" });
    for (const r of await all<{ id: string }>("trade"))
      doomed.push({ key: `tr:${r.id}`, entity: "trade" });
    for (const r of await all<{ id: string }>("filing"))
      doomed.push({ key: `fl:${r.id}`, entity: "filing" });
    let cursor: string | undefined;
    do {
      const q = kvs.query().where("key", WhereConditions.beginsWith("jr:")).limit(100);
      const page = await (cursor ? q.cursor(cursor) : q).getMany();
      doomed.push(...page.results.map((r) => ({ key: r.key })));
      cursor = page.nextCursor;
    } while (cursor);
    for (let i = 0; i < doomed.length; i += MAX_OPS) {
      if (Date.now() > until) return false;
      const tx = kvs.transact();
      for (const d of doomed.slice(i, i + MAX_OPS)) {
        if (d.entity) tx.delete(d.key, { entityName: d.entity });
        else tx.delete(d.key);
      }
      await tx.execute();
    }
    await kvs.delete("settings");
    return true;
  }
}
