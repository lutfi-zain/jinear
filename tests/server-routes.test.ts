import type { PluginEvent, PluginEventName, PluginStorage, ServerContext } from "@kaneo/plugin-sdk/server";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { describe, expect, it } from "vitest";
import { todayUtc } from "../src/shared/dates";
import serverPlugin from "../src/server";

type MemEntry = { value: unknown; updatedAt: string };

function createMemoryStorage(): PluginStorage & { raw: Map<string, MemEntry>; failNextSet: boolean } {
  const raw = new Map<string, MemEntry>();
  const store: PluginStorage & { raw: Map<string, MemEntry>; failNextSet: boolean } = {
    raw,
    failNextSet: false,
    async get<T>(key: string) {
      return raw.get(key)?.value as T | undefined;
    },
    async set(key: string, value: unknown) {
      if (store.failNextSet) {
        store.failNextSet = false;
        throw new Error("simulated db failure");
      }
      raw.set(key, { value, updatedAt: new Date().toISOString() });
    },
    async delete(key: string) {
      raw.delete(key);
    },
    async list<T>(options?: { prefix?: string; limit?: number }) {
      const prefix = options?.prefix ?? "";
      const limit = options?.limit ?? 1000;
      const keys = [...raw.keys()].filter((k) => k.startsWith(prefix)).sort();
      return keys.slice(0, limit).map((key) => ({
        key,
        value: raw.get(key)!.value as T,
        updatedAt: raw.get(key)!.updatedAt,
      }));
    },
  };
  return store;
}

function createTestHarness() {
  const routes = new Hono<{ Variables: { userId: string; workspaceId: string } }>();
  const storages = new Map<string, ReturnType<typeof createMemoryStorage>>();
  const getStorage = (wsId: string) => {
    let s = storages.get(wsId);
    if (!s) {
      s = createMemoryStorage();
      storages.set(wsId, s);
    }
    return s;
  };
  const warnings: unknown[][] = [];
  const errors: unknown[][] = [];
  const handlers = new Map<PluginEventName, Array<(event: never) => void | Promise<void>>>();

  let currentUser = { userId: "u-member", role: "member" as "admin" | "member" | "viewer" };

  const kaneo = {
    plugin: { id: "agile", version: "0.1.0" },
    options: {},
    log: {
      info: () => {},
      warn: (...args: unknown[]) => warnings.push(args),
      error: (...args: unknown[]) => errors.push(args),
    },
    routes,
    webhooks: new Hono(),
    guard: {
      workspace: (_param = "workspaceId", perms?: { workspace?: string[]; task?: string[] }) => {
        return async (c: { set: (k: string, v: string) => void; req: { param: (p: string) => string | undefined } }, next: () => Promise<void>) => {
          const wsId = c.req.param(_param) ?? "ws-1";
          if (currentUser.role === "viewer" && (perms?.task?.includes("update") || perms?.workspace?.includes("manage_settings"))) {
            throw new HTTPException(403, { message: "Forbidden" });
          }
          if (currentUser.role !== "admin" && perms?.workspace?.includes("manage_settings")) {
            throw new HTTPException(403, { message: "Manage settings required" });
          }
          c.set("userId", currentUser.userId);
          c.set("workspaceId", wsId);
          await next();
        };
      },
      project: (_param = "projectId") => {
        return async (c: { set: (k: string, v: string) => void }, next: () => Promise<void>) => {
          c.set("userId", currentUser.userId);
          c.set("workspaceId", "ws-1");
          await next();
        };
      },
      task: (_param = "taskId", perms?: { task?: string[] }) => {
        return async (c: { set: (k: string, v: string) => void }, next: () => Promise<void>) => {
          if (currentUser.role === "viewer" && perms?.task?.includes("update")) {
            throw new HTTPException(403, { message: "Forbidden" });
          }
          c.set("userId", currentUser.userId);
          c.set("workspaceId", "ws-1");
          await next();
        };
      },
    },
    on<E extends PluginEventName>(event: E, handler: (e: PluginEvent<E>) => void | Promise<void>) {
      const list = handlers.get(event) ?? [];
      list.push(handler as (event: never) => void | Promise<void>);
      handlers.set(event, list);
    },
    storage: getStorage,
    settings: async () => ({
      workingDays: ["mon", "tue", "wed", "thu", "fri"],
      dailyCapacityDays: 1,
      mirrorCustomFields: false,
    }),
    enabledWorkspaces: async () => ["ws-1"],
    schedule: () => {},
  } as unknown as ServerContext<unknown, typeof serverPlugin.settings>;

  serverPlugin.setup(kaneo);

  return {
    routes,
    getStorage,
    warnings,
    errors,
    setUser(userId: string, role: "admin" | "member" | "viewer") {
      currentUser = { userId, role };
    },
    async emit<E extends PluginEventName>(event: E, payload: Omit<PluginEvent<E>, "type">) {
      for (const h of handlers.get(event) ?? []) {
        await h({ ...payload, type: event } as never);
      }
    },
  };
}

describe("server routes, locks, RBAC & events", () => {
  it("handles task effort, optimistic 409 conflict, daily log validation, and PATCH clamping", async () => {
    const h = createTestHarness();
    const today = todayUtc();

    // Put effort
    const res1 = await h.routes.request("/projects/proj-1/tasks/t1/effort", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ planDays: 2.5, expectedUpdatedAt: null }),
    });
    expect(res1.status).toBe(200);
    const body1 = (await res1.json()) as { record: { planDays: number; updatedAt: string } };
    expect(body1.record.planDays).toBe(2.5);

    // Stale expectedUpdatedAt -> 409
    const stale = await h.routes.request("/projects/proj-1/tasks/t1/effort", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ planDays: 3, expectedUpdatedAt: "1999-01-01T00:00:00.000Z" }),
    });
    expect(stale.status).toBe(409);

    // Invalid calendar date -> 400
    const badDate = await h.routes.request("/projects/proj-1/tasks/t1/daily/2026-02-30", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ actualDays: 1, note: "bad", isBlocker: false }),
    });
    expect(badDate.status).toBe(400);

    // Concurrent PATCH clamping [0, 3]
    await Promise.all([
      h.routes.request(`/projects/proj-1/tasks/t1/daily/${today}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deltaActualDays: 2.5 }),
      }),
      h.routes.request(`/projects/proj-1/tasks/t1/daily/${today}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deltaActualDays: 2.5 }),
      }),
    ]);

    const batchRes = await h.routes.request("/projects/proj-1/summary/batch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ taskIds: ["t1"] }),
    });
    expect(batchRes.status).toBe(200);
    const batch = (await batchRes.json()) as {
      tasks: Record<string, { dailyLogs: Record<string, { actualDays: number }> }>;
    };
    expect(batch.tasks.t1?.dailyLogs[today]?.actualDays).toBe(3);
  });

  it("enforces Restricted Mode 403-before-404/409 ordering on leave decisions and holiday admin gates", async () => {
    const h = createTestHarness();
    const today = todayUtc();

    // Member creates waiting_approval leave
    h.setUser("u-rama", "member");
    const createRes = await h.routes.request("/workspaces/ws-1/timeoff", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "full_day",
        userId: "u-rama",
        memberName: "Rama S.",
        startDate: today,
        endDate: today,
        note: "Personal",
      }),
    });
    expect(createRes.status).toBe(201);
    const { record: leave } = (await createRes.json()) as { record: { id: string } };

    // Non-admin cannot enable approver restriction
    const nonAdminApprovers = await h.routes.request("/workspaces/ws-1/approvers", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ restrictLeaveApprovers: true, approverUserIds: ["u-lead"] }),
    });
    expect(nonAdminApprovers.status).toBe(403);

    // Admin enables Restricted Mode with u-lead
    h.setUser("u-admin", "admin");
    const adminApprovers = await h.routes.request("/workspaces/ws-1/approvers", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ restrictLeaveApprovers: true, approverUserIds: ["u-lead"] }),
    });
    expect(adminApprovers.status).toBe(200);

    // Unauthorized member gets 403 even for nonexistent leaveId (403 before 404!)
    h.setUser("u-rama", "member");
    const probeRes = await h.routes.request("/workspaces/ws-1/timeoff/2026-12_doesnotexist/decision", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ decision: "approved" }),
    });
    expect(probeRes.status).toBe(403);

    // Designated approver u-lead approves
    h.setUser("u-lead", "member");
    const approveRes = await h.routes.request(`/workspaces/ws-1/timeoff/${leave.id}/decision`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ decision: "approved" }),
    });
    expect(approveRes.status).toBe(200);

    // Non-admin/non-approver cannot delete approved leave
    h.setUser("u-rama", "member");
    const delForbidden = await h.routes.request(`/workspaces/ws-1/timeoff/${leave.id}`, {
      method: "DELETE",
    });
    expect(delForbidden.status).toBe(403);

    // Admin creates and deletes holiday
    h.setUser("u-admin", "admin");
    const holCreate = await h.routes.request("/workspaces/ws-1/holidays", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ startDate: today, note: "Team Holiday" }),
    });
    expect(holCreate.status).toBe(201);
    const { record: hol } = (await holCreate.json()) as { record: { id: string } };
    const holDel = await h.routes.request(`/workspaces/ws-1/holidays/${hol.id}`, {
      method: "DELETE",
    });
    expect(holDel.status).toBe(200);
  });

  it("propagates STORAGE_ERROR 500 and handles project.moved, task.moved, and task.deleted", async () => {
    const h = createTestHarness();
    h.getStorage("ws-1").failNextSet = true;
    const errRes = await h.routes.request("/projects/proj-1/tasks/t1/effort", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ planDays: 1 }),
    });
    expect(errRes.status).toBe(500);
    expect((await errRes.json()) as { code: string }).toMatchObject({ code: "STORAGE_ERROR" });

    // Seed effort in ws-1/proj-1
    await h.routes.request("/projects/proj-1/tasks/t1/effort", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ planDays: 4 }),
    });

    // task.moved proj-1 -> proj-2
    await h.emit("task.moved", {
      workspaceId: "ws-1",
      projectId: "proj-2",
      taskId: "t1",
      fromProjectId: "proj-1",
      toProjectId: "proj-2",
      actorId: "u-admin",
    });
    expect(await h.getStorage("ws-1").get("task:project:proj-1:task:t1")).toBeUndefined();
    expect(await h.getStorage("ws-1").get("task:project:proj-2:task:t1")).toBeDefined();

    // project.moved ws-1 -> ws-2
    await h.emit("project.moved", {
      workspaceId: "ws-2",
      projectId: "proj-2",
      fromWorkspaceId: "ws-1",
      toWorkspaceId: "ws-2",
      actorId: "u-admin",
    });
    expect(await h.getStorage("ws-1").get("task:project:proj-2:task:t1")).toBeUndefined();
    expect(await h.getStorage("ws-2").get("task:project:proj-2:task:t1")).toBeDefined();

    // task.deleted in ws-2
    await h.emit("task.deleted", {
      workspaceId: "ws-2",
      projectId: "proj-2",
      taskId: "t1",
      title: "T1",
      actorId: "u-admin",
    });
    expect(await h.getStorage("ws-2").get("task:project:proj-2:task:t1")).toBeUndefined();
  });
});
