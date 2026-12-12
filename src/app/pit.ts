/**
 * The Pit's application service. Every screen, trigger, scheduled sweep, Rovo action and MCP tool
 * calls into this class; it reads Jira and the store through ports and does the arithmetic in core.
 */
import {
  type Acca,
  ACCA,
  accaOdds,
  placeAcca as accaPlace,
  quoteAcca as accaQuote,
  legs as accaLegs,
  resolveAcca,
} from "../core/acca";
import {
  BREAK_TAKEN,
  cliveSays,
  coolingOffLine,
  filingText,
  LOST,
  pick,
  ROOM_ANSWERS,
  SETTLED_NO,
  SETTLED_YES,
  WON,
} from "../core/copy";
import {
  type Draft,
  type DraftTicket,
  assignments,
  ban as draftBan,
  createDraft,
  joinDraft as draftJoin,
  pick as draftPick,
  preferred,
  startDraft as draftStart,
} from "../core/draft";
import { noLine } from "../core/house";
import { type Entry, PENCE, escrow, reconcile, wallet as walletAccount } from "../core/ledger";
import { openBook, prices } from "../core/lmsr";
import type {
  HouseLine,
  Market,
  MarketKind,
  Outcome,
  Position,
  Side,
  Trade,
  Wallet,
} from "../core/model";
import { BINARY } from "../core/model";
import { percent } from "../core/odds";
import { doubted, doubter, flagText, frontPage, type Paper, type Story } from "../core/paper";
import {
  COUNT_RANGES,
  SPRINT_RANGES,
  type Verdict,
  settleByDeadline,
  settleCount,
  settleJql,
  settleRelease,
  settleSprint,
  windowJql,
} from "../core/oracle";
import {
  type Potato,
  acceptPotato as potatoAccept,
  bouncePotato as potatoBounce,
  bountyTotal,
  expirePotato,
  namingRightsHolder,
  passPotato as potatoPass,
  payBounty,
  postBounty as bountyPost,
  sweeten,
  validReleaseName,
  withdrawBounty as bountyWithdraw,
} from "../core/rewards";
import { formGuide, type FormRow } from "../core/scoring";
import { addDays, dayIn, endOfDay, isoWeek } from "../core/time";
import {
  cashOut as sellBack,
  emptyPosition,
  exposure,
  outcomeFor,
  placeBet,
  quote as quoteBet,
  settlementEntries,
  voidEntries,
} from "../core/trade";
import { isStale, isZombie, zombieComment, ZOMBIE } from "../core/zombie";
import {
  type LineReader,
  lineForCount,
  lineForEver,
  lineForFlash,
  lineForIssue,
  lineForRelease,
  lineForSprint,
  lineReader,
} from "./lines";
import {
  type Commit,
  Conflict,
  type IssueFacts,
  type Ports,
  type Settings,
  type Versioned,
  type Viewer,
} from "./ports";
import { card, positionView, tape, varied, walletView, type MarketCard } from "./views";

export const FLOAT = { opening: 1000 * PENCE, weekly: 500 * PENCE, ceiling: 2500 * PENCE };
export const LIQUIDITY: Record<MarketKind, number> = {
  due: 100,
  release: 150,
  count: 100,
  sprint: 120,
  flash: 60,
  ever: 80,
  jql: 100,
};
const FLASH_MINUTES = 60;
const ROLE: Partial<Record<MarketKind, string>> = {
  release: "who has work on this release",
  sprint: "who is in this sprint",
};

function validZone(zone: string) {
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

const shortDay = (iso: string, timeZone: string) =>
  new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone,
  }).format(new Date(iso));

export class Pit {
  constructor(private ports: Ports) {}

  private get store() {
    return this.ports.store;
  }
  private get jira() {
    return this.ports.jira;
  }
  private now() {
    return this.ports.clock.now();
  }
  private ids = () => this.ports.ids();

  /** Retries a read-modify-commit when another session committed first. */
  private async retry<T>(fn: () => Promise<T>): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      try {
        return await fn();
      } catch (e) {
        if (!(e instanceof Conflict) || attempt >= 3) throw e;
      }
    }
  }

  /** The shop's one clock: the site's remembered zone, or the caller's before anyone has opened the floor. */
  private async zone() {
    return (await this.store.settings()).timeZone ?? (await this.jira.timeZone());
  }

  // ---------------------------------------------------------------- wallets

  walletId(viewer: Viewer) {
    return viewer.agent ? `agent:${viewer.accountId}` : viewer.accountId;
  }

  /** The viewer's wallet, opened with a float on first use and topped up once a week. */
  async wallet(viewer: Viewer): Promise<Wallet> {
    return this.retry(async () => {
      const id = this.walletId(viewer);
      const now = this.now();
      const week = isoWeek(now);
      const existing = await this.store.wallet(id);
      if (existing && existing.floatWeek === week) return existing;
      const person = await this.jira.person(viewer.accountId);
      const base: Wallet = existing ?? {
        id,
        name: viewer.agent ? `${person.displayName}'s agent` : person.displayName,
        kind: viewer.agent ? "agent" : "human",
        principal: viewer.agent ? viewer.accountId : undefined,
        pence: 0,
        floatWeek: week,
        createdAt: now,
        version: 0,
      };
      const amount = existing
        ? Math.max(0, Math.min(FLOAT.weekly, FLOAT.ceiling - existing.pence))
        : FLOAT.opening;
      const next = {
        ...base,
        floatWeek: week,
        pence: base.pence + amount,
        version: base.version + 1,
      };
      const entries: Entry[] = amount
        ? [
            {
              id: this.ids(),
              at: now,
              kind: "float",
              from: "treasury",
              to: walletAccount(id),
              pence: amount,
              memo: existing
                ? `Weekly float, ${week}`
                : "Opening float. Spend it wisely, or at least entertainingly.",
            },
          ]
        : [];
      await this.store.commit({ wallets: [{ value: next, expected: base.version }], entries });
      return next;
    });
  }

  /** Applies entries to every wallet they touch and returns the versioned writes; refuses overdrafts. */
  private async walletWrites(entries: Entry[]): Promise<Versioned<Wallet>[]> {
    const touched = new Map<string, { w: Wallet; expected: number }>();
    for (const e of entries)
      for (const a of [e.from, e.to])
        if (a.startsWith("wallet:") && !touched.has(a.slice(7))) {
          const w = await this.store.wallet(a.slice(7));
          if (!w) throw new Error("A wallet in this transaction does not exist");
          touched.set(w.id, { w: { ...w }, expected: w.version });
        }
    for (const e of entries) {
      if (e.from.startsWith("wallet:")) {
        const t = touched.get(e.from.slice(7))!;
        t.w.pence -= e.pence;
        if (t.w.pence < 0)
          throw new Error(
            "Insufficient chips. The Pit does not extend credit, on principle and on advice.",
          );
      }
      if (e.to.startsWith("wallet:")) touched.get(e.to.slice(7))!.w.pence += e.pence;
    }
    return [...touched.values()].map(({ w, expected }) => ({
      value: { ...w, version: expected + 1 },
      expected,
    }));
  }

  // ---------------------------------------------------------------- reading

  private async visible(markets: Market[]) {
    const projects = await this.jira.visibleProjects();
    return projects === "all"
      ? markets
      : markets.filter((m) => !m.subject.projectKey || projects.includes(m.subject.projectKey));
  }

  async form(): Promise<{ rows: FormRow[]; namingRights: string | null }> {
    const [wallets, markets, positions] = await Promise.all([
      this.store.wallets(),
      this.store.markets(),
      this.store.allPositions(),
    ]);
    const rows = formGuide({ wallets, markets, positions });
    return { rows, namingRights: namingRightsHolder(rows) };
  }

  async floor(viewer: Viewer) {
    const me = await this.wallet(viewer);
    let settings = await this.store.settings();
    // The first person through the door sets the clock. A team across three time zones shares one closing time.
    if (!settings.timeZone) {
      const siteZone = await this.jira.timeZone();
      if (validZone(siteZone)) settings = await this.saveSettings({ timeZone: siteZone });
    }
    const all = await this.visible(await this.store.markets());
    const byId = new Map(all.map((m) => [m.id, m]));
    const [trades, filings, form, bounties, potatoes, drafts, mine] = await Promise.all([
      this.store.trades(40),
      this.store.filings(12),
      this.form(),
      this.store.bounties(),
      this.store.potatoes(),
      this.store.drafts(),
      this.store.allPositions(),
    ]);
    const open = all.filter((m) => m.status === "open");
    const settled = all
      .filter((m) => m.status !== "open")
      .sort((a, b) => (b.settledAt ?? "").localeCompare(a.settledAt ?? ""))
      .slice(0, 12);
    const myOpen = mine.filter(
      (p) =>
        p.traderId === me.id &&
        byId.get(p.marketId)?.status === "open" &&
        p.shares.some((s) => s > 0),
    );
    const accas = (await this.store.accas()).sort((a, b) => b.placedAt.localeCompare(a.placedAt));
    const zone = settings.timeZone ?? "UTC";
    const cards = varied(
      open
        .map((m) => card(m))
        .sort(
          (a, b) =>
            Math.abs(b.inside.points) - Math.abs(a.inside.points) ||
            a.closesAt.localeCompare(b.closesAt),
        ),
    );
    const nap = cards.find((c) => c.outcomes.length === 2);
    const napIssue = nap?.issueKey ? await this.jira.issue(nap.issueKey) : null;
    const commentary =
      nap && napIssue && napIssue.statusCategory !== "done"
        ? card(byId.get(nap.id)!, napIssue.statusName).call
        : (nap?.call ?? "");
    return {
      me: {
        ...walletView(me),
        coolOffUntil:
          me.coolOffUntil && Date.parse(me.coolOffUntil) > Date.parse(this.now())
            ? me.coolOffUntil
            : null,
        seenThrough: me.seenThrough ?? me.createdAt,
        nextFloatAt: nextMonday(this.now()),
      },
      clive: cliveSays(dayIn(this.now(), zone)),
      myResults: this.results(me.id, mine, byId),
      myAccas: accas
        .filter((a) => a.traderId === me.id)
        .slice(0, 10)
        .map(accaView),
      accas: accas
        .filter((a) => a.status === "open")
        .slice(0, 6)
        .map(accaView),
      markets: cards,
      commentary,
      settled: settled.map((m) => card(m)),
      tape: tape(
        trades.filter((t) => byId.has(t.marketId)),
        byId,
      ),
      filings: filings.filter((f) => byId.has(f.marketId)),
      form: form.rows.slice(0, 15),
      namingRights: form.namingRights,
      bounties: bounties
        .filter((b) => b.status === "open")
        .map((b) => ({ ...b, total: bountyTotal(b) }))
        .sort((a, b) => b.total - a.total),
      potatoes: potatoes
        .filter((p) => p.status === "offered" || p.fromId === me.id || p.toId === me.id)
        .sort((a, b) => b.offeredAt.localeCompare(a.offeredAt))
        .slice(0, 12),
      drafts: drafts.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 3),
      myOpen: myOpen.map((p) => ({
        marketId: p.marketId,
        question: byId.get(p.marketId)!.question,
        ...positionView(byId.get(p.marketId)!, p)!,
      })),
      demoProject: settings.demoProject ?? null,
    };
  }

  /** The book on one work item, or on any market by id, with the viewer's position and the filings. */
  async market(viewer: Viewer, input: { marketId?: string; issueKey?: string }) {
    const me = await this.wallet(viewer);
    let issue: IssueFacts | null = null;
    let markets: Market[] = [];
    if (input.issueKey) {
      issue = await this.jira.issue(input.issueKey);
      if (!issue) throw new Error("You cannot see that work item, so neither can The Pit.");
      markets = (await this.store.markets()).filter((m) => m.subject.issueKey === issue!.key);
    } else if (input.marketId) {
      const m = await this.store.market(input.marketId);
      if (!m || (await this.visible([m])).length === 0) throw new Error("No such book.");
      markets = [m];
      if (m.subject.issueKey) issue = await this.jira.issue(m.subject.issueKey);
    }
    markets.sort(
      (a, b) =>
        (a.status === "open" ? -1 : 1) - (b.status === "open" ? -1 : 1) ||
        b.openedAt.localeCompare(a.openedAt),
    );
    const m = markets[0] ?? null;
    if (!m)
      return {
        me: walletView(me),
        market: null,
        issue: issue && {
          key: issue.key,
          summary: issue.summary,
          dueDate: issue.dueDate,
          done: issue.statusCategory === "done",
          assigneeName: issue.assigneeName,
          youAreAssignee: issue.assigneeId === viewer.accountId,
        },
        canOpen: Boolean(issue?.dueDate && issue.statusCategory !== "done"),
        bounty: issue ? await this.bountyFor(issue.key) : null,
      };
    const [position, filings, trades] = await Promise.all([
      this.store.position(m.id, me.id),
      this.store.filings(20, m.id),
      this.store.trades(20, m.id),
    ]);
    const byId = new Map([[m.id, m]]);
    const insider = this.isInsider(m, me);
    return {
      me: walletView(me),
      market: {
        ...card(m, issue && issue.statusCategory !== "done" ? issue.statusName : undefined),
        history: m.history,
        house: m.house,
        outcomesDef: m.outcomes,
        lockedOut: m.lockedOut.includes(viewer.accountId),
        insider,
        role: insider ? this.role(m, me, issue) : null,
        position: positionView(m, position),
        filings,
        tape: tape(trades, byId),
        earlyWarning: issue ? await this.earlyWarning(m, issue) : null,
        untold: issue ? await this.untold(m, issue) : false,
      },
      issue: issue && {
        key: issue.key,
        summary: issue.summary,
        dueDate: issue.dueDate,
        done: issue.statusCategory === "done",
        assigneeName: issue.assigneeName,
        youAreAssignee: issue.assigneeId === viewer.accountId,
      },
      canOpen: false,
      bounty: issue ? await this.bountyFor(issue.key) : null,
    };
  }

  private async bountyFor(issueKey: string) {
    const b = (await this.store.bounties()).find(
      (x) => x.issueKey === issueKey && x.status === "open",
    );
    return b ? { ...b, total: bountyTotal(b) } : null;
  }

  /** The room doubts this open work and Jira carries no flag on it: the Late Edition's column, for one book. */
  private async untold(m: Market, issue: IssueFacts) {
    if (m.status !== "open" || m.kind !== "due" || issue.statusCategory === "done") return false;
    const price = prices(m.book)[0]!;
    if (!doubted({ price, clive: m.house.p[0] ?? price })) return false;
    return !(await this.flaggedKeys([m])).has(issue.key);
  }

  /** When the room fell below evens, against when Jira flagged the work, in days. */
  private async earlyWarning(m: Market, issue: IssueFacts) {
    if (m.outcomes.length !== 2 || !["due", "ever"].includes(m.kind)) return null;
    const opening = m.history[0]?.p[0] ?? 0.5;
    const fell = m.history.find((h) => (h.p[0] ?? 1) < 0.5);
    if (opening < 0.5 || !fell) return null;
    const flagged = await this.jira.flaggedAt(issue.key);
    const days = flagged ? (Date.parse(flagged) - Date.parse(fell.t)) / 86_400_000 : null;
    return {
      fellAt: fell.t,
      flaggedAt: flagged,
      days: days === null ? null : Math.round(days * 10) / 10,
    };
  }

  // ---------------------------------------------------------------- the paper

  /** Whether the work item still carries a flag, by project, read once per page. */
  private async flaggedKeys(markets: Market[]) {
    const projects = [...new Set(markets.map((m) => m.subject.projectKey).filter(Boolean))];
    const keys = await Promise.all(
      projects.slice(0, 5).map((p) => this.jira.flagged(p!).catch(() => [] as string[])),
    );
    return new Set(keys.flat());
  }

  private async story(
    m: Market,
    you: string,
    flagged: Set<string>,
    issue: IssueFacts | null,
  ): Promise<Story> {
    const p = prices(m.book)[0]!;
    const key = m.subject.issueKey;
    const up = Boolean(key && flagged.has(key));
    const [warning, trades] = await Promise.all([
      up && issue ? this.earlyWarning(m, issue) : null,
      this.store.trades(40, m.id),
    ]);
    return {
      marketId: m.id,
      kind: m.kind,
      name: key ?? m.subject.versionName ?? m.question,
      issueKey: key,
      summary: issue?.summary ?? m.subject.summary,
      status: issue && issue.statusCategory !== "done" ? issue.statusName : undefined,
      flaggedAt: up ? (warning?.flaggedAt ?? this.now()) : null,
      warningDays: warning?.days ?? null,
      first: m.history[0]?.p[0] ?? p,
      price: p,
      clive: m.house.p[0] ?? p,
      closesAt: m.closesAt,
      spark: [...m.history.slice(-40).map((h) => h.p[0] ?? 0), p],
      doubter: doubter(trades, you),
      assignee: issue?.assigneeName ?? null,
      untraded: m.trades === 0,
    };
  }

  /** The Late Edition: the open books as a front page, with the work Jira has no flag on. */
  async paper(viewer: Viewer): Promise<Paper> {
    const me = await this.wallet(viewer);
    const settings = await this.store.settings();
    const zone = settings.timeZone ?? "UTC";
    const now = this.now();
    const all = await this.visible(await this.store.markets());
    const open = all.filter((m) => m.status === "open" && m.outcomes.length === 2);
    const price = (m: Market) => prices(m.book)[0]!;
    const gap = (m: Market) => Math.abs(price(m) - (m.house.p[0] ?? 0));
    const soonest = (a: Market, b: Market) => a.closesAt.localeCompare(b.closesAt);
    const [flagged, bounties] = await Promise.all([this.flaggedKeys(open), this.store.bounties()]);
    // A real project has more doubt than one page can print. The lowest prices nobody has flagged go first, and the
    // page keeps a few spare in case a ticket turns out to be done.
    const doubts = open
      .filter(
        (m) => m.kind === "due" && doubted({ price: price(m), clive: m.house.p[0] ?? price(m) }),
      )
      .sort((a, b) => price(a) - price(b) || soonest(a, b));
    const up = (m: Market) => flagged.has(m.subject.issueKey ?? "");
    const widest = [...open].sort(
      (a, b) => gap(b) - gap(a) || price(a) - price(b) || soonest(a, b),
    );
    const wanted = [
      ...new Set([
        ...widest.slice(0, 2),
        ...doubts.filter((m) => !up(m)).slice(0, 8),
        ...doubts.filter(up).slice(0, 4),
        ...open
          .filter((m) => m.kind === "release")
          .sort(soonest)
          .slice(0, 1),
        ...open.filter((m) => m.kind === "ever").slice(0, 3),
      ]),
    ];
    const stories = (
      await Promise.all(
        wanted.map(async (m) => {
          const issue = m.subject.issueKey ? await this.jira.issue(m.subject.issueKey) : null;
          if (m.subject.issueKey && (!issue || issue.statusCategory === "done")) return null;
          return this.story(m, me.id, flagged, issue);
        }),
      )
    ).filter((s): s is Story => s !== null);
    const settled = all
      .filter((m) => m.status === "settled" && m.outcomes.length === 2)
      .sort((a, b) => (b.settledAt ?? "").localeCompare(a.settledAt ?? ""))
      .slice(0, 8);
    return frontPage({
      now,
      timeZone: zone,
      date: dayIn(now, zone),
      since: all.map((m) => m.openedAt).sort()[0] ?? null,
      stories,
      results: settled.map((m) => ({
        name: m.subject.issueKey ?? m.subject.versionName ?? m.question,
        summary: m.subject.summary,
        won: m.winner === 0,
        clive: m.house.p[0] ?? 0.5,
      })),
      vacancies: bounties
        .filter((b) => b.status === "open")
        .map((b) => ({
          issueKey: b.issueKey,
          summary: b.issueSummary,
          chips: Math.round(bountyTotal(b) / PENCE),
        }))
        .sort((a, b) => b.chips - a.chips),
      clive: cliveSays(dayIn(now, zone)),
    });
  }

  /** Puts Jira's own flag on a work item, as the person asking, with the market's reasons in a comment. */
  async raiseFlag(viewer: Viewer, input: { issueKey: string }) {
    const me = await this.wallet(viewer);
    const issue = await this.jira.issue(input.issueKey);
    if (!issue) throw new Error("You cannot see that work item, so neither can The Pit.");
    if (issue.statusCategory === "done")
      throw new Error(`${issue.key} is done. Flagging it now would only confuse people.`);
    const m = (await this.store.markets()).find(
      (x) => x.status === "open" && x.kind === "due" && x.subject.issueKey === issue.key,
    );
    if (!m)
      throw new Error(`There is no open book on ${issue.key}, so The Pit has no case to make.`);
    const flagged = await this.flaggedKeys([m]);
    if (flagged.has(issue.key))
      throw new Error(`${issue.key} already has a flag on it. For once, Jira got there first.`);
    const s = await this.story(m, me.id, flagged, issue);
    await this.jira.flag(issue.key);
    const text = flagText(s, me.name);
    await Promise.allSettled([
      this.jira.comment(issue.key, text),
      this.ports.bus.publish("pit-floor", { marketId: m.id, flagged: true }),
    ]);
    return { issueKey: issue.key, percent: percent(s.price), text };
  }

  quote(_viewer: Viewer, input: { marketId: string; side: Side; outcome?: number; chips: number }) {
    return this.store.market(input.marketId).then((m) => {
      if (!m) throw new Error("No such book.");
      const outcome = outcomeFor(m, input.side, input.outcome);
      return quoteBet(m, outcome, Math.round(input.chips * PENCE));
    });
  }

  // ---------------------------------------------------------------- insiders

  private isInsider(m: Market, w: Wallet) {
    return (
      m.insiders.includes(w.id) || (w.principal !== undefined && m.insiders.includes(w.principal))
    );
  }

  private role(m: Market, w: Wallet, issue: IssueFacts | null) {
    const agent = w.kind === "agent" ? "acting for " : "";
    if (ROLE[m.kind]) return `${agent}someone ${ROLE[m.kind]}`.replace(/^someone /, "");
    const current =
      issue?.assigneeId && (issue.assigneeId === w.id || issue.assigneeId === w.principal);
    return `${agent}${current ? "the assignee" : "a former assignee"}`;
  }

  // ---------------------------------------------------------------- trading

  async bet(
    viewer: Viewer,
    input: { marketId: string; side: Side; outcome?: number; chips: number; seen?: number },
  ) {
    if (!Number.isFinite(input.chips)) throw new Error("A stake is a number of chips");
    const result = await this.retry(async () => {
      const me = await this.wallet(viewer);
      await this.notOnABreak(me);
      const m = await this.store.market(input.marketId);
      if (!m) throw new Error("No such book.");
      const issue = m.subject.issueKey ? await this.jira.issue(m.subject.issueKey) : null;
      if (m.subject.issueKey && !issue)
        throw new Error("You cannot see that work item, so you cannot bet on it.");
      const market = await this.refreshInsiders(m, issue);
      const position =
        (await this.store.position(market.id, me.id)) ??
        emptyPosition(market.id, me.id, market.outcomes.length);
      const insider = this.isInsider(market, me);
      const outcome = outcomeFor(market, input.side, input.outcome);
      const r = placeBet({
        market,
        wallet: me,
        position,
        outcome,
        pence: Math.round(input.chips * PENCE),
        seen: input.seen,
        insider,
        side: market.outcomes.length === 2 ? (outcome === 0 ? "back" : "lay") : "back",
        now: this.now(),
        ids: this.ids,
      });
      const filing = insider
        ? this.filing(r.trade, r.market, this.role(r.market, me, issue))
        : null;
      await this.store.commit({
        markets: [{ value: r.market, expected: m.version }],
        wallets: [{ value: r.wallet, expected: me.version }],
        positions: [{ value: r.position, expected: position.version }],
        entries: r.entries,
        trades: [r.trade],
        filings: filing ? [filing] : [],
      });
      return { r, filing };
    });
    await this.afterTrade(result.r.market, result.r.trade, result.filing);
    const answer = await this.roomAnswers(viewer, result.r.market, result.r.trade).catch(
      () => null,
    );
    return {
      answer,
      slip: {
        id: result.r.trade.id,
        question: result.r.market.question,
        outcome: result.r.market.outcomes[result.r.trade.outcome]!.label,
        side: result.r.trade.side,
        chips: result.r.trade.pence / PENCE,
        odds: result.r.quote.odds,
        returns: result.r.quote.returns / PENCE,
        before: percent(result.r.trade.before[result.r.trade.outcome]!),
        after: percent(result.r.trade.after[result.r.trade.outcome]!),
        insider: result.r.trade.insider,
        filed: result.filing?.text ?? null,
        at: result.r.trade.at,
      },
      market: card(result.r.market),
      me: walletView(result.r.wallet),
    };
  }

  async cashOut(viewer: Viewer, input: { marketId: string }) {
    const result = await this.retry(async () => {
      const me = await this.wallet(viewer);
      const m = await this.store.market(input.marketId);
      if (!m) throw new Error("No such book.");
      const issue = m.subject.issueKey ? await this.jira.issue(m.subject.issueKey) : null;
      const position = await this.store.position(m.id, me.id);
      if (!position) throw new Error("You hold nothing on this book to cash out.");
      const insider = this.isInsider(m, me);
      const r = sellBack({
        market: m,
        wallet: me,
        position,
        insider,
        now: this.now(),
        ids: this.ids,
      });
      const filing = insider
        ? this.filing(r.trade, r.market, this.role(r.market, me, issue))
        : null;
      await this.store.commit({
        markets: [{ value: r.market, expected: m.version }],
        wallets: [{ value: r.wallet, expected: me.version }],
        positions: [{ value: r.position, expected: position.version }],
        entries: r.entries,
        trades: [r.trade],
        filings: filing ? [filing] : [],
      });
      return { r, filing };
    });
    await this.afterTrade(result.r.market, result.r.trade, result.filing);
    return {
      chips: result.r.trade.pence / PENCE,
      market: card(result.r.market),
      me: walletView(result.r.wallet),
    };
  }

  private filing(trade: Trade, market: Market, role: string) {
    return {
      id: this.ids(),
      at: trade.at,
      marketId: market.id,
      issueKey: market.subject.issueKey,
      traderId: trade.traderId,
      traderName: trade.traderName,
      text: filingText(trade, market, role),
    };
  }

  private async afterTrade(m: Market, trade: Trade, filing: { text: string } | null) {
    const tasks: Promise<unknown>[] = [
      this.ports.bus.publish("pit-floor", { marketId: m.id, p: prices(m.book), tradeId: trade.id }),
    ];
    if (filing && m.subject.issueKey)
      tasks.push(this.jira.comment(m.subject.issueKey, filing.text));
    tasks.push(this.syncOdds(m));
    await Promise.allSettled(tasks);
  }

  /** Writes the Yes price to the work item's Odds field when it has moved by a whole point. */
  async syncOdds(m: Market) {
    if (!m.subject.issueId || m.outcomes.length !== 2) return;
    const value = m.status === "open" ? percent(prices(m.book)[0]!) : m.winner === 0 ? 100 : 0;
    if (value === m.oddsWritten) return;
    await this.jira.setOdds(m.subject.issueId, value);
    await this.retry(async () => {
      const fresh = await this.store.market(m.id);
      if (!fresh || fresh.oddsWritten === value) return;
      await this.store.commit({
        markets: [
          {
            value: { ...fresh, oddsWritten: value, version: fresh.version + 1 },
            expected: fresh.version,
          },
        ],
      });
    });
  }

  /** Writes every open book's price to its work item's Odds field, a few at a time. */
  async chalkOdds() {
    const books = (await this.store.markets()).filter(
      (m) => m.status === "open" && m.subject.issueId && m.outcomes.length === 2,
    );
    for (let i = 0; i < books.length; i += 6)
      await Promise.all(books.slice(i, i + 6).map((m) => this.syncOdds(m).catch(() => undefined)));
    return books.length;
  }

  /** Adds the current assignee to a work item's insiders, and locks responders out of flash books. */
  private async refreshInsiders(m: Market, issue: IssueFacts | null): Promise<Market> {
    if (!issue?.assigneeId) return m;
    if (m.kind === "flash") {
      if (m.lockedOut.includes(issue.assigneeId)) return m;
      return { ...m, lockedOut: [...m.lockedOut, issue.assigneeId] };
    }
    if (!["due", "ever"].includes(m.kind) || m.insiders.includes(issue.assigneeId)) return m;
    return { ...m, insiders: [...m.insiders, issue.assigneeId] };
  }

  // ---------------------------------------------------------------- opening books

  private async createMarket(input: {
    id: string;
    kind: MarketKind;
    question: string;
    subject: Market["subject"];
    outcomes: Outcome[];
    house: HouseLine;
    closesAt: string;
    openedBy: string;
    insiders?: string[];
    lockedOut?: string[];
  }): Promise<{ market: Market; created: boolean }> {
    const existing = await this.store.market(input.id);
    if (existing) return { market: existing, created: false };
    const now = this.now();
    const market: Market = {
      id: input.id,
      kind: input.kind,
      question: input.question,
      subject: input.subject,
      outcomes: input.outcomes,
      book: openBook(input.house.p, LIQUIDITY[input.kind]),
      status: "open",
      openedAt: now,
      openedBy: input.openedBy,
      closesAt: input.closesAt,
      house: input.house,
      insiders: input.insiders ?? [],
      lockedOut: input.lockedOut ?? [],
      history: [{ t: now, p: prices(openBook(input.house.p, LIQUIDITY[input.kind])) }],
      volume: 0,
      trades: 0,
      version: 1,
    };
    try {
      await this.store.commit({ markets: [{ value: market, expected: 0 }] });
    } catch (e) {
      if (e instanceof Conflict)
        return { market: (await this.store.market(input.id))!, created: false };
      throw e;
    }
    await this.syncOdds(market).catch(() => undefined);
    await this.ports.bus
      .publish("pit-floor", { marketId: market.id, opened: true })
      .catch(() => undefined);
    return { market, created: true };
  }

  async openDue(viewer: Viewer | null, issueKey: string) {
    const issue = await this.jira.issue(issueKey);
    if (!issue) throw new Error("You cannot see that work item.");
    if (!issue.dueDate)
      throw new Error("This work item has no due date. The Pit needs something to bet against.");
    const { market } = await this.openBy(viewer, issue, issue.dueDate);
    return card(market);
  }

  /** A book on a work item reaching Done by the end of a day: its due date, or the last day of its sprint. */
  private async openBy(
    viewer: Viewer | null,
    issue: IssueFacts,
    day: string,
    sprint?: string,
    read?: LineReader,
  ) {
    if (issue.statusCategory === "done")
      throw new Error("This is already done. Even The Pit will not take that bet.");
    const settings = await this.store.settings();
    const tz = await this.zone();
    const deadline = endOfDay(day, tz);
    if (Date.parse(deadline) <= Date.parse(this.now()))
      throw new Error("The due date has passed. That ship has sailed, or has not.");
    const house = await lineForIssue(this.jira, settings, issue, deadline, this.now(), read);
    return this.createMarket({
      id: `due-${issue.id}-${day}`,
      kind: "due",
      question: `Will ${issue.key} be done by ${shortDay(deadline, tz)}${sprint ? `, the end of ${sprint}` : ""}?`,
      subject: {
        issueKey: issue.key,
        issueId: issue.id,
        summary: issue.summary,
        projectKey: issue.projectKey,
        deadline,
      },
      outcomes: BINARY,
      house,
      closesAt: deadline,
      openedBy: viewer?.accountId ?? "the-pit",
      insiders: issue.assigneeId ? [issue.assigneeId] : [],
    });
  }

  /**
   * Opens the shop on a real project: a book on every open work item with a date ahead of it, every dated
   * release and the running sprint. Work in the sprint with no due date of its own closes when the sprint
   * does. It stops when the time is up and says so; call it again and it carries on where it left off.
   */
  async openShop(
    viewer: Viewer | null,
    input: { projectKey: string; budgetMs?: number },
  ): Promise<ShopReport> {
    const key = input.projectKey.trim().toUpperCase();
    if (!/^[A-Z][A-Z0-9_]{0,19}$/.test(key))
      throw new Error("Give the key of a project, for example OPS.");
    const projects = await this.jira.visibleProjects();
    if (projects !== "all" && !projects.includes(key))
      throw new Error(`You cannot see a project called ${key}, so neither can The Pit.`);
    const until = Date.now() + (input.budgetMs ?? SHOP.budgetMs);
    let settings = await this.store.settings();
    if (!settings.timeZone) {
      const zone = await this.jira.timeZone();
      if (validZone(zone)) settings = await this.saveSettings({ timeZone: zone });
    }
    if (!settings.autoProjects.includes(key) || !settings.zombieProjects.includes(key))
      settings = await this.saveSettings({
        autoProjects: [...settings.autoProjects, key],
        zombieProjects: [...settings.zombieProjects, key],
      });
    const tz = settings.timeZone ?? "UTC";
    const today = dayIn(this.now(), tz);
    const sprints = (await this.jira.sprints(key).catch(() => [])).filter(
      (s) => s.state === "active",
    );
    const wanted = new Map<string, { issue: IssueFacts; day: string; sprint?: string }>();
    for (const issue of await this.jira.dated(key, SHOP.work))
      if (issue.dueDate && issue.dueDate >= today)
        wanted.set(issue.key, { issue, day: issue.dueDate });
    for (const s of sprints) {
      const day = s.endDate && dayIn(s.endDate, tz);
      if (!day || day < today) continue;
      for (const issue of await this.jira.inSprint(s.id))
        if (issue.statusCategory !== "done" && !issue.dueDate && !wanted.has(issue.key))
          wanted.set(issue.key, { issue, day, sprint: s.name });
    }
    const releases = (await this.jira.versions(key).catch(() => []))
      .filter((v) => !v.released && v.releaseDate && v.releaseDate >= today)
      .sort((a, b) => a.releaseDate!.localeCompare(b.releaseDate!))
      .slice(0, SHOP.releases);

    const have = new Set((await this.store.markets()).map((m) => m.id));
    const queue = [...wanted.values()]
      .sort((a, b) => a.day.localeCompare(b.day))
      .slice(0, SHOP.work)
      .filter((w) => !have.has(`due-${w.issue.id}-${w.day}`));
    const report: ShopReport = {
      projectKey: key,
      opened: 0,
      work: 0,
      releases: 0,
      sprints: 0,
      undated: 0,
      finished: false,
      line: "",
    };
    const read = lineReader(this.jira, settings);
    const bets = viewer ?? { accountId: "the-pit" };
    for (const s of sprints)
      if (!have.has(`spr-${s.id}`)) {
        await this.openSprint(bets, { sprintId: s.id, projectKey: key });
        report.opened += 1;
      }
    for (const v of releases)
      if (!have.has(`rel-${v.id}-${v.releaseDate}`)) {
        await this.openRelease(bets, { versionId: v.id });
        report.opened += 1;
      }
    let left = queue.length;
    for (let i = 0; i < queue.length && Date.now() < until; i += SHOP.parallel) {
      const batch = queue.slice(i, i + SHOP.parallel);
      const done = await Promise.allSettled(
        batch.map((w) => this.openBy(viewer, w.issue, w.day, w.sprint, read)),
      );
      report.opened += done.filter((d) => d.status === "fulfilled" && d.value.created).length;
      left -= batch.length;
    }
    report.finished = left <= 0;
    const open = (await this.store.markets()).filter(
      (m) => m.status === "open" && m.subject.projectKey === key,
    );
    report.work = open.filter((m) => m.kind === "due").length;
    report.releases = open.filter((m) => m.kind === "release").length;
    report.sprints = open.filter((m) => m.kind === "sprint").length;
    if (report.finished && viewer) report.undated = await this.jira.undated(key).catch(() => 0);
    report.line = shopLine(report);
    return report;
  }

  async openRelease(viewer: Viewer, input: { versionId: string }) {
    const version = await this.jira.version(input.versionId);
    if (!version) throw new Error("No such release.");
    if (version.released)
      throw new Error("That release has shipped. The Pit does not bet on history.");
    if (!version.releaseDate) throw new Error("This release has no release date to bet against.");
    const tz = await this.zone();
    const deadline = endOfDay(version.releaseDate, tz);
    if (Date.parse(deadline) <= Date.parse(this.now()))
      throw new Error("The release date has passed.");
    const items = (await this.jira.inVersion(version.id)).filter(
      (i) => i.statusCategory !== "done",
    );
    const house = await lineForRelease(
      this.jira,
      await this.store.settings(),
      items,
      deadline,
      this.now(),
    );
    const { market } = await this.createMarket({
      id: `rel-${version.id}-${version.releaseDate}`,
      kind: "release",
      question: `Will ${version.name} ship by ${shortDay(deadline, tz)}?`,
      subject: {
        versionId: version.id,
        versionName: version.name,
        projectKey: version.projectKey,
        deadline,
      },
      outcomes: BINARY,
      house,
      closesAt: deadline,
      openedBy: viewer.accountId,
      insiders: [...new Set(items.map((i) => i.assigneeId).filter((x): x is string => Boolean(x)))],
    });
    return card(market);
  }

  async openCount(
    viewer: Viewer,
    input: { question: string; jql: string; days: number; projectKey?: string },
  ) {
    const days = Math.round(input.days);
    if (!(days >= 1 && days <= 31)) throw new Error("A count runs for 1 to 31 days");
    const question = input.question.trim();
    if (question.length < 8 || question.length > 140)
      throw new Error("Ask a question between 8 and 140 characters");
    const now = this.now();
    const to = addDays(now, days);
    windowJql(input.jql, now, to);
    await this.jira.count(windowJql(input.jql, addDays(now, -days), now));
    const house = await lineForCount(
      this.jira,
      await this.store.settings(),
      input.jql,
      now,
      to,
      COUNT_RANGES,
      now,
    );
    const { market } = await this.createMarket({
      id: `cnt-${this.ids()}`,
      kind: "count",
      question,
      subject: { jql: input.jql.trim(), from: now, to, projectKey: input.projectKey },
      outcomes: COUNT_RANGES,
      house,
      closesAt: to,
      openedBy: viewer.accountId,
    });
    return card(market);
  }

  async openSprint(viewer: Viewer, input: { sprintId: number; projectKey: string }) {
    const sprint = await this.jira.sprint(input.sprintId);
    if (!sprint) throw new Error("No such sprint.");
    if (sprint.state !== "active") throw new Error("The Pit only takes bets on an active sprint.");
    const items = await this.jira.inSprint(sprint.id);
    const house = await lineForSprint(
      this.jira,
      await this.store.settings(),
      input.projectKey,
      sprint.id,
      SPRINT_RANGES,
      this.now(),
    );
    const { market } = await this.createMarket({
      id: `spr-${sprint.id}`,
      kind: "sprint",
      question: `How much of ${sprint.name} gets done?`,
      subject: { sprintId: sprint.id, sprintName: sprint.name, projectKey: input.projectKey },
      outcomes: SPRINT_RANGES,
      house,
      closesAt: sprint.endDate ?? addDays(this.now(), 14),
      openedBy: viewer.accountId,
      insiders: [...new Set(items.map((i) => i.assigneeId).filter((x): x is string => Boolean(x)))],
    });
    return card(market);
  }

  async openJql(
    viewer: Viewer,
    input: { question: string; jql: string; atLeast: number; days: number; projectKey?: string },
  ) {
    const question = input.question.trim();
    if (question.length < 8 || question.length > 140)
      throw new Error("Ask a question between 8 and 140 characters");
    if (!(input.atLeast >= 1 && Number.isInteger(input.atLeast)))
      throw new Error("At least one match is needed for Yes");
    if (!(input.days >= 1 && input.days <= 90))
      throw new Error("A custom book runs for 1 to 90 days");
    if (/\border\s+by\b/i.test(input.jql) || !input.jql.trim())
      throw new Error("Give a JQL query without ORDER BY");
    await this.jira.count(input.jql);
    const closesAt = addDays(this.now(), input.days);
    const { market } = await this.createMarket({
      id: `jql-${this.ids()}`,
      kind: "jql",
      question,
      subject: { jql: input.jql.trim(), atLeast: input.atLeast, projectKey: input.projectKey },
      outcomes: BINARY,
      house: noLine(2, this.now()),
      closesAt,
      openedBy: viewer.accountId,
    });
    return card(market);
  }

  private async openFlash(issue: IssueFacts) {
    const deadline = new Date(Date.parse(issue.created) + FLASH_MINUTES * 60_000).toISOString();
    if (Date.parse(deadline) <= Date.parse(this.now())) return null;
    const house = await lineForFlash(
      this.jira,
      await this.store.settings(),
      issue,
      FLASH_MINUTES,
      this.now(),
    );
    const { market } = await this.createMarket({
      id: `fl-${issue.id}`,
      kind: "flash",
      question: `Will ${issue.key} be resolved within ${FLASH_MINUTES} minutes?`,
      subject: {
        issueKey: issue.key,
        issueId: issue.id,
        summary: issue.summary,
        projectKey: issue.projectKey,
        deadline,
      },
      outcomes: BINARY,
      house,
      closesAt: deadline,
      openedBy: "the-pit",
      lockedOut: issue.assigneeId ? [issue.assigneeId] : [],
    });
    return market;
  }

  private async openEver(issue: IssueFacts) {
    const deadline = addDays(this.now(), ZOMBIE.horizonDays);
    const house = await lineForEver(this.jira, await this.store.settings(), issue, this.now());
    const { market, created } = await this.createMarket({
      id: `ever-${issue.id}`,
      kind: "ever",
      question: `Will anyone ever finish ${issue.key}? (Before ${shortDay(deadline, "UTC")}.)`,
      subject: {
        issueKey: issue.key,
        issueId: issue.id,
        summary: issue.summary,
        projectKey: issue.projectKey,
        deadline,
      },
      outcomes: BINARY,
      house,
      closesAt: deadline,
      openedBy: "the-pit",
      insiders: issue.assigneeId ? [issue.assigneeId] : [],
    });
    return created ? market : null;
  }

  // ---------------------------------------------------------------- settlement

  private async verdict(m: Market): Promise<Verdict> {
    const now = this.now();
    switch (m.kind) {
      case "due":
      case "flash":
      case "ever": {
        const issue = await this.jira.issue(m.subject.issueKey!);
        if (!issue) return null;
        const doneAt = issue.statusCategory === "done" ? (issue.resolutionDate ?? now) : null;
        return settleByDeadline(m, { doneAt }, now);
      }
      case "release": {
        const v = await this.jira.version(m.subject.versionId!);
        if (!v) return null;
        return settleRelease(
          m,
          { released: v.released, releasedAt: v.released ? (m.settledAt ?? now) : null },
          now,
        );
      }
      case "count":
        if (Date.parse(m.subject.to!) > Date.parse(now)) return null;
        return settleCount(
          m,
          {
            count: await this.jira.count(windowJql(m.subject.jql!, m.subject.from!, m.subject.to!)),
          },
          now,
        );
      case "sprint": {
        const s = await this.jira.sprint(m.subject.sprintId!);
        if (!s) return null;
        const items = await this.jira.inSprint(s.id);
        return settleSprint(m, {
          closed: s.state === "closed",
          done: items.filter((i) => i.statusCategory === "done").length,
          total: items.length,
        });
      }
      case "jql":
        if (Date.parse(m.closesAt) > Date.parse(now)) return null;
        return settleJql(m, { count: await this.jira.count(m.subject.jql!) }, now);
    }
  }

  /** Marks the book settled, then pays every winning position in small all-or-nothing batches. */
  async settle(marketId: string, verdict: NonNullable<Verdict>) {
    const m = await this.retry(async () => {
      const fresh = await this.store.market(marketId);
      if (!fresh || fresh.status !== "open") return fresh;
      const next: Market = {
        ...fresh,
        status: "settled",
        winner: verdict.winner,
        settleNote: verdict.note,
        settledAt: this.now(),
        paid: false,
        version: fresh.version + 1,
      };
      await this.store.commit({ markets: [{ value: next, expected: fresh.version }] });
      return next;
    });
    if (!m) return null;
    const paid = await this.payOut(m);
    // A book nobody traded settles quietly: a real project has many tickets, and they get enough email.
    if (m.subject.issueKey && paid.wasOpen && m.trades > 0) {
      const line = pick(verdict.winner === 0 ? SETTLED_YES : SETTLED_NO, m.id);
      await this.jira
        .comment(
          m.subject.issueKey,
          `THE PIT. Settled: ${m.outcomes[verdict.winner]!.label}. ${line} ${paid.count} winning ${paid.count === 1 ? "slip" : "slips"} paid ${Math.round(paid.pence / PENCE)} chips. Clive had it at ${percent(m.house.p[verdict.winner]!)}%.`,
        )
        .catch(() => undefined);
    }
    await this.syncOdds(m).catch(() => undefined);
    await this.resolveAccas(m.id).catch(() => undefined);
    await this.ports.bus
      .publish("pit-floor", { marketId: m.id, settled: true })
      .catch(() => undefined);
    return card((await this.store.market(m.id))!);
  }

  private async payOut(m: Market) {
    let count = 0;
    let pence = 0;
    const wasOpen = !m.paid;
    if (m.paid) return { count, pence, wasOpen };
    const positions = (await this.store.positions(m.id)).filter((p) => !p.settled);
    for (let i = 0; i < positions.length; i += 6) {
      const batch = positions.slice(i, i + 6);
      await this.retry(async () => {
        const fresh = await Promise.all(
          batch.map((p) => this.store.position(p.marketId, p.traderId)),
        );
        const todo = fresh.filter((p): p is Position => Boolean(p && !p.settled));
        const entries =
          m.status === "void"
            ? voidEntries({ market: m, positions: todo, now: this.now(), ids: this.ids })
            : settlementEntries({
                market: m,
                positions: todo,
                winner: m.winner!,
                now: this.now(),
                ids: this.ids,
              });
        const wallets = await this.walletWrites(entries);
        await this.store.commit({
          positions: todo.map((p) => ({
            value: { ...p, settled: true, version: p.version + 1 },
            expected: p.version,
          })),
          wallets,
          entries,
        });
        count += entries.length;
        pence += entries.reduce((s, e) => s + e.pence, 0);
      });
    }
    await this.retry(async () => {
      const fresh = await this.store.market(m.id);
      if (!fresh || fresh.paid) return;
      await this.store.commit({
        markets: [
          { value: { ...fresh, paid: true, version: fresh.version + 1 }, expected: fresh.version },
        ],
      });
    });
    return { count, pence, wasOpen };
  }

  /** Void: the goalposts moved. Every stake still at risk is refunded. */
  async voidMarket(marketId: string, reason: string) {
    const m = await this.retry(async () => {
      const fresh = await this.store.market(marketId);
      if (!fresh || fresh.status !== "open") return null;
      const next: Market = {
        ...fresh,
        status: "void",
        settleNote: reason,
        settledAt: this.now(),
        paid: false,
        version: fresh.version + 1,
      };
      await this.store.commit({ markets: [{ value: next, expected: fresh.version }] });
      return next;
    });
    if (!m) return;
    await this.payOut(m);
    await this.resolveAccas(m.id).catch(() => undefined);
    if (m.subject.issueKey && m.trades > 0)
      await this.jira
        .comment(
          m.subject.issueKey,
          `THE PIT. ${reason} Book void, all stakes refunded. Nobody won, which is very British.`,
        )
        .catch(() => undefined);
    if (m.subject.issueId) await this.jira.setOdds(m.subject.issueId, null).catch(() => undefined);
  }

  // ---------------------------------------------------------------- Jira events

  /** A work item changed: settle, void on a moved due date, refresh insiders, pay bounties, auto-open. */
  async onIssueChanged(issueKey: string) {
    const issue = await this.jira.issue(issueKey);
    if (!issue) return;
    const settings = await this.store.settings();
    const markets = (await this.store.markets()).filter(
      (m) => m.subject.issueKey === issue.key && m.status === "open",
    );
    for (const m of markets) {
      if (m.kind === "due" && issue.dueDate && !m.id.endsWith(issue.dueDate)) {
        await this.voidMarket(
          m.id,
          `The due date moved to ${issue.dueDate}. The goalposts moved, so the book is off.`,
        );
        continue;
      }
      const v = await this.verdict(m);
      if (v) {
        await this.settle(m.id, v);
        continue;
      }
      const refreshed = await this.refreshInsiders(m, issue);
      if (refreshed !== m)
        await this.retry(async () => {
          const fresh = await this.store.market(m.id);
          if (!fresh) return;
          const next = await this.refreshInsiders(fresh, issue);
          if (next === fresh) return;
          await this.store.commit({
            markets: [{ value: { ...next, version: fresh.version + 1 }, expected: fresh.version }],
          });
        });
    }
    if (issue.statusCategory === "done") await this.payBountiesFor(issue);
    if (
      settings.autoProjects.includes(issue.projectKey) &&
      issue.dueDate &&
      issue.statusCategory !== "done" &&
      !(await this.store.market(`due-${issue.id}-${issue.dueDate}`))
    )
      await this.openDue(null, issue.key).catch(() => undefined);
  }

  async onIssueCreated(issueKey: string) {
    const issue = await this.jira.issue(issueKey);
    if (!issue) return null;
    const settings = await this.store.settings();
    const incident =
      /incident/i.test(issue.issueType) || issue.labels.some((l) => l.toLowerCase() === "incident");
    if (settings.flash && incident) return this.openFlash(issue);
    if (settings.autoProjects.includes(issue.projectKey) && issue.dueDate) {
      await this.openDue(null, issue.key).catch(() => undefined);
    }
    return null;
  }

  async onVersionChanged(versionId: string) {
    for (const m of (await this.store.markets()).filter(
      (x) => x.kind === "release" && x.status === "open" && x.subject.versionId === versionId,
    )) {
      const v = await this.verdict(m);
      if (v) await this.settle(m.id, v);
    }
  }

  async onSprintClosed(sprintId: number) {
    for (const m of (await this.store.markets()).filter(
      (x) => x.kind === "sprint" && x.status === "open" && x.subject.sprintId === sprintId,
    )) {
      const v = await this.verdict(m);
      if (v) await this.settle(m.id, v);
    }
  }

  /** The hourly sweep: settle what is due, sweeten bounties, cool potatoes, raise and lay zombies. */
  async sweep() {
    const now = this.now();
    const report = {
      settled: 0,
      sweetened: 0,
      expired: 0,
      zombies: 0,
      opened: 0,
      repaid: 0,
      accas: 0,
    };
    const markets = await this.store.markets();
    for (const m of markets) {
      if (m.status !== "open" && !m.paid) {
        await this.payOut(m);
        report.repaid += 1;
        continue;
      }
      if (m.status !== "open") continue;
      const due = Date.parse(m.subject.deadline ?? m.closesAt) <= Date.parse(now);
      if (due || m.kind === "release") {
        const v = await this.verdict(m);
        if (v) {
          await this.settle(m.id, v);
          report.settled += 1;
          continue;
        }
      }
      if (m.trades > 0 && isZombie(m, now) && m.subject.issueKey) {
        await this.jira.comment(m.subject.issueKey, zombieComment(m)).catch(() => undefined);
        await this.retry(async () => {
          const fresh = await this.store.market(m.id);
          if (!fresh) return;
          await this.store.commit({
            markets: [
              {
                value: { ...fresh, zombieNoticeAt: now, version: fresh.version + 1 },
                expected: fresh.version,
              },
            ],
          });
        });
        report.zombies += 1;
      }
    }
    for (const b of await this.store.bounties()) {
      const s = sweeten(b, now, this.ids);
      if (s.entries.length || s.bounty !== b) {
        await this.store
          .commit({ bounties: [{ value: s.bounty, expected: b.version }], entries: s.entries })
          .catch(() => undefined);
        if (s.entries.length) report.sweetened += 1;
      }
    }
    for (const p of await this.store.potatoes()) {
      const e = expirePotato(p, now, this.ids);
      if (e.entries.length) {
        const wallets = await this.walletWrites(e.entries);
        await this.store
          .commit({
            potatoes: [{ value: e.potato, expected: p.version }],
            wallets,
            entries: e.entries,
          })
          .catch(() => undefined);
        report.expired += 1;
      }
    }
    report.accas = await this.resolveAccas();
    const settings = await this.store.settings();
    for (const project of settings.zombieProjects) {
      const open = (await this.store.markets()).filter(
        (m) => m.status === "open" && m.subject.projectKey === project,
      );
      const taken = new Set(open.map((m) => m.subject.issueKey));
      let watches = open.filter((m) => m.kind === "ever").length;
      for (const issue of await this.jira.stale(project, ZOMBIE.staleDays, 20)) {
        // Five watches a project. Every backlog has more dead than that, and The Pit is not a cemetery.
        if (watches >= ZOMBIE.watches) break;
        if (taken.has(issue.key) || !isStale(issue.updated, now)) continue;
        if (await this.openEver(issue)) {
          report.opened += 1;
          watches += 1;
        }
      }
    }
    // Work dated, or pulled into a sprint, since the last sweep. The demo company opens its own.
    for (const project of settings.autoProjects)
      if (project !== settings.demoProject)
        report.opened += await this.openShop(null, { projectKey: project }).then(
          (r) => r.opened,
          () => 0,
        );
    return report;
  }

  // ---------------------------------------------------------------- accumulators

  private async picks(legs: { marketId: string; outcome: number }[]) {
    return Promise.all(
      legs.map(async (l) => {
        const market = await this.store.market(l.marketId);
        if (!market || (await this.visible([market])).length === 0)
          throw new Error("One of those books has gone. Take it off the slip.");
        return { market, outcome: l.outcome };
      }),
    );
  }

  async quoteAcca(
    viewer: Viewer,
    input: { legs: { marketId: string; outcome: number }[]; chips: number },
  ) {
    const picks = await this.picks(input.legs);
    const me = await this.store.wallet(this.walletId(viewer));
    const insiderOn = new Set(
      me ? picks.filter((p) => this.isInsider(p.market, me)).map((p) => p.market.id) : [],
    );
    const q = accaQuote(
      picks,
      Math.round(input.chips * PENCE),
      this.now(),
      me ? { id: me.id, principal: me.principal, insiderOn } : undefined,
    );
    return { ...q, name: accaLegs(q.legs.length), returnsChips: q.returns / PENCE };
  }

  /** A fixed-odds accumulator against the house. Its legs settle with their books. */
  async placeAcca(
    viewer: Viewer,
    input: { legs: { marketId: string; outcome: number }[]; chips: number; seen?: number },
  ) {
    if (!Number.isFinite(input.chips)) throw new Error("A stake is a number of chips");
    const out = await this.retry(async () => {
      const me = await this.wallet(viewer);
      await this.notOnABreak(me);
      const picks = await this.picks(input.legs);
      for (const p of picks)
        if (p.market.subject.issueKey && !(await this.jira.issue(p.market.subject.issueKey)))
          throw new Error("You cannot see one of those work items, so it cannot go on your slip.");
      const open = (await this.store.accas()).filter(
        (a) => a.traderId === me.id && a.status === "open",
      ).length;
      const insiderOn = new Set(
        picks.filter((p) => this.isInsider(p.market, me)).map((p) => p.market.id),
      );
      const r = accaPlace({
        picks,
        wallet: me,
        pence: Math.round(input.chips * PENCE),
        openAccas: open,
        insiderOn,
        seen: input.seen,
        now: this.now(),
        ids: this.ids,
      });
      await this.store.commit({
        accas: [{ value: r.acca, expected: 0 }],
        wallets: [{ value: r.wallet, expected: me.version }],
        entries: r.entries,
      });
      return r;
    });
    await this.ports.bus.publish("pit-floor", { acca: out.acca.id }).catch(() => undefined);
    return { acca: accaView(out.acca), me: walletView(out.wallet) };
  }

  /** Settles every open accumulator whose books have all come in, or one of whose books has lost. */
  async resolveAccas(marketId?: string) {
    const open = (await this.store.accas()).filter(
      (a) => a.status === "open" && (!marketId || a.legs.some((l) => l.marketId === marketId)),
    );
    if (open.length === 0) return 0;
    const markets = new Map((await this.store.markets()).map((m) => [m.id, m]));
    let settled = 0;
    for (const a of open) {
      await this.retry(async () => {
        const fresh = (await this.store.accas()).find((x) => x.id === a.id);
        if (!fresh || fresh.status !== "open") return;
        const r = resolveAcca(fresh, markets, this.now(), this.ids);
        if (r.acca === fresh) return;
        const wallets = r.entries.length ? await this.walletWrites(r.entries) : [];
        await this.store.commit({
          accas: [{ value: r.acca, expected: fresh.version }],
          wallets,
          entries: r.entries,
        });
        if (r.acca.status !== "open") settled += 1;
      });
    }
    return settled;
  }

  /** The trader has seen their results up to now: the winner's screen does not show them again. */
  async collect(viewer: Viewer) {
    return this.retry(async () => {
      const me = await this.wallet(viewer);
      const now = this.now();
      if (me.seenThrough && me.seenThrough >= now) return { seenThrough: me.seenThrough };
      await this.store.commit({
        wallets: [
          { value: { ...me, seenThrough: now, version: me.version + 1 }, expected: me.version },
        ],
      });
      return { seenThrough: now };
    });
  }

  // ---------------------------------------------------------------- taking a break

  private async notOnABreak(me: Wallet) {
    if (me.coolOffUntil && Date.parse(me.coolOffUntil) > Date.parse(this.now()))
      throw new Error(
        coolingOffLine(me.coolOffUntil, (await this.store.settings()).timeZone ?? "UTC"),
      );
  }

  /** Locks the viewer out of betting for a while. A break cannot be cut short: that is the point of a break. */
  async coolOff(viewer: Viewer, input: { hours: number }) {
    if (!BREAKS.includes(input.hours)) throw new Error("A break is an hour, a day or a week.");
    return this.retry(async () => {
      const me = await this.wallet(viewer);
      const until = new Date(Date.parse(this.now()) + input.hours * 3_600_000).toISOString();
      if (me.coolOffUntil && Date.parse(me.coolOffUntil) >= Date.parse(until))
        return { until: me.coolOffUntil, line: "You are already on a longer break. Enjoy it." };
      const next = { ...me, coolOffUntil: until, version: me.version + 1 };
      await this.store.commit({ wallets: [{ value: next, expected: me.version }] });
      return { until, line: pick(BREAK_TAKEN, until) };
    });
  }

  // ---------------------------------------------------------------- the room

  /** On a demo book, one of the demo team answers a bet, in character. */
  private async roomAnswers(viewer: Viewer, m: Market, trade: Trade): Promise<RoomAnswer | null> {
    if (
      !m.demo ||
      viewer.agent ||
      viewer.accountId.startsWith("demo:") ||
      m.outcomes.length !== 2 ||
      m.status !== "open"
    )
      return null;
    const who = pick(Object.keys(ROOM_ANSWERS), trade.id);
    if (m.insiders.includes(who)) return null;
    const youBacked = trade.outcome === 0;
    const backs =
      who === "demo:tom"
        ? true
        : who === "demo:priya"
          ? false
          : who === "demo:aoife"
            ? youBacked
            : !youBacked;
    const chips =
      5 + (Math.abs(trade.id.split("").reduce((h, c) => h * 31 + c.charCodeAt(0), 7)) % 4) * 5;
    const purse = await this.store.wallet(who);
    const position = await this.store.position(m.id, who);
    if (
      !purse ||
      purse.pence < chips * PENCE ||
      (position && exposure(position) + chips * PENCE > 300 * PENCE)
    )
      return null;
    const r: { market: MarketCard } = await this.bet(
      { accountId: who },
      { marketId: m.id, side: backs ? "back" : "lay", chips },
    );
    const odds = r.market.outcomes[backs ? 0 : 1]!.odds;
    return {
      who: purse.name,
      side: backs ? "back" : "lay",
      chips,
      text: ROOM_ANSWERS[who]!(chips, odds),
      percent: r.market.outcomes[0]!.percent,
    };
  }

  /** The viewer's settled slips, newest first, with what each paid. */
  private results(traderId: string, positions: Position[], byId: Map<string, Market>) {
    return positions
      .filter((p) => p.traderId === traderId && p.trades > 0)
      .map((p) => ({ p, m: byId.get(p.marketId) }))
      .filter((x): x is { p: Position; m: Market } =>
        Boolean(x.m && x.m.status !== "open" && x.m.settledAt),
      )
      .map(({ p, m }) => {
        const back =
          m.status === "void" ? exposure(p) : Math.floor((p.shares[m.winner ?? 0] ?? 0) * PENCE);
        const net = back + p.returned - p.staked;
        const result = m.status === "void" ? "void" : net > 0 ? "won" : "lost";
        return {
          marketId: m.id,
          question: m.question,
          issueKey: m.subject.issueKey,
          result,
          staked: p.staked,
          paid: back,
          net,
          at: m.settledAt!,
          line:
            result === "won"
              ? pick(WON, m.id + traderId)
              : result === "lost"
                ? pick(LOST, m.id + traderId)
                : "Void. Stake returned, dignity intact.",
          cliveHad: m.status === "void" ? null : percent(m.house.p[m.winner ?? 0] ?? 0),
        };
      })
      .sort((a, b) => b.at.localeCompare(a.at))
      .slice(0, 12);
  }

  // ---------------------------------------------------------------- bounties

  async postBounty(viewer: Viewer, input: { issueKey: string; chips: number }) {
    const issue = await this.jira.issue(input.issueKey);
    if (!issue) throw new Error("You cannot see that work item.");
    if (issue.statusCategory === "done")
      throw new Error("That is already done. Put your chips somewhere useful.");
    if (await this.bountyFor(issue.key))
      throw new Error("There is already a bounty on this. Top-ups are the house's job.");
    return this.retry(async () => {
      const me = await this.wallet(viewer);
      const r = bountyPost({
        id: this.ids(),
        issueKey: issue.key,
        issueSummary: issue.summary,
        sponsorId: me.id,
        sponsorName: me.name,
        pence: Math.round(input.chips * PENCE),
        now: this.now(),
        ids: this.ids,
      });
      const wallets = await this.walletWrites(r.entries);
      await this.store.commit({
        bounties: [{ value: r.bounty, expected: 0 }],
        wallets,
        entries: r.entries,
      });
      await this.jira
        .comment(
          issue.key,
          `THE PIT. ${me.name} has put a bounty of ${input.chips} chips on this. The house adds 5% a day until someone finishes it. Whoever is assigned when it reaches Done collects.`,
        )
        .catch(() => undefined);
      return { ...r.bounty, total: bountyTotal(r.bounty) };
    });
  }

  async withdrawBounty(viewer: Viewer, input: { id: string }) {
    return this.retry(async () => {
      const b = (await this.store.bounties()).find((x) => x.id === input.id);
      if (!b) throw new Error("No such bounty.");
      if (b.sponsorId !== this.walletId(viewer))
        throw new Error("Only the sponsor can withdraw a bounty.");
      const r = bountyWithdraw(b, this.now(), this.ids);
      const wallets = await this.walletWrites(r.entries);
      await this.store.commit({
        bounties: [{ value: r.bounty, expected: b.version }],
        wallets,
        entries: r.entries,
      });
      return r.bounty;
    });
  }

  /** Takes a bountied work item: assigns it to the viewer in Jira. The bounty pays when it is done. */
  async takeBounty(viewer: Viewer, input: { id: string }) {
    const b = (await this.store.bounties()).find((x) => x.id === input.id && x.status === "open");
    if (!b) throw new Error("No such bounty.");
    if (viewer.agent) throw new Error("Agents may not take bounties. They would only do the work.");
    await this.jira.assign(b.issueKey, viewer.accountId);
    return { issueKey: b.issueKey, total: bountyTotal(b) };
  }

  private async payBountiesFor(issue: IssueFacts) {
    for (const b of (await this.store.bounties()).filter(
      (x) => x.issueKey === issue.key && x.status === "open",
    )) {
      await this.retry(async () => {
        const fresh = (await this.store.bounties()).find((x) => x.id === b.id);
        if (!fresh || fresh.status !== "open") return;
        if (issue.assigneeId) await this.wallet({ accountId: issue.assigneeId });
        const r = payBounty(fresh, issue.assigneeId, this.now(), this.ids);
        const wallets = await this.walletWrites(r.entries);
        await this.store.commit({
          bounties: [{ value: r.bounty, expected: fresh.version }],
          wallets,
          entries: r.entries,
        });
        if (r.bounty.status === "paid")
          await this.jira
            .comment(
              issue.key,
              `THE PIT. Bounty paid: ${Math.round(bountyTotal(fresh) / PENCE)} chips to ${issue.assigneeName ?? "the assignee"}. Gerald thanks you.`,
            )
            .catch(() => undefined);
      });
    }
  }

  // ---------------------------------------------------------------- hot potatoes

  async passPotato(
    viewer: Viewer,
    input: { issueKey: string; toAccountId: string; chips: number },
  ) {
    if (viewer.agent)
      throw new Error("Agents may not pass potatoes. Some things should be done in person.");
    const issue = await this.jira.issue(input.issueKey);
    if (!issue) throw new Error("You cannot see that work item.");
    if (issue.assigneeId !== viewer.accountId)
      throw new Error("You can only pass a potato you are holding: be the assignee first.");
    if (
      (await this.store.potatoes()).some((p) => p.issueKey === issue.key && p.status === "offered")
    )
      throw new Error("There is already a potato in the air on this one.");
    const to = await this.jira.person(input.toAccountId);
    return this.retry(async () => {
      const me = await this.wallet(viewer);
      await this.wallet({ accountId: input.toAccountId });
      const r = potatoPass({
        id: this.ids(),
        issueKey: issue.key,
        issueSummary: issue.summary,
        fromId: me.id,
        fromName: me.name,
        toId: to.accountId,
        toName: to.displayName,
        fee: Math.round(input.chips * PENCE),
        now: this.now(),
        ids: this.ids,
      });
      const wallets = await this.walletWrites(r.entries);
      await this.store.commit({
        potatoes: [{ value: r.potato, expected: 0 }],
        wallets,
        entries: r.entries,
      });
      await this.jira
        .comment(
          issue.key,
          `HOT POTATO. ${me.name} has passed this to ${to.displayName}, with ${input.chips} chips attached as an apology. ${to.displayName} has 24 hours to accept the potato, or to send it back at double the price.`,
        )
        .catch(() => undefined);
      await this.ports.bus.publish("pit-floor", { potato: r.potato.id }).catch(() => undefined);
      return r.potato;
    });
  }

  async acceptPotato(viewer: Viewer, input: { id: string }) {
    await this.wallet(viewer);
    const p = (await this.store.potatoes()).find((x) => x.id === input.id);
    if (!p) throw new Error("No such potato.");
    const r = potatoAccept(p, viewer.accountId, this.now(), this.ids);
    await this.jira.assign(p.issueKey, viewer.accountId);
    return this.retry(async () => {
      const wallets = await this.walletWrites(r.entries);
      await this.store.commit({
        potatoes: [{ value: r.potato, expected: p.version }],
        wallets,
        entries: r.entries,
      });
      await this.jira
        .comment(
          p.issueKey,
          `HOT POTATO. ${p.toName} accepted it, and ${p.fee / PENCE} chips. Character has been built.`,
        )
        .catch(() => undefined);
      return r.potato;
    });
  }

  async bouncePotato(viewer: Viewer, input: { id: string }) {
    await this.wallet(viewer);
    const p = (await this.store.potatoes()).find((x) => x.id === input.id);
    if (!p) throw new Error("No such potato.");
    const r = potatoBounce(p, viewer.accountId, this.now(), this.ids);
    const wallets = await this.walletWrites(r.entries);
    await this.store.commit({
      potatoes: [{ value: r.potato, expected: p.version }],
      wallets,
      entries: r.entries,
    });
    await this.jira
      .comment(
        p.issueKey,
        `HOT POTATO. ${p.toName} has sent it back to ${p.fromName}, now with ${r.potato.fee / PENCE} chips attached. Round ${r.potato.round} of 3.`,
      )
      .catch(() => undefined);
    const back = await this.demoAnswersPotato(r.potato);
    return back ?? r.potato;
  }

  /** A demo team member always accepts a bounced potato, with a remark. */
  private async demoAnswersPotato(p: Potato) {
    if (!p.toId.startsWith("demo:")) return null;
    const r = potatoAccept(p, p.toId, this.now(), this.ids);
    const accepted = {
      ...r.potato,
      history: [
        ...r.potato.history.slice(0, -1),
        { at: this.now(), event: `${p.toName} accepted. She says it is fine. It is not fine.` },
      ],
    };
    const wallets = await this.walletWrites(r.entries);
    await this.store.commit({
      potatoes: [{ value: accepted, expected: p.version }],
      wallets,
      entries: r.entries,
    });
    return accepted;
  }

  // ---------------------------------------------------------------- the draft

  private brierMap(rows: FormRow[]) {
    return Object.fromEntries(rows.map((r) => [r.traderId, r.brier]));
  }

  async openDraft(viewer: Viewer, input: { projectKey: string }) {
    if (viewer.agent) throw new Error("Agents may not host a draft.");
    const free = (items: IssueFacts[]): DraftTicket[] =>
      items
        .filter((i) => !i.assigneeId && i.statusCategory !== "done")
        .slice(0, 40)
        .map((i) => ({ key: i.key, summary: i.summary, points: i.storyPoints ?? undefined }));
    // The next sprint if anybody has planned it, else this one, else whatever the backlog has lying about.
    const sprints = (await this.jira.sprints(input.projectKey).catch(() => []))
      .filter((s) => s.state !== "closed")
      .sort((a, b) => (a.state === b.state ? a.id - b.id : a.state === "future" ? -1 : 1));
    let sprint: (typeof sprints)[number] | undefined;
    let pool: DraftTicket[] = [];
    for (const s of sprints.slice(0, 4)) {
      const tickets = free(await this.jira.inSprint(s.id));
      if (tickets.length < 2) continue;
      [sprint, pool] = [s, tickets];
      break;
    }
    if (!sprint) pool = free(await this.jira.unassigned(input.projectKey, 40));
    if (pool.length < 2)
      throw new Error(
        `A draft needs at least two unassigned tickets, and ${input.projectKey} has ${pool.length ? "one" : "none"}. Either planning is finished or somebody is hiding them.`,
      );
    const id = `draft-${input.projectKey}`;
    const existing = await this.store.draft(id);
    if (existing && existing.phase !== "done")
      throw new Error("There is already a draft running on this project.");
    const me = await this.wallet(viewer);
    const draft = createDraft({
      id,
      title: sprint?.name ?? `${input.projectKey} backlog`,
      sprintId: sprint?.id,
      hostId: me.id,
      hostName: me.name,
      pool,
      now: this.now(),
    });
    const settings = await this.store.settings();
    let seeded = draftJoin(
      { ...draft, version: existing?.version ?? 0 },
      { id: me.id, name: me.name, kind: "human" },
      0,
      this.now(),
    );
    if (settings.demoProject === input.projectKey)
      for (const persona of DEMO_DRAFTERS)
        seeded = draftJoin(
          seeded,
          { id: persona.id, name: persona.name, kind: "demo" },
          persona.bid,
          this.now(),
        );
    const value = { ...seeded, version: (existing?.version ?? 0) + 1 };
    await this.store.commit({ drafts: [{ value, expected: existing?.version ?? 0 }] });
    return value;
  }

  async joinDraft(viewer: Viewer, input: { projectKey: string; chips: number }) {
    if (viewer.agent) throw new Error("Agents may not draft. They would pick everything.");
    return this.retry(async () => {
      const d = await this.store.draft(`draft-${input.projectKey}`);
      if (!d) throw new Error("No draft is open on this project.");
      const me = await this.wallet(viewer);
      const bid = Math.round(input.chips * PENCE);
      if (bid > me.pence) throw new Error("You cannot bid chips you do not have.");
      const next = draftJoin(d, { id: me.id, name: me.name, kind: "human" }, bid, this.now());
      await this.store.commit({
        drafts: [{ value: { ...next, version: d.version + 1 }, expected: d.version }],
      });
      return next;
    });
  }

  async startDraft(viewer: Viewer, input: { projectKey: string }) {
    const d = await this.store.draft(`draft-${input.projectKey}`);
    if (!d) throw new Error("No draft is open on this project.");
    const brier = this.brierMap((await this.form()).rows);
    const r = draftStart(d, viewer.accountId, brier, this.now(), this.ids);
    const wallets = await this.walletWrites(r.entries);
    await this.store.commit({
      drafts: [{ value: { ...r.draft, version: d.version + 1 }, expected: d.version }],
      wallets,
      entries: r.entries,
    });
    return this.runDemoTurns(input.projectKey);
  }

  async draftBan(viewer: Viewer, input: { projectKey: string; issueKey: string | null }) {
    const d = await this.store.draft(`draft-${input.projectKey}`);
    if (!d) throw new Error("No draft is open on this project.");
    const brier = this.brierMap((await this.form()).rows);
    const r = draftBan(d, viewer.accountId, input.issueKey, brier, this.now(), this.ids);
    const wallets = await this.walletWrites(r.entries);
    await this.store.commit({
      drafts: [{ value: { ...r.draft, version: d.version + 1 }, expected: d.version }],
      wallets,
      entries: r.entries,
    });
    return this.runDemoTurns(input.projectKey);
  }

  async draftPick(viewer: Viewer, input: { projectKey: string; issueKey: string }) {
    const d = await this.store.draft(`draft-${input.projectKey}`);
    if (!d) throw new Error("No draft is open on this project.");
    const brier = this.brierMap((await this.form()).rows);
    const next = draftPick(d, viewer.accountId, input.issueKey, brier, this.now());
    await this.store.commit({
      drafts: [{ value: { ...next, version: d.version + 1 }, expected: d.version }],
    });
    return this.runDemoTurns(input.projectKey);
  }

  /** Demo team members take their turns at once; when the draft ends, picks are assigned in Jira. */
  private async runDemoTurns(projectKey: string): Promise<Draft> {
    let d = (await this.store.draft(`draft-${projectKey}`))!;
    const brier = this.brierMap((await this.form()).rows);
    for (let guard = 0; guard < 200 && (d.phase === "bans" || d.phase === "picks"); guard++) {
      const who = d.order[d.turn];
      const persona = DEMO_DRAFTERS.find((p) => p.id === who);
      if (!persona) break;
      const before = d;
      if (d.phase === "bans")
        d = draftBan(
          d,
          who!,
          preferred(d, persona.taste, "ban"),
          brier,
          this.now(),
          this.ids,
        ).draft;
      else d = draftPick(d, who!, preferred(d, persona.taste, "pick")!, brier, this.now());
      d = { ...d, version: before.version + 1 };
      await this.store.commit({ drafts: [{ value: d, expected: before.version }] });
    }
    if (d.phase === "done" && !d.log.some((l) => l.text.startsWith("Assigned in Jira"))) {
      const done: string[] = [];
      for (const a of assignments(d)) {
        if (a.assigneeId.startsWith("demo:")) continue;
        await this.jira.assign(a.key, a.assigneeId).then(
          () => done.push(a.key),
          () => undefined,
        );
      }
      const before = d;
      d = {
        ...d,
        log: [
          ...d.log,
          {
            at: this.now(),
            text: `Assigned in Jira: ${done.join(", ") || "nothing"}. The demo team's picks stay on the board.`,
          },
        ],
        version: d.version + 1,
      };
      await this.store.commit({ drafts: [{ value: d, expected: before.version }] });
    }
    await this.ports.bus.publish("pit-floor", { draft: d.id }).catch(() => undefined);
    return d;
  }

  async draftView(projectKey: string) {
    return this.store.draft(`draft-${projectKey}`);
  }

  // ---------------------------------------------------------------- naming rights

  async nameRelease(viewer: Viewer, input: { versionId: string; name: string }) {
    const { namingRights } = await this.form();
    if (namingRights !== viewer.accountId)
      throw new Error(
        "Naming rights belong to the best forecaster on the form guide. Keep betting, and betting well.",
      );
    const v = await this.jira.version(input.versionId);
    if (!v) throw new Error("No such release.");
    if (v.released)
      throw new Error("That release has shipped under its own name. Too late for poetry.");
    const name = validReleaseName(input.name);
    await this.jira.renameVersion(v.id, name);
    return { versionId: v.id, name };
  }

  // ---------------------------------------------------------------- the books

  /** Rebuilds every wallet from the journal and checks the whole ledger sums to zero. */
  async audit() {
    const [journal, wallets, bounties, potatoes] = await Promise.all([
      this.store.journal(),
      this.store.wallets(),
      this.store.bounties(),
      this.store.potatoes(),
    ]);
    const stored: Record<string, number> = Object.fromEntries(
      wallets.map((w) => [walletAccount(w.id), w.pence]),
    );
    for (const b of bounties)
      stored[escrow(`bounty:${b.id}`)] = b.status === "open" ? bountyTotal(b) : 0;
    for (const p of potatoes) stored[escrow(`potato:${p.id}`)] = p.status === "offered" ? p.fee : 0;
    const r = reconcile(journal, stored);
    return {
      ...r,
      entries: journal.length,
      wallets: wallets.length,
      line: r.balanced
        ? `The books balance to the penny across ${journal.length} entries. Nobody is more surprised than us.`
        : `The books are out by ${r.total} pence. Someone has some explaining to do.`,
    };
  }

  async settings(): Promise<Settings> {
    return this.store.settings();
  }

  async saveSettings(input: Partial<Settings>) {
    const current = await this.store.settings();
    const clean = (xs: unknown) =>
      Array.isArray(xs)
        ? [
            ...new Set(
              xs
                .map(String)
                .map((s) => s.trim().toUpperCase())
                .filter((s) => /^[A-Z][A-Z0-9_]{0,19}$/.test(s)),
            ),
          ]
        : undefined;
    const next: Settings = {
      ...current,
      autoProjects: clean(input.autoProjects) ?? current.autoProjects,
      zombieProjects: clean(input.zombieProjects) ?? current.zombieProjects,
      flash: typeof input.flash === "boolean" ? input.flash : current.flash,
      timeZone:
        typeof input.timeZone === "string" && validZone(input.timeZone)
          ? input.timeZone
          : current.timeZone,
    };
    await this.store.commit({ settings: next });
    return next;
  }

  /** For agents: the open books, the widest inside views first. */
  async board(input: { issueKey?: string; limit?: number }): Promise<MarketCard[]> {
    const all = await this.visible(await this.store.markets());
    return all
      .filter(
        (m) => m.status === "open" && (!input.issueKey || m.subject.issueKey === input.issueKey),
      )
      .map((m) => card(m))
      .sort((a, b) => Math.abs(b.inside.points) - Math.abs(a.inside.points))
      .slice(0, Math.min(20, Math.max(1, input.limit ?? 8)))
      .map((c) => ({ ...c, spark: [] }));
  }

  async commitRaw(change: Commit) {
    await this.store.commit(change);
  }
}

/** The demo team's draft personalities. */
export const DEMO_DRAFTERS = [
  {
    id: "demo:priya",
    name: "Priya",
    bid: 40 * PENCE,
    taste: { likes: ["flaky", "test", "retry", "payment"], dislikes: ["pdf", "colour"] },
  },
  {
    id: "demo:tom",
    name: "Tom",
    bid: 15 * PENCE,
    taste: { likes: ["colour", "picker", "button", "ui"], dislikes: ["gerald", "cron", "migrate"] },
  },
  {
    id: "demo:dev",
    name: "Dev",
    bid: 25 * PENCE,
    taste: { likes: ["alert", "cron", "gerald", "migrate"], dislikes: ["pdf", "copy"] },
  },
];

export type RoomAnswer = {
  who: string;
  side: "back" | "lay";
  chips: number;
  text: string;
  percent: number;
};

/** How much of a real project opens at once: the nearest deadlines first, inside Forge's 25 seconds. */
export const SHOP = { work: 60, releases: 3, parallel: 5, budgetMs: 11_000 };

export type ShopReport = {
  projectKey: string;
  /** Books opened by this call. */
  opened: number;
  /** Books open on the project now, by kind. */
  work: number;
  releases: number;
  sprints: number;
  /** Open work items with no due date. */
  undated: number;
  finished: boolean;
  line: string;
};

const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;

export function shopLine(r: ShopReport): string {
  if (r.work + r.releases + r.sprints === 0)
    return `Nothing on ${r.projectKey} has a date on it, so there is nothing to be late for. Give one work item a due date, or start a sprint with an end date, and the shop opens.`;
  const on = [
    many(r.work, "work item"),
    ...(r.releases ? [many(r.releases, "release")] : []),
    ...(r.sprints ? [many(r.sprints, "sprint")] : []),
  ].join(", ");
  return `Open for business on ${r.projectKey}: ${on}.${r.undated ? ` ${many(r.undated, "open ticket has", "open tickets have")} no due date. The Pit admires the honesty.` : ""}`;
}

/** Breaks a trader can take, in hours. */
export const BREAKS = [1, 24, 168];

/** The next Monday 00:00 UTC, when the weekly float lands. */
export function nextMonday(now: string): string {
  const d = new Date(now);
  const day = d.getUTCDay();
  const ahead = (8 - day) % 7 || 7;
  return new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + ahead),
  ).toISOString();
}

export type AccaView = Acca & { name: string; odds: string; returns: number; maxReturn: number };

export function accaView(a: Acca): AccaView {
  return {
    ...a,
    name: accaLegs(a.legs.length),
    odds: accaOdds(a.decimal),
    returns: Math.min(ACCA.maxReturn, Math.floor(a.pence * a.decimal)),
    maxReturn: ACCA.maxReturn,
  };
}
