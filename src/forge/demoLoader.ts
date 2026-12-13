/**
 * Loads the demo company into a Jira Software project, one short step per call so no invocation runs
 * long: a release, two sprints, eighteen work items with due dates and statuses, then ten days of
 * trading history played through the real market maker. Running it again restores the same scene on
 * the same work items, so the demo can be replayed.
 */
import api, { getAppContext, route } from "@forge/api";
import { kvs } from "@forge/kvs";
import { DEMO_ISSUES, seedDemo } from "../app/demo";
import type { StorePort } from "../app/ports";
import type { Market } from "../core/model";
import { addDays, dayIn } from "../core/time";
import { ForgeJira } from "./jira";

type DemoState = {
  projectKey: string;
  step: number;
  versionId?: string;
  versionName?: string;
  releaseDate?: string;
  currentSprint?: { id: number; name: string };
  nextSprint?: { id: number; name: string };
  boardId?: number;
  issues?: Record<string, { id: string; key: string }>;
  types?: Record<string, string>;
  /** Work items whose fields, or statuses, are done in the current pass: the steps resume from here. */
  cursor?: number;
  loadedAt?: string;
  timeZone?: string;
};

export const STEPS = [
  "Checking the project",
  "Clearing the old books",
  "Opening a release and two sprints",
  "Writing the work items",
  "Setting due dates, priorities and owners",
  "Moving work into sprints",
  "Setting statuses and flags",
  "Hiring the demo team and replaying ten days of trading",
  "Chalking the odds onto the work items",
] as const;

const KEY = "demo:state";
const J = { "Content-Type": "application/json", Accept: "application/json" };
/** Each call stops starting new work after this long, well inside Forge's 25 seconds. */
const BUDGET_MS = 14_000;
const PARALLEL = 6;

async function call<T>(
  path: ReturnType<typeof route>,
  init?: { method?: string; body?: unknown },
): Promise<T> {
  const res = await api.asUser().requestJira(path, {
    method: init?.method ?? "GET",
    headers: J,
    body: init?.body === undefined ? undefined : JSON.stringify(init.body),
  });
  if (!res.ok) throw new Error(`Jira said no (${res.status}): ${(await res.text()).slice(0, 240)}`);
  return res.status === 204 ? (undefined as T) : ((await res.json()) as T);
}

/**
 * Works through items from `from`, a few at a time, until they are all done or the time budget is
 * spent. Returns how many are done, counted from the start of the list.
 */
async function chunked<T>(
  items: T[],
  from: number,
  until: number,
  fn: (item: T) => Promise<unknown>,
) {
  let done = from;
  while (done < items.length && Date.now() < until) {
    await Promise.all(items.slice(done, done + PARALLEL).map(fn));
    done = Math.min(items.length, done + PARALLEL);
  }
  return done;
}

export async function demoStatus(store: StorePort) {
  const state = await kvs.get<DemoState>(KEY);
  // Books the team opened itself. Loading the demo sweeps them off the board, so the back office says so first.
  const own = (await store.markets()).filter((m) => !m.demo && m.status === "open").length;
  return { state: state ?? null, steps: STEPS, own };
}

/**
 * Puts the book on every work item of the demo project. Jira hides an app's panel on a work item until somebody asks
 * for it there, unless an admin pins it to the project. If Jira refuses, View app actions on the work item still opens it.
 */
async function pinPanel(projectKey: string) {
  const { appAri, environmentAri } = getAppContext();
  await call(route`/rest/api/3/forge/panel/action/bulk/async`, {
    method: "POST",
    body: {
      moduleId: `ari:cloud:ecosystem::extension/${appAri.appId}/${environmentAri.environmentId}/static/pit-panel`,
      projectList: [{ projectIdOrKey: projectKey, action: "PIN" }],
    },
  });
}

/** Rubs the odds off the work items of these books. Returns false when the time ran out. */
async function rubOff(store: StorePort, until: number, which: (m: Market) => boolean) {
  const app = new ForgeJira("app");
  const chalked = (await store.markets()).filter(
    (m) => m.subject.issueId && m.oddsWritten !== undefined && which(m),
  );
  for (let i = 0; i < chalked.length; i += PARALLEL) {
    if (Date.now() > until) return false;
    const batch = chalked.slice(i, i + PARALLEL);
    await Promise.all(
      batch.map((m) => app.setOdds(m.subject.issueId!, null).catch(() => undefined)),
    );
    await store.load({
      markets: batch.map((m) => ({ value: { ...m, oddsWritten: undefined }, expected: m.version })),
    });
  }
  return true;
}

/**
 * Shuts the shop: rubs the odds off the work items, then clears every book, wallet and house rule. Jira keeps its
 * tickets and their comments. Returns false when the time ran out; call it again to carry on.
 */
export async function clearShop(store: StorePort) {
  const until = Date.now() + BUDGET_MS;
  if (!(await rubOff(store, until, () => true))) return { finished: false };
  const finished = await store.wipe(Math.max(1000, until - Date.now()));
  const state = await kvs.get<DemoState>(KEY);
  if (finished && state) await kvs.set(KEY, { ...state, step: 0, cursor: 0, loadedAt: undefined });
  return { finished };
}

export async function demoStart(projectKey: string) {
  const key = projectKey.trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9_]{0,19}$/.test(key))
    throw new Error("Give the key of a Jira Software project, for example BRL");
  const previous = await kvs.get<DemoState>(KEY);
  const state: DemoState =
    previous && previous.projectKey === key
      ? { ...previous, step: 0, cursor: 0 }
      : { projectKey: key, step: 0 };
  await kvs.set(KEY, state);
  return state;
}

/**
 * Runs the next step, or the next slice of a long one. Returns the state; `step === STEPS.length`
 * means done. A step that runs out of time keeps its number and its cursor, and the screen calls again.
 */
export async function demoStep(
  store: StorePort,
  you: { accountId: string },
  chalk: () => Promise<unknown> = async () => undefined,
) {
  const state = await kvs.get<DemoState>(KEY);
  if (!state) throw new Error("Start the demo first");
  const until = Date.now() + BUDGET_MS;
  const now = new Date().toISOString();
  const s = { ...state };
  let finished = true;
  switch (s.step) {
    case 0: {
      const project = await call<{
        key: string;
        id: string;
        issueTypes: { id: string; name: string; subtask: boolean }[];
      }>(route`/rest/api/3/project/${s.projectKey}`);
      const names = project.issueTypes.filter((t) => !t.subtask).map((t) => t.name);
      const pickType = (want: string) =>
        names.find((n) => n.toLowerCase() === want.toLowerCase()) ??
        names.find((n) => n !== "Epic") ??
        names[0]!;
      s.types = { Story: pickType("Story"), Bug: pickType("Bug"), Task: pickType("Task") };
      const boards = await call<{ values: { id: number; type: string }[] }>(
        route`/rest/agile/1.0/board?projectKeyOrId=${s.projectKey}`,
      );
      // Company-managed Scrum boards say "scrum". Team-managed ones say "simple", sprints or no sprints,
      // so the only honest question is whether the board will list any.
      let board: { id: number } | undefined;
      for (const b of boards.values.filter((x) => x.type !== "kanban").slice(0, 3)) {
        board = await call(
          route`/rest/agile/1.0/board/${String(b.id)}/sprint?state=active,future`,
        ).then(
          () => b,
          () => undefined,
        );
        if (board) break;
      }
      if (!board)
        throw new Error(
          `The demo needs sprints to bet on, and ${s.projectKey} has none. Create a Scrum project, or turn on Sprints under Project settings, Features.`,
        );
      s.boardId = board.id;
      // The loader renames sprints and sets their dates, so it moves into an empty house or its own.
      const theirs = await call<{ issues: { key: string }[] }>(route`/rest/api/3/search/jql`, {
        method: "POST",
        body: {
          jql: `project = "${s.projectKey}" AND sprint IS NOT EMPTY AND statusCategory != Done AND (labels IS EMPTY OR labels != "the-pit-demo")`,
          fields: ["summary"],
          maxResults: 1,
        },
      });
      if (theirs.issues.length)
        throw new Error(
          `${s.projectKey} has real work in its sprints (${theirs.issues[0]!.key}, for one), and the demo would rearrange the furniture. Give it an empty Scrum project, and use "Open the books" for ${s.projectKey}.`,
        );
      const me = await call<{ timeZone?: string }>(route`/rest/api/3/myself`);
      s.timeZone = me.timeZone ?? "UTC";
      await pinPanel(s.projectKey).catch(() => undefined);
      break;
    }
    case 1: {
      // Clear the old books before touching any work item, so Jira's triggers find nothing to settle. The demo's own
      // work items get new odds in the last step; everybody else's come off here.
      const elsewhere = (m: Market) =>
        !m.demo || !m.subject.issueKey?.startsWith(`${s.projectKey}-`);
      finished =
        (await rubOff(store, until, elsewhere)) &&
        (await store.wipe(Math.max(1000, until - Date.now())));
      break;
    }
    case 2: {
      const releaseDate = dayIn(addDays(now, 7), s.timeZone);
      if (s.versionId) {
        await call(route`/rest/api/3/version/${s.versionId}`, {
          method: "PUT",
          body: { releaseDate, released: false },
        });
      } else {
        const project = await call<{ id: string }>(route`/rest/api/3/project/${s.projectKey}`);
        const existing = await call<{ id: string; name: string }[]>(
          route`/rest/api/3/project/${s.projectKey}/versions`,
        );
        const found = existing.find((v) => v.name === "Brolly 2.8");
        const v =
          found ??
          (await call<{ id: string; name: string }>(route`/rest/api/3/version`, {
            method: "POST",
            body: {
              name: "Brolly 2.8",
              projectId: Number(project.id),
              releaseDate,
              description: "Umbrellas, delivered before it rains.",
            },
          }));
        if (found)
          await call(route`/rest/api/3/version/${found.id}`, {
            method: "PUT",
            body: { releaseDate, released: false },
          });
        s.versionId = String(v.id);
        s.versionName = v.name;
      }
      s.releaseDate = releaseDate;
      const sprints = await call<{ values: { id: number; name: string; state: string }[] }>(
        route`/rest/agile/1.0/board/${String(s.boardId)}/sprint?state=active,future`,
      );
      const start = addDays(now, -7);
      const end = addDays(now, 7);
      let current = s.currentSprint
        ? sprints.values.find((x) => x.id === s.currentSprint!.id)
        : sprints.values.find((x) => x.state === "active");
      if (!current) {
        const future = sprints.values.find(
          (x) => x.state === "future" && x.id !== s.nextSprint?.id,
        );
        current =
          future ??
          (await call<{ id: number; name: string; state: string }>(route`/rest/agile/1.0/sprint`, {
            method: "POST",
            body: { name: "Sprint 12", originBoardId: s.boardId },
          }));
      }
      await call(route`/rest/agile/1.0/sprint/${String(current.id)}`, {
        method: "POST",
        body: { name: "Sprint 12", startDate: start, endDate: end, state: "active" },
      });
      s.currentSprint = { id: current.id, name: "Sprint 12" };
      let next = s.nextSprint
        ? sprints.values.find((x) => x.id === s.nextSprint!.id)
        : sprints.values.find((x) => x.state === "future" && x.id !== current!.id);
      if (!next)
        next = await call<{ id: number; name: string; state: string }>(
          route`/rest/agile/1.0/sprint`,
          { method: "POST", body: { name: "Sprint 13", originBoardId: s.boardId } },
        );
      else
        await call(route`/rest/agile/1.0/sprint/${String(next.id)}`, {
          method: "POST",
          body: { name: "Sprint 13" },
        });
      s.nextSprint = { id: next.id, name: "Sprint 13" };
      break;
    }
    case 3: {
      const issues: Record<string, { id: string; key: string }> = { ...(s.issues ?? {}) };
      // Reuse demo work items already in the project (a reload, or a run cut short), by summary.
      const there = await call<{
        issues: { id: string; key: string; fields: { summary: string } }[];
      }>(route`/rest/api/3/search/jql`, {
        method: "POST",
        body: {
          jql: `project = "${s.projectKey}" AND labels = "the-pit-demo" ORDER BY created ASC`,
          fields: ["summary"],
          maxResults: 100,
        },
      });
      for (const it of DEMO_ISSUES) {
        const hit = there.issues.find((i) => i.fields.summary === it.summary);
        if (hit && !issues[it.ref]) issues[it.ref] = { id: String(hit.id), key: hit.key };
      }
      const missing = DEMO_ISSUES.filter((it) => !issues[it.ref]);
      if (missing.length) {
        const res = await call<{ issues: { id: string; key: string }[] }>(
          route`/rest/api/3/issue/bulk`,
          {
            method: "POST",
            body: {
              issueUpdates: missing.map((it) => ({
                fields: {
                  project: { key: s.projectKey },
                  summary: it.summary,
                  issuetype: { name: s.types![it.type] },
                  labels: ["the-pit-demo", ...(it.labels ?? [])],
                },
              })),
            },
          },
        );
        res.issues.forEach(
          (created, i) => (issues[missing[i]!.ref] = { id: String(created.id), key: created.key }),
        );
      }
      s.issues = issues;
      s.cursor = 0;
      break;
    }
    case 4: {
      const app = new ForgeJira("app");
      const done = await chunked(DEMO_ISSUES, s.cursor ?? 0, until, async (it) => {
        // A reload starts clean: the filings and results The Pit posted last time go.
        await app.clearOwnComments(s.issues![it.ref]!.key).catch(() => 0);
        return call(route`/rest/api/3/issue/${s.issues![it.ref]!.key}`, {
          method: "PUT",
          body: {
            fields: {
              duedate: it.due === null ? null : dayIn(addDays(now, it.due), s.timeZone),
              fixVersions: it.release ? [{ id: s.versionId }] : [],
              priority: { name: it.priority },
              assignee: it.assignee === "you" ? { accountId: you.accountId } : null,
            },
          },
        }).catch(() =>
          // Some schemes hide priority: set what the screen allows.
          call(route`/rest/api/3/issue/${s.issues![it.ref]!.key}`, {
            method: "PUT",
            body: {
              fields: {
                duedate: it.due === null ? null : dayIn(addDays(now, it.due), s.timeZone),
                fixVersions: it.release ? [{ id: s.versionId }] : [],
              },
            },
          }).catch(() => undefined),
        );
      });
      s.cursor = done < DEMO_ISSUES.length ? done : 0;
      finished = done >= DEMO_ISSUES.length;
      break;
    }
    case 5: {
      const keys = (which: "current" | "next") =>
        DEMO_ISSUES.filter((i) => i.sprint === which).map((i) => s.issues![i.ref]!.key);
      await call(route`/rest/agile/1.0/sprint/${String(s.currentSprint!.id)}/issue`, {
        method: "POST",
        body: { issues: keys("current") },
      });
      await call(route`/rest/agile/1.0/sprint/${String(s.nextSprint!.id)}/issue`, {
        method: "POST",
        body: { issues: keys("next") },
      });
      const backlog = DEMO_ISSUES.filter((i) => i.sprint === null).map(
        (i) => s.issues![i.ref]!.key,
      );
      if (backlog.length)
        await call(route`/rest/agile/1.0/backlog/issue`, {
          method: "POST",
          body: { issues: backlog },
        }).catch(() => undefined);
      s.cursor = 0;
      break;
    }
    case 6: {
      const done = await chunked(DEMO_ISSUES, s.cursor ?? 0, until, async (it) => {
        const key = s.issues![it.ref]!.key;
        const want = { todo: "new", progress: "indeterminate", done: "done" }[it.status];
        const current = await call<{ fields: { status: { statusCategory: { key: string } } } }>(
          route`/rest/api/3/issue/${key}?fields=status`,
        );
        if (current.fields.status.statusCategory.key === want) return;
        const t = await call<{
          transitions: { id: string; to: { statusCategory: { key: string } } }[];
        }>(route`/rest/api/3/issue/${key}/transitions`);
        const go = t.transitions.find((x) => x.to.statusCategory.key === want);
        if (go)
          await call(route`/rest/api/3/issue/${key}/transitions`, {
            method: "POST",
            body: { transition: { id: go.id } },
          });
      });
      s.cursor = done < DEMO_ISSUES.length ? done : 0;
      finished = done >= DEMO_ISSUES.length;
      if (!finished) break;
      // A reload starts from one flag, on the payment bug: flags raised from the paper come down.
      const user = new ForgeJira("user");
      const want = DEMO_ISSUES.filter((i) => i.flagged).map((i) => s.issues![i.ref]!.key);
      const ours = new Set(Object.values(s.issues!).map((i) => i.key));
      const up = (await user.flagged(s.projectKey).catch(() => [])).filter((k) => ours.has(k));
      for (const key of new Set([...up, ...want])) await user.unflag(key).catch(() => undefined);
      for (const key of want) await user.flag(key).catch(() => undefined);
      break;
    }
    case 7: {
      const person = await call<{ displayName: string }>(
        route`/rest/api/3/user?accountId=${you.accountId}`,
      );
      const seed = seedDemo({
        now,
        timeZone: s.timeZone ?? "UTC",
        projectKey: s.projectKey,
        you: { accountId: you.accountId, name: person.displayName },
        issues: s.issues!,
        version: {
          id: s.versionId!,
          name: s.versionName ?? "Brolly 2.8",
          releaseDate: s.releaseDate!,
        },
        sprint: s.currentSprint!,
        ids: () => crypto.randomUUID(),
      });
      await store.load(seed.change);
      // Read one book back by key (strongly consistent) before calling the shop open.
      const first = seed.change.markets?.[0]?.value.id;
      if (first && !(await store.market(first)))
        throw new Error("The books did not stick. Give it a minute and load the demo again.");
      s.loadedAt = now;
      break;
    }
    case 8: {
      await chalk();
      break;
    }
    default:
      return s;
  }
  if (finished) s.step += 1;
  await kvs.set(KEY, s);
  return s;
}

export async function demoMarketIds(store: StorePort) {
  return (await store.markets())
    .filter((m) => m.demo)
    .map((m) => ({ id: m.id, issueKey: m.subject.issueKey }));
}
