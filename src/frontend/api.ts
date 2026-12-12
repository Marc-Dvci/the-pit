/** One way to call The Pit from a screen, on a Jira site or in the public replay. */
import { onReplayChange, replayCall } from "./replay";

export const isForge =
  typeof window !== "undefined" &&
  /\.atlassian-dev\.net$/.test(window.location.hostname) &&
  window.parent !== window &&
  !new URLSearchParams(window.location.search).has("replay");

type Reply<T> = { ok: true; data: T } | { ok: false; error: string };

export async function call<T>(
  method: string,
  args: Record<string, unknown> = {},
  issueKey?: string,
): Promise<T> {
  if (!isForge) return replayCall<T>(method, args, issueKey);
  const { invoke } = await import("@forge/bridge");
  const reply = (await invoke<Reply<T>>("call", { method, args })) as Reply<T>;
  if (!reply.ok) throw new Error(reply.error);
  return reply.data;
}

/** Calls back whenever any trade, settlement, potato or draft move happens anywhere on the site. */
export async function onFloorChange(fn: () => void): Promise<() => void> {
  if (!isForge) {
    const off = onReplayChange(fn);
    return () => void off();
  }
  const { realtime } = await import("@forge/bridge");
  const sub = await realtime.subscribeGlobal("pit-floor", () => fn());
  return () => void sub.unsubscribe();
}

export type Surface = { kind: "floor" | "panel" | "paper" | "admin"; issueKey?: string };

export async function surface(): Promise<Surface> {
  if (!isForge) {
    const hash = window.location.hash.replace(/^#\/?/, "");
    const [kind, key] = hash.split("/");
    if (kind === "panel") return { kind: "panel", issueKey: key || "BRL-1" };
    if (kind === "admin") return { kind: "admin" };
    if (kind === "paper") return { kind: "paper" };
    return { kind: "floor" };
  }
  const { view } = await import("@forge/bridge");
  const ctx = (await view.getContext()) as {
    moduleKey?: string;
    extension?: { issue?: { key?: string } };
  };
  if (ctx.moduleKey === "pit-panel") return { kind: "panel", issueKey: ctx.extension?.issue?.key };
  if (ctx.moduleKey === "pit-gadget") return { kind: "paper" };
  if (ctx.moduleKey === "pit-get-started" || ctx.moduleKey === "pit-admin")
    return { kind: "admin" };
  return { kind: "floor" };
}

/** The back office: Jira settings > Apps > The Pit, found from this app's own extension id. */
export async function openBackOffice() {
  if (!isForge) {
    window.location.hash = "#/admin";
    return;
  }
  const { view, router } = await import("@forge/bridge");
  const ctx = (await view.getContext()) as { localId?: string; environmentId?: string };
  const m = /extension\/([0-9a-f-]{36})\/([0-9a-f-]{36})\//.exec(ctx.localId ?? "");
  if (m) await router.open(`/jira/settings/apps/${m[1]}/${m[2]}`);
}

export async function openIssue(key: string) {
  if (!isForge) {
    window.location.hash = `#/panel/${key}`;
    return;
  }
  const { router } = await import("@forge/bridge");
  await router.open(`/browse/${key}`);
}
