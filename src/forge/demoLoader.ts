/**
 * Loads the demo company into a Jira Software project, one short step per call so no invocation runs
 * long: a release, two sprints, eighteen work items with due dates and statuses, then ten days of
 * trading history played through the real market maker. Running it again restores the same scene on
 * the same work items, so the demo can be replayed.
 */
import api, { route } from "@forge/api";
import { kvs } from "@forge/kvs";
import { DEMO_ISSUES, seedDemo } from "../app/demo";
import type { StorePort } from "../app/ports";
import { addDays, dayIn } from "../core/time";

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
  loadedAt?: string;
  timeZone?: string;
};

export const STEPS = [
  "Checking the project",
  "Opening a release and two sprints",
  "Writing the work items",
  "Moving work into sprints",
  "Setting statuses and flags",
  "Hiring the demo team and replaying ten days of trading",
] as const;

const KEY = "demo:state";
const J = { "Content-Type": "application/json", Accept: "application/json" };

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

export async function demoStatus() {
  const state = await kvs.get<DemoState>(KEY);
  return { state: state ?? null, steps: STEPS };
}

export async function demoStart(projectKey: string) {
  const key = projectKey.trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9_]{0,19}$/.test(key))
    throw new Error("Give the key of a Jira Software project, for example BRL");
  const previous = await kvs.get<DemoState>(KEY);
  const state: DemoState =
    previous && previous.projectKey === key
      ? { ...previous, step: 0 }
      : { projectKey: key, step: 0 };
  await kvs.set(KEY, state);
  return state;
}

/** Runs the next step. Returns the state; `step === STEPS.length` means done. */
export async function demoStep(store: StorePort, you: { accountId: string }) {
  const state = await kvs.get<DemoState>(KEY);
  if (!state) throw new Error("Start the demo first");
  const now = new Date().toISOString();
  const s = { ...state };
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
      const board = boards.values.find((b) => b.type === "scrum");
      if (!board) throw new Error("The demo needs a Scrum project, so it has sprints to bet on");
      s.boardId = board.id;
      const me = await call<{ timeZone?: string }>(route`/rest/api/3/myself`);
      s.timeZone = me.timeZone ?? "UTC";
      break;
    }
    case 1: {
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
    case 2: {
      const issues: Record<string, { id: string; key: string }> = { ...(s.issues ?? {}) };
      const missing = DEMO_ISSUES.filter((it) => !issues[it.ref]);
      if (missing.length) {
        const res = await call<{ issues: { id: string; key: string }[]; errors?: unknown[] }>(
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
      for (const it of DEMO_ISSUES) {
        const ref = issues[it.ref]!;
        const fields: Record<string, unknown> = {
          duedate: it.due === null ? null : dayIn(addDays(now, it.due), s.timeZone),
          fixVersions: it.release ? [{ id: s.versionId }] : [],
        };
        await call(route`/rest/api/3/issue/${ref.key}`, { method: "PUT", body: { fields } }).catch(
          () => undefined,
        );
        await call(route`/rest/api/3/issue/${ref.key}`, {
          method: "PUT",
          body: { fields: { priority: { name: it.priority } } },
        }).catch(() => undefined);
        await call(route`/rest/api/3/issue/${ref.key}/assignee`, {
          method: "PUT",
          body: { accountId: it.assignee === "you" ? you.accountId : null },
        }).catch(() => undefined);
      }
      break;
    }
    case 3: {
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
      break;
    }
    case 4: {
      for (const it of DEMO_ISSUES) {
        const key = s.issues![it.ref]!.key;
        const want = { todo: "new", progress: "indeterminate", done: "done" }[it.status];
        const current = await call<{ fields: { status: { statusCategory: { key: string } } } }>(
          route`/rest/api/3/issue/${key}?fields=status`,
        );
        if (current.fields.status.statusCategory.key !== want) {
          const t = await call<{
            transitions: { id: string; to: { statusCategory: { key: string } } }[];
          }>(route`/rest/api/3/issue/${key}/transitions`);
          const go = t.transitions.find((x) => x.to.statusCategory.key === want);
          if (go)
            await call(route`/rest/api/3/issue/${key}/transitions`, {
              method: "POST",
              body: { transition: { id: go.id } },
            });
        }
      }
      const flagged = DEMO_ISSUES.filter((i) => i.flagged).map((i) => s.issues![i.ref]!.key);
      const fields = await call<{ id: string; name: string }[]>(route`/rest/api/3/field`);
      const flag = fields.find((f) => f.name === "Flagged");
      for (const key of flagged) {
        if (flag)
          await call(route`/rest/api/3/issue/${key}`, {
            method: "PUT",
            body: { fields: { [flag.id]: null } },
          }).catch(() => undefined);
        if (flag)
          await call(route`/rest/api/3/issue/${key}`, {
            method: "PUT",
            body: { fields: { [flag.id]: [{ value: "Impediment" }] } },
          }).catch(() => undefined);
      }
      break;
    }
    case 5: {
      await store.wipe();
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
      s.loadedAt = now;
      break;
    }
    default:
      return s;
  }
  s.step += 1;
  await kvs.set(KEY, s);
  return s;
}

export async function demoMarketIds(store: StorePort) {
  return (await store.markets())
    .filter((m) => m.demo)
    .map((m) => ({ id: m.id, issueKey: m.subject.issueKey }));
}
