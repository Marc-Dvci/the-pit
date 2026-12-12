/** The one resolver behind every screen: what it lets through, and what it keeps for Jira admins. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryStore } from "../src/app/memory";

const api = await vi.hoisted(async () => {
  const { ApiFake } = await import("./forge-fakes");
  const real = await vi.importActual<typeof import("@forge/api")>("@forge/api");
  return new ApiFake(real.route);
});
const held = vi.hoisted(() => ({ store: null as unknown, call: null as unknown }));
vi.mock("@forge/api", () => api.module());
vi.mock("@forge/realtime", () => ({ publishGlobal: async () => undefined }));
vi.mock("../src/forge/store", () => ({
  ForgeStore: class {
    constructor() {
      held.store = new MemoryStore();
      return held.store as object;
    }
  },
}));
vi.mock("../src/forge/demoLoader", () => ({
  clearShop: async () => ({ finished: true }),
  demoStart: async (projectKey: string) => ({ step: 0, projectKey }),
  demoStatus: async () => ({ state: null, steps: [], own: 0 }),
  demoStep: async () => ({ step: 1 }),
}));
vi.mock("@forge/resolver", () => ({
  default: class {
    define(_name: string, fn: unknown) {
      held.call = fn;
    }
    getDefinitions() {
      return {};
    }
  },
}));
await import("../src/index");

const call = (method: string, args: object = {}) =>
  (held.call as (r: object) => Promise<{ ok: boolean; data?: unknown; error?: string }>)({
    payload: { method, args },
    context: { accountId: "acc-1" },
  });
const admin = (havePermission: boolean) =>
  api.on("GET", "/rest/api/3/mypermissions?permissions=ADMINISTER", {
    body: { permissions: { ADMINISTER: { havePermission } } },
  });

beforeEach(() => api.reset());

describe("the back office door", () => {
  it.each([
    ["demo-start", { projectKey: "TRY" }],
    ["clear-shop", {}],
    ["save-settings", { autoProjects: ["OPS"] }],
  ])("keeps %s for Jira admins", async (method, args) => {
    admin(false);
    expect(await call(method, args)).toEqual({
      ok: false,
      error: "That is a back office job, and the back office is for Jira admins. Nice try.",
    });
    expect((held.store as MemoryStore) && (await call("settings")).data).toMatchObject({
      autoProjects: [],
    });
  });

  it("opens for one", async () => {
    admin(true);
    expect(await call("clear-shop")).toEqual({ ok: true, data: { finished: true } });
  });

  it("leaves everything else unlocked", async () => {
    expect(await call("demo-status")).toMatchObject({ ok: true });
    expect(await call("settings")).toMatchObject({ ok: true, data: { flash: true } });
  });
});

describe("a colleague Forge has not met", () => {
  it("gets Forge's own Allow access screen, so that one error is passed on whole", async () => {
    api.on("GET", /project\/search/, () => {
      throw Object.assign(new Error("Authentication Required"), {
        name: "NEEDS_AUTHENTICATION_ERR",
      });
    });
    await expect(call("projects")).rejects.toMatchObject({ name: "NEEDS_AUTHENTICATION_ERR" });
  });
});

describe("a method nobody wrote", () => {
  it("is answered politely", async () => {
    expect(await call("print-money")).toEqual({
      ok: false,
      error: 'The Pit does not know "print-money"',
    });
  });
});
