/**
 * Forge entry points: the resolver behind every screen, the Jira triggers that settle books, the
 * hourly sweep, and the actions Rovo agents and MCP clients call as tools.
 */
import Resolver from "@forge/resolver";
import { publishGlobal } from "@forge/realtime";
import { Pit } from "./app/pit";
import type { Ports, Viewer } from "./app/ports";
import { ForgeJira } from "./forge/jira";
import { ForgeStore } from "./forge/store";
import { demoStart, demoStatus, demoStep } from "./forge/demoLoader";
import type { Side } from "./core/model";
import { dispatch } from "./app/dispatch";

type Context = {
  accountId?: string;
  principal?: { accountId?: string };
  extension?: { issue?: { key?: string } };
};

const store = new ForgeStore();

function ports(mode: "user" | "app"): Ports {
  return {
    store,
    jira: new ForgeJira(mode, async () => (await store.settings()).timeZone ?? "UTC"),
    bus: {
      publish: async (channel, payload) => {
        try {
          await publishGlobal(channel, payload);
        } catch (e) {
          console.warn(`Realtime publish on ${channel} failed: ${(e as Error).message}`);
          throw e;
        }
      },
    },
    clock: { now: () => new Date().toISOString() },
    ids: () => crypto.randomUUID(),
  };
}

const pit = (mode: "user" | "app" = "user") => new Pit(ports(mode));

function viewer(context: Context, agent = false): Viewer {
  const accountId = context.principal?.accountId ?? context.accountId;
  if (!accountId)
    throw new Error("The Pit needs to know who you are. Sign in to Jira and try again.");
  return { accountId, agent };
}

const str = (x: unknown, what: string) => {
  if (typeof x !== "string" || !x.trim()) throw new Error(`${what} is required`);
  return x.trim();
};

const resolver = new Resolver();
type Req = { payload: Record<string, unknown>; context: Context };

resolver.define("call", async (req) => {
  const { payload, context } = req as unknown as Req;
  const method = String(payload.method ?? "");
  const args = (payload.args ?? {}) as Record<string, unknown>;
  try {
    if (method === "demo-status") return { ok: true, data: await demoStatus() };
    if (method === "demo-start")
      return { ok: true, data: await demoStart(str(args.projectKey, "The project")) };
    if (method === "demo-step")
      return {
        ok: true,
        data: await demoStep(store, { accountId: viewer(context).accountId }, () =>
          pit("app").chalkOdds(),
        ),
      };
    const mode = method === "sweep" ? "app" : "user";
    const p = ports(mode);
    const data = await dispatch(
      new Pit(p),
      p.jira,
      viewer(context),
      method,
      args,
      context.extension?.issue?.key,
    );
    return { ok: true, data };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
});

export const handler = resolver.getDefinitions();

// ------------------------------------------------------------------ Jira events

type IssueEvent = { eventType?: string; issue?: { key?: string } };
export async function onIssue(event: IssueEvent) {
  const key = event.issue?.key;
  if (!key) return;
  const p = pit("app");
  if (event.eventType === "avi:jira:created:issue") await p.onIssueCreated(key);
  await p.onIssueChanged(key);
}

export async function onVersion(event: { version?: { id?: string | number } }) {
  if (event.version?.id !== undefined) await pit("app").onVersionChanged(String(event.version.id));
}

export async function onSprint(event: { sprint?: { id?: number } }) {
  if (event.sprint?.id !== undefined) await pit("app").onSprintClosed(Number(event.sprint.id));
}

export async function sweep() {
  await pit("app").sweep();
}

// ------------------------------------------------------------------ Rovo and MCP actions

type ActionPayload = Record<string, unknown> & { context?: { jira?: { issueKey?: string } } };
type ActionContext = Context;

/** Actions answer with a readable error the agent can relay instead of failing the invocation. */
const action =
  (fn: (p: ActionPayload, v: Viewer) => Promise<unknown>) =>
  async (payload: ActionPayload, context: ActionContext) => {
    try {
      return await fn(payload ?? {}, viewer(context ?? {}, true));
    } catch (e) {
      return { error: (e as Error).message };
    }
  };

const issueFrom = (p: ActionPayload) =>
  (typeof p.issueKey === "string" && p.issueKey.trim()
    ? p.issueKey.trim().toUpperCase()
    : undefined) ?? p.context?.jira?.issueKey;

export const quoteAction = action(async (p, v) => {
  const key = issueFrom(p);
  if (key || p.marketId) {
    const view = await pit().market(v, {
      issueKey: key,
      marketId: p.marketId as string | undefined,
    });
    if (!view.market) return { message: `There is no book on ${key} yet.`, canOpen: view.canOpen };
    const m = view.market;
    return {
      question: m.question,
      odds: m.outcomes.map((o) => ({
        outcome: o.label,
        percent: o.percent,
        fractional: o.odds,
        clive: Math.round(o.house * 100),
      })),
      insideView: m.inside,
      clive: m.houseNote,
      earlyWarning: m.earlyWarning,
      filings: m.filings.slice(0, 5).map((f) => ({ at: f.at, text: f.text })),
      yourPosition: m.position,
      marketId: m.id,
    };
  }
  const board = await pit().board({ limit: Number(p.limit ?? 8) });
  return board.map((m) => ({
    marketId: m.id,
    question: m.question,
    workItem: m.issueKey ?? null,
    odds: m.outcomes.map((o) => `${o.label} ${o.percent}% (${o.odds})`).join(", "),
    insideView: m.inside.line,
    points: m.inside.points,
  }));
});

export const betAction = action(async (p, v) => {
  let marketId = typeof p.marketId === "string" ? p.marketId : undefined;
  const key = issueFrom(p);
  if (!marketId && key) {
    const view = await pit().market(v, { issueKey: key });
    marketId = view.market?.id;
  }
  if (!marketId) throw new Error("Name a work item with a book on it, or a market ID.");
  const side = String(p.side ?? "back").toLowerCase();
  if (side !== "back" && side !== "lay") throw new Error("Side is back or lay.");
  const r = await pit().bet(v, {
    marketId,
    side: side as Side,
    outcome: p.outcome === undefined ? undefined : Number(p.outcome),
    chips: Number(p.chips ?? 10),
  });
  return { slip: r.slip, wallet: r.me.chips, trader: r.me.name };
});

export const openAction = action(async (p, v) => {
  const key = issueFrom(p);
  if (!key) throw new Error("Name the work item to open a book on.");
  return pit().openDue(v, key);
});

/** The front page for an agent: the lead, the work to chase with who to ask, and the release. */
export const paperAction = action(async (_p, v) => {
  const p = await pit().paper(v);
  return {
    headline: p.lead?.headline ?? null,
    lead: p.lead && {
      workItem: p.lead.name,
      percent: p.lead.percent,
      fractional: p.lead.odds,
      clive: p.lead.clive,
      story: p.lead.body,
    },
    notFlaggedInJira: p.chase.map((c) => ({
      workItem: c.issueKey,
      summary: c.summary,
      percent: c.percent,
      clive: c.clive,
      closesAt: c.closesAt,
      whoToAsk: c.ask,
    })),
    justFlagged: p.stopPress,
    release: p.outlook,
    standup: p.standup,
  };
});

export const flagAction = action(async (p, v) => {
  const key = issueFrom(p);
  if (!key) throw new Error("Name the work item to flag.");
  return pit().raiseFlag(v, { issueKey: key });
});

export const formAction = action(async (p) => {
  const { rows, namingRights } = await pit().form();
  return {
    namingRights,
    table: rows.slice(0, Math.min(25, Math.max(1, Number(p.limit) || 10))).map((r) => ({
      name: r.name,
      kind: r.kind,
      settled: r.settled,
      brier: r.brier,
      pnlChips: Math.round(r.pnl / 100),
      insiderTrades: r.insiderTrades,
    })),
  };
});
