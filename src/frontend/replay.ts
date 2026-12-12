/**
 * The public replay: The Pit's own service and dispatcher, with an in-memory Jira holding the demo
 * company, saved in this browser. "Pretend Jira" moves the work items so the books settle as they
 * would on a site.
 */
import { dispatch } from "../app/dispatch";
import type { FakeWorld } from "../app/fakeJira";
import { FakeJira } from "../app/fakeJira";
import { MemoryStore, type Snapshot } from "../app/memory";
import { Pit } from "../app/pit";
import { loadedReplay, YOU } from "../app/replayWorld";
import { addDays, dayIn } from "../core/time";

const KEY = "the-pit.replay.v2";

type Saved = { world: FakeWorld; snapshot: Snapshot; offsetMs: number; n: number };

let state: { world: FakeWorld; store: MemoryStore; offsetMs: number; n: number } | null = null;
const listeners = new Set<() => void>();

const now = () => new Date(Date.now() + (state?.offsetMs ?? 0)).toISOString();

function save() {
  if (!state) return;
  const saved: Saved = {
    world: state.world,
    snapshot: state.store.snapshot(),
    offsetMs: state.offsetMs,
    n: state.n,
  };
  try {
    localStorage.setItem(KEY, JSON.stringify(saved));
  } catch {
    // Private browsing: the replay still works for this visit.
  }
}

function ids() {
  state!.n += 1;
  return `r${state!.n.toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function fresh() {
  let n = 0;
  const r = loadedReplay(new Date().toISOString(), () => `seed-${(++n).toString(36)}`);
  const store = new MemoryStore(undefined, () => save());
  state = { world: r.world, store, offsetMs: 0, n: 0 };
  return store.load(r.seed.change);
}

export async function boot() {
  const raw = typeof localStorage !== "undefined" ? localStorage.getItem(KEY) : null;
  if (raw) {
    try {
      const saved = JSON.parse(raw) as Saved;
      state = {
        world: saved.world,
        store: new MemoryStore(saved.snapshot, () => save()),
        offsetMs: saved.offsetMs,
        n: saved.n,
      };
      return;
    } catch {
      localStorage.removeItem(KEY);
    }
  }
  await fresh();
}

export async function resetReplay() {
  localStorage.removeItem(KEY);
  await fresh();
  emit();
}

function pit() {
  const jira = new FakeJira(state!.world, now);
  return {
    jira,
    pit: new Pit({
      store: state!.store,
      jira,
      bus: { publish: async () => queueMicrotask(emit) },
      clock: { now },
      ids,
    }),
  };
}

export async function replayCall<T>(
  method: string,
  args: Record<string, unknown>,
  issueKey?: string,
): Promise<T> {
  if (!state) await boot();
  if (method === "demo-status")
    return { state: { step: 6, projectKey: "BRL" }, steps: [], own: 0 } as T;
  const { pit: p, jira } = pit();
  const out = (await dispatch(p, jira, { accountId: YOU.accountId }, method, args, issueKey)) as T;
  save();
  return out;
}

export function onReplayChange(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function emit() {
  for (const fn of listeners) fn();
}

// ------------------------------------------------------------------ Pretend Jira

export function replayIssues() {
  return state?.world.issues ?? [];
}

export function replayNow() {
  return now();
}

async function after(fn: () => void, then?: (p: Pit) => Promise<unknown>) {
  fn();
  for (const i of state!.world.issues) i.updated = i.updated;
  const { pit: p } = pit();
  if (then) await then(p);
  save();
  emit();
}

export const pretend = {
  async done(key: string) {
    await after(
      () => {
        const i = state!.world.issues.find((x) => x.key === key)!;
        Object.assign(i, {
          statusCategory: "done",
          statusName: "Done",
          resolutionDate: now(),
          updated: now(),
        });
      },
      (p) => p.onIssueChanged(key),
    );
  },
  async moveDue(key: string, days: number) {
    await after(
      () => {
        const i = state!.world.issues.find((x) => x.key === key)!;
        i.dueDate = dayIn(addDays(now(), days), state!.world.timeZone);
        i.updated = now();
      },
      (p) => p.onIssueChanged(key),
    );
  },
  async release() {
    await after(
      () => {
        const v = state!.world.versions[0]!;
        v.released = true;
      },
      (p) => p.onVersionChanged(state!.world.versions[0]!.id),
    );
  },
  async closeSprint() {
    await after(
      () => {
        state!.world.sprints[0]!.state = "closed";
      },
      (p) => p.onSprintClosed(state!.world.sprints[0]!.id),
    );
  },
  async incident() {
    const n = state!.world.issues.length + 1;
    const key = `BRL-${n}`;
    await after(
      () => {
        state!.world.issues.push({
          id: String(20_000 + n),
          key,
          summary: "Checkout returns 'it is raining' to every customer in Leeds",
          projectKey: "BRL",
          issueType: "Bug",
          statusName: "To Do",
          statusCategory: "new",
          created: now(),
          updated: now(),
          resolutionDate: null,
          dueDate: null,
          assigneeId: "demo:dev",
          assigneeName: "Dev",
          priority: "Highest",
          labels: ["incident"],
          fixVersions: [],
        });
      },
      (p) => p.onIssueCreated(key),
    );
    return key;
  },
  async skip(days: number) {
    await after(
      () => {
        state!.offsetMs += days * 86_400_000;
      },
      (p) => p.sweep(),
    );
  },
};
