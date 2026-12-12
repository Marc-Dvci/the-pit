/**
 * Every screen call, by name. The Forge resolver and the public replay both route through here, so
 * the replay runs exactly the code a Jira site runs.
 */
import type { Side } from "../core/model";
import type { Pit } from "./pit";
import type { JiraPort, Viewer } from "./ports";

const num = (x: unknown, what: string) => {
  const n = typeof x === "number" ? x : typeof x === "string" && x.trim() ? Number(x) : Number.NaN;
  if (!Number.isFinite(n)) throw new Error(`${what} must be a number`);
  return n;
};
const str = (x: unknown, what: string) => {
  if (typeof x !== "string" || !x.trim()) throw new Error(`${what} is required`);
  return x.trim();
};
const opt = (x: unknown, what = "That") =>
  x === undefined || x === null || x === "" ? undefined : num(x, what);
const side = (x: unknown): Side => {
  if (x !== "back" && x !== "lay") throw new Error("Side is back or lay");
  return x;
};

const legs = (x: unknown) => {
  if (!Array.isArray(x)) throw new Error("The selections are a list");
  return x.map((l) => {
    const leg = (l ?? {}) as Record<string, unknown>;
    return { marketId: str(leg.marketId, "The book"), outcome: num(leg.outcome, "The outcome") };
  });
};

export type Payload = Record<string, unknown>;

export function dispatch(
  pit: Pit,
  jira: JiraPort,
  viewer: Viewer,
  method: string,
  p: Payload,
  issueKey?: string,
) {
  switch (method) {
    case "floor":
      return pit.floor(viewer);
    case "market":
      return pit.market(viewer, {
        marketId: p.marketId as string | undefined,
        issueKey: (p.issueKey as string | undefined) ?? issueKey,
      });
    case "paper":
      return pit.paper(viewer);
    case "raise-flag":
      return pit.raiseFlag(viewer, { issueKey: str(p.issueKey ?? issueKey, "The work item") });
    case "quote":
      return pit.quote(viewer, {
        marketId: str(p.marketId, "The book"),
        side: side(p.side),
        outcome: opt(p.outcome, "The outcome"),
        chips: num(p.chips, "The stake"),
      });
    case "bet":
      return pit.bet(viewer, {
        marketId: str(p.marketId, "The book"),
        side: side(p.side),
        outcome: opt(p.outcome, "The outcome"),
        chips: num(p.chips, "The stake"),
        seen: opt(p.seen, "The price you saw"),
      });
    case "quote-acca":
      return pit.quoteAcca(viewer, { legs: legs(p.legs), chips: num(p.chips, "The stake") });
    case "acca":
      return pit.placeAcca(viewer, {
        legs: legs(p.legs),
        chips: num(p.chips, "The stake"),
        seen: opt(p.seen, "The price you saw"),
      });
    case "collect":
      return pit.collect(viewer);
    case "cool-off":
      return pit.coolOff(viewer, { hours: num(p.hours, "The break") });
    case "cash-out":
      return pit.cashOut(viewer, { marketId: str(p.marketId, "The book") });
    case "open-due":
      return pit.openDue(viewer, str(p.issueKey ?? issueKey, "The work item"));
    case "open-shop":
      return pit.openShop(viewer, { projectKey: str(p.projectKey, "The project") });
    case "projects":
      return jira.projects();
    case "open-release":
      return pit.openRelease(viewer, { versionId: str(p.versionId, "The release") });
    case "open-count":
      return pit.openCount(viewer, {
        question: str(p.question, "The question"),
        jql: str(p.jql, "The JQL"),
        days: num(p.days, "The days"),
        projectKey: p.projectKey as string | undefined,
      });
    case "open-sprint":
      return pit.openSprint(viewer, {
        sprintId: num(p.sprintId, "The sprint"),
        projectKey: str(p.projectKey, "The project"),
      });
    case "open-jql":
      return pit.openJql(viewer, {
        question: str(p.question, "The question"),
        jql: str(p.jql, "The JQL"),
        atLeast: num(p.atLeast, "At least"),
        days: num(p.days, "The days"),
        projectKey: p.projectKey as string | undefined,
      });
    case "releases":
      return jira
        .versions(str(p.projectKey, "The project"))
        .then((vs) => vs.filter((v) => !v.released));
    case "sprints":
      return jira.sprints(str(p.projectKey, "The project"));
    case "people":
      return jira.assignable(str(p.issueKey, "The work item"), String(p.query ?? ""));
    case "post-bounty":
      return pit.postBounty(viewer, {
        issueKey: str(p.issueKey ?? issueKey, "The work item"),
        chips: num(p.chips, "The bounty"),
      });
    case "withdraw-bounty":
      return pit.withdrawBounty(viewer, { id: str(p.id, "The bounty") });
    case "take-bounty":
      return pit.takeBounty(viewer, { id: str(p.id, "The bounty") });
    case "pass-potato":
      return pit.passPotato(viewer, {
        issueKey: str(p.issueKey ?? issueKey, "The work item"),
        toAccountId: str(p.toAccountId, "The colleague"),
        chips: num(p.chips, "The fee"),
      });
    case "accept-potato":
      return pit.acceptPotato(viewer, { id: str(p.id, "The potato") });
    case "bounce-potato":
      return pit.bouncePotato(viewer, { id: str(p.id, "The potato") });
    case "draft":
      return pit.draftView(str(p.projectKey, "The project"));
    case "open-draft":
      return pit.openDraft(viewer, { projectKey: str(p.projectKey, "The project") });
    case "join-draft":
      return pit.joinDraft(viewer, {
        projectKey: str(p.projectKey, "The project"),
        chips: num(p.chips, "The bid"),
      });
    case "start-draft":
      return pit.startDraft(viewer, { projectKey: str(p.projectKey, "The project") });
    case "draft-ban":
      return pit.draftBan(viewer, {
        projectKey: str(p.projectKey, "The project"),
        issueKey: typeof p.issueKey === "string" ? p.issueKey : null,
      });
    case "draft-pick":
      return pit.draftPick(viewer, {
        projectKey: str(p.projectKey, "The project"),
        issueKey: str(p.issueKey, "The ticket"),
      });
    case "name-release":
      return pit.nameRelease(viewer, {
        versionId: str(p.versionId, "The release"),
        name: str(p.name, "The name"),
      });
    case "audit":
      return pit.audit();
    case "settings":
      return pit.settings();
    case "save-settings":
      return pit.saveSettings(p);
    case "sweep":
      return pit.sweep();
    default:
      throw new Error(`The Pit does not know "${method}"`);
  }
}
