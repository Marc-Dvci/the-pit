/**
 * The Late Edition: the floor as a front page, for the person who has to run the stand-up. It names the
 * work the room doubts and Jira has no flag on, says who put chips behind the doubt, and leaves the rest
 * of the page to the usual departments. Every figure comes from a book or from Jira. The adjectives are
 * the paper's own.
 */
import { pick } from "./copy";
import { PENCE } from "./ledger";
import type { Market, Trade } from "./model";
import { oddsLabel, percent } from "./odds";

export const MASTHEAD = "The Late Edition";
export const STRAP = "All the tickets that will not be done on time, delivered before stand-up.";
export const PRICE = "Price: your optimism";
export const IMPRINT =
  "Printed by The Pit. Every figure on this page came from a book or from Jira. The adjectives are ours.";

/** Under evens, or this many points under Clive, and the paper wants a word. */
export const DOUBT = { price: 0.5, points: -15 };

/** The biggest lay on a book, an insider's first: the person to ask. */
export type Doubter = {
  name: string;
  chips: number;
  at: string;
  insider: boolean;
  /** The doubter is reading the paper. */
  you: boolean;
  from: number;
  to: number;
};

/** One open two-way book, with what Jira says about its work item. */
export type Story = {
  marketId: string;
  kind: Market["kind"];
  /** BRL-1, or Brolly 2.8 for a release. */
  name: string;
  issueKey?: string;
  summary?: string;
  /** The Jira status, when the work item could be read. */
  status?: string;
  /** Set when Jira carries a flag on it now. */
  flaggedAt: string | null;
  /** Days between the room falling below evens and Jira's flag. */
  warningDays: number | null;
  first: number;
  price: number;
  clive: number;
  closesAt: string;
  spark: number[];
  doubter: Doubter | null;
  /** Whose name Jira has on it. */
  assignee?: string | null;
  /** Nobody has bet on it yet: the room's price is still Clive's opening line. */
  untraded?: boolean;
};

export type Result = { name: string; summary?: string; won: boolean; clive: number };
export type Vacancy = { issueKey: string; summary: string; chips: number };

export type Lead = {
  headline: string;
  standfirst: string;
  body: string[];
  name: string;
  issueKey?: string;
  percent: number;
  clive: number;
  odds: string;
  spark: number[];
  house: number;
};

export type Chase = {
  marketId: string;
  issueKey: string;
  summary: string;
  percent: number;
  clive: number;
  closesAt: string;
  ask: string;
};

export type Paper = {
  date: string;
  edition: number;
  lead: Lead | null;
  chase: Chase[];
  stopPress: string[];
  outlook: { name: string; percent: number; text: string } | null;
  deaths: string[];
  vacancies: Vacancy[];
  corrections: string[];
  clive: string;
  ads: string[];
  /** The same news in plain text, for a chat window or a stand-up. */
  standup: string;
};

const odds = (p: number) => oddsLabel(Math.min(0.99, Math.max(0.01, p))).replace("Evens", "evens");
const day = (iso: string, timeZone: string) =>
  new Intl.DateTimeFormat("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone,
  }).format(new Date(iso));
const weekday = (iso: string, timeZone: string) =>
  new Intl.DateTimeFormat("en-GB", { weekday: "long", timeZone }).format(new Date(iso));
const points = (s: Story) => percent(s.price) - percent(s.clive);
const stop = (s: string) => (/[.!?]$/.test(s) ? s : `${s}.`);

/** The largest lay on a two-way book, taking an insider's over anyone else's. */
export function doubter(trades: Trade[], you: string): Doubter | null {
  const lays = trades.filter((t) => t.side === "lay" && t.outcome === 1);
  const best = [...lays].sort(
    (a, b) => Number(b.insider) - Number(a.insider) || b.pence - a.pence,
  )[0];
  if (!best) return null;
  return {
    name: best.traderName,
    chips: Math.round(best.pence / PENCE),
    at: best.at,
    insider: best.insider,
    you: best.traderId === you,
    from: percent(best.before[0] ?? 0),
    to: percent(best.after[0] ?? 0),
  };
}

/** The room doubts it enough to print. */
export const doubted = (s: Pick<Story, "price" | "clive">) =>
  s.price < DOUBT.price || percent(s.price) - percent(s.clive) <= DOUBT.points;

export function headline(s: Story): string {
  if (s.untraded)
    return s.price < 0.5
      ? "Ticket late, says man who has never met it"
      : "No bets yet. Ticket calm";
  const move = percent(s.price) - percent(s.first);
  if (move <= -25)
    return s.status ? `‘${s.status}’, claims ticket` : `${s.name} drifts. Nobody meets its eye`;
  if (move <= -8) return `${s.name} eases. Sources look at shoes`;
  if (move < 8) return "Nothing happens, twice";
  if (move < 25) return `${s.name} firms up. Witnesses describe progress`;
  return "Shock as ticket nearly finished";
}

function askLine(d: Doubter | null, assignee?: string | null): string {
  if (!d)
    return assignee
      ? `Nobody has bet against it yet. Ask ${assignee}, whose name is on it.`
      : "Nobody has bet against it, and nobody is assigned to it. Those may be related.";
  if (d.you) return `Ask yourself. You laid ${d.chips}.`;
  return `Ask ${d.name}, who laid ${d.chips}${d.insider ? " and has worked on it" : ""}.`;
}

function leadStory(s: Story, timeZone: string): Lead {
  if (s.untraded)
    return {
      headline: headline(s),
      standfirst: `Clive opens it at ${percent(s.clive)}%. Nobody has argued with him yet, and it shows.`,
      body: [
        stop(s.summary ? `“${s.summary}”` : s.name),
        "That is the price from your past work alone. Anyone who knows better can say so, in chips.",
        ...(s.status
          ? [
              `“It is ${s.status.toLowerCase()},” said a source close to the ticket. The source was the ticket.`,
            ]
          : []),
      ],
      name: s.name,
      issueKey: s.issueKey,
      percent: percent(s.price),
      clive: percent(s.clive),
      odds: odds(s.price),
      spark: s.spark,
      house: s.clive,
    };
  const body = [
    `${stop(s.summary ? `“${s.summary}”` : s.name)} It opened at ${odds(s.first)} and was last seen at ${odds(s.price)}${
      s.price < s.first ? ", heading for the car park" : s.price > s.first ? ", looking smug" : ""
    }.`,
  ];
  const d = s.doubter;
  if (d && d.from - d.to >= 5)
    body.push(
      `${d.you ? "You" : d.name}${d.insider && !d.you ? ", who has worked on it," : ""} laid ${d.chips} chips on ${weekday(d.at, timeZone)}. The price went from ${d.from}% to ${d.to}% and has not been the same since.`,
    );
  if (s.flaggedAt && s.warningDays !== null && s.warningDays > 0)
    body.push(
      `Jira raised a flag ${s.warningDays.toLocaleString("en-GB")} days after the room stopped believing.`,
    );
  else if (!s.flaggedAt && doubted(s))
    body.push("Jira has not been told. There is a button for that.");
  if (s.status)
    body.push(
      `“It is ${s.status.toLowerCase()},” said a source close to the ticket. The source was the ticket.`,
    );
  return {
    headline: headline(s),
    standfirst: `The room says ${percent(s.price)}%. Clive says ${percent(s.clive)}%. Only one of them has met the team.`,
    body,
    name: s.name,
    issueKey: s.issueKey,
    percent: percent(s.price),
    clive: percent(s.clive),
    odds: odds(s.price),
    spark: s.spark,
    house: s.clive,
  };
}

/** The release, as weather. */
export function forecast(p: number): string {
  if (p < 0.25) return "Persistent scope, heavy at times. Do not book the party.";
  if (p < 0.5) return "Outbreaks of scope, some of it heavy. Take a coat to the demo.";
  if (p < 0.75) return "Bright spells, with a risk of late testing. Keep a coat in the car.";
  return "Clear skies. Nobody say anything.";
}

const ADS = [
  "FOR SALE. Sprint goal, never met.",
  "LOST. One estimate, medium. Last seen in planning. Sentimental value only.",
  "LONELY HEARTS. Ticket, long backlog, seeks assignee. No time-wasters.",
  "FOUND. A semicolon, production. Owner please describe it.",
  "TO LET. Space in next sprint. Viewings never.",
  "WANTED. Acceptance criteria. Any condition.",
  "FREE TO GOOD HOME. Legacy service. Answers to ‘Temporary’.",
  "TUITION. Learn to say ‘done’. Beginners welcome.",
  "THANK YOU to the person who closed it without a comment. We think about you often.",
  "MISSING. Definition of done. Last seen shortly before the deadline.",
  "FOR HIRE. Story points, one careful owner, never converted into days.",
  "RETIRED estimator seeks smaller numbers, and a quiet life.",
] as const;

/** Three small ads a day, in turn, so a regular reader sees them all. */
export function smallAds(date: string): string[] {
  const n = Math.floor(Date.parse(`${date}T00:00:00Z`) / 86_400_000);
  return [0, 1, 2].map((i) => ADS[(((n * 3 + i) % ADS.length) + ADS.length) % ADS.length]!);
}

function correction(r: Result): string | null {
  const said = percent(r.clive);
  if (r.won && said < 50)
    return `Clive had ${r.name} at ${said}%. It was done on time. He would like it known that he is fine.`;
  if (!r.won && said > 50)
    return `Clive had ${r.name} at ${said}%. It was late. He stands by the arithmetic.`;
  return null;
}

export function frontPage(input: {
  now: string;
  timeZone: string;
  /** Today in the site's time zone, YYYY-MM-DD. */
  date: string;
  /** When the first book opened, for the edition number. */
  since: string | null;
  stories: Story[];
  results: Result[];
  vacancies: Vacancy[];
  clive: string;
}): Paper {
  const { now, timeZone, date, since, stories, results, vacancies, clive } = input;
  const work = stories.filter((s) => s.issueKey && s.kind !== "ever");
  const byGap = [...(work.length ? work : stories)].sort(
    (a, b) =>
      Math.abs(points(b)) - Math.abs(points(a)) ||
      a.price - b.price ||
      a.name.localeCompare(b.name),
  );
  const top = byGap[0];
  const chase = work
    .filter((s) => s.kind === "due" && !s.flaggedAt && doubted(s))
    .sort((a, b) => a.price - b.price || a.closesAt.localeCompare(b.closesAt))
    .slice(0, 5)
    .map((s) => ({
      marketId: s.marketId,
      issueKey: s.issueKey!,
      summary: s.summary ?? s.name,
      percent: percent(s.price),
      clive: percent(s.clive),
      closesAt: s.closesAt,
      ask: askLine(s.doubter, s.assignee),
    }));
  const stopPress = work
    .filter(
      (s) =>
        s !== top &&
        s.flaggedAt &&
        Date.parse(now) - Date.parse(s.flaggedAt) < 86_400_000 &&
        doubted(s),
    )
    .map((s) =>
      s.warningDays !== null && s.warningDays > 0
        ? `${s.name} has been flagged. It only took ${s.warningDays.toLocaleString("en-GB")} days.`
        : `${s.name} has been flagged. The paper takes full credit.`,
    );
  const release = stories.find((s) => s.kind === "release");
  const lead = top ? leadStory(top, timeZone) : null;
  const flagged = top?.flaggedAt ? ", flagged" : "";
  const standup = [
    `${MASTHEAD.toUpperCase()}, ${day(now, timeZone)}`,
    !lead
      ? "No books open."
      : top?.untraded
        ? `${lead.name}: Clive says ${lead.clive}%${flagged}, and nobody has argued yet.`
        : `${lead.name}: the room says ${lead.percent}%, Clive says ${lead.clive}%${flagged}.`,
    ...chase.map((c) => `Not flagged: ${c.issueKey} at ${c.percent}%. ${c.ask}`),
    ...(release ? [`${release.name}: ${percent(release.price)}% to ship on time.`] : []),
  ].join("\n");
  return {
    date: day(now, timeZone),
    edition: since
      ? Math.max(1, Math.floor((Date.parse(now) - Date.parse(since)) / 86_400_000) + 1)
      : 1,
    lead,
    chase,
    stopPress,
    outlook: release
      ? {
          name: release.name,
          percent: percent(release.price),
          text: forecast(release.price),
        }
      : null,
    deaths: stories
      .filter((s) => s.kind === "ever" && s.price < 0.25)
      .slice(0, 2)
      .map(
        (s) =>
          `${s.name}, “${s.summary ?? "untitled"}”. Slipped away in the backlog, surrounded by other tickets. The room gives it ${percent(s.price)}% to pull through. No flowers.`,
      ),
    vacancies: vacancies.slice(0, 3),
    corrections: results
      .map(correction)
      .filter((x): x is string => x !== null)
      .slice(0, 2),
    clive,
    ads: smallAds(date),
    standup,
  };
}

const FLAG_CODA = [
  "It was never going to bring this up itself.",
  "No blame attaches. Some chips do.",
  "The ticket was offered a chance to comment and said nothing.",
] as const;

/** The comment that goes on the work item when somebody raises the flag from the paper. */
export function flagText(s: Story, by: string): string {
  const d = s.doubter;
  const who = d
    ? ` ${d.name}${d.insider ? ", who has worked on it," : ""} laid ${d.chips} chips against it.`
    : "";
  const status = s.status ? ` Jira says ${s.status}.` : "";
  if (s.untraded)
    return `FLAG RAISED by ${by}, from The Pit. Clive gives this ${percent(s.clive)}%, from past work alone, and nobody in the room has argued.${status} ${pick(FLAG_CODA, s.marketId)}`;
  return `FLAG RAISED by ${by}, from The Pit. The room has this at ${percent(s.price)}%, against Clive's ${percent(s.clive)}%.${who}${status} ${pick(FLAG_CODA, s.marketId)}`;
}
