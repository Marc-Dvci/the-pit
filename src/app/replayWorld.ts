/**
 * The demo company as an in-memory Jira, for the public replay and the tests: the same work items the
 * demo loader writes to a real site, with their dates relative to now.
 */
import { addDays, dayIn } from "../core/time";
import { DEMO_ISSUES, PERSONAS, seedDemo } from "./demo";
import { FakeJira, emptyWorld, type FakeWorld } from "./fakeJira";
import { MemoryStore } from "./memory";
import type { IssueFacts } from "./ports";

export const REPLAY_PROJECT = "BRL";
export const YOU = { accountId: "you", name: "You" };

export function demoWorld(now: string, you = YOU) {
  const world: FakeWorld = emptyWorld();
  const timeZone = world.timeZone;
  const version = {
    id: "10100",
    name: "Brolly 2.8",
    releaseDate: dayIn(addDays(now, 7), timeZone),
  };
  const sprint = { id: 12, name: "Sprint 12" };
  const keys: Record<string, IssueFacts> = {};
  DEMO_ISSUES.forEach((it, i) => {
    const created = addDays(now, -it.age);
    const resolved =
      it.status === "done"
        ? addDays(now, it.due !== null && it.due < 0 ? it.due - 0.5 : -0.5)
        : null;
    const facts: IssueFacts = {
      id: String(10_000 + i),
      key: `${REPLAY_PROJECT}-${i + 1}`,
      summary: it.summary,
      projectKey: REPLAY_PROJECT,
      issueType: it.type,
      statusName: { todo: "To Do", progress: "In Progress", done: "Done" }[it.status],
      statusCategory: ({ todo: "new", progress: "indeterminate", done: "done" } as const)[
        it.status
      ],
      created,
      updated: it.idle ? addDays(now, -it.idle) : (resolved ?? addDays(now, -0.2)),
      resolutionDate: resolved,
      dueDate: it.due === null ? null : dayIn(addDays(now, it.due), timeZone),
      assigneeId: it.assignee === "you" ? you.accountId : null,
      assigneeName: it.assignee === "you" ? you.name : null,
      priority: it.priority,
      labels: it.labels ?? [],
      fixVersions: it.release ? [{ id: version.id, name: version.name }] : [],
      storyPoints: it.points ?? null,
    };
    keys[it.ref] = facts;
    world.issues.push(facts);
    if (it.flagged) world.flagged[facts.key] = addDays(now, -0.08);
  });
  world.versions.push({
    id: version.id,
    name: version.name,
    projectKey: REPLAY_PROJECT,
    released: false,
    releaseDate: version.releaseDate,
  });
  const inSprint = (s: "current" | "next") =>
    DEMO_ISSUES.filter((i) => i.sprint === s).map((i) => keys[i.ref]!.key);
  world.sprints.push(
    {
      id: 12,
      name: "Sprint 12",
      state: "active",
      startDate: addDays(now, -7),
      endDate: addDays(now, 7),
      completeDate: null,
      boardId: 1,
      projectKey: REPLAY_PROJECT,
      issueKeys: inSprint("current"),
    },
    {
      id: 13,
      name: "Sprint 13",
      state: "future",
      startDate: null,
      endDate: null,
      completeDate: null,
      boardId: 1,
      projectKey: REPLAY_PROJECT,
      issueKeys: inSprint("next"),
    },
  );
  world.people.push(
    { accountId: you.accountId, displayName: you.name },
    ...PERSONAS.map((p) => ({ accountId: p.id, displayName: p.name })),
  );
  return { world, keys, version, sprint, timeZone };
}

/** A store and a Jira holding the loaded demo company. */
export function loadedReplay(now: string, ids: () => string, you = YOU) {
  const { world, keys, version, sprint, timeZone } = demoWorld(now, you);
  const seed = seedDemo({
    now,
    timeZone,
    projectKey: REPLAY_PROJECT,
    you,
    issues: Object.fromEntries(
      Object.entries(keys).map(([ref, f]) => [ref, { id: f.id, key: f.key }]),
    ),
    version,
    sprint,
    ids,
  });
  const store = new MemoryStore();
  return { world, store, seed, jira: (clock: () => string) => new FakeJira(world, clock) };
}
