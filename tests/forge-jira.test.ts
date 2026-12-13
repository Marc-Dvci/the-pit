import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ForgeJira as Adapter } from "../src/forge/jira";
import type { Reply } from "./forge-fakes";

const api = await vi.hoisted(async () => {
  const { ApiFake } = await import("./forge-fakes");
  const real = await vi.importActual<typeof import("@forge/api")>("@forge/api");
  return new ApiFake(real.route);
});
vi.mock("@forge/api", () => api.module());

let ForgeJira: typeof Adapter;

beforeEach(async () => {
  api.reset();
  // The Odds field id is cached per module instance, so every test gets a fresh module and a cold cache.
  vi.resetModules();
  ({ ForgeJira } = await import("../src/forge/jira"));
});

const jira = (mode: "user" | "app" = "user", zone?: () => Promise<string>) =>
  new ForgeJira(mode, zone);
const last = () => api.calls.at(-1)!;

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
const ISSUE_PATH =
  "/rest/api/3/issue/BRL-7?fields=summary%2Cstatus%2Cissuetype%2Cproject%2Ccreated%2Cupdated%2Cresolutiondate%2Cduedate%2Cassignee%2Cpriority%2Clabels%2CfixVersions";

/** A work item as Jira's REST API returns it, with `over` replacing any field. */
function rawIssue(over: Record<string, unknown> = {}) {
  return {
    id: "10042",
    key: "BRL-7",
    fields: {
      summary: "Ship the thing",
      status: { name: "In Progress", statusCategory: { key: "indeterminate" } },
      issuetype: { name: "Story" },
      project: { key: "BRL" },
      created: "2026-12-01T09:00:00.000+0000",
      updated: "2026-12-09T10:30:00.000+0000",
      resolutiondate: null,
      duedate: "2026-12-18",
      assignee: { accountId: "acc-1", displayName: "Priya" },
      priority: { name: "High" },
      labels: ["q4"],
      fixVersions: [{ id: 10001, name: "1.2" }],
      ...over,
    },
  };
}

const FACTS = {
  id: "10042",
  key: "BRL-7",
  summary: "Ship the thing",
  projectKey: "BRL",
  issueType: "Story",
  statusName: "In Progress",
  statusCategory: "indeterminate",
  created: "2026-12-01T09:00:00.000Z",
  updated: "2026-12-09T10:30:00.000Z",
  resolutionDate: null,
  dueDate: "2026-12-18",
  assigneeId: "acc-1",
  assigneeName: "Priya",
  priority: "High",
  labels: ["q4"],
  fixVersions: [{ id: "10001", name: "1.2" }],
};

/** `n` distinct work items, numbered from `from`. */
function issues(n: number, from = 1) {
  return Array.from({ length: n }, (_, i) => ({
    ...rawIssue(),
    id: String(from + i),
    key: `BRL-${from + i}`,
  }));
}

type Change = { created: string; items: { field: string; toString?: string | null }[] };
const changelog = (...values: Change[]) => ({ values });

const FIELD_LIST = [
  {
    id: "customfield_10001",
    name: "Story points",
    schema: { custom: "com.atlassian.jira.plugin.system.customfieldtypes:float" },
  },
  {
    id: "customfield_10099",
    name: "Odds",
    schema: { custom: "ari:cloud:ecosystem::extension/app-1/static/pit-odds" },
  },
];
const ODDS_PUT = "/rest/api/3/app/field/customfield_10099/value";

describe("issue()", () => {
  it("reads the work item as the signed-in user and asks Jira for exactly the fields it maps", async () => {
    api.on("GET", ISSUE_PATH, { body: rawIssue() });

    await jira("user").issue("BRL-7");

    expect(api.calls).toEqual([
      { identity: "user", method: "GET", path: ISSUE_PATH, body: undefined, headers: {} },
    ]);
  });

  it("reads as the app when the adapter runs in app mode", async () => {
    api.on("GET", ISSUE_PATH, { body: rawIssue() });

    await jira("app").issue("BRL-7");

    expect(last()).toMatchObject({ identity: "app", method: "GET" });
  });

  it("maps a REST issue into IssueFacts", async () => {
    api.on("GET", ISSUE_PATH, { body: rawIssue() });

    expect(await jira().issue("BRL-7")).toEqual(FACTS);
  });

  it.each<[string | undefined, string]>([
    ["done", "done"],
    ["indeterminate", "indeterminate"],
    ["new", "new"],
    ["undefined", "new"],
    [undefined, "new"],
  ])("a status category of %s is reported as %s", async (categoryKey, expected) => {
    api.on("GET", ISSUE_PATH, {
      body: rawIssue({
        status: {
          name: "X",
          statusCategory: categoryKey === undefined ? {} : { key: categoryKey },
        },
      }),
    });

    expect((await jira().issue("BRL-7"))?.statusCategory).toBe(expected);
  });

  it("a resolved work item carries its resolution time as ISO", async () => {
    api.on("GET", ISSUE_PATH, {
      body: rawIssue({
        status: { name: "Done", statusCategory: { key: "done" } },
        resolutiondate: "2026-12-09T12:00:00.000+0000",
      }),
    });

    expect(await jira().issue("BRL-7")).toMatchObject({
      statusCategory: "done",
      resolutionDate: "2026-12-09T12:00:00.000Z",
    });
  });

  it("an unassigned work item has neither an assignee id nor a name", async () => {
    api.on("GET", ISSUE_PATH, { body: rawIssue({ assignee: null }) });

    expect(await jira().issue("BRL-7")).toMatchObject({ assigneeId: null, assigneeName: null });
  });

  it("keeps the due date as Jira gives it, a calendar day, and reports no due date as null", async () => {
    api.on("GET", ISSUE_PATH, { body: rawIssue({ duedate: null }) });
    expect(await jira().issue("BRL-7")).toMatchObject({ dueDate: null });

    api.reset();
    api.on("GET", ISSUE_PATH, { body: rawIssue({ duedate: "2026-12-18" }) });
    expect(await jira().issue("BRL-7")).toMatchObject({ dueDate: "2026-12-18" });
  });

  it("falls back to the key for the summary, the key prefix for the project, Task for the type and created for updated", async () => {
    api.on("GET", ISSUE_PATH, {
      body: { id: "10042", key: "BRL-7", fields: { created: "2026-12-01T09:00:00.000+0000" } },
    });

    expect(await jira().issue("BRL-7")).toEqual({
      ...FACTS,
      summary: "BRL-7",
      projectKey: "BRL",
      issueType: "Task",
      statusName: "",
      statusCategory: "new",
      created: "2026-12-01T09:00:00.000Z",
      updated: "2026-12-01T09:00:00.000Z",
      resolutionDate: null,
      dueDate: null,
      assigneeId: null,
      assigneeName: null,
      priority: null,
      labels: [],
      fixVersions: [],
    });
  });

  it.each([404, 403])(
    "a %i answer means the work item is missing or not visible to the caller, so null",
    async (status) => {
      api.on("GET", ISSUE_PATH, { status });

      expect(await jira().issue("BRL-7")).toBeNull();
    },
  );

  it("any other refusal throws, naming the work item and the status", async () => {
    api.on("GET", ISSUE_PATH, { status: 500, body: "boom" });

    await expect(jira().issue("BRL-7")).rejects.toThrow("Jira refused work item BRL-7 (500)");
  });

  it.each(["brl-7", "BRL 7", "BRL-7/../../admin", "BRL-7?x=1", "1BRL-7", "BRL-", ""])(
    "%j is not a work item key, so it returns null without asking Jira",
    async (key) => {
      expect(await jira().issue(key)).toBeNull();
      expect(api.calls).toEqual([]);
    },
  );
});

describe("search() and count()", () => {
  it("posts the JQL to the search endpoint as the user and maps every issue it returns", async () => {
    api.on("POST", "/rest/api/3/search/jql", { body: { issues: [rawIssue()] } });

    expect(await jira().search('project = "BRL"', 50)).toEqual([FACTS]);
    expect(last()).toMatchObject({
      identity: "user",
      method: "POST",
      path: "/rest/api/3/search/jql",
      body: { jql: 'project = "BRL"', fields: FIELDS, maxResults: 50 },
    });
    expect(last().body).not.toHaveProperty("nextPageToken");
  });

  it("follows nextPageToken until the requested number is in hand, asking only for what is still missing", async () => {
    api.on("POST", "/rest/api/3/search/jql", (call) => {
      const body = call.body as { maxResults: number; nextPageToken?: string };
      const first = body.nextPageToken === undefined;
      return {
        body: {
          issues: issues(body.maxResults, first ? 1 : 101),
          nextPageToken: first ? "p2" : "p3",
        },
      };
    });

    const found = await jira().search("project = BRL", 150);

    expect(found.map((i) => i.key)).toEqual(issues(150).map((i) => i.key));
    expect(api.calls.map((c) => (c.body as { maxResults: number }).maxResults)).toEqual([100, 50]);
    expect(api.calls[1]!.body).toMatchObject({ nextPageToken: "p2" });
  });

  it("stops after one page when Jira gives no further token", async () => {
    api.on("POST", "/rest/api/3/search/jql", { body: { issues: issues(3) } });

    expect(await jira().search("project = BRL", 500)).toHaveLength(3);
    expect(api.calls).toHaveLength(1);
  });

  it("stops once the requested number is reached, even when Jira still has pages", async () => {
    api.on("POST", "/rest/api/3/search/jql", (call) => {
      const body = call.body as { maxResults: number };
      return { body: { issues: issues(body.maxResults), nextPageToken: "more" } };
    });

    expect(await jira().search("project = BRL", 100)).toHaveLength(100);
    expect(api.calls).toHaveLength(1);
  });

  it("count() posts the JQL to approximate-count as the user and returns Jira's number", async () => {
    api.on("POST", "/rest/api/3/search/approximate-count", { body: { count: 42 } });

    expect(await jira().count("project = BRL")).toBe(42);
    expect(last()).toMatchObject({
      identity: "user",
      method: "POST",
      path: "/rest/api/3/search/approximate-count",
      body: { jql: "project = BRL" },
    });
  });

  it("count() throws when Jira refuses the query", async () => {
    api.on("POST", "/rest/api/3/search/approximate-count", { status: 400 });

    await expect(jira().count("project = ")).rejects.toThrow("Jira refused a count (400)");
  });
});

describe("the JQL the adapter builds", () => {
  beforeEach(() => {
    api.on("POST", "/rest/api/3/search/jql", { body: { issues: [] } });
  });

  it.each<[string, string | null, number, string]>([
    ["BRL", null, 180, 'project = "BRL" AND statusCategory = Done AND resolved >= -180d'],
    [
      "BRL",
      "Bug",
      7.4,
      'project = "BRL" AND statusCategory = Done AND resolved >= -7d AND issuetype = "Bug"',
    ],
    [
      "BRL",
      'Epic"',
      30,
      'project = "BRL" AND statusCategory = Done AND resolved >= -30d AND issuetype = "Epic"',
    ],
  ])(
    "finished(%j, %j, %d days) searches for this JQL: %s",
    async (project, type, days, expected) => {
      await jira().finished(project, type, days);

      expect(last()).toMatchObject({
        identity: "user",
        method: "POST",
        path: "/rest/api/3/search/jql",
        body: { jql: expected },
      });
    },
  );

  it("stale() asks for open work items untouched for the days given, oldest first, capped at the max", async () => {
    await jira().stale("BRL", 60, 5);

    expect(last().body).toMatchObject({
      jql: 'project = "BRL" AND statusCategory != Done AND updated <= -60d ORDER BY updated ASC',
      maxResults: 5,
    });
  });

  it("inSprint() puts the sprint id in the JQL", async () => {
    await jira().inSprint(42);

    expect(last().body).toMatchObject({ jql: "sprint = 42" });
  });

  it.each<[string, string]>([
    ["10001", "fixVersion = 10001"],
    ["10001 OR 1=1", "fixVersion = NaN"],
  ])("inVersion(%j) turns the id into a number, so the JQL is %s", async (versionId, expected) => {
    await jira().inVersion(versionId);

    expect(last().body).toMatchObject({ jql: expected });
  });

  it("every JQL search runs as the signed-in user in user mode", async () => {
    await jira("user").finished("BRL", null, 30);
    await jira("user").stale("BRL", 30, 10);
    await jira("user").inVersion("10001");

    expect(api.calls.map((c) => c.identity)).toEqual(["user", "user", "user"]);
  });
});

describe("clearOwnComments()", () => {
  it("deletes the app's own comments as the app and leaves everyone else's", async () => {
    api.on("GET", "/rest/api/3/myself", { body: { accountId: "app-1" } });
    api.on("GET", "/rest/api/3/issue/BRL-1/comment?maxResults=100&orderBy=created", {
      body: {
        comments: [
          { id: "1", author: { accountId: "app-1" } },
          { id: "2", author: { accountId: "acc-priya" } },
          { id: "3", author: { accountId: "app-1" } },
          { id: "4", author: { accountId: "other-app" } },
        ],
      },
    });
    api.on("DELETE", /\/rest\/api\/3\/issue\/BRL-1\/comment\/\d+$/, { status: 204 });

    expect(await jira().clearOwnComments("BRL-1")).toBe(2);

    const deletes = api.calls.filter((c) => c.method === "DELETE");
    expect(deletes.map((c) => c.path)).toEqual([
      "/rest/api/3/issue/BRL-1/comment/1",
      "/rest/api/3/issue/BRL-1/comment/3",
    ]);
    expect(deletes.every((c) => c.identity === "app")).toBe(true);
  });

  it("deletes nothing when Jira will not say who the app is", async () => {
    api.on("GET", "/rest/api/3/myself", { status: 403, body: {} });

    expect(await jira().clearOwnComments("BRL-1")).toBe(0);
    expect(api.calls.filter((c) => c.method === "DELETE")).toHaveLength(0);
  });

  it("counts only the deletes Jira accepted", async () => {
    api.on("GET", "/rest/api/3/myself", { body: { accountId: "app-1" } });
    api.on("GET", "/rest/api/3/issue/BRL-1/comment?maxResults=100&orderBy=created", {
      body: { comments: [{ id: "1", author: { accountId: "app-1" } }] },
    });
    api.on("DELETE", "/rest/api/3/issue/BRL-1/comment/1", { status: 403, body: {} });

    expect(await jira().clearOwnComments("BRL-1")).toBe(0);
  });
});

describe("promised()", () => {
  it("asks JQL for the due dates that have come round, latest first", async () => {
    api.on("POST", "/rest/api/3/search/jql", { body: { issues: [rawIssue()] } });

    expect(await jira().promised("BRL", 365)).toHaveLength(1);
    expect((last().body as { jql: string }).jql).toBe(
      'project = "BRL" AND duedate >= -365d AND duedate < startOfDay() ORDER BY duedate DESC',
    );
  });
});

describe("Jira's flag", () => {
  const FIELD_LIST = [
    { id: "customfield_10001", name: "Team" },
    { id: "customfield_10021", name: "Marqué", clauseNames: ["cf[10021]", "Flagged"] },
  ];

  it("lists the open work items that carry it now, through JQL", async () => {
    api.on("POST", "/rest/api/3/search/jql", { body: { issues: [rawIssue()] } });

    expect(await jira().flagged("BRL")).toEqual(["BRL-7"]);
    expect((last().body as { jql: string }).jql).toBe(
      'project = "BRL" AND statusCategory != Done AND Flagged IS NOT EMPTY',
    );
  });

  it("is raised as the person asking, on the field found by its JQL name", async () => {
    api.on("GET", "/rest/api/3/field", { body: FIELD_LIST });
    api.on("PUT", "/rest/api/3/issue/BRL-7", { status: 204 });

    await jira("user").flag("BRL-7");

    expect(last()).toMatchObject({ identity: "user", method: "PUT" });
    expect(last().body).toEqual({
      fields: { customfield_10021: [{ value: "Impediment" }] },
    });
  });

  it("comes down by clearing the field, and reads the field list once", async () => {
    api.on("GET", "/rest/api/3/field", { body: FIELD_LIST });
    api.on("PUT", "/rest/api/3/issue/BRL-7", { status: 204 });
    const j = jira("user");

    await j.flag("BRL-7");
    await j.unflag("BRL-7");

    expect(last().body).toEqual({ fields: { customfield_10021: null } });
    expect(api.calls.filter((c) => c.path === "/rest/api/3/field")).toHaveLength(1);
  });

  it("says so when the site has no such field, and leaves the work item alone", async () => {
    api.on("GET", "/rest/api/3/field", { body: [{ id: "customfield_10001", name: "Team" }] });

    await expect(jira().flag("BRL-7")).rejects.toThrow("no Flagged field");
    await jira().unflag("BRL-7");
    expect(api.calls.some((c) => c.method === "PUT")).toBe(false);
  });

  it("takes the option Jira offers when the site calls an impediment something else", async () => {
    api.on("GET", "/rest/api/3/field", { body: FIELD_LIST });
    let tries = 0;
    api.on("PUT", "/rest/api/3/issue/BRL-7", () => ({ status: ++tries === 1 ? 400 : 204 }));
    api.on("GET", "/rest/api/3/issue/BRL-7/editmeta", {
      body: { fields: { customfield_10021: { allowedValues: [{ id: "10019" }] } } },
    });

    await jira("user").flag("BRL-7");

    expect(last().body).toEqual({ fields: { customfield_10021: [{ id: "10019" }] } });
  });

  it("says where the flag should go when the project's screen has no room for one", async () => {
    api.on("GET", "/rest/api/3/field", { body: FIELD_LIST });
    api.on("PUT", "/rest/api/3/issue/BRL-7", { status: 400 });
    api.on("GET", "/rest/api/3/issue/BRL-7/editmeta", { body: { fields: { summary: {} } } });

    await expect(jira().flag("BRL-7")).rejects.toThrow("not on this project's edit screen");
  });

  it("is looked for by number when the site does not know the field by its English name", async () => {
    api.on("GET", "/rest/api/3/field", {
      body: [{ id: "customfield_10021", name: "Markiert", untranslatedName: "Flagged" }],
    });
    api.on("POST", "/rest/api/3/search/jql", (call) =>
      (call.body as { jql: string }).jql.includes("cf[10021]")
        ? { body: { issues: [rawIssue()] } }
        : { status: 400 },
    );

    expect(await jira().flagged("BRL")).toEqual(["BRL-7"]);
  });

  it("relays Jira's refusal", async () => {
    api.on("GET", "/rest/api/3/field", { body: FIELD_LIST });
    api.on("PUT", "/rest/api/3/issue/BRL-7", { status: 403, body: {} });

    await expect(jira().flag("BRL-7")).rejects.toThrow("a flag on BRL-7 (403)");
  });
});

describe("flaggedAt()", () => {
  it("reads one page of the changelog as the user", async () => {
    api.on("GET", "/rest/api/3/issue/BRL-7/changelog?maxResults=100", { body: changelog() });

    await jira("user").flaggedAt("BRL-7");

    expect(last()).toMatchObject({
      identity: "user",
      method: "GET",
      path: "/rest/api/3/issue/BRL-7/changelog?maxResults=100",
    });
  });

  it("returns when Jira flagged the work item", async () => {
    api.on("GET", "/rest/api/3/issue/BRL-7/changelog?maxResults=100", {
      body: changelog({
        created: "2026-12-03T10:00:00.000+0000",
        items: [{ field: "Flagged", toString: "Impediment" }],
      }),
    });

    expect(await jira().flaggedAt("BRL-7")).toBe("2026-12-03T10:00:00.000Z");
  });

  it.each(["Blocked", "Waiting on vendor (blocked)"])(
    "a move to the status %j counts as a block",
    async (status) => {
      api.on("GET", "/rest/api/3/issue/BRL-7/changelog?maxResults=100", {
        body: changelog({
          created: "2026-12-04T08:00:00.000+0000",
          items: [{ field: "status", toString: status }],
        }),
      });

      expect(await jira().flaggedAt("BRL-7")).toBe("2026-12-04T08:00:00.000Z");
    },
  );

  it.each(["In Progress", "Done"])("a move to the status %j is not a block", async (status) => {
    api.on("GET", "/rest/api/3/issue/BRL-7/changelog?maxResults=100", {
      body: changelog({
        created: "2026-12-04T08:00:00.000+0000",
        items: [{ field: "status", toString: status }],
      }),
    });

    expect(await jira().flaggedAt("BRL-7")).toBeNull();
  });

  it("a flag that was cleared (empty value) is not a flag", async () => {
    api.on("GET", "/rest/api/3/issue/BRL-7/changelog?maxResults=100", {
      body: changelog({
        created: "2026-12-04T08:00:00.000+0000",
        items: [{ field: "Flagged", toString: "" }],
      }),
    });

    expect(await jira().flaggedAt("BRL-7")).toBeNull();
  });

  it("returns the first of several flags and blocks, whatever order the changelog lists them in", async () => {
    api.on("GET", "/rest/api/3/issue/BRL-7/changelog?maxResults=100", {
      body: changelog(
        {
          created: "2026-12-05T08:00:00.000+0000",
          items: [{ field: "Flagged", toString: "Impediment" }],
        },
        {
          created: "2026-12-03T10:00:00.000+0000",
          items: [{ field: "Flagged", toString: "Impediment" }],
        },
        {
          created: "2026-12-04T09:00:00.000+0000",
          items: [{ field: "status", toString: "Blocked" }],
        },
      ),
    });

    expect(await jira().flaggedAt("BRL-7")).toBe("2026-12-03T10:00:00.000Z");
  });

  it("reads past the first hundred changes, where a busy ticket keeps its current flag", async () => {
    const at = "/rest/api/3/issue/BRL-7/changelog?maxResults=100";
    const flag = (created: string, toString: string) => ({
      created,
      items: [{ field: "Flagged", toString }],
    });
    const edits = Array.from({ length: 99 }, () => ({
      created: "2026-12-02T10:00:00.000+0000",
      items: [{ field: "priority", toString: "High" }],
    }));
    api.on("GET", at, {
      body: {
        ...changelog(flag("2026-12-01T10:00:00.000+0000", "Impediment"), ...edits),
        isLast: false,
      },
    });
    api.on("GET", `${at}&startAt=100`, {
      body: {
        ...changelog(
          flag("2026-12-12T09:00:00.000+0000", ""),
          flag("2026-12-13T10:18:52.000+0000", "Impediment"),
        ),
        isLast: true,
      },
    });

    expect(await jira().flaggedAt("BRL-7")).toBe("2026-12-13T10:18:52.000Z");
  });

  it("gives null when a later page of the changelog is refused", async () => {
    const at = "/rest/api/3/issue/BRL-7/changelog?maxResults=100";
    api.on("GET", at, {
      body: {
        ...changelog({
          created: "2026-12-01T10:00:00.000+0000",
          items: [{ field: "Flagged", toString: "Impediment" }],
        }),
        isLast: false,
      },
    });
    api.on("GET", `${at}&startAt=100`, { status: 429 });

    expect(await jira().flaggedAt("BRL-7")).toBeNull();
  });

  it("dates a flag that was cleared and raised again from when it was raised again", async () => {
    api.on("GET", "/rest/api/3/issue/BRL-7/changelog?maxResults=100", {
      body: changelog(
        {
          created: "2026-12-11T18:43:00.000+0000",
          items: [{ field: "Flagged", toString: "Impediment" }],
        },
        {
          created: "2026-12-12T09:00:00.000+0000",
          items: [{ field: "Flagged", toString: "" }],
        },
        {
          created: "2026-12-12T09:00:01.000+0000",
          items: [{ field: "Flagged", toString: "Impediment" }],
        },
        {
          created: "2026-12-12T10:00:00.000+0000",
          items: [{ field: "status", toString: "Blocked" }],
        },
      ),
    });

    expect(await jira().flaggedAt("BRL-7")).toBe("2026-12-12T09:00:01.000Z");
  });

  it("keeps the date of the last spell when the flag has since been cleared", async () => {
    api.on("GET", "/rest/api/3/issue/BRL-7/changelog?maxResults=100", {
      body: changelog(
        {
          created: "2026-12-03T10:00:00.000+0000",
          items: [{ field: "Flagged", toString: "Impediment" }],
        },
        {
          created: "2026-12-06T10:00:00.000+0000",
          items: [{ field: "Flagged", toString: null }],
        },
      ),
    });

    expect(await jira().flaggedAt("BRL-7")).toBe("2026-12-03T10:00:00.000Z");
  });

  it.each([
    ["Blocked", true],
    ["BLOCKED BY VENDOR", true],
    ["Unblocked", false],
    ["Ready to unblock", false],
    ["Blockchain review", false],
    ["In Progress", false],
  ])("treats a move to status %s as a block: %s", async (status, blocked) => {
    api.on("GET", "/rest/api/3/issue/BRL-7/changelog?maxResults=100", {
      body: changelog({
        created: "2026-12-04T09:00:00.000+0000",
        items: [{ field: "status", toString: status }],
      }),
    });

    expect(await jira().flaggedAt("BRL-7")).toBe(blocked ? "2026-12-04T09:00:00.000Z" : null);
  });

  it.each([403, 404, 500])(
    "a changelog answered with %i gives null rather than an error",
    async (status) => {
      api.on("GET", "/rest/api/3/issue/BRL-7/changelog?maxResults=100", { status });

      expect(await jira().flaggedAt("BRL-7")).toBeNull();
    },
  );
});

describe("writes run as the app", () => {
  it("comment() posts the text as one ADF paragraph, as the app, even from a user-mode adapter", async () => {
    api.on("POST", "/rest/api/3/issue/BRL-7/comment", { status: 201, body: { id: "9001" } });

    await jira("user").comment("BRL-7", "Settled: Yes, 62p");

    expect(api.calls).toMatchObject([
      {
        identity: "app",
        method: "POST",
        path: "/rest/api/3/issue/BRL-7/comment",
        body: {
          body: {
            type: "doc",
            version: 1,
            content: [
              { type: "paragraph", content: [{ type: "text", text: "Settled: Yes, 62p" }] },
            ],
          },
        },
      },
    ]);
  });

  it("comment() throws, naming the work item, when Jira refuses", async () => {
    api.on("POST", "/rest/api/3/issue/BRL-7/comment", { status: 403 });

    await expect(jira().comment("BRL-7", "hi")).rejects.toThrow(
      "Jira refused a comment on BRL-7 (403)",
    );
  });

  it("assign() puts the assignee on the work item as the app", async () => {
    api.on("PUT", "/rest/api/3/issue/BRL-7/assignee", { status: 204 });

    await jira().assign("BRL-7", "acc-9");

    expect(api.calls).toMatchObject([
      {
        identity: "app",
        method: "PUT",
        path: "/rest/api/3/issue/BRL-7/assignee",
        body: { accountId: "acc-9" },
      },
    ]);
  });

  it("assign() throws, naming the assignment, when Jira refuses", async () => {
    api.on("PUT", "/rest/api/3/issue/BRL-7/assignee", { status: 400 });

    await expect(jira().assign("BRL-7", "acc-9")).rejects.toThrow(
      "Jira refused the assignment of BRL-7 (400)",
    );
  });

  it("renameVersion() renames the release as the app", async () => {
    api.on("PUT", "/rest/api/3/version/10001", { body: { id: "10001", name: "1.3" } });

    await jira().renameVersion("10001", "1.3");

    expect(api.calls).toMatchObject([
      { identity: "app", method: "PUT", path: "/rest/api/3/version/10001", body: { name: "1.3" } },
    ]);
  });

  it("renameVersion() throws when Jira refuses", async () => {
    api.on("PUT", "/rest/api/3/version/10001", { status: 403 });

    await expect(jira().renameVersion("10001", "1.3")).rejects.toThrow(
      "Jira refused the release name (403)",
    );
  });
});

describe("setOdds()", () => {
  it("writes the value to the Odds field as the app, finding the field by its static key", async () => {
    api.on("GET", "/rest/api/3/field", { body: FIELD_LIST });
    api.on("PUT", ODDS_PUT, { status: 204 });

    await jira().setOdds("10042", 0.62);

    expect(api.calls).toMatchObject([
      { identity: "app", method: "GET", path: "/rest/api/3/field" },
      {
        identity: "app",
        method: "PUT",
        path: ODDS_PUT,
        body: { updates: [{ issueIds: [10042], value: 0.62 }] },
      },
    ]);
  });

  it("clears the field when given null", async () => {
    api.on("GET", "/rest/api/3/field", { body: FIELD_LIST });
    api.on("PUT", ODDS_PUT, { status: 204 });

    await jira().setOdds("10042", null);

    expect(last().body).toMatchObject({ updates: [{ issueIds: [10042], value: null }] });
  });

  it("looks the Odds field up once and reuses it for later writes", async () => {
    api.on("GET", "/rest/api/3/field", { body: FIELD_LIST });
    api.on("PUT", ODDS_PUT, { status: 204 });
    const adapter = jira();

    await adapter.setOdds("10042", 0.4);
    await adapter.setOdds("10043", 0.5);

    expect(api.calls.filter((c) => c.path === "/rest/api/3/field")).toHaveLength(1);
    expect(api.calls.filter((c) => c.method === "PUT")).toHaveLength(2);
  });

  it("does nothing when the app has no Odds field", async () => {
    api.on("GET", "/rest/api/3/field", { body: [FIELD_LIST[0]] });

    await jira().setOdds("10042", 0.5);

    expect(api.calls.map((c) => c.method)).toEqual(["GET"]);
  });

  it("throws when Jira refuses the Odds write", async () => {
    api.on("GET", "/rest/api/3/field", { body: FIELD_LIST });
    api.on("PUT", ODDS_PUT, { status: 400, body: "bad value" });

    await expect(jira().setOdds("10042", 0.5)).rejects.toThrow("Jira refused the Odds field (400)");
  });

  it("a failed field lookup is not remembered, so the next write looks again", async () => {
    let listed = 0;
    api.on("GET", "/rest/api/3/field", () =>
      ++listed === 1 ? { status: 500 } : { body: FIELD_LIST },
    );
    api.on("PUT", ODDS_PUT, { status: 204 });
    const adapter = jira();

    await expect(adapter.setOdds("10042", 0.5)).rejects.toThrow(
      "Jira refused the field list (500)",
    );
    await adapter.setOdds("10042", 0.5);

    expect(api.calls.filter((c) => c.method === "PUT")).toHaveLength(1);
  });
});

describe("person() and assignable()", () => {
  it("reads a display name as the app, with the account id encoded in the query", async () => {
    api.on("GET", "/rest/api/3/user?accountId=acc-9", {
      body: { accountId: "acc-9", displayName: "Priya K" },
    });

    expect(await jira().person("acc-9")).toEqual({ accountId: "acc-9", displayName: "Priya K" });
    expect(last()).toMatchObject({
      identity: "app",
      method: "GET",
      path: "/rest/api/3/user?accountId=acc-9",
    });
  });

  it.each([404, 500])("a %i answer gives the placeholder name", async (status) => {
    api.on("GET", "/rest/api/3/user?accountId=acc-9", { status });

    expect(await jira().person("acc-9")).toEqual({ accountId: "acc-9", displayName: "Someone" });
  });

  it("a profile with no display name gives the placeholder name", async () => {
    api.on("GET", "/rest/api/3/user?accountId=acc-9", { body: { accountId: "acc-9" } });

    expect(await jira().person("acc-9")).toEqual({ accountId: "acc-9", displayName: "Someone" });
  });

  it("assignable() searches as the user, encodes the query, and leaves out app accounts", async () => {
    api.on(
      "GET",
      "/rest/api/3/user/assignable/search?issueKey=BRL-7&query=Priya%20K%26L&maxResults=10",
      {
        body: [
          { accountId: "acc-1", displayName: "Priya K&L", accountType: "atlassian" },
          { accountId: "bot-1", displayName: "Automation", accountType: "app" },
          { accountId: "acc-2", displayName: "Sam" },
        ],
      },
    );

    expect(await jira("user").assignable("BRL-7", "Priya K&L")).toEqual([
      { accountId: "acc-1", displayName: "Priya K&L" },
      { accountId: "acc-2", displayName: "Sam" },
    ]);
    expect(last()).toMatchObject({ identity: "user", method: "GET" });
  });

  it("assignable() throws when the people search is refused", async () => {
    api.on("GET", "/rest/api/3/user/assignable/search?issueKey=BRL-7&query=&maxResults=10", {
      status: 500,
    });

    await expect(jira().assignable("BRL-7", "")).rejects.toThrow(
      "Jira refused the people search (500)",
    );
  });
});

describe("releases", () => {
  it("version() reads the release as the user and resolves its project key", async () => {
    api.on("GET", "/rest/api/3/version/10001", {
      body: {
        id: "10001",
        name: "1.2",
        projectId: 10000,
        released: true,
        releaseDate: "2026-12-15",
      },
    });
    api.on("GET", "/rest/api/3/project/10000", { body: { key: "BRL" } });

    expect(await jira().version("10001")).toEqual({
      id: "10001",
      name: "1.2",
      projectKey: "BRL",
      released: true,
      releaseDate: "2026-12-15",
    });
    expect(api.calls.map((c) => [c.identity, c.path])).toEqual([
      ["user", "/rest/api/3/version/10001"],
      ["user", "/rest/api/3/project/10000"],
    ]);
  });

  it("version() keeps a missing release date as null", async () => {
    api.on("GET", "/rest/api/3/version/10001", {
      body: { id: "10001", name: "1.2", projectId: 10000, released: false },
    });
    api.on("GET", "/rest/api/3/project/10000", { body: { key: "BRL" } });

    expect(await jira().version("10001")).toMatchObject({ releaseDate: null, released: false });
  });

  it("version() returns null for an unknown release and never reads the project", async () => {
    api.on("GET", "/rest/api/3/version/99999", { status: 404 });

    expect(await jira().version("99999")).toBeNull();
    expect(api.calls).toHaveLength(1);
  });

  it("version() throws for other refusals", async () => {
    api.on("GET", "/rest/api/3/version/10001", { status: 500 });

    await expect(jira().version("10001")).rejects.toThrow("Jira refused a release (500)");
  });

  it("versions() lists the releases of the project it was asked for, with string ids", async () => {
    api.on("GET", "/rest/api/3/project/BRL/versions", {
      body: [
        { id: 10001, name: "1.2", released: true, releaseDate: "2026-12-15" },
        { id: 10002, name: "1.3", released: false },
      ],
    });

    expect(await jira().versions("BRL")).toEqual([
      { id: "10001", name: "1.2", projectKey: "BRL", released: true, releaseDate: "2026-12-15" },
      { id: "10002", name: "1.3", projectKey: "BRL", released: false, releaseDate: null },
    ]);
    expect(last()).toMatchObject({ identity: "user", path: "/rest/api/3/project/BRL/versions" });
  });
});

describe("sprints", () => {
  it("sprint() reads the sprint as the user and maps its dates and origin board", async () => {
    api.on("GET", "/rest/agile/1.0/sprint/42", {
      body: {
        id: 42,
        name: "Sprint 42",
        state: "active",
        startDate: "2026-12-01T09:00:00.000+0000",
        endDate: "2026-12-14T09:00:00.000+0000",
        originBoardId: 5,
      },
    });

    expect(await jira().sprint(42)).toEqual({
      id: 42,
      name: "Sprint 42",
      state: "active",
      startDate: "2026-12-01T09:00:00.000Z",
      endDate: "2026-12-14T09:00:00.000Z",
      completeDate: null,
      boardId: 5,
    });
    expect(last()).toMatchObject({ identity: "user", path: "/rest/agile/1.0/sprint/42" });
  });

  it("sprint() without an origin board reports a null board", async () => {
    api.on("GET", "/rest/agile/1.0/sprint/42", { body: { id: 42, name: "S", state: "future" } });

    expect(await jira().sprint(42)).toMatchObject({ boardId: null });
  });

  it("sprint() returns null for an unknown sprint", async () => {
    api.on("GET", "/rest/agile/1.0/sprint/42", { status: 404 });

    expect(await jira().sprint(42)).toBeNull();
  });

  it.each([
    ["active", "active"],
    ["closed", "closed"],
    ["future", "future"],
    ["suspended", "future"],
  ])("a sprint in state %j is reported as %j", async (state, expected) => {
    api.on("GET", "/rest/agile/1.0/sprint/42", { body: { id: 42, name: "S", state } });

    expect((await jira().sprint(42))?.state).toBe(expected);
  });

  const LIVE = "state=active%2Cfuture&startAt=0&maxResults=50";
  const CLOSED = "state=closed&startAt=0&maxResults=50";
  const none = { body: { total: 0, values: [] } };

  it("sprints() reads the first three boards that are not kanban, merges their sprints without repeats, newest first", async () => {
    api.on("GET", "/rest/agile/1.0/board?projectKeyOrId=BRL", {
      body: {
        values: [
          { id: 9, type: "kanban" },
          { id: 1, type: "scrum" },
          { id: 2, type: "simple" },
          { id: 3, type: "scrum" },
          { id: 4, type: "scrum" },
        ],
      },
    });
    api.on("GET", `/rest/agile/1.0/board/1/sprint?${LIVE}`, none);
    api.on("GET", `/rest/agile/1.0/board/1/sprint?${CLOSED}`, {
      body: { values: [{ id: 40, name: "S40", state: "closed" }] },
    });
    api.on("GET", `/rest/agile/1.0/board/2/sprint?${LIVE}`, {
      body: { values: [{ id: 42, name: "S42", state: "active" }] },
    });
    api.on("GET", `/rest/agile/1.0/board/2/sprint?${CLOSED}`, {
      body: { values: [{ id: 40, name: "S40", state: "closed" }] },
    });
    api.on("GET", `/rest/agile/1.0/board/3/sprint?${LIVE}`, {
      body: { values: [{ id: 41, name: "S41", state: "future" }] },
    });
    api.on("GET", `/rest/agile/1.0/board/3/sprint?${CLOSED}`, none);

    const sprints = await jira().sprints("BRL");

    expect(sprints.map((s) => s.id)).toEqual([42, 41, 40]);
    expect(api.calls.some((c) => /board\/(4|9)\//.test(c.path))).toBe(false);
    expect(api.calls.every((c) => c.identity === "user")).toBe(true);
  });

  it("sprints() finds the live sprint and the latest closed ones on a board with years of history", async () => {
    api.on("GET", "/rest/agile/1.0/board?projectKeyOrId=BRL", {
      body: { values: [{ id: 1, type: "scrum" }] },
    });
    api.on("GET", `/rest/agile/1.0/board/1/sprint?${LIVE}`, {
      body: { total: 1, values: [{ id: 130, name: "S130", state: "active" }] },
    });
    api.on("GET", `/rest/agile/1.0/board/1/sprint?${CLOSED}`, {
      body: { total: 129, values: [{ id: 1, name: "S1", state: "closed" }] },
    });
    api.on("GET", "/rest/agile/1.0/board/1/sprint?state=closed&startAt=79&maxResults=50", {
      body: { total: 129, values: [{ id: 129, name: "S129", state: "closed" }] },
    });

    expect((await jira().sprints("BRL")).map((s) => s.id)).toEqual([130, 129, 1]);
  });

  it("sprints() skips a board whose sprints are refused and keeps the rest", async () => {
    api.on("GET", "/rest/agile/1.0/board?projectKeyOrId=BRL", {
      body: { values: [{ id: 1 }, { id: 2 }] },
    });
    api.on("GET", `/rest/agile/1.0/board/1/sprint?${LIVE}`, { status: 400 });
    api.on("GET", `/rest/agile/1.0/board/2/sprint?${LIVE}`, none);
    api.on("GET", `/rest/agile/1.0/board/2/sprint?${CLOSED}`, {
      body: { values: [{ id: 7, name: "S7", state: "closed" }] },
    });

    expect((await jira().sprints("BRL")).map((s) => s.id)).toEqual([7]);
  });

  it("sprints() throws when the board list is refused", async () => {
    api.on("GET", "/rest/agile/1.0/board?projectKeyOrId=BRL", { status: 403 });

    await expect(jira().sprints("BRL")).rejects.toThrow("Jira refused the boards (403)");
  });
});

describe("visibleProjects() and timeZone()", () => {
  it("lists every project the user can see, following the pages until Jira says it is the last", async () => {
    api.on("GET", "/rest/api/3/project/search?maxResults=100&startAt=0", {
      body: { values: Array.from({ length: 100 }, (_, i) => ({ key: `A${i}` })), isLast: false },
    });
    api.on("GET", "/rest/api/3/project/search?maxResults=100&startAt=100", {
      body: { values: [{ key: "B1" }, { key: "B2" }, { key: "B3" }], isLast: true },
    });

    const keys = await jira("user").visibleProjects();

    expect(keys).toHaveLength(103);
    expect(keys).toEqual(expect.arrayContaining(["A0", "A99", "B1", "B3"]));
    expect(api.calls.map((c) => c.path)).toEqual([
      "/rest/api/3/project/search?maxResults=100&startAt=0",
      "/rest/api/3/project/search?maxResults=100&startAt=100",
    ]);
  });

  it("reads at most 500 projects, however many pages Jira claims are left", async () => {
    api.on("GET", /^\/rest\/api\/3\/project\/search\?/, () => ({
      body: { values: Array.from({ length: 100 }, (_, i) => ({ key: `P${i}` })), isLast: false },
    }));

    expect(await jira().visibleProjects()).toHaveLength(500);
    expect(api.calls.map((c) => c.path.split("startAt=")[1])).toEqual([
      "0",
      "100",
      "200",
      "300",
      "400",
    ]);
  });

  it("projects() offers the busiest fifty, by key and name", async () => {
    api.on("GET", "/rest/api/3/project/search?maxResults=50&orderBy=-lastIssueUpdatedTime", {
      body: { values: [{ key: "OPS", name: "Operations", id: "1" }] },
    });

    expect(await jira().projects()).toEqual([{ key: "OPS", name: "Operations" }]);
  });

  it("dated(), undated() and unassigned() ask JQL for open work only", async () => {
    api.on("POST", "/rest/api/3/search/jql", { body: { issues: [rawIssue()] } });
    api.on("POST", "/rest/api/3/search/approximate-count", { body: { count: 12 } });
    const jql = () => (last().body as { jql: string }).jql;

    expect((await jira().dated("OPS", 60)).map((i) => i.key)).toEqual(["BRL-7"]);
    expect(jql()).toBe(
      'project = "OPS" AND statusCategory != Done AND duedate >= startOfDay() ORDER BY duedate ASC',
    );
    expect(await jira().undated("OPS")).toBe(12);
    expect(jql()).toBe('project = "OPS" AND statusCategory != Done AND duedate IS EMPTY');
    await jira().unassigned("OPS", 40);
    expect(jql()).toContain("statusCategory != Done AND assignee IS EMPTY");
  });

  it("an app-mode adapter sees every project without asking Jira", async () => {
    expect(await jira("app").visibleProjects()).toBe("all");
    expect(api.calls).toEqual([]);
  });

  it("timeZone() reads the zone from the user's profile", async () => {
    api.on("GET", "/rest/api/3/myself", { body: { accountId: "acc-1", timeZone: "Europe/Paris" } });

    expect(await jira("user", async () => "UTC").timeZone()).toBe("Europe/Paris");
    expect(last()).toMatchObject({ identity: "user", path: "/rest/api/3/myself" });
  });

  it.each<[string, Reply]>([
    ["has no zone set", { body: { accountId: "acc-1" } }],
    ["is refused", { status: 401 }],
  ])("timeZone() falls back to the given zone when the profile %s", async (_case, reply) => {
    api.on("GET", "/rest/api/3/myself", reply);

    expect(await jira("user", async () => "Europe/London").timeZone()).toBe("Europe/London");
  });

  it("an app-mode adapter uses the fallback zone without reading any profile", async () => {
    expect(await jira("app", async () => "Europe/London").timeZone()).toBe("Europe/London");
    expect(api.calls).toEqual([]);
  });

  it("the fallback zone defaults to UTC", async () => {
    expect(await jira("app").timeZone()).toBe("UTC");
  });
});
