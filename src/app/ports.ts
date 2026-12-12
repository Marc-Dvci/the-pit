/**
 * The edges The Pit does not own. Forge implements them with Jira REST, the Forge key-value store and
 * Realtime; the public replay and the tests implement them in memory.
 */
import type { Acca } from "../core/acca";
import type { Draft } from "../core/draft";
import type { Entry } from "../core/ledger";
import type { Filing, Market, Position, Trade, Wallet } from "../core/model";
import type { Bounty, Potato } from "../core/rewards";

export type StatusCategory = "new" | "indeterminate" | "done";

export type IssueFacts = {
  id: string;
  key: string;
  summary: string;
  projectKey: string;
  issueType: string;
  statusName: string;
  statusCategory: StatusCategory;
  created: string;
  updated: string;
  resolutionDate: string | null;
  dueDate: string | null;
  assigneeId: string | null;
  assigneeName: string | null;
  priority: string | null;
  labels: string[];
  fixVersions: { id: string; name: string }[];
  storyPoints?: number | null;
};

export type VersionFacts = {
  id: string;
  name: string;
  projectKey: string;
  released: boolean;
  releaseDate: string | null;
};

export type SprintFacts = {
  id: number;
  name: string;
  state: "future" | "active" | "closed";
  startDate: string | null;
  endDate: string | null;
  completeDate: string | null;
  boardId: number | null;
};

export type Person = { accountId: string; displayName: string };

export interface JiraPort {
  /** Reads as the calling user where there is one, so permissions apply. */
  issue(key: string): Promise<IssueFacts | null>;
  search(jql: string, max: number): Promise<IssueFacts[]>;
  count(jql: string): Promise<number>;
  /** Work items in a project (optionally of one type) that reached Done in the last `days` days. */
  finished(projectKey: string, issueType: string | null, days: number): Promise<IssueFacts[]>;
  /** Work items in a project whose due date passed in the last `days` days, latest first. */
  promised(projectKey: string, days: number): Promise<IssueFacts[]>;
  /** Open work items in a project due today or later, soonest first. */
  dated(projectKey: string, max: number): Promise<IssueFacts[]>;
  /** How many open work items in a project have no due date. */
  undated(projectKey: string): Promise<number>;
  /** Open work items in a project that nobody is assigned to. */
  unassigned(projectKey: string, max: number): Promise<IssueFacts[]>;
  inVersion(versionId: string): Promise<IssueFacts[]>;
  inSprint(sprintId: number): Promise<IssueFacts[]>;
  /** Open work items in a project untouched for at least `days` days, oldest first. */
  stale(projectKey: string, days: number, max: number): Promise<IssueFacts[]>;
  /** When the work item was first flagged or moved to a blocked status, if ever. */
  flaggedAt(key: string): Promise<string | null>;
  /** Keys of the open work items in a project that carry Jira's flag now. */
  flagged(projectKey: string): Promise<string[]>;
  /** Raises Jira's flag on a work item, as the calling user where there is one. */
  flag(key: string): Promise<void>;
  comment(key: string, text: string): Promise<void>;
  assign(key: string, accountId: string): Promise<void>;
  setOdds(issueId: string, value: number | null): Promise<void>;
  version(id: string): Promise<VersionFacts | null>;
  versions(projectKey: string): Promise<VersionFacts[]>;
  renameVersion(id: string, name: string): Promise<void>;
  sprint(id: number): Promise<SprintFacts | null>;
  /** Sprints of the boards on a project, newest first. */
  sprints(projectKey: string): Promise<SprintFacts[]>;
  person(accountId: string): Promise<Person>;
  /** People who can be assigned a work item, for hot potatoes. */
  assignable(issueKey: string, query: string): Promise<Person[]>;
  visibleProjects(): Promise<string[] | "all">;
  /** Projects the caller can see, most recently busy first, for the pickers. */
  projects(): Promise<{ key: string; name: string }[]>;
  timeZone(): Promise<string>;
}

export type Versioned<T> = { value: T; expected: number };

export type Settings = {
  /** Projects where books open automatically on work items with a due date. */
  autoProjects: string[];
  /** Open a flash book when an incident is raised. */
  flash: boolean;
  /** Run the zombie sweep on these projects. */
  zombieProjects: string[];
  /** Demo base rates, used by Clive for the demo company's projects. */
  demoHistory?: Record<string, number[]>;
  demoProject?: string;
  demoLoadedAt?: string;
  /** The site's time zone, remembered from the first person to open the floor, for triggers. */
  timeZone?: string;
};

export const DEFAULT_SETTINGS: Settings = { autoProjects: [], flash: true, zombieProjects: [] };

export type Commit = {
  markets?: Versioned<Market>[];
  wallets?: Versioned<Wallet>[];
  positions?: Versioned<Position>[];
  bounties?: Versioned<Bounty>[];
  potatoes?: Versioned<Potato>[];
  drafts?: Versioned<Draft>[];
  accas?: Versioned<Acca>[];
  entries?: Entry[];
  trades?: Trade[];
  filings?: Filing[];
  settings?: Settings;
};

export class Conflict extends Error {
  constructor() {
    super("Someone else got there first. Have another look and try again.");
  }
}

export interface StorePort {
  market(id: string): Promise<Market | null>;
  markets(): Promise<Market[]>;
  wallet(id: string): Promise<Wallet | null>;
  wallets(): Promise<Wallet[]>;
  position(marketId: string, traderId: string): Promise<Position | null>;
  positions(marketId: string): Promise<Position[]>;
  allPositions(): Promise<Position[]>;
  trades(limit: number, marketId?: string): Promise<Trade[]>;
  filings(limit: number, marketId?: string): Promise<Filing[]>;
  journal(): Promise<Entry[]>;
  bounties(): Promise<Bounty[]>;
  potatoes(): Promise<Potato[]>;
  draft(id: string): Promise<Draft | null>;
  drafts(): Promise<Draft[]>;
  accas(): Promise<Acca[]>;
  settings(): Promise<Settings>;
  /** Writes everything or nothing. Throws Conflict when an expected version does not match. */
  commit(change: Commit): Promise<void>;
  /** Writes records without version checks, in as many batches as it takes (the demo loader). */
  load(change: Commit): Promise<void>;
  /**
   * Removes every record (the demo reset). With a time budget it stops early and returns false; call it
   * again to carry on.
   */
  wipe(budgetMs?: number): Promise<boolean>;
}

export interface BusPort {
  publish(channel: string, payload: Record<string, unknown>): Promise<void>;
}

export interface ClockPort {
  now(): string;
}

export type Ports = {
  store: StorePort;
  jira: JiraPort;
  bus: BusPort;
  clock: ClockPort;
  ids: () => string;
};

export type Viewer = {
  accountId: string;
  /** Set when an agent acts for the viewer through Rovo or MCP. */
  agent?: boolean;
};
