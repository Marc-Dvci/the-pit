/**
 * In-memory store with the same all-or-nothing, version-checked commits as the Forge store. Used by
 * the public replay (persisted to localStorage) and by the tests.
 */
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
} from "./ports";

export type Snapshot = {
  markets: Record<string, Market>;
  wallets: Record<string, Wallet>;
  positions: Record<string, Position>;
  bounties: Record<string, Bounty>;
  potatoes: Record<string, Potato>;
  drafts: Record<string, Draft>;
  accas: Record<string, Acca>;
  entries: Entry[];
  trades: Trade[];
  filings: Filing[];
  settings: Settings;
};

export const emptySnapshot = (): Snapshot => ({
  markets: {},
  wallets: {},
  positions: {},
  bounties: {},
  potatoes: {},
  drafts: {},
  accas: {},
  entries: [],
  trades: [],
  filings: [],
  settings: { ...DEFAULT_SETTINGS },
});

const clone = <T>(x: T): T => structuredClone(x);
const posKey = (marketId: string, traderId: string) => `${marketId}|${traderId}`;
const newestFirst = <T extends { at: string; id: string }>(a: T, b: T) =>
  b.at.localeCompare(a.at) || b.id.localeCompare(a.id);

export class MemoryStore implements StorePort {
  constructor(
    private data: Snapshot = emptySnapshot(),
    private onCommit?: (s: Snapshot) => void,
  ) {}

  snapshot(): Snapshot {
    return clone(this.data);
  }

  async market(id: string) {
    return clone(this.data.markets[id] ?? null);
  }
  async markets() {
    return clone(Object.values(this.data.markets));
  }
  async wallet(id: string) {
    return clone(this.data.wallets[id] ?? null);
  }
  async wallets() {
    return clone(Object.values(this.data.wallets));
  }
  async position(marketId: string, traderId: string) {
    return clone(this.data.positions[posKey(marketId, traderId)] ?? null);
  }
  async positions(marketId: string) {
    return clone(Object.values(this.data.positions).filter((p) => p.marketId === marketId));
  }
  async allPositions() {
    return clone(Object.values(this.data.positions));
  }
  async trades(limit: number, marketId?: string) {
    return clone(
      this.data.trades
        .filter((t) => !marketId || t.marketId === marketId)
        .sort(newestFirst)
        .slice(0, limit),
    );
  }
  async filings(limit: number, marketId?: string) {
    return clone(
      this.data.filings
        .filter((f) => !marketId || f.marketId === marketId)
        .sort(newestFirst)
        .slice(0, limit),
    );
  }
  async journal() {
    return clone(this.data.entries);
  }
  async bounties() {
    return clone(Object.values(this.data.bounties));
  }
  async potatoes() {
    return clone(Object.values(this.data.potatoes));
  }
  async draft(id: string) {
    return clone(this.data.drafts[id] ?? null);
  }
  async drafts() {
    return clone(Object.values(this.data.drafts));
  }
  async accas() {
    return clone(Object.values(this.data.accas ?? {}));
  }
  async settings() {
    return clone(this.data.settings);
  }

  async commit(change: Commit) {
    const next = clone(this.data);
    const apply = <T extends { version: number }>(
      table: Record<string, T>,
      rows: Versioned<T>[] | undefined,
      key: (v: T) => string,
    ) => {
      for (const { value, expected } of rows ?? []) {
        const k = key(value);
        const current = table[k];
        if ((current?.version ?? 0) !== expected) throw new Conflict();
        table[k] = clone(value);
      }
    };
    apply(next.markets, change.markets, (m) => m.id);
    apply(next.wallets, change.wallets, (w) => w.id);
    apply(next.positions, change.positions, (p) => posKey(p.marketId, p.traderId));
    apply(next.bounties, change.bounties, (b) => b.id);
    apply(next.potatoes, change.potatoes, (p) => p.id);
    apply(next.drafts, change.drafts, (d) => d.id);
    apply((next.accas ??= {}), change.accas, (a) => a.id);
    next.entries.push(...clone(change.entries ?? []));
    next.trades.push(...clone(change.trades ?? []));
    next.filings.push(...clone(change.filings ?? []));
    if (change.settings) next.settings = clone(change.settings);
    this.data = next;
    this.onCommit?.(this.snapshot());
  }

  async load(change: Commit) {
    const strip = <T extends { version: number }>(rows?: Versioned<T>[]) =>
      rows?.map(({ value }) => ({ value, expected: -1 }));
    const next = clone(this.data);
    const put = <T>(
      table: Record<string, T>,
      rows: Versioned<T>[] | undefined,
      key: (v: T) => string,
    ) => {
      for (const { value } of rows ?? []) table[key(value)] = clone(value);
    };
    put(next.markets, strip(change.markets), (m) => m.id);
    put(next.wallets, strip(change.wallets), (w) => w.id);
    put(next.positions, strip(change.positions), (p) => posKey(p.marketId, p.traderId));
    put(next.bounties, strip(change.bounties), (b) => b.id);
    put(next.potatoes, strip(change.potatoes), (p) => p.id);
    put(next.drafts, strip(change.drafts), (d) => d.id);
    put((next.accas ??= {}), strip(change.accas), (a) => a.id);
    next.entries.push(...clone(change.entries ?? []));
    next.trades.push(...clone(change.trades ?? []));
    next.filings.push(...clone(change.filings ?? []));
    if (change.settings) next.settings = clone(change.settings);
    this.data = next;
    this.onCommit?.(this.snapshot());
  }

  async wipe() {
    this.data = emptySnapshot();
    this.onCommit?.(this.snapshot());
    return true;
  }
}
