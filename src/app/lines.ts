/**
 * Where Clive gets his base rates: finished work and past due dates in Jira, past windows, past sprints. For the demo
 * company's project the base rates come from the demo history saved with the demo.
 */
import {
  countLine,
  dueLine,
  everLine,
  flashLine,
  type Promises,
  releaseLine,
  sprintLine,
} from "../core/house";
import type { HouseLine, Outcome } from "../core/model";
import { daysBetween, endOfDay } from "../core/time";
import { windowJql } from "../core/oracle";
import type { IssueFacts, JiraPort, Settings } from "./ports";

const cycle = (i: IssueFacts) =>
  i.resolutionDate ? Math.max(0, daysBetween(i.created, i.resolutionDate)) : null;

export const plural = (type: string) => {
  const t = type.toLowerCase();
  if (t.endsWith("s")) return t;
  return /[^aeiou]y$/.test(t) ? `${t.slice(0, -1)}ies` : `${t}s`;
};

export async function cycleSamples(
  jira: JiraPort,
  settings: Settings,
  issue: Pick<IssueFacts, "projectKey" | "issueType">,
): Promise<{ days: number[]; label: string }> {
  const demo = settings.demoHistory?.[`${issue.projectKey}:${issue.issueType}`];
  if (demo) return { days: demo, label: plural(issue.issueType) };
  const typed = await jira.finished(issue.projectKey, issue.issueType, 180);
  if (typed.length >= 8)
    return {
      days: typed.map(cycle).filter((x): x is number => x !== null),
      label: plural(issue.issueType),
    };
  const all = await jira.finished(issue.projectKey, null, 180);
  return {
    days: all.map(cycle).filter((x): x is number => x !== null),
    label: `work items in ${issue.projectKey}`,
  };
}

/** How the project's past due dates went: on the same type of work once there are eight, or on all of it. */
export async function promisesKept(
  jira: JiraPort,
  settings: Settings,
  issue: Pick<IssueFacts, "projectKey" | "issueType">,
): Promise<Promises> {
  const demo = settings.demoHistory?.[`kept:${issue.projectKey}:${issue.issueType}`];
  if (demo) return { met: demo[0] ?? 0, of: demo[1] ?? 0 };
  const zone = settings.timeZone ?? "UTC";
  const past = (await jira.promised(issue.projectKey, 365)).filter((i) => i.dueDate);
  const typed = past.filter((i) => i.issueType === issue.issueType);
  const read = typed.length >= 8 ? typed : past;
  const met = read.filter(
    (i) =>
      i.resolutionDate && Date.parse(i.resolutionDate) <= Date.parse(endOfDay(i.dueDate!, zone)),
  ).length;
  return { met, of: read.length };
}

type Read = {
  cycles: Awaited<ReturnType<typeof cycleSamples>>;
  promises: Promises;
};

/** Both records for one type of work, read from Jira once however many items of it are priced. */
export function lineReader(jira: JiraPort, settings: Settings) {
  const seen = new Map<string, Promise<Read>>();
  return (issue: IssueFacts) => {
    const key = `${issue.projectKey}:${issue.issueType}`;
    if (!seen.has(key))
      seen.set(
        key,
        Promise.all([
          cycleSamples(jira, settings, issue),
          promisesKept(jira, settings, issue),
        ]).then(([cycles, promises]) => ({ cycles, promises })),
      );
    return seen.get(key)!;
  };
}

export type LineReader = ReturnType<typeof lineReader>;

export async function lineForIssue(
  jira: JiraPort,
  settings: Settings,
  issue: IssueFacts,
  deadline: string,
  now: string,
  read: LineReader = lineReader(jira, settings),
): Promise<HouseLine> {
  const {
    cycles: { days, label },
    promises,
  } = await read(issue);
  return dueLine({
    cycleDays: days,
    promises,
    elapsedDays: Math.max(0, daysBetween(issue.created, now)),
    remainingDays: daysBetween(now, deadline),
    done: issue.statusCategory === "done",
    label,
    at: now,
  });
}

export async function lineForRelease(
  jira: JiraPort,
  settings: Settings,
  items: IssueFacts[],
  deadline: string,
  now: string,
): Promise<HouseLine> {
  const itemP: number[] = [];
  const read = lineReader(jira, settings);
  for (const issue of items)
    itemP.push((await lineForIssue(jira, settings, issue, deadline, now, read)).p[0]!);
  return releaseLine({ itemP, at: now });
}

export async function lineForCount(
  jira: JiraPort,
  settings: Settings,
  jql: string,
  from: string,
  to: string,
  outcomes: Outcome[],
  now: string,
): Promise<HouseLine> {
  const demo = settings.demoHistory?.[`count:${jql}`];
  if (demo) return countLine({ pastCounts: demo, outcomes, at: now });
  const span = Date.parse(to) - Date.parse(from);
  const pastCounts: number[] = [];
  for (let k = 1; k <= 8; k++) {
    const a = new Date(Date.parse(from) - k * span).toISOString();
    const b = new Date(Date.parse(to) - k * span).toISOString();
    pastCounts.push(await jira.count(windowJql(jql, a, b)));
  }
  return countLine({ pastCounts, outcomes, at: now });
}

export async function lineForSprint(
  jira: JiraPort,
  settings: Settings,
  projectKey: string,
  sprintId: number,
  outcomes: Outcome[],
  now: string,
): Promise<HouseLine> {
  const current = await jira.inSprint(sprintId);
  const doneShare = current.length
    ? current.filter((i) => i.statusCategory === "done").length / current.length
    : 0;
  const demo = settings.demoHistory?.[`sprint:${projectKey}`];
  if (demo) return sprintLine({ pastShares: demo, outcomes, doneShare, at: now });
  const closed = (await jira.sprints(projectKey)).filter((s) => s.state === "closed").slice(0, 6);
  const pastShares: number[] = [];
  for (const s of closed) {
    const items = await jira.inSprint(s.id);
    if (items.length)
      pastShares.push(items.filter((i) => i.statusCategory === "done").length / items.length);
  }
  return sprintLine({ pastShares, outcomes, doneShare, at: now });
}

export async function lineForFlash(
  jira: JiraPort,
  settings: Settings,
  issue: IssueFacts,
  windowMinutes: number,
  now: string,
): Promise<HouseLine> {
  const demo = settings.demoHistory?.[`flash:${issue.projectKey}`];
  const pastMinutes =
    demo ??
    (await jira.finished(issue.projectKey, issue.issueType, 180))
      .map((i) =>
        i.resolutionDate ? (Date.parse(i.resolutionDate) - Date.parse(i.created)) / 60000 : null,
      )
      .filter((x): x is number => x !== null);
  return flashLine({ pastMinutes, windowMinutes, at: now });
}

export async function lineForEver(
  jira: JiraPort,
  settings: Settings,
  issue: IssueFacts,
  now: string,
): Promise<HouseLine> {
  const demo = settings.demoHistory?.[`ever:${issue.projectKey}`];
  if (demo) return everLine({ revived: demo[0] ?? 0, stale: demo[1] ?? 0, at: now });
  const finished = await jira.finished(issue.projectKey, null, 365);
  const revived = finished.filter((i) => (cycle(i) ?? 0) >= 60).length;
  const stillStale = (await jira.stale(issue.projectKey, 60, 100)).length;
  return everLine({ revived, stale: revived + stillStale, at: now });
}
