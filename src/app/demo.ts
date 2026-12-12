/**
 * The demo company: Brolly, who deliver umbrellas by subscription, ideally before it rains. The same
 * world seeds the public replay and the Jira site the demo loader writes to. Its ten days of trading
 * history are played through the real market maker and ledger, so every price, payout and balance in
 * the demo is arithmetic, not decoration.
 */
import { type Acca, placeAcca } from "../core/acca";
import { filingText } from "../core/copy";
import { dueLine, countLine, everLine, releaseLine, sprintLine } from "../core/house";
import { type Entry, PENCE, wallet as walletAccount } from "../core/ledger";
import { openBook, prices } from "../core/lmsr";
import type { Filing, HouseLine, Market, Position, Trade, Wallet } from "../core/model";
import { BINARY } from "../core/model";
import { COUNT_RANGES, SPRINT_RANGES } from "../core/oracle";
import { passPotato, postBounty, sweeten, type Bounty, type Potato } from "../core/rewards";
import { emptyPosition, placeBet, cashOut, settlementEntries } from "../core/trade";
import { addDays, endOfDay, isoWeek, dayIn } from "../core/time";
import type { Commit, IssueFacts, Settings } from "./ports";
import { DEFAULT_SETTINGS } from "./ports";
import { plural } from "./lines";
import { LIQUIDITY } from "./pit";

export type DemoIssue = {
  ref: string;
  summary: string;
  type: "Story" | "Bug" | "Task";
  priority: "Highest" | "High" | "Medium" | "Low";
  status: "todo" | "progress" | "done";
  /** Days from the load day; null for no due date. */
  due: number | null;
  /** Days before the load day the item was raised. */
  age: number;
  points?: number;
  labels?: string[];
  sprint: "current" | "next" | null;
  release: boolean;
  assignee: "you" | null;
  flagged?: boolean;
  /** Days since anyone touched it (replay only). */
  idle?: number;
};

export const DEMO_ISSUES: DemoIssue[] = [
  {
    ref: "retry",
    summary: "Payment retries double-charge customers when it rains in Manchester",
    type: "Bug",
    priority: "Highest",
    status: "progress",
    due: 2,
    age: 12,
    points: 5,
    sprint: "current",
    release: true,
    assignee: "you",
    flagged: true,
  },
  {
    ref: "flaky",
    summary: "Fix the flaky checkout test that only fails on Tuesdays",
    type: "Task",
    priority: "High",
    status: "progress",
    due: 4,
    age: 9,
    points: 3,
    sprint: "current",
    release: false,
    assignee: null,
  },
  {
    ref: "colour",
    summary: "Umbrella colour picker (now with seven greys)",
    type: "Story",
    priority: "Medium",
    status: "todo",
    due: 6,
    age: 11,
    points: 5,
    sprint: "current",
    release: true,
    assignee: null,
  },
  {
    ref: "gerald",
    summary: "Migrate billing off Gerald, the 2014 cron server",
    type: "Task",
    priority: "High",
    status: "todo",
    due: 9,
    age: 40,
    points: 8,
    sprint: "current",
    release: false,
    assignee: null,
  },
  {
    ref: "pdf",
    summary: "Make the invoice PDF fit on one page",
    type: "Story",
    priority: "Medium",
    status: "todo",
    due: 5,
    age: 10,
    points: 3,
    sprint: "current",
    release: true,
    assignee: null,
  },
  {
    ref: "forecast",
    summary: "Ship umbrellas before the forecast rain, not after",
    type: "Story",
    priority: "High",
    status: "progress",
    due: 8,
    age: 14,
    points: 8,
    sprint: "current",
    release: true,
    assignee: null,
  },
  {
    ref: "stock",
    summary: "Page someone when the stock API returns the word 'umbrella'",
    type: "Bug",
    priority: "High",
    status: "progress",
    due: 3,
    age: 6,
    points: 2,
    sprint: "current",
    release: false,
    assignee: "you",
  },
  {
    ref: "copy",
    summary: "Rename 'Bad weather' to 'Character-building weather' everywhere",
    type: "Task",
    priority: "Low",
    status: "progress",
    due: 1,
    age: 5,
    points: 1,
    sprint: "current",
    release: true,
    assignee: null,
  },
  {
    ref: "gift",
    summary: "Gift subscriptions for people who already own an umbrella",
    type: "Story",
    priority: "Low",
    status: "todo",
    due: null,
    age: 140,
    sprint: null,
    release: false,
    assignee: null,
    idle: 121,
  },
  {
    ref: "cache",
    summary: "Cache the weather API (it was raining)",
    type: "Task",
    priority: "Medium",
    status: "done",
    due: -3,
    age: 16,
    points: 3,
    sprint: "current",
    release: false,
    assignee: null,
  },
  {
    ref: "fourAm",
    summary: "Stop emailing customers at 4 a.m. about drizzle",
    type: "Bug",
    priority: "High",
    status: "done",
    due: -2,
    age: 15,
    points: 2,
    sprint: "current",
    release: false,
    assignee: null,
  },
  {
    ref: "negative",
    summary: "Umbrella stock count goes negative on bank holidays",
    type: "Bug",
    priority: "Medium",
    status: "done",
    due: -1,
    age: 13,
    points: 3,
    sprint: "current",
    release: false,
    assignee: null,
  },
  {
    ref: "radar",
    summary: "Dark mode for the rain radar",
    type: "Story",
    priority: "Medium",
    status: "todo",
    due: null,
    age: 3,
    points: 3,
    sprint: "next",
    release: false,
    assignee: null,
  },
  {
    ref: "smug",
    summary: "Make the 'Notify me when it rains' button less smug",
    type: "Story",
    priority: "Low",
    status: "todo",
    due: null,
    age: 3,
    points: 1,
    sprint: "next",
    release: false,
    assignee: null,
  },
  {
    ref: "cron",
    summary: "Remove the cron job nobody understands (not Gerald)",
    type: "Task",
    priority: "Medium",
    status: "todo",
    due: null,
    age: 3,
    points: 2,
    sprint: "next",
    release: false,
    assignee: null,
  },
  {
    ref: "retries",
    summary: "Retry the payment retries' retries, carefully",
    type: "Task",
    priority: "High",
    status: "todo",
    due: null,
    age: 2,
    points: 5,
    sprint: "next",
    release: false,
    assignee: null,
  },
  {
    ref: "returns",
    summary: "Write the umbrella returns policy in plain English",
    type: "Task",
    priority: "Low",
    status: "todo",
    due: null,
    age: 2,
    points: 2,
    sprint: "next",
    release: false,
    assignee: null,
  },
  {
    ref: "lonely",
    summary: "Alert when Gerald has had no jobs for a week",
    type: "Task",
    priority: "Low",
    status: "todo",
    due: null,
    age: 2,
    points: 1,
    sprint: "next",
    release: false,
    assignee: null,
  },
];

export const PERSONAS = [
  { id: "demo:priya", name: "Priya", role: "backend" },
  { id: "demo:tom", name: "Tom", role: "frontend" },
  { id: "demo:aoife", name: "Aoife", role: "product" },
  { id: "demo:dev", name: "Dev", role: "on call" },
] as const;

type Who = (typeof PERSONAS)[number]["id"];

/** Base rates the demo company's history gives Clive. */
export function demoHistory(projectKey: string, incidentJql: string): Record<string, number[]> {
  return {
    [`${projectKey}:Story`]: [
      3, 4, 5, 6, 6, 7, 8, 8, 9, 10, 11, 12, 13, 15, 16, 18, 21, 24, 30, 44,
    ],
    [`${projectKey}:Bug`]: [1, 1, 2, 2, 3, 3, 4, 5, 6, 7, 8, 9, 11, 14, 17, 22, 28],
    [`${projectKey}:Task`]: [1, 2, 2, 3, 4, 4, 5, 6, 7, 8, 9, 10, 12, 14, 19, 26, 35, 60],
    [`kept:${projectKey}:Bug`]: [17, 22],
    [`kept:${projectKey}:Task`]: [7, 16],
    [`kept:${projectKey}:Story`]: [15, 20],
    [`sprint:${projectKey}`]: [0.62, 0.71, 0.58, 0.8, 0.66, 0.74, 0.69],
    [`count:${incidentJql}`]: [1, 0, 2, 1, 3, 0, 1, 2],
    [`ever:${projectKey}`]: [2, 31],
    [`flash:${projectKey}`]: [25, 40, 55, 70, 90, 120, 35, 48, 150, 30],
  };
}

export const incidentJql = (projectKey: string) =>
  `project = ${projectKey} AND issuetype = Bug AND priority = Highest`;

/** One scripted trade: days before load, trader, side, chips (or a cash-out). */
type Step = {
  d: number;
  who: Who;
  side: "back" | "lay" | "cash-out";
  chips?: number;
  outcome?: number;
};

const SCRIPTS: Record<string, Step[]> = {
  retry: [
    { d: 9.6, who: "demo:tom", side: "back", chips: 30 },
    { d: 9.1, who: "demo:aoife", side: "back", chips: 20 },
    { d: 8.4, who: "demo:dev", side: "back", chips: 10 },
    { d: 7.2, who: "demo:aoife", side: "back", chips: 10 },
    { d: 6.1, who: "demo:priya", side: "lay", chips: 70 },
    { d: 5.3, who: "demo:dev", side: "lay", chips: 40 },
    { d: 4.4, who: "demo:aoife", side: "cash-out" },
    { d: 3.2, who: "demo:tom", side: "back", chips: 15 },
    { d: 2.1, who: "demo:dev", side: "lay", chips: 30 },
    { d: 1.2, who: "demo:aoife", side: "lay", chips: 25 },
  ],
  flaky: [
    { d: 8, who: "demo:priya", side: "back", chips: 25 },
    { d: 5, who: "demo:tom", side: "lay", chips: 15 },
    { d: 2, who: "demo:dev", side: "back", chips: 20 },
  ],
  colour: [
    { d: 9, who: "demo:tom", side: "back", chips: 40 },
    { d: 6, who: "demo:aoife", side: "back", chips: 15 },
    { d: 3, who: "demo:priya", side: "lay", chips: 20 },
  ],
  gerald: [
    { d: 9, who: "demo:dev", side: "lay", chips: 35 },
    { d: 7, who: "demo:priya", side: "lay", chips: 25 },
    { d: 4, who: "demo:aoife", side: "back", chips: 10 },
  ],
  pdf: [
    { d: 8, who: "demo:aoife", side: "back", chips: 20 },
    { d: 3.5, who: "demo:priya", side: "lay", chips: 35 },
  ],
  forecast: [
    { d: 9, who: "demo:aoife", side: "back", chips: 30 },
    { d: 6, who: "demo:tom", side: "back", chips: 20 },
    { d: 2, who: "demo:dev", side: "lay", chips: 25 },
  ],
  stock: [
    { d: 5, who: "demo:dev", side: "back", chips: 30 },
    { d: 2, who: "demo:priya", side: "back", chips: 10 },
  ],
  copy: [
    { d: 4, who: "demo:aoife", side: "back", chips: 50 },
    { d: 1.5, who: "demo:tom", side: "back", chips: 10 },
  ],
  cache: [
    { d: 12, who: "demo:priya", side: "back", chips: 40 },
    { d: 10, who: "demo:tom", side: "lay", chips: 30 },
    { d: 7, who: "demo:dev", side: "back", chips: 20 },
  ],
  fourAm: [
    { d: 11, who: "demo:dev", side: "lay", chips: 30 },
    { d: 9, who: "demo:priya", side: "lay", chips: 30 },
    { d: 6, who: "demo:aoife", side: "back", chips: 40 },
  ],
  negative: [
    { d: 12, who: "demo:tom", side: "back", chips: 30 },
    { d: 8, who: "demo:priya", side: "back", chips: 20 },
    { d: 5, who: "demo:aoife", side: "lay", chips: 30 },
  ],
  gift: [
    { d: 18, who: "demo:aoife", side: "back", chips: 10 },
    { d: 16, who: "demo:dev", side: "lay", chips: 30 },
    { d: 15, who: "demo:priya", side: "lay", chips: 25 },
  ],
  release: [
    { d: 9, who: "demo:aoife", side: "back", chips: 40 },
    { d: 6, who: "demo:priya", side: "lay", chips: 45 },
    { d: 3, who: "demo:dev", side: "lay", chips: 30 },
    { d: 1, who: "demo:tom", side: "back", chips: 15 },
  ],
  sprint: [
    { d: 6, who: "demo:aoife", side: "back", chips: 30, outcome: 2 },
    { d: 4, who: "demo:dev", side: "back", chips: 25, outcome: 1 },
    { d: 2, who: "demo:priya", side: "back", chips: 30, outcome: 1 },
  ],
  count: [
    { d: 0.6, who: "demo:dev", side: "back", chips: 30, outcome: 2 },
    { d: 0.4, who: "demo:tom", side: "back", chips: 15, outcome: 1 },
  ],
};

/** Former assignees: the insider on the crash is Priya, who has since handed the work to you. */
const FORMER: Record<string, Who[]> = { retry: ["demo:priya"], gerald: ["demo:dev"] };

/** Settled books: which side won. */
const WINNERS: Record<string, number> = { cache: 0, fourAm: 1, negative: 0 };

export type DemoSeed = {
  change: Commit;
  settings: Settings;
  marketIds: Record<string, string>;
};

export function seedDemo(input: {
  now: string;
  timeZone: string;
  projectKey: string;
  you: { accountId: string; name: string };
  issues: Record<string, Pick<IssueFacts, "id" | "key">>;
  version: { id: string; name: string; releaseDate: string };
  sprint: { id: number; name: string };
  ids: () => string;
}): DemoSeed {
  const { now, timeZone, projectKey, you, issues, version, sprint, ids } = input;
  const at = (daysAgo: number) => new Date(Date.parse(now) - daysAgo * 86_400_000).toISOString();
  const history = demoHistory(projectKey, incidentJql(projectKey));
  const kept = (type: string) => {
    const [met, of] = history[`kept:${projectKey}:${type}`] as [number, number];
    return { met, of };
  };
  const wallets = new Map<string, Wallet>();
  const entries: Entry[] = [];
  const trades: Trade[] = [];
  const filings: Filing[] = [];
  const positions = new Map<string, Position>();
  const markets: Market[] = [];
  const marketIds: Record<string, string> = {};

  for (const p of PERSONAS) {
    const start = at(14);
    wallets.set(p.id, {
      id: p.id,
      name: p.name,
      kind: "demo",
      pence: 1000 * PENCE,
      floatWeek: isoWeek(now),
      createdAt: start,
      version: 1,
    });
    entries.push({
      id: ids(),
      at: start,
      kind: "float",
      from: "treasury",
      to: walletAccount(p.id),
      pence: 1000 * PENCE,
      memo: "Opening float. Spend it wisely, or at least entertainingly.",
    });
  }

  const label = plural;
  const issueOf = (ref: string) => DEMO_ISSUES.find((i) => i.ref === ref)!;

  function open(
    ref: string,
    m: Omit<
      Market,
      "book" | "history" | "volume" | "trades" | "version" | "status" | "openedBy" | "lockedOut"
    >,
  ) {
    const book = openBook(m.house.p, LIQUIDITY[m.kind]);
    const market: Market = {
      ...m,
      book,
      status: "open",
      openedBy: "the-pit",
      lockedOut: [],
      history: [{ t: m.openedAt, p: prices(book) }],
      volume: 0,
      trades: 0,
      version: 1,
      demo: true,
    };
    marketIds[ref] = market.id;
    return market;
  }

  function play(market: Market, script: Step[], insiders: Who[], role: string): Market {
    let m = market;
    for (const step of [...script].sort((a, b) => b.d - a.d)) {
      const w = wallets.get(step.who)!;
      const key = `${m.id}|${w.id}`;
      const pos = positions.get(key) ?? emptyPosition(m.id, w.id, m.outcomes.length);
      const insider = insiders.includes(step.who);
      const t = at(step.d);
      const r =
        step.side === "cash-out"
          ? cashOut({ market: m, wallet: w, position: pos, insider, now: t, ids })
          : placeBet({
              market: m,
              wallet: w,
              position: pos,
              outcome: step.outcome ?? (step.side === "back" ? 0 : 1),
              pence: step.chips! * PENCE,
              insider,
              side: step.side,
              now: t,
              ids,
            });
      m = r.market;
      wallets.set(w.id, r.wallet);
      positions.set(key, r.position);
      entries.push(...r.entries);
      trades.push(r.trade);
      if (insider)
        filings.push({
          id: ids(),
          at: t,
          marketId: m.id,
          issueKey: m.subject.issueKey,
          traderId: w.id,
          traderName: w.name,
          text: filingText(r.trade, m, role),
        });
    }
    return m;
  }

  const opened = (ref: string) => Math.min(10, issueOf(ref).age - 0.5);

  for (const ref of [
    "retry",
    "flaky",
    "colour",
    "gerald",
    "pdf",
    "forecast",
    "stock",
    "copy",
    "cache",
    "fourAm",
    "negative",
  ]) {
    const it = issueOf(ref);
    const facts = issues[ref]!;
    const dueDay = dayIn(addDays(now, it.due!), timeZone);
    const deadline = endOfDay(dueDay, timeZone);
    const openedAt = at(opened(ref));
    const house: HouseLine = dueLine({
      cycleDays: history[`${projectKey}:${it.type}`]!,
      promises: kept(it.type),
      elapsedDays: it.age - opened(ref),
      remainingDays: (Date.parse(deadline) - Date.parse(openedAt)) / 86_400_000,
      done: false,
      label: label(it.type),
      at: openedAt,
    });
    const day = new Intl.DateTimeFormat("en-GB", {
      weekday: "short",
      day: "numeric",
      month: "short",
      timeZone,
    }).format(new Date(deadline));
    const insiders = [...(FORMER[ref] ?? [])];
    let m = open(ref, {
      id: `due-${facts.id}-${dueDay}`,
      kind: "due",
      question: `Will ${facts.key} be done by ${day}?`,
      subject: {
        issueKey: facts.key,
        issueId: facts.id,
        summary: it.summary,
        projectKey,
        deadline,
      },
      outcomes: BINARY,
      openedAt,
      closesAt: deadline,
      house,
      insiders: [...insiders, ...(it.assignee === "you" ? [you.accountId] : [])],
    });
    m = play(
      m,
      SCRIPTS[ref] ?? [],
      insiders,
      ref === "retry" ? "then the assignee" : "a former assignee",
    );
    if (ref in WINNERS) {
      const winner = WINNERS[ref]!;
      const settledAt = at(it.due! < 0 ? -it.due! - 0.3 : 0.2);
      const held = [...positions.values()].filter((p) => p.marketId === m.id);
      const pay = settlementEntries({ market: m, positions: held, winner, now: settledAt, ids });
      for (const e of pay) {
        const id = e.to.slice(7);
        const w = wallets.get(id)!;
        wallets.set(id, { ...w, pence: w.pence + e.pence });
      }
      for (const p of held)
        positions.set(`${p.marketId}|${p.traderId}`, {
          ...p,
          settled: true,
          version: p.version + 1,
        });
      entries.push(...pay);
      m = {
        ...m,
        status: "settled",
        winner,
        settledAt,
        paid: true,
        settleNote: winner === 0 ? "Done inside the deadline." : "Done after the deadline.",
        version: m.version + 1,
      };
    }
    markets.push(m);
  }

  // The release, the sprint, the incident count and the zombie.
  {
    const deadline = endOfDay(version.releaseDate, timeZone);
    const openedAt = at(10);
    const items = DEMO_ISSUES.filter((i) => i.release && i.status !== "done");
    const itemP = items.map(
      (it) =>
        dueLine({
          cycleDays: history[`${projectKey}:${it.type}`]!,
          promises: kept(it.type),
          elapsedDays: it.age - 10,
          remainingDays: (Date.parse(deadline) - Date.parse(openedAt)) / 86_400_000,
          done: false,
          label: label(it.type),
          at: openedAt,
        }).p[0]!,
    );
    let m = open("release", {
      id: `rel-${version.id}-${version.releaseDate}`,
      kind: "release",
      question: `Will ${version.name} ship by ${new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone }).format(new Date(deadline))}?`,
      subject: { versionId: version.id, versionName: version.name, projectKey, deadline },
      outcomes: BINARY,
      openedAt,
      closesAt: deadline,
      house: releaseLine({ itemP, at: openedAt }),
      insiders: ["demo:priya", "demo:tom", "demo:aoife", you.accountId],
    });
    m = play(
      m,
      SCRIPTS.release!,
      ["demo:priya", "demo:tom", "demo:aoife"],
      "who has work on this release",
    );
    markets.push(m);
  }
  {
    const openedAt = at(7);
    let m = open("sprint", {
      id: `spr-${sprint.id}`,
      kind: "sprint",
      question: `How much of ${sprint.name} gets done?`,
      subject: { sprintId: sprint.id, sprintName: sprint.name, projectKey },
      outcomes: SPRINT_RANGES,
      openedAt,
      closesAt: addDays(now, 7),
      house: sprintLine({
        pastShares: history[`sprint:${projectKey}`]!,
        outcomes: SPRINT_RANGES,
        doneShare: 0,
        at: openedAt,
      }),
      insiders: ["demo:priya", "demo:tom", "demo:aoife", "demo:dev", you.accountId],
    });
    m = play(
      m,
      SCRIPTS.sprint!,
      ["demo:priya", "demo:tom", "demo:aoife", "demo:dev"],
      "who is in this sprint",
    );
    markets.push(m);
  }
  {
    const openedAt = at(0.8);
    const jql = incidentJql(projectKey);
    let m = open("count", {
      id: `cnt-demo-${projectKey}`,
      kind: "count",
      question: "How many Highest-priority bugs get raised this week?",
      subject: { jql, from: openedAt, to: addDays(openedAt, 7), projectKey },
      outcomes: COUNT_RANGES,
      openedAt,
      closesAt: addDays(openedAt, 7),
      house: countLine({
        pastCounts: history[`count:${jql}`]!,
        outcomes: COUNT_RANGES,
        at: openedAt,
      }),
      insiders: [],
    });
    m = play(m, SCRIPTS.count!, [], "");
    markets.push(m);
  }
  {
    const facts = issues.gift!;
    const openedAt = at(20);
    const deadline = addDays(openedAt, 90);
    let m = open("gift", {
      id: `ever-${facts.id}`,
      kind: "ever",
      question: `Will anyone ever finish ${facts.key}? (Before ${new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(deadline))}.)`,
      subject: {
        issueKey: facts.key,
        issueId: facts.id,
        summary: issueOf("gift").summary,
        projectKey,
        deadline,
      },
      outcomes: BINARY,
      openedAt,
      closesAt: deadline,
      house: everLine({
        revived: history[`ever:${projectKey}`]![0]!,
        stale: history[`ever:${projectKey}`]![1]!,
        at: openedAt,
      }),
      insiders: [],
    });
    m = play(m, SCRIPTS.gift!, [], "");
    markets.push(m);
  }

  // Two accumulators running: Tom has everything shipping on time, as Tom always does; Aoife has a double.
  const accas: Acca[] = [];
  const slips: [string, string[], number, number][] = [
    ["demo:tom", ["colour", "pdf", "copy", "forecast"], 10, 0.7],
    ["demo:aoife", ["flaky", "stock"], 20, 1.6],
  ];
  for (const [who, refs, chips, ago] of slips) {
    const picks = refs.map((ref) => ({
      market: markets.find((m) => m.id === marketIds[ref])!,
      outcome: 0,
    }));
    const r = placeAcca({
      picks,
      wallet: wallets.get(who)!,
      pence: chips * PENCE,
      openAccas: 0,
      insiderOn: new Set(),
      now: at(ago),
      ids,
    });
    wallets.set(who, r.wallet);
    entries.push(...r.entries);
    accas.push(r.acca);
  }

  // A bounty on Gerald, three days old, and a hot potato from Priya to you.
  const bounties: Bounty[] = [];
  const potatoes: Potato[] = [];
  {
    const b = postBounty({
      id: `bounty-demo-${projectKey}`,
      issueKey: issues.gerald!.key,
      issueSummary: issueOf("gerald").summary,
      sponsorId: "demo:aoife",
      sponsorName: "Aoife",
      pence: 60 * PENCE,
      now: at(3.2),
      ids,
    });
    const s = sweeten(b.bounty, at(0.1), ids);
    const w = wallets.get("demo:aoife")!;
    wallets.set(w.id, { ...w, pence: w.pence - 60 * PENCE });
    entries.push(...b.entries, ...s.entries);
    bounties.push(s.bounty);
  }
  {
    const p = passPotato({
      id: `potato-demo-${projectKey}`,
      issueKey: issues.pdf!.key,
      issueSummary: issueOf("pdf").summary,
      fromId: "demo:priya",
      fromName: "Priya",
      toId: you.accountId,
      toName: you.name,
      fee: 40 * PENCE,
      now: at(0.15),
      ids,
    });
    const w = wallets.get("demo:priya")!;
    wallets.set(w.id, { ...w, pence: w.pence - 40 * PENCE });
    entries.push(...p.entries);
    potatoes.push(p.potato);
  }

  const settings: Settings = {
    ...DEFAULT_SETTINGS,
    autoProjects: [projectKey],
    zombieProjects: [projectKey],
    flash: true,
    demoHistory: history,
    demoProject: projectKey,
    demoLoadedAt: now,
  };

  return {
    change: {
      markets: markets.map((value) => ({ value, expected: 0 })),
      wallets: [...wallets.values()].map((value) => ({ value, expected: 0 })),
      positions: [...positions.values()].map((value) => ({ value, expected: 0 })),
      bounties: bounties.map((value) => ({ value, expected: 0 })),
      potatoes: potatoes.map((value) => ({ value, expected: 0 })),
      accas: accas.map((value) => ({ value, expected: 0 })),
      entries,
      trades,
      filings,
      settings,
    },
    settings,
    marketIds,
  };
}
