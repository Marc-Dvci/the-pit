/**
 * A Jira in memory, for the public replay and the tests. It answers the subset of JQL The Pit's own
 * books use: AND-joined clauses on project, issuetype, priority, labels, status, statusCategory,
 * assignee, fixVersion, sprint and created.
 */
import { addDays, dayIn } from "../core/time";
import type { IssueFacts, JiraPort, Person, SprintFacts, VersionFacts } from "./ports";

export type FakeWorld = {
  issues: IssueFacts[];
  versions: VersionFacts[];
  sprints: (SprintFacts & { projectKey: string; issueKeys: string[] })[];
  people: Person[];
  flagged: Record<string, string>;
  comments: { key: string; text: string; at: string }[];
  odds: Record<string, number | null>;
  timeZone: string;
};

export const emptyWorld = (): FakeWorld => ({
  issues: [],
  versions: [],
  sprints: [],
  people: [],
  flagged: {},
  comments: [],
  odds: {},
  timeZone: "Europe/London",
});

const unquote = (s: string) => s.trim().replace(/^"(.*)"$/, "$1");

function splitAnd(jql: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quote = false;
  let cur = "";
  const tokens = jql.split(/(\s+AND\s+)/i);
  for (const t of tokens) {
    if (/^\s+AND\s+$/i.test(t) && depth === 0 && !quote) {
      parts.push(cur);
      cur = "";
      continue;
    }
    for (const ch of t) {
      if (ch === '"') quote = !quote;
      if (!quote && ch === "(") depth++;
      if (!quote && ch === ")") depth--;
    }
    cur += t;
  }
  parts.push(cur);
  return parts.map((p) => p.trim()).filter(Boolean);
}

function matcher(world: FakeWorld, clause: string): (i: IssueFacts) => boolean {
  let c = clause.trim();
  while (c.startsWith("(") && c.endsWith(")")) {
    const inner = c.slice(1, -1);
    const sub = splitAnd(inner);
    if (sub.length > 1) {
      const ms = sub.map((s) => matcher(world, s));
      return (i) => ms.every((m) => m(i));
    }
    c = inner.trim();
  }
  const m = /^(\w+)\s*(!=|>=|<=|=|<|>|in|not in)\s*(.+)$/i.exec(c);
  if (!m) throw new Error(`The replay's Jira does not understand "${clause}"`);
  const field = m[1]!.toLowerCase();
  const op = m[2]!.toLowerCase();
  const raw = m[3]!.trim();
  const list = /^\(.*\)$/.test(raw)
    ? raw
        .slice(1, -1)
        .split(",")
        .map((v) => unquote(v).toLowerCase())
    : [unquote(raw).toLowerCase()];
  const pick = (i: IssueFacts): string[] => {
    switch (field) {
      case "project":
        return [i.projectKey.toLowerCase()];
      case "issuetype":
      case "type":
        return [i.issueType.toLowerCase()];
      case "priority":
        return [(i.priority ?? "").toLowerCase()];
      case "labels":
        return i.labels.map((l) => l.toLowerCase());
      case "status":
        return [i.statusName.toLowerCase()];
      case "statuscategory":
        return [{ new: "to do", indeterminate: "in progress", done: "done" }[i.statusCategory]];
      case "assignee":
        return [(i.assigneeId ?? "empty").toLowerCase()];
      case "fixversion":
        return i.fixVersions.flatMap((v) => [v.id.toLowerCase(), v.name.toLowerCase()]);
      case "sprint":
        return world.sprints
          .filter((s) => s.issueKeys.includes(i.key))
          .flatMap((s) => [String(s.id), s.name.toLowerCase()]);
      case "created":
        return [i.created];
      default:
        throw new Error(`The replay's Jira does not know the field "${field}"`);
    }
  };
  if (field === "created") {
    const at = Date.parse(unquote(raw).replace(" ", "T") + ":00Z");
    return (i) => {
      const t = Date.parse(i.created);
      return op === ">=" ? t >= at : op === "<" ? t < at : op === ">" ? t > at : t <= at;
    };
  }
  return (i) => {
    const values = pick(i);
    const hit = values.some((v) => list.includes(v));
    return op === "!=" || op === "not in" ? !hit : hit;
  };
}

export class FakeJira implements JiraPort {
  constructor(
    public world: FakeWorld,
    private clock: () => string,
  ) {}

  private find(key: string) {
    return this.world.issues.find((i) => i.key === key) ?? null;
  }

  async issue(key: string) {
    return structuredClone(this.find(key));
  }
  async search(jql: string, max: number) {
    const ms = splitAnd(jql.replace(/\s+order\s+by.*$/i, "")).map((c) => matcher(this.world, c));
    return structuredClone(this.world.issues.filter((i) => ms.every((m) => m(i))).slice(0, max));
  }
  async count(jql: string) {
    return (await this.search(jql, 100_000)).length;
  }
  async finished(projectKey: string, issueType: string | null, days: number) {
    const since = Date.parse(this.clock()) - days * 86_400_000;
    return structuredClone(
      this.world.issues.filter(
        (i) =>
          i.projectKey === projectKey &&
          i.statusCategory === "done" &&
          (!issueType || i.issueType === issueType) &&
          i.resolutionDate !== null &&
          Date.parse(i.resolutionDate) >= since,
      ),
    );
  }
  async promised(projectKey: string, days: number) {
    const today = dayIn(this.clock(), this.world.timeZone);
    const from = dayIn(addDays(this.clock(), -days), this.world.timeZone);
    return structuredClone(
      this.world.issues
        .filter(
          (i) => i.projectKey === projectKey && i.dueDate && i.dueDate >= from && i.dueDate < today,
        )
        .sort((a, b) => b.dueDate!.localeCompare(a.dueDate!))
        .slice(0, 200),
    );
  }
  async dated(projectKey: string, max: number) {
    const today = dayIn(this.clock(), this.world.timeZone);
    return structuredClone(
      this.world.issues
        .filter(
          (i) =>
            i.projectKey === projectKey &&
            i.statusCategory !== "done" &&
            i.dueDate &&
            i.dueDate >= today,
        )
        .sort((a, b) => a.dueDate!.localeCompare(b.dueDate!))
        .slice(0, max),
    );
  }
  async undated(projectKey: string) {
    return this.world.issues.filter(
      (i) => i.projectKey === projectKey && i.statusCategory !== "done" && !i.dueDate,
    ).length;
  }
  async unassigned(projectKey: string, max: number) {
    return structuredClone(
      this.world.issues
        .filter((i) => i.projectKey === projectKey && i.statusCategory !== "done" && !i.assigneeId)
        .slice(0, max),
    );
  }
  async inVersion(versionId: string) {
    return structuredClone(
      this.world.issues.filter((i) => i.fixVersions.some((v) => v.id === versionId)),
    );
  }
  async inSprint(sprintId: number) {
    const keys = this.world.sprints.find((s) => s.id === sprintId)?.issueKeys ?? [];
    return structuredClone(this.world.issues.filter((i) => keys.includes(i.key)));
  }
  async stale(projectKey: string, days: number, max: number) {
    const cutoff = Date.parse(this.clock()) - days * 86_400_000;
    return structuredClone(
      this.world.issues
        .filter(
          (i) =>
            i.projectKey === projectKey &&
            i.statusCategory !== "done" &&
            Date.parse(i.updated) <= cutoff,
        )
        .sort((a, b) => a.updated.localeCompare(b.updated))
        .slice(0, max),
    );
  }
  async flaggedAt(key: string) {
    return this.world.flagged[key] ?? null;
  }
  async flagged(projectKey: string) {
    return this.world.issues
      .filter(
        (i) =>
          i.projectKey === projectKey && i.statusCategory !== "done" && this.world.flagged[i.key],
      )
      .map((i) => i.key);
  }
  async flag(key: string) {
    if (!this.find(key)) throw new Error(`${key} does not exist`);
    this.world.flagged[key] = this.clock();
  }
  async comment(key: string, text: string) {
    this.world.comments.push({ key, text, at: this.clock() });
  }
  async assign(key: string, accountId: string) {
    const issue = this.find(key);
    if (!issue) throw new Error(`${key} does not exist`);
    issue.assigneeId = accountId;
    issue.assigneeName =
      this.world.people.find((p) => p.accountId === accountId)?.displayName ?? accountId;
    issue.updated = this.clock();
  }
  async setOdds(issueId: string, value: number | null) {
    this.world.odds[issueId] = value;
  }
  async version(id: string) {
    return structuredClone(this.world.versions.find((v) => v.id === id) ?? null);
  }
  async versions(projectKey: string) {
    return structuredClone(this.world.versions.filter((v) => v.projectKey === projectKey));
  }
  async renameVersion(id: string, name: string) {
    const v = this.world.versions.find((x) => x.id === id);
    if (!v) throw new Error("No such release");
    v.name = name;
    for (const i of this.world.issues)
      i.fixVersions = i.fixVersions.map((f) => (f.id === id ? { ...f, name } : f));
  }
  async sprint(id: number) {
    const s = this.world.sprints.find((x) => x.id === id);
    if (!s) return null;
    const { projectKey: _p, issueKeys: _k, ...facts } = s;
    return structuredClone(facts);
  }
  async sprints(projectKey: string) {
    return structuredClone(
      this.world.sprints
        .filter((s) => s.projectKey === projectKey)
        .map(({ projectKey: _p, issueKeys: _k, ...facts }) => facts)
        .sort((a, b) => b.id - a.id),
    );
  }
  async person(accountId: string) {
    return (
      this.world.people.find((p) => p.accountId === accountId) ?? {
        accountId,
        displayName: "Someone",
      }
    );
  }
  async assignable(_issueKey: string, query: string) {
    const q = query.toLowerCase();
    return this.world.people.filter((p) => p.displayName.toLowerCase().includes(q));
  }
  async visibleProjects() {
    return "all" as const;
  }
  async projects() {
    return [...new Set(this.world.issues.map((i) => i.projectKey))].map((key) => ({
      key,
      name: key,
    }));
  }
  async timeZone() {
    return this.world.timeZone;
  }
}
