#!/usr/bin/env node
/**
 * Clive on real tickets. Opens a due-date book on every eligible work item in the Public Jira Dataset
 * (Montgomery, Lüders and Maalej, MSR 2022, CC BY 4.0: 16 public Jiras, changes included) at the moment
 * its first due date was set, prices it with the app's own `dueLine`, and settles it from what happened.
 *
 *   node scripts/backtest.mjs items.jsonl.gz docs/backtest.json tests/heldout.csv
 *
 * Input: one JSON line per work item: r site, p project, t type, c created, d resolved, u due date, and
 * for items with a due date h, the history of status, due date and flag as [at, field, from, fromText, to, toText].
 *
 * Rules, the same as the app's:
 * - A book opens when the first due date is set, at least one day and at most 180 days ahead, on work not yet done.
 * - The deadline is the end of that day (UTC). Done by then is Yes. Not done is No.
 * - A due date that moves before its deadline voids the book.
 * - Clive reads finished work of the same type in the project from the 180 days before, or of every type when
 *   there are fewer than 8. With fewer than 8 of any type the item is left out.
 * - He reads the past due dates of the year before the same way, as they stood on the day: kept or not.
 * - A warning is Jira's flag, or a move to a status that says blocked.
 *
 * Projects are split in two by a hash of their name. The weight in `dueLine` was chosen on one half; every
 * figure about Clive here comes from the other half.
 */
import { createReadStream, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { createGunzip } from "node:zlib";
import { createServer } from "vite";

const [, , input, output, recorded] = process.argv;
const DAY = 86_400_000;
const BLOCKED = /^(?!.*\bunblock).*\bblock(ed)?\b/i;

const vite = await createServer({ server: { middlewareMode: true }, logLevel: "error" });
const { dueLine } = await vite.ssrLoadModule("/src/core/house.ts");

const time = (s) => (s ? Date.parse(s) : Number.NaN);
const dayOf = (s) => /^(\d{4}-\d{2}-\d{2})/.exec(s ?? "")?.[1] ?? null;

const heldOut = (project) => {
  let h = 2166136261;
  for (const c of project) {
    h ^= c.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h) % 2 === 1;
};

const finished = new Map();
const latest = new Map();
const dated = [];
let items = 0;
const projects = new Set();

const lines = createInterface({ input: createReadStream(input).pipe(createGunzip()) });
for await (const line of lines) {
  const x = JSON.parse(line);
  items += 1;
  const created = time(x.c);
  if (!(created > 0)) continue;
  const project = `${x.r}:${x.p}`;
  projects.add(project);
  latest.set(x.r, Math.max(latest.get(x.r) ?? 0, created));
  const resolved = time(x.d);
  if (resolved > created) {
    if (!finished.has(project)) finished.set(project, []);
    finished.get(project).push([resolved, (resolved - created) / DAY, x.t]);
  }
  if (x.h || x.u) dated.push({ ...x, project, created, resolved });
}
for (const list of finished.values()) list.sort((a, b) => a[0] - b[0]);

const firstAt = (list, t) => {
  let lo = 0;
  let hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid][0] < t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
};

const end = (day) => Date.parse(`${day}T23:59:59Z`);
/** The due date an item carried at an instant, from its history. */
const dueAt = (i, t) => {
  let due = i.firstDue;
  for (const e of i.dues) if (e.at <= t) due = e.to;
  return due;
};
/** Past due dates in the project as they stood at `t`: the last 200 of the year before, kept or not. */
function promisesAt(list, self, t) {
  const past = [];
  for (const i of list) {
    if (i === self || i.x.created > t) continue;
    const due = dueAt(i, t);
    if (!due) continue;
    const e = end(due);
    if (e < t && e >= t - 365 * DAY) past.push({ e, kept: i.x.resolved <= e, type: i.x.t });
  }
  past.sort((a, b) => b.e - a.e);
  const recent = past.slice(0, 200);
  const typed = recent.filter((p) => p.type === self.x.t);
  const read = typed.length >= 8 ? typed : recent;
  return { met: read.filter((p) => p.kept).length, of: read.length };
}

const timelines = new Map();
const books = [];
const skipped = { noDate: 0, window: 0, tooRecent: 0, doneAlready: 0 };
for (const x of dated) {
  const h = (x.h ?? []).map((e) => ({
    at: time(e[0]),
    field: e[1],
    from: e[2] ?? e[3],
    to: e[4] ?? e[5],
    text: e[5],
  }));
  h.sort((a, b) => a.at - b.at);
  const dues = h.filter((e) => e.field === "duedate");
  const own = {
    x,
    firstDue: dues.length ? dayOf(dues[0].from) : dayOf(x.u),
    dues: dues.map((e) => ({ at: e.at, to: dayOf(e.to) })),
  };
  if (!timelines.has(x.project)) timelines.set(x.project, []);
  timelines.get(x.project).push(own);
  let openedAt = x.created;
  let due = dayOf(x.u);
  if (dues.length) {
    const before = dayOf(dues[0].from);
    if (before) due = before;
    else {
      due = dayOf(dues[0].to);
      openedAt = dues[0].at;
    }
  }
  if (!due) {
    skipped.noDate += 1;
    continue;
  }
  const deadline = Date.parse(`${due}T23:59:59Z`);
  const ahead = (deadline - openedAt) / DAY;
  if (!(ahead >= 1 && ahead <= 180)) {
    skipped.window += 1;
    continue;
  }
  if (deadline > latest.get(x.r)) {
    skipped.tooRecent += 1;
    continue;
  }
  if (x.resolved <= openedAt) {
    skipped.doneAlready += 1;
    continue;
  }
  const moved = dues.find((e) => e.at > openedAt && e.at < deadline && dayOf(e.to) !== due);
  const warned = h.find(
    (e) =>
      e.at >= openedAt &&
      e.at <= deadline &&
      ((e.field === "Flagged" && e.text) || (e.field === "status" && BLOCKED.test(e.text ?? ""))),
  );
  books.push({
    own,
    x,
    openedAt,
    deadline,
    fate: moved ? "void" : x.resolved <= deadline ? "yes" : "no",
    movedAt: moved?.at ?? null,
    warnedAt: warned?.at ?? null,
  });
}

// What Jira said. Every first due date that was not met: missed, or moved before it could be.
const broken = books.filter(
  (b) => b.fate === "no" || (b.fate === "void" && !(b.x.resolved <= b.deadline)),
);
const told = (b, at) =>
  (b.warnedAt !== null && b.warnedAt <= at) || (b.movedAt !== null && b.movedAt <= at);
const HORIZONS = [14, 10, 7, 5, 3, 2, 1, 0];
const silence = HORIZONS.map((days) => {
  const open = broken.filter((b) => (b.deadline - b.openedAt) / DAY >= days);
  const silent = open.filter((b) => !told(b, b.deadline - days * DAY)).length;
  return { daysBefore: days, tickets: open.length, silent, share: silent / open.length };
});
const missed = books.filter((b) => b.fate === "no");

// Clive, on the held-out half of the projects, on every book that settled Yes or No.
const priced = [];
let noHistory = 0;
for (const b of books) {
  if (b.fate === "void" || !heldOut(b.x.project)) continue;
  const list = finished.get(b.x.project) ?? [];
  const window = list.slice(firstAt(list, b.openedAt - 180 * DAY), firstAt(list, b.openedAt));
  let sample = window.filter((f) => f[2] === b.x.t);
  if (sample.length < 8) sample = window;
  if (sample.length < 8) {
    noHistory += 1;
    continue;
  }
  const facts = {
    cycleDays: sample.map((f) => f[1]),
    elapsedDays: (b.openedAt - b.x.created) / DAY,
    remainingDays: (b.deadline - b.openedAt) / DAY,
    done: false,
    label: "items",
    at: "",
  };
  const promises = promisesAt(timelines.get(b.x.project), b.own, b.openedAt);
  priced.push({
    p: dueLine({ ...facts, promises }).p[0],
    cyclesOnly: dueLine(facts).p[0],
    promises,
    won: b.fate === "yes" ? 1 : 0,
    site: b.x.r,
    project: b.x.project,
  });
}
const mean = (xs) => xs.reduce((s, v) => s + v, 0) / xs.length;
const brier = (f) => mean(priced.map((b) => (f(b) - b.won) ** 2));
const base = mean(priced.map((b) => b.won));
const bands = Array.from({ length: 10 }, (_, i) => {
  const inBand = priced.filter((b) => Math.min(9, Math.floor(b.p * 10)) === i);
  return inBand.length
    ? {
        from: i * 10,
        to: i * 10 + 10,
        tickets: inBand.length,
        clive: mean(inBand.map((b) => b.p)),
        happened: mean(inBand.map((b) => b.won)),
      }
    : { from: i * 10, to: i * 10 + 10, tickets: 0, clive: null, happened: null };
});
/** The chance that a ticket that landed was priced above one that did not. 0.5 is a coin. */
function ranking(f) {
  const ranked = priced.map((b) => [f(b), b.won]).sort((a, b) => a[0] - b[0]);
  let sum = 0;
  for (let i = 0; i < ranked.length;) {
    let j = i;
    while (j < ranked.length && ranked[j][0] === ranked[i][0]) j++;
    for (let k = i; k < j; k++) if (ranked[k][1]) sum += (i + 1 + j) / 2;
    i = j;
  }
  const wins = ranked.filter((r) => r[1]).length;
  return (sum - (wins * (wins + 1)) / 2) / (wins * (ranked.length - wins));
}

const report = {
  source:
    "The Public Jira Dataset, Montgomery, Lüders and Maalej, MSR 2022, CC BY 4.0, doi:10.5281/zenodo.15719919",
  workItems: items,
  sites: latest.size,
  projects: projects.size,
  books: books.length,
  met: books.filter((b) => b.fate === "yes").length,
  missed: missed.length,
  moved: books.filter((b) => b.fate === "void").length,
  skipped,
  jiraSaid: {
    notMet: broken.length,
    missedWithNoFlag: missed.filter((b) => b.warnedAt === null).length / missed.length,
    silence,
  },
  clive: {
    priced: priced.length,
    noHistory,
    metShare: base,
    projects: new Set(priced.map((b) => b.project)).size,
    brier: {
      clive: brier((b) => b.p),
      cycleTimesOnly: brier((b) => b.cyclesOnly),
      dueDateTakenAtItsWord: brier(() => 1),
      coin: brier(() => 0.5),
      averageWithHindsight: brier(() => base),
    },
    ranking: { clive: ranking((b) => b.p), cycleTimesOnly: ranking((b) => b.cyclesOnly) },
    bands,
    bySite: [...new Set(priced.map((b) => b.site))]
      .map((site) => {
        const own = priced.filter((b) => b.site === site);
        return {
          site,
          tickets: own.length,
          met: mean(own.map((b) => b.won)),
          brier: mean(own.map((b) => (b.p - b.won) ** 2)),
        };
      })
      .sort((a, b) => b.tickets - a.tickets),
  },
};
writeFileSync(
  output,
  `${JSON.stringify(report, (_k, v) => (typeof v === "number" && !Number.isInteger(v) ? Number(v.toFixed(4)) : v), 2)}\n`,
);
console.log(JSON.stringify(report, null, 1).slice(0, 6000));
if (recorded)
  writeFileSync(
    recorded,
    `cycle,kept,of,landed\n${priced.map((b) => `${b.cyclesOnly.toFixed(4)},${b.promises.met},${b.promises.of},${b.won}`).join("\n")}\n`,
  );
await vite.close();
