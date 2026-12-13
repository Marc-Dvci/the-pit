/**
 * In-memory stand-ins for the two Forge modules the adapters call, `@forge/kvs` and `@forge/api`.
 * They keep the real call shapes (chained builders, `{ results: [{ key, value }], nextCursor }` pages,
 * `{ condition, values }` clauses, route-tag paths) and enforce the real limits, so ForgeStore and
 * ForgeJira run unchanged against them. Stored values are JSON text, as in the real store.
 * The entity and index table mirrors manifest.yml by hand.
 */
import type { route as RouteTag } from "@forge/api";

/* ----------------------------------------------------------------------------------------------- */
/* @forge/kvs                                                                                       */
/* ----------------------------------------------------------------------------------------------- */

export const KVS_TX_LIMIT = 25;
const PAGE_CAP = 100;

type Clause = { condition: string; values: readonly unknown[] };
type FilterItem = { property: string; condition: string; values: readonly unknown[] };

export type OpRecord = {
  kind: "set" | "delete" | "check";
  entity: string | null;
  key: string;
  conditioned: boolean;
};
export type TxRecord = { operations: number; committed: boolean; ops: OpRecord[] };
export type QueryRecord = {
  entity: string | null;
  index?: string;
  partition?: readonly unknown[];
  where?: Clause;
  sort?: string;
  prefix?: string;
  limit: number;
  cursor?: string;
};

const clause = (condition: string, ...values: unknown[]): Clause => ({ condition, values });

/** Same clause shapes as the real `FilterConditions` and `WhereConditions` (checked in a test). */
export const FilterConditions = {
  equalTo: (v: string | number | boolean) => clause("EQUAL_TO", v),
  notEqualTo: (v: string | number | boolean) => clause("NOT_EQUAL_TO", v),
  exists: () => clause("EXISTS", true),
  notExists: () => clause("NOT_EXISTS", true),
  beginsWith: (v: string | number) => clause("BEGINS_WITH", v),
  greaterThan: (v: string | number) => clause("GREATER_THAN", v),
  lessThan: (v: string | number) => clause("LESS_THAN", v),
};

export const WhereConditions = {
  equalTo: (v: string | number | boolean) => clause("EQUAL_TO", v),
  beginsWith: (v: string | number) => clause("BEGINS_WITH", v),
  greaterThan: (v: string | number) => clause("GREATER_THAN", v),
  lessThan: (v: string | number) => clause("LESS_THAN", v),
};

export const Sort = { ASC: "ASC", DESC: "DESC" } as const;

/** Mirrors the real `Filter` builder: `and` collects items, `filters()` reads them back. */
export class Filter {
  private readonly items: FilterItem[] = [];
  and(field: string, condition: Clause): this {
    this.items.push({ property: field, ...condition });
    return this;
  }
  or(): never {
    throw new Error("fake KVS: or() filters are not implemented");
  }
  filters(): FilterItem[] {
    return [...this.items];
  }
}

type IndexDef = { attribute: string } | { partition: string; range: string };

/** Entities and indexes declared in manifest.yml under storage.entities. */
const ENTITIES: Record<string, Record<string, IndexDef>> = {
  market: { scope: { attribute: "scope" } },
  wallet: { scope: { attribute: "scope" } },
  position: {
    scope: { attribute: "scope" },
    marketId: { attribute: "marketId" },
    traderId: { attribute: "traderId" },
  },
  bounty: { scope: { attribute: "scope" } },
  potato: { scope: { attribute: "scope" } },
  draft: { scope: { attribute: "scope" } },
  acca: { scope: { attribute: "scope" } },
  trade: {
    scope: { attribute: "scope" },
    "by-time": { partition: "scope", range: "at" },
    "by-market": { partition: "marketId", range: "at" },
  },
  filing: {
    scope: { attribute: "scope" },
    "by-time": { partition: "scope", range: "at" },
    "by-market": { partition: "marketId", range: "at" },
  },
};

const attrOf = (row: unknown, name: string): unknown =>
  row === null || typeof row !== "object" ? undefined : (row as Record<string, unknown>)[name];
const cmp = (a: unknown, b: unknown) =>
  a === b ? 0 : (a as string | number) < (b as string | number) ? -1 : 1;
const encode = (value: unknown) => JSON.stringify(value) ?? "null";
const decode = (text: string | undefined): unknown =>
  text === undefined ? undefined : JSON.parse(text);

function holds(actual: unknown, item: FilterItem): boolean {
  const expected = item.values[0];
  switch (item.condition) {
    case "EQUAL_TO":
      return actual !== undefined && actual === expected;
    case "NOT_EQUAL_TO":
      return actual !== undefined && actual !== expected;
    case "EXISTS":
      return actual !== undefined;
    case "NOT_EXISTS":
      return actual === undefined;
    default:
      throw new Error(`fake KVS: condition ${item.condition} is not implemented`);
  }
}

function paginate<T>(
  rows: T[],
  limit: number,
  cursor: string | undefined,
  toResult: (row: T) => { key: string; value: unknown },
) {
  const from = cursor ? Number(cursor.slice(1)) : 0;
  if (!Number.isInteger(from) || from < 0) throw new Error(`fake KVS: unknown cursor ${cursor}`);
  const size = Math.min(Math.max(1, limit), PAGE_CAP);
  const results = rows.slice(from, from + size).map(toResult);
  const next = from + size < rows.length ? `c${from + size}` : undefined;
  return { results, nextCursor: next };
}

class PlainQuery {
  private prefix: string | undefined;
  private size = PAGE_CAP;
  private from: string | undefined;
  constructor(private readonly store: KvsFake) {}
  where(property: string, condition: Clause) {
    if (property !== "key" || condition.condition !== "BEGINS_WITH")
      throw new Error("fake KVS: plain queries only support where('key', beginsWith)");
    this.prefix = String(condition.values[0]);
    return this;
  }
  cursor(c: string) {
    this.from = c;
    return this;
  }
  limit(n: number) {
    this.size = n;
    return this;
  }
  async getMany() {
    const keys = this.store
      .plainEntries()
      .filter(([k]) => this.prefix === undefined || k.startsWith(this.prefix));
    keys.sort(([a], [b]) => cmp(a, b));
    this.store.queries.push({
      entity: null,
      prefix: this.prefix,
      limit: this.size,
      cursor: this.from,
    });
    return paginate(keys, this.size, this.from, ([key, value]) => ({ key, value }));
  }
  async getOne() {
    return (await this.getMany()).results[0];
  }
}

class EntityQuery {
  private where_: Clause | undefined;
  private sortDir: "ASC" | "DESC" = "ASC";
  private size = PAGE_CAP;
  private from: string | undefined;
  constructor(
    private readonly store: KvsFake,
    private readonly entity: string,
    private readonly indexName: string,
    private readonly partition?: readonly unknown[],
  ) {}
  where(condition: Clause) {
    this.where_ = condition;
    return this;
  }
  sort(dir: "ASC" | "DESC") {
    this.sortDir = dir;
    return this;
  }
  cursor(c: string) {
    this.from = c;
    return this;
  }
  limit(n: number) {
    this.size = n;
    return this;
  }
  filters(): never {
    throw new Error("fake KVS: entity filters are not implemented");
  }
  async getMany() {
    const def = ENTITIES[this.entity]?.[this.indexName];
    if (!def)
      throw new Error(
        `fake KVS: no index "${this.indexName}" on entity "${this.entity}" (manifest.yml)`,
      );
    let rows = this.store.entityEntries(this.entity);
    if ("attribute" in def) {
      rows = rows.filter(([, v]) => attrOf(v, def.attribute) !== undefined);
      if (this.where_) {
        if (this.where_.condition !== "EQUAL_TO")
          throw new Error("fake KVS: only equalTo is implemented on a single-attribute index");
        const want = this.where_.values[0];
        rows = rows.filter(([, v]) => attrOf(v, def.attribute) === want);
      }
    } else {
      if (!this.partition) throw new Error(`fake KVS: index "${this.indexName}" needs a partition`);
      if (this.where_) throw new Error("fake KVS: range conditions are not implemented");
      const want = this.partition[0];
      rows = rows.filter(
        ([, v]) => attrOf(v, def.partition) === want && attrOf(v, def.range) !== undefined,
      );
      rows.sort(
        ([ka, a], [kb, b]) => cmp(attrOf(a, def.range), attrOf(b, def.range)) || cmp(ka, kb),
      );
      if (this.sortDir === "DESC") rows.reverse();
    }
    this.store.queries.push({
      entity: this.entity,
      index: this.indexName,
      partition: this.partition,
      where: this.where_,
      sort: this.sortDir,
      limit: this.size,
      cursor: this.from,
    });
    return paginate(rows, this.size, this.from, ([key, value]) => ({ key, value }));
  }
  async getOne() {
    return (await this.getMany()).results[0];
  }
}

class IndexQuery {
  constructor(
    private readonly store: KvsFake,
    private readonly entity: string,
  ) {}
  index(name: string, options?: { partition?: readonly unknown[] }) {
    return new EntityQuery(this.store, this.entity, name, options?.partition);
  }
}

type PendingOp = {
  kind: "set" | "delete" | "check";
  key: string;
  entity?: string;
  value?: unknown;
  conditions?: Filter;
};

class Transaction {
  private readonly pending: PendingOp[] = [];
  constructor(private readonly store: KvsFake) {}
  set(key: string, value: unknown, entity?: { entityName: string; conditions?: Filter }) {
    this.pending.push({
      kind: "set",
      key,
      value,
      entity: entity?.entityName,
      conditions: entity?.conditions,
    });
    return this;
  }
  delete(key: string, entity?: { entityName: string; conditions?: Filter }) {
    this.pending.push({
      kind: "delete",
      key,
      entity: entity?.entityName,
      conditions: entity?.conditions,
    });
    return this;
  }
  check(key: string, entity: { entityName: string; conditions: Filter }) {
    this.pending.push({
      kind: "check",
      key,
      entity: entity.entityName,
      conditions: entity.conditions,
    });
    return this;
  }
  /** All or nothing: every condition is checked before anything is applied. */
  async execute() {
    const ops = this.pending;
    this.store.attempts += 1;
    if (this.store.failing.has(this.store.attempts)) throw new Error("Service unavailable");
    const records: OpRecord[] = ops.map((o) => ({
      kind: o.kind,
      entity: o.entity ?? null,
      key: o.key,
      conditioned: (o.conditions?.filters().length ?? 0) > 0,
    }));
    if (ops.length > KVS_TX_LIMIT) {
      this.store.transactions.push({ operations: ops.length, committed: false, ops: records });
      throw new Error(`Transaction has ${ops.length} operations. The limit is ${KVS_TX_LIMIT}.`);
    }
    for (const o of ops) {
      if (!o.conditions) continue;
      if (!o.entity) throw new Error("fake KVS: conditions are only supported on entity items");
      const current = this.store.entityRow(o.entity, o.key);
      for (const item of o.conditions.filters()) {
        if (!holds(attrOf(current, item.property), item)) {
          this.store.transactions.push({ operations: ops.length, committed: false, ops: records });
          throw new Error(
            `Transaction cancelled: a condition check failed on ${o.entity} ${o.key} (${item.property} ${item.condition})`,
          );
        }
      }
    }
    for (const o of ops) {
      if (o.kind === "set") this.store.write(o.entity, o.key, o.value);
      if (o.kind === "delete") this.store.remove(o.entity, o.key);
    }
    this.store.transactions.push({ operations: ops.length, committed: true, ops: records });
  }
}

export class KvsFake {
  readonly transactions: TxRecord[] = [];
  /** Transaction attempts so far, counted from 1. */
  attempts = 0;
  /** Attempt numbers that fail before touching anything, like a brief outage. */
  readonly failing = new Set<number>();
  readonly queries: QueryRecord[] = [];
  private readonly entities = new Map<string, Map<string, string>>();
  private readonly plain = new Map<string, string>();

  reset() {
    this.attempts = 0;
    this.failing.clear();
    this.transactions.length = 0;
    this.queries.length = 0;
    this.entities.clear();
    this.plain.clear();
  }

  /** What is stored under an entity key right now, for asserting that a write did or did not land. */
  stored(entity: string, key: string): unknown {
    return decode(this.entities.get(entity)?.get(key));
  }
  plainKeys(): string[] {
    return [...this.plain.keys()];
  }
  plainValue(key: string): unknown {
    return decode(this.plain.get(key));
  }

  entityEntries(entity: string): [string, unknown][] {
    this.assertEntity(entity);
    return [...(this.entities.get(entity) ?? new Map<string, string>()).entries()].map(([k, v]) => [
      k,
      decode(v),
    ]);
  }
  entityRow(entity: string, key: string): unknown {
    this.assertEntity(entity);
    return decode(this.entities.get(entity)?.get(key));
  }
  plainEntries(): [string, unknown][] {
    return [...this.plain.entries()].map(([k, v]) => [k, decode(v)]);
  }
  write(entity: string | null | undefined, key: string, value: unknown) {
    if (entity) {
      this.assertEntity(entity);
      let rows = this.entities.get(entity);
      if (!rows) this.entities.set(entity, (rows = new Map<string, string>()));
      rows.set(key, encode(value));
    } else this.plain.set(key, encode(value));
  }
  remove(entity: string | null | undefined, key: string) {
    if (entity) this.entities.get(entity)?.delete(key);
    else this.plain.delete(key);
  }
  private assertEntity(entity: string) {
    if (!ENTITIES[entity])
      throw new Error(
        `fake KVS: unknown entity "${entity}". Declare it in manifest.yml storage.entities.`,
      );
  }

  /** Puts a value straight into storage, outside any transaction (test setup only). */
  seed(entity: string | null, key: string, value: unknown) {
    this.write(entity, key, value);
  }

  /** The object ForgeStore imports as `kvs`. */
  readonly api = {
    get: async (key: string) => decode(this.plain.get(key)),
    set: async (key: string, value: unknown) => void this.write(null, key, value),
    delete: async (key: string) => void this.remove(null, key),
    query: () => new PlainQuery(this),
    entity: (name: string) => ({
      get: async (key: string) => {
        this.assertEntity(name);
        return decode(this.entities.get(name)?.get(key));
      },
      set: async (key: string, value: unknown) => this.write(name, key, value),
      delete: async (key: string) => this.remove(name, key),
      query: () => new IndexQuery(this, name),
    }),
    transact: () => new Transaction(this),
  };

  /** The module as ForgeStore imports it: `kvs` plus the enums and builders beside it. */
  module() {
    return { kvs: this.api, Filter, FilterConditions, Sort, WhereConditions };
  }
}

/* ----------------------------------------------------------------------------------------------- */
/* @forge/api                                                                                       */
/* ----------------------------------------------------------------------------------------------- */

export type Identity = "user" | "app";
export type JiraCall = {
  identity: Identity;
  method: string;
  path: string;
  body: unknown;
  headers: Record<string, string>;
};
export type Reply = { status?: number; body?: unknown };
export type Handler = Reply | ((call: JiraCall) => Reply);

type ReplyInit = {
  method?: string;
  headers?: Record<string, string>;
  body?: string | ArrayBuffer | URLSearchParams;
};

function parseBody(body: ReplyInit["body"]): unknown {
  if (typeof body !== "string") return undefined;
  try {
    return JSON.parse(body);
  } catch {
    return body;
  }
}

function toResponse(reply: Reply) {
  const status = reply.status ?? 200;
  const text =
    typeof reply.body === "string"
      ? reply.body
      : reply.body === undefined
        ? ""
        : JSON.stringify(reply.body);
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: "",
    headers: {
      get: () => null,
      has: () => false,
      forEach: () => undefined,
      append: () => undefined,
      delete: () => undefined,
      set: () => undefined,
    },
    json: async () => JSON.parse(text),
    text: async () => text,
    arrayBuffer: async () => new ArrayBuffer(0),
  };
}

/**
 * Stand-in for `api` from `@forge/api`. `asUser()` and `asApp()` return a `requestJira` that records
 * every call (identity, method, path, parsed body) and answers from a routing table the test fills in.
 * A request no rule answers throws, so an unexpected call fails the test.
 */
export class ApiFake {
  readonly calls: JiraCall[] = [];
  private rules: { method: string; match: string | RegExp; handler: Handler }[] = [];

  /** `route` is the real tag from @forge/api, so paths are built exactly as in production. */
  constructor(private readonly route: typeof RouteTag) {}

  reset() {
    this.calls.length = 0;
    this.rules = [];
  }

  on(method: string, match: string | RegExp, handler: Handler) {
    this.rules.push({ method: method.toUpperCase(), match, handler });
  }

  private request(identity: Identity, route: unknown, init?: ReplyInit) {
    if (
      typeof route !== "object" ||
      route === null ||
      typeof (route as { value?: unknown }).value !== "string"
    ) {
      throw new Error("You must create your route using the 'route' export from '@forge/api'.");
    }
    const path = (route as { value: string }).value;
    const method = (init?.method ?? "GET").toUpperCase();
    const call: JiraCall = {
      identity,
      method,
      path,
      body: parseBody(init?.body),
      headers: { ...(init?.headers ?? {}) },
    };
    this.calls.push(call);
    const rule = this.rules.find(
      (r) =>
        r.method === method &&
        (typeof r.match === "string" ? r.match === path : r.match.test(path)),
    );
    if (!rule) throw new Error(`No fake route for ${identity} ${method} ${path}`);
    return toResponse(typeof rule.handler === "function" ? rule.handler(call) : rule.handler);
  }

  private identity(kind: Identity) {
    return {
      requestJira: async (route: unknown, init?: ReplyInit) => this.request(kind, route, init),
    };
  }

  module() {
    return {
      default: { asUser: () => this.identity("user"), asApp: () => this.identity("app") },
      route: this.route,
      getAppContext: () => ({
        appAri: { appId: "app-1" },
        environmentAri: { environmentId: "env-1" },
      }),
    };
  }
}
