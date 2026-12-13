/**
 * Jira through Forge's REST client. Reads run as the person using The Pit, so they see only what
 * Jira lets them see; triggers, the sweep and the bookkeeping writes (comments, the Odds field,
 * assignments the person agreed to) run as the app.
 */
import api, { route, type APIResponse } from "@forge/api";
import type {
  IssueFacts,
  JiraPort,
  Person,
  SprintFacts,
  StatusCategory,
  VersionFacts,
} from "../app/ports";

const FIELDS = [
  "summary",
  "status",
  "issuetype",
  "project",
  "created",
  "updated",
  "resolutiondate",
  "duedate",
  "assignee",
  "priority",
  "labels",
  "fixVersions",
];

type RawIssue = {
  id: string;
  key: string;
  fields: {
    summary?: string;
    status?: { name?: string; statusCategory?: { key?: string } };
    issuetype?: { name?: string };
    project?: { key?: string };
    created?: string;
    updated?: string;
    resolutiondate?: string | null;
    duedate?: string | null;
    assignee?: { accountId?: string; displayName?: string } | null;
    priority?: { name?: string } | null;
    labels?: string[];
    fixVersions?: { id: string; name: string }[];
  };
};

const iso = (s: string | null | undefined) => (s ? new Date(s).toISOString() : null);

export function facts(raw: RawIssue): IssueFacts {
  const f = raw.fields;
  const cat = f.status?.statusCategory?.key;
  return {
    id: raw.id,
    key: raw.key,
    summary: f.summary ?? raw.key,
    projectKey: f.project?.key ?? raw.key.split("-")[0]!,
    issueType: f.issuetype?.name ?? "Task",
    statusName: f.status?.name ?? "",
    statusCategory: (cat === "done" || cat === "indeterminate" ? cat : "new") as StatusCategory,
    created: iso(f.created)!,
    updated: iso(f.updated) ?? iso(f.created)!,
    resolutionDate: iso(f.resolutiondate),
    dueDate: f.duedate ?? null,
    assigneeId: f.assignee?.accountId ?? null,
    assigneeName: f.assignee?.displayName ?? null,
    priority: f.priority?.name ?? null,
    labels: f.labels ?? [],
    fixVersions: (f.fixVersions ?? []).map((v) => ({ id: String(v.id), name: v.name })),
  };
}

async function json<T>(res: APIResponse, what: string): Promise<T> {
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Jira refused ${what} (${res.status}). ${text.slice(0, 200)}`);
  }
  return res.status === 204 ? (undefined as T) : ((await res.json()) as T);
}

let oddsFieldId: string | undefined;
let flagFieldId: string | undefined;

/** A status that says the work is blocked, but not one that says it no longer is. */
const BLOCKED = /^(?!.*\bunblock).*\bblock(ed)?\b/i;

export class ForgeJira implements JiraPort {
  constructor(
    private mode: "user" | "app",
    private fallbackZone: () => Promise<string> = async () => "UTC",
  ) {}

  private get reader() {
    return this.mode === "user" ? api.asUser() : api.asApp();
  }

  async issue(key: string) {
    if (!/^[A-Z][A-Z0-9_]*-\d+$/.test(key)) return null;
    const res = await this.reader.requestJira(
      route`/rest/api/3/issue/${key}?fields=${FIELDS.join(",")}`,
    );
    if (res.status === 404 || res.status === 403) return null;
    return facts(await json<RawIssue>(res, `work item ${key}`));
  }

  async search(jql: string, max: number) {
    const out: IssueFacts[] = [];
    let nextPageToken: string | undefined;
    do {
      const res = await this.reader.requestJira(route`/rest/api/3/search/jql`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          jql,
          fields: FIELDS,
          maxResults: Math.min(100, max - out.length),
          nextPageToken,
        }),
      });
      const page = await json<{ issues: RawIssue[]; nextPageToken?: string }>(res, "a search");
      out.push(...page.issues.map(facts));
      nextPageToken = page.nextPageToken;
    } while (nextPageToken && out.length < max);
    return out;
  }

  async count(jql: string) {
    const res = await this.reader.requestJira(route`/rest/api/3/search/approximate-count`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ jql }),
    });
    return (await json<{ count: number }>(res, "a count")).count;
  }

  finished(projectKey: string, issueType: string | null, days: number) {
    const type = issueType ? ` AND issuetype = "${issueType.replace(/"/g, "")}"` : "";
    return this.search(
      `project = "${projectKey}" AND statusCategory = Done AND resolved >= -${Math.round(days)}d${type}`,
      200,
    );
  }

  promised(projectKey: string, days: number) {
    return this.search(
      `project = "${projectKey}" AND duedate >= -${Math.round(days)}d AND duedate < startOfDay() ORDER BY duedate DESC`,
      200,
    );
  }

  dated(projectKey: string, max: number) {
    return this.search(
      `project = "${projectKey}" AND statusCategory != Done AND duedate >= startOfDay() ORDER BY duedate ASC`,
      max,
    );
  }

  undated(projectKey: string) {
    return this.count(`project = "${projectKey}" AND statusCategory != Done AND duedate IS EMPTY`);
  }

  unassigned(projectKey: string, max: number) {
    return this.search(
      `project = "${projectKey}" AND statusCategory != Done AND assignee IS EMPTY ORDER BY created DESC`,
      max,
    );
  }

  inVersion(versionId: string) {
    return this.search(`fixVersion = ${Number(versionId)}`, 200);
  }

  inSprint(sprintId: number) {
    return this.search(`sprint = ${Number(sprintId)}`, 200);
  }

  stale(projectKey: string, days: number, max: number) {
    return this.search(
      `project = "${projectKey}" AND statusCategory != Done AND updated <= -${Math.round(days)}d ORDER BY updated ASC`,
      max,
    );
  }

  async flaggedAt(key: string) {
    type Change = { created: string; items: { field: string; toString?: string | null }[] };
    const changes: Change[] = [];
    // Jira lists the oldest changes first, a hundred at a time, and the current flag is among the newest.
    for (let startAt = 0; startAt < 5000; startAt += 100) {
      const res = await this.reader.requestJira(
        startAt
          ? route`/rest/api/3/issue/${key}/changelog?maxResults=100&startAt=${String(startAt)}`
          : route`/rest/api/3/issue/${key}/changelog?maxResults=100`,
      );
      if (!res.ok) return null;
      const page = (await res.json()) as { values?: Change[]; isLast?: boolean };
      changes.push(...(page.values ?? []));
      if (page.isLast !== false) break;
    }
    // The first time anyone said so, in the most recent spell of flags: a cleared flag ends a spell,
    // so a flag raised again later dates from when it was raised again.
    const events = changes
      .map((h) => ({
        at: new Date(h.created).toISOString(),
        flag: h.items.some(
          (i) =>
            (i.field === "Flagged" && i.toString) ||
            (i.field === "status" && BLOCKED.test(i.toString ?? "")),
        ),
        cleared: h.items.some((i) => i.field === "Flagged" && !i.toString),
      }))
      .sort((a, b) => a.at.localeCompare(b.at));
    let start: string | null = null;
    let spell: string | null = null;
    for (const e of events) {
      if (e.cleared) spell = null;
      if (e.flag && !spell) {
        spell = e.at;
        start = e.at;
      }
    }
    return start;
  }

  async flagged(projectKey: string) {
    const carrying = (field: string) =>
      this.search(
        `project = "${projectKey}" AND statusCategory != Done AND ${field} IS NOT EMPTY`,
        100,
      );
    // A site set up in another language can name the field differently, so fall back to its number.
    const items = await carrying("Flagged").catch(async (e) => {
      const id = await this.flagField();
      if (!id) throw e;
      return carrying(`cf[${id.replace(/\D/g, "")}]`);
    });
    return items.map((i) => i.key);
  }

  /** Jira's "Flagged" field, found by its JQL name, which stays the same when the label is translated. */
  async flagField() {
    if (flagFieldId !== undefined) return flagFieldId;
    const fields = await json<
      { id: string; name?: string; untranslatedName?: string; clauseNames?: string[] }[]
    >(await this.reader.requestJira(route`/rest/api/3/field`), "the field list");
    const found = fields.find(
      (f) =>
        f.name === "Flagged" ||
        f.untranslatedName === "Flagged" ||
        (f.clauseNames ?? []).includes("Flagged"),
    )?.id;
    if (found) flagFieldId = found;
    return found;
  }

  async flag(key: string) {
    const field = await this.flagField();
    if (!field)
      throw new Error("This Jira site has no Flagged field, so there is no flag to raise.");
    const raise = (option: { value: string } | { id: string }) =>
      this.reader.requestJira(route`/rest/api/3/issue/${key}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fields: { [field]: [option] } }),
      });
    let res = await raise({ value: "Impediment" });
    if (res.status === 400) {
      // Either the project hides the field, or its one option goes by another name. Jira will say which.
      const meta = await this.reader.requestJira(route`/rest/api/3/issue/${key}/editmeta`);
      const fields = meta.ok
        ? ((await meta.json()) as { fields?: Record<string, { allowedValues?: { id: string }[] }> })
            .fields
        : undefined;
      const option = fields?.[field]?.allowedValues?.[0];
      if (fields && !fields[field])
        throw new Error(
          `${key} has nowhere to put a flag: the Flagged field is not on this project's edit screen. A Jira admin can add it under Project settings, Screens.`,
        );
      if (option) res = await raise({ id: option.id });
    }
    await json(res, `a flag on ${key}`);
  }

  async unflag(key: string) {
    const field = await this.flagField();
    if (!field) return;
    const res = await this.reader.requestJira(route`/rest/api/3/issue/${key}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fields: { [field]: null } }),
    });
    await json(res, `lowering the flag on ${key}`);
  }

  /**
   * Deletes the app's own comments on a work item (filings and results from an earlier demo), never
   * anyone else's. Returns how many went. Used when the demo company is reloaded.
   */
  async clearOwnComments(key: string) {
    const me = await api.asApp().requestJira(route`/rest/api/3/myself`);
    if (!me.ok) return 0;
    const appId = ((await me.json()) as { accountId?: string }).accountId;
    const res = await api
      .asApp()
      .requestJira(route`/rest/api/3/issue/${key}/comment?maxResults=100&orderBy=created`);
    if (!res.ok || !appId) return 0;
    const page = (await res.json()) as {
      comments?: { id: string; author?: { accountId?: string } }[];
    };
    let gone = 0;
    for (const c of page.comments ?? []) {
      if (c.author?.accountId !== appId) continue;
      const del = await api
        .asApp()
        .requestJira(route`/rest/api/3/issue/${key}/comment/${c.id}`, { method: "DELETE" });
      if (del.ok) gone += 1;
    }
    return gone;
  }

  async comment(key: string, text: string) {
    const res = await api.asApp().requestJira(route`/rest/api/3/issue/${key}/comment`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        body: {
          type: "doc",
          version: 1,
          content: [{ type: "paragraph", content: [{ type: "text", text }] }],
        },
      }),
    });
    await json(res, `a comment on ${key}`);
  }

  async assign(key: string, accountId: string) {
    const res = await api.asApp().requestJira(route`/rest/api/3/issue/${key}/assignee`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ accountId }),
    });
    await json(res, `the assignment of ${key}`);
  }

  private async oddsField() {
    if (oddsFieldId !== undefined) return oddsFieldId;
    const res = await api.asApp().requestJira(route`/rest/api/3/field`);
    const fields = await json<{ id: string; key?: string; schema?: { custom?: string } }[]>(
      res,
      "the field list",
    );
    const found =
      fields.find((f) => (f.schema?.custom ?? f.key ?? "").endsWith("/static/pit-odds"))?.id ??
      null;
    // Remember the field once it exists; keep looking while it does not, as the install may still be creating it.
    if (found) oddsFieldId = found;
    return found;
  }

  async setOdds(issueId: string, value: number | null) {
    const field = await this.oddsField();
    if (!field) return;
    const res = await api.asApp().requestJira(route`/rest/api/3/app/field/${field}/value`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ updates: [{ issueIds: [Number(issueId)], value }] }),
    });
    await json(res, "the Odds field");
  }

  async version(id: string) {
    const res = await this.reader.requestJira(route`/rest/api/3/version/${id}`);
    if (res.status === 404) return null;
    const v = await json<{
      id: string;
      name: string;
      projectId: number;
      released: boolean;
      releaseDate?: string;
    }>(res, "a release");
    const project = await json<{ key: string }>(
      await this.reader.requestJira(route`/rest/api/3/project/${String(v.projectId)}`),
      "a project",
    );
    return {
      id: String(v.id),
      name: v.name,
      projectKey: project.key,
      released: v.released,
      releaseDate: v.releaseDate ?? null,
    };
  }

  async versions(projectKey: string) {
    const res = await this.reader.requestJira(route`/rest/api/3/project/${projectKey}/versions`);
    const list = await json<
      { id: string; name: string; released: boolean; releaseDate?: string }[]
    >(res, "the releases");
    return list.map<VersionFacts>((v) => ({
      id: String(v.id),
      name: v.name,
      projectKey,
      released: v.released,
      releaseDate: v.releaseDate ?? null,
    }));
  }

  async renameVersion(id: string, name: string) {
    const res = await api.asApp().requestJira(route`/rest/api/3/version/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    await json(res, "the release name");
  }

  async sprint(id: number) {
    const res = await this.reader.requestJira(route`/rest/agile/1.0/sprint/${String(id)}`);
    if (res.status === 404) return null;
    return sprintFacts(await json<RawSprint>(res, "a sprint"));
  }

  async sprints(projectKey: string) {
    const boards = await json<{ values: { id: number; type: string }[] }>(
      await this.reader.requestJira(route`/rest/agile/1.0/board?projectKeyOrId=${projectKey}`),
      "the boards",
    );
    const out: SprintFacts[] = [];
    const read = async (board: number, state: string, startAt: number) => {
      const res = await this.reader.requestJira(
        route`/rest/agile/1.0/board/${String(board)}/sprint?state=${state}&startAt=${String(startAt)}&maxResults=50`,
      );
      if (!res.ok) return null;
      const page = (await res.json()) as { total?: number; values: RawSprint[] };
      out.push(
        ...page.values.map((s) => sprintFacts({ ...s, originBoardId: s.originBoardId ?? board })),
      );
      return page.total ?? page.values.length;
    };
    // A team-managed project calls its board "simple" whether or not it has sprints, so ask the board itself.
    for (const b of boards.values.filter((x) => x.type !== "kanban").slice(0, 3)) {
      // Jira lists closed sprints first and fifty at a time: on an old board the live one is pages away.
      if ((await read(b.id, "active,future", 0)) === null) continue;
      const closed = (await read(b.id, "closed", 0)) ?? 0;
      if (closed > 50) await read(b.id, "closed", closed - 50);
    }
    return [...new Map(out.map((s) => [s.id, s])).values()].sort((a, b) => b.id - a.id);
  }

  async person(accountId: string): Promise<Person> {
    const res = await api.asApp().requestJira(route`/rest/api/3/user?accountId=${accountId}`);
    if (!res.ok) return { accountId, displayName: "Someone" };
    const u = (await res.json()) as { displayName?: string };
    return { accountId, displayName: u.displayName ?? "Someone" };
  }

  async assignable(issueKey: string, query: string) {
    const res = await this.reader.requestJira(
      route`/rest/api/3/user/assignable/search?issueKey=${issueKey}&query=${query}&maxResults=10`,
    );
    const users = await json<{ accountId: string; displayName: string; accountType?: string }[]>(
      res,
      "the people search",
    );
    return users
      .filter((u) => u.accountType !== "app")
      .map((u) => ({ accountId: u.accountId, displayName: u.displayName }));
  }

  async visibleProjects() {
    if (this.mode === "app") return "all" as const;
    const keys: string[] = [];
    for (let startAt = 0; startAt < 500; startAt += 100) {
      const res = await api
        .asUser()
        .requestJira(route`/rest/api/3/project/search?maxResults=100&startAt=${String(startAt)}`);
      const page = await json<{ values: { key: string }[]; isLast?: boolean }>(
        res,
        "the project list",
      );
      keys.push(...page.values.map((p) => p.key));
      if (page.isLast !== false) break;
    }
    return keys;
  }

  async projects() {
    const res = await api
      .asUser()
      .requestJira(
        route`/rest/api/3/project/search?maxResults=50&orderBy=${"-lastIssueUpdatedTime"}`,
      );
    const page = await json<{ values: { key: string; name: string }[] }>(res, "the project list");
    return page.values.map((p) => ({ key: p.key, name: p.name }));
  }

  async timeZone() {
    if (this.mode === "user") {
      const res = await api.asUser().requestJira(route`/rest/api/3/myself`);
      if (res.ok) {
        const me = (await res.json()) as { timeZone?: string };
        if (me.timeZone) return me.timeZone;
      }
    }
    return this.fallbackZone();
  }
}

type RawSprint = {
  id: number;
  name: string;
  state: string;
  startDate?: string;
  endDate?: string;
  completeDate?: string;
  originBoardId?: number;
};

function sprintFacts(s: RawSprint): SprintFacts {
  return {
    id: s.id,
    name: s.name,
    state: s.state === "active" || s.state === "closed" ? s.state : "future",
    startDate: iso(s.startDate),
    endDate: iso(s.endDate),
    completeDate: iso(s.completeDate),
    boardId: s.originBoardId ?? null,
  };
}
