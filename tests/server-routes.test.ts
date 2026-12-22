import type { PluginEvent, PluginEventName, PluginStorage, ServerContext } from "@kaneo/plugin-sdk/server";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { describe, expect, it } from "vitest";
import serverPlugin from "../src/server";
import { todayUtc } from "../src/shared/dates";
import { MAX_SHARED_VIEWS, type SavedViewConfig, type TaskEffortDocument } from "../src/shared/schemas";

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
    plugin: { id: "kaneo-plugin-agile", version: "0.1.0" },
    options: {},
    log: {
      info: () => {},
      warn: (...args: unknown[]) => warnings.push(args),
      error: (...args: unknown[]) => errors.push(args),
    },
    routes,
    webhooks: new Hono(),
    guard: {
      workspace: (param = "workspaceId", perms?: { workspace?: string[]; task?: string[] }) => {
        return async (
          c: { set: (k: string, v: string) => void; req: { param: (p: string) => string | undefined } },
          next: () => Promise<void>,
        ) => {
          const wsId = c.req.param(param);
          if (!wsId) {
            throw new HTTPException(400, { message: `Missing param ${param}` });
          }
          if (
            currentUser.role === "viewer" &&
            (perms?.task?.includes("update") || perms?.workspace?.includes("manage_settings"))
          ) {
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
      project: (param = "projectId") => {
        return async (
          c: { set: (k: string, v: string) => void; req: { param: (p: string) => string | undefined } },
          next: () => Promise<void>,
        ) => {
          if (!c.req.param(param)) {
            throw new HTTPException(400, { message: `Missing param ${param}` });
          }
          c.set("userId", currentUser.userId);
          c.set("workspaceId", "ws-1");
          await next();
        };
      },
      task: (
        param = "taskId",
        perms?: { workspace?: string[]; task?: string[] },
        opts?: { projectParam?: string },
      ) => {
        return async (
          c: { set: (k: string, v: string) => void; req: { param: (p: string) => string | undefined } },
          next: () => Promise<void>,
        ) => {
          if (!c.req.param(param)) {
            throw new HTTPException(400, { message: `Missing param ${param}` });
          }
          if (opts?.projectParam && !c.req.param(opts.projectParam)) {
            throw new HTTPException(400, { message: `Missing param ${opts.projectParam}` });
          }
          if (
            currentUser.role === "viewer" &&
            (perms?.task?.includes("update") || perms?.workspace?.includes("manage_settings"))
          ) {
            throw new HTTPException(403, { message: "Forbidden" });
          }
          if (currentUser.role !== "admin" && perms?.workspace?.includes("manage_settings")) {
            throw new HTTPException(403, { message: "Manage settings required" });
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

const VALID_PIVOT_CONFIG: SavedViewConfig = {
  mode: "pivot",
  rows: "assignee",
  cols: "label",
  metrics: ["logged", "timeoff", "capacity_delta"],
  filters: {
    projectIds: [],
    assigneeIds: [],
    statusSlugs: [],
    labelNames: [],
    from: "2026-08-01",
    to: "2026-12-31",
  },
  inheritParentLabels: true,
  labelFilter: { names: ["product-dev"] },
  includeTimeOffRows: true,
};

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

    // Concurrent PATCH clamping [0, 3] -> stored in worklogs[today]["u-member"] and dailyLogs[today] retired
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
      tasks: Record<string, TaskEffortDocument>;
    };
    expect(batch.tasks.t1?.worklogs?.[today]?.["u-member"]?.actualDays).toBe(3);
    expect(batch.tasks.t1?.dailyLogs[today]).toBeUndefined();
  });

  it("supports multi-user worklogs (>3d), task-bound admin auth, worklog-first planUpdatedAt null save, legacy materialization, and decoupled PUT /daily", async () => {
    const h = createTestHarness();
    const today = todayUtc();

    // 1. Brand-new task receives a worklog FIRST -> planUpdatedAt is null
    h.setUser("user-rs", "member");
    const wl1 = await h.routes.request(`/projects/proj-prc/tasks/task-prc-14/worklogs/${today}/user-rs`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ actualDays: 2.0, note: "Parser", isBlocker: false, expectedEntryUpdatedAt: null }),
    });
    expect(wl1.status).toBe(200);
    const wl1Body = (await wl1.json()) as { record: TaskEffortDocument };
    expect(wl1Body.record.planUpdatedAt).toBeNull();

    // First-time PUT /effort with expectedUpdatedAt: null MUST succeed and preserve worklogs!
    const eff1 = await h.routes.request("/projects/proj-prc/tasks/task-prc-14/effort", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ planDays: 5.0, expectedUpdatedAt: null }),
    });
    expect(eff1.status).toBe(200);
    const eff1Body = (await eff1.json()) as { record: TaskEffortDocument };
    expect(eff1Body.record.planDays).toBe(5.0);
    expect(eff1Body.record.planUpdatedAt).toBeTruthy();
    expect(eff1Body.record.worklogs?.[today]?.["user-rs"]?.actualDays).toBe(2.0);

    // 2. Non-admin cannot write/delete another user's worklog (403)
    h.setUser("user-dk", "member");
    const forbidden = await h.routes.request(
      `/projects/proj-prc/tasks/task-prc-14/worklogs/${today}/user-rs`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ actualDays: 1.0, note: "Hijack", isBlocker: false }),
      },
    );
    expect(forbidden.status).toBe(403);

    // 3. Second collaborator logs 1.5d on same date -> total 3.5d (>3d valid!)
    const wl2 = await h.routes.request(`/projects/proj-prc/tasks/task-prc-14/worklogs/${today}/user-dk`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ actualDays: 1.5, note: "QA", isBlocker: false, expectedEntryUpdatedAt: null }),
    });
    expect(wl2.status).toBe(200);

    // 4. Task-bound Workspace Admin can edit & delete another user's worklog
    h.setUser("u-admin", "admin");
    const adminEdit = await h.routes.request(
      `/projects/proj-prc/tasks/task-prc-14/worklogs/${today}/user-dk`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ actualDays: 1.0, note: "Admin adjust", isBlocker: false }),
      },
    );
    expect(adminEdit.status).toBe(200);
    const adminEditBody = (await adminEdit.json()) as { record: TaskEffortDocument };
    const dkTs = adminEditBody.record.worklogs?.[today]?.["user-dk"]?.updatedAt!;

    // Stale DELETE query timestamp -> 409
    const staleDel = await h.routes.request(
      `/projects/proj-prc/tasks/task-prc-14/worklogs/${today}/user-dk?expectedEntryUpdatedAt=1999-01-01T00:00:00.000Z`,
      { method: "DELETE" },
    );
    expect(staleDel.status).toBe(409);

    // Valid DELETE removes only user-dk, preserving user-rs
    const validDel = await h.routes.request(
      `/projects/proj-prc/tasks/task-prc-14/worklogs/${today}/user-dk?expectedEntryUpdatedAt=${encodeURIComponent(dkTs)}`,
      { method: "DELETE" },
    );
    expect(validDel.status).toBe(200);
    const delBody = (await validDel.json()) as { record: TaskEffortDocument };
    expect(delBody.record.worklogs?.[today]?.["user-dk"]).toBeUndefined();
    expect(delBody.record.worklogs?.[today]?.["user-rs"]?.actualDays).toBe(2.0);

    // Prototype key userId rejected with 400
    const protoRes = await h.routes.request(
      `/projects/proj-prc/tasks/task-prc-14/worklogs/${today}/__proto__`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ actualDays: 1, note: "", isBlocker: false }),
      },
    );
    expect(protoRes.status).toBe(400);

    // 5. Legacy V1 dailyLogs materializes BEFORE concurrency check and backfills planUpdatedAt
    const legacyTs = "2026-12-18T09:00:00.000Z";
    await h.getStorage("ws-1").set("task:project:proj-med:task:task-med-19", {
      planDays: 3,
      dailyLogs: {
        "2026-12-18": {
          actualDays: 1.0,
          note: "Legacy",
          isBlocker: false,
          updatedAt: legacyTs,
          updatedBy: "user-rs",
        },
      },
      updatedAt: legacyTs,
      updatedBy: "user-rs",
    });

    h.setUser("user-rs", "member");
    const firstV2Edit = await h.routes.request(
      "/projects/proj-med/tasks/task-med-19/worklogs/2026-12-18/user-rs",
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          actualDays: 1.5,
          note: "Upgraded",
          isBlocker: false,
          expectedEntryUpdatedAt: legacyTs,
        }),
      },
    );
    expect(firstV2Edit.status).toBe(200);
    const upgraded = (await firstV2Edit.json()) as { record: TaskEffortDocument };
    expect(upgraded.record.planUpdatedAt).toBe(legacyTs);
    expect(upgraded.record.dailyLogs["2026-12-18"]).toBeUndefined();
    expect(upgraded.record.worklogs?.["2026-12-18"]?.["user-rs"]?.actualDays).toBe(1.5);

    // Concurrent PUT /effort holding legacyTs still succeeds!
    const effAfterLegacy = await h.routes.request("/projects/proj-med/tasks/task-med-19/effort", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ planDays: 4, expectedUpdatedAt: legacyTs }),
    });
    expect(effAfterLegacy.status).toBe(200);

    // 6. Atomic PUT /daily/:date decoupled concurrency ignores another teammate's worklog
    const effNow = ((await effAfterLegacy.json()) as { record: TaskEffortDocument }).record;
    h.setUser("user-dk", "member");
    await h.routes.request(`/projects/proj-med/tasks/task-med-19/worklogs/${today}/user-dk`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ actualDays: 1, note: "Teammate", isBlocker: false }),
    });
    h.setUser("user-rs", "member");
    const decoupledDaily = await h.routes.request(
      `/projects/proj-med/tasks/task-med-19/daily/${today}`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          planDays: 4.5,
          actualDays: 0.5,
          note: "Standup",
          isBlocker: false,
          expectedPlanUpdatedAt: effNow.planUpdatedAt,
          expectedEntryUpdatedAt: null,
        }),
      },
    );
    expect(decoupledDaily.status).toBe(200);
  });

  it("enforces single-doc config:saved-views CRUD, 30-view cap, creator/admin RBAC, and /mcp-status", async () => {
    const h = createTestHarness();

    // Viewer cannot create shared view
    h.setUser("u-viewer", "viewer");
    const viewerPost = await h.routes.request("/workspaces/ws-1/views", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Viewer View", config: VALID_PIVOT_CONFIG }),
    });
    expect(viewerPost.status).toBe(403);

    // Member creates shared view
    h.setUser("u-rama", "member");
    const createRes = await h.routes.request("/workspaces/ws-1/views", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Q4 Capacity Audit", config: VALID_PIVOT_CONFIG }),
    });
    expect(createRes.status).toBe(201);
    const { view } = (await createRes.json()) as { view: { id: string; updatedAt: string } };

    // Another non-admin cannot edit or delete u-rama's view (403)
    h.setUser("u-dimas", "member");
    const otherEdit = await h.routes.request(`/workspaces/ws-1/views/${view.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Hijack", config: VALID_PIVOT_CONFIG }),
    });
    expect(otherEdit.status).toBe(403);

    // Creator stale PUT -> 409; fresh PUT -> 200
    h.setUser("u-rama", "member");
    const stalePut = await h.routes.request(`/workspaces/ws-1/views/${view.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Renamed",
        config: VALID_PIVOT_CONFIG,
        expectedUpdatedAt: "1999-01-01T00:00:00.000Z",
      }),
    });
    expect(stalePut.status).toBe(409);

    const okPut = await h.routes.request(`/workspaces/ws-1/views/${view.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Q4 Capacity Audit v2",
        config: VALID_PIVOT_CONFIG,
        expectedUpdatedAt: view.updatedAt,
      }),
    });
    expect(okPut.status).toBe(200);

    // Enforce 30-view cap
    for (let i = 1; i < MAX_SHARED_VIEWS; i++) {
      const r = await h.routes.request("/workspaces/ws-1/views", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: `View ${i}`, config: VALID_PIVOT_CONFIG }),
      });
      expect(r.status).toBe(201);
    }
    const overflow = await h.routes.request("/workspaces/ws-1/views", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "View 31", config: VALID_PIVOT_CONFIG }),
    });
    expect(overflow.status).toBe(400);

    // Admin can delete another user's view
    h.setUser("u-admin", "admin");
    const delRes = await h.routes.request(`/workspaces/ws-1/views/${view.id}`, {
      method: "DELETE",
    });
    expect(delRes.status).toBe(200);

    // GET /mcp-status degrades gracefully on v2.50.0 host without registerMcpTool
    const mcpRes = await h.routes.request("/workspaces/ws-1/mcp-status");
    expect(mcpRes.status).toBe(200);
    expect(await mcpRes.json()).toEqual({
      hostSupported: false,
      contractVersion: 1,
      namespace: "agile",
      registeredTools: [],
    });
  });

  it("enforces Restricted Mode 403-before-404/409 ordering on leave decisions and holiday admin gates", async () => {
    const h = createTestHarness();
    const today = todayUtc();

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

    const nonAdminApprovers = await h.routes.request("/workspaces/ws-1/approvers", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ restrictLeaveApprovers: true, approverUserIds: ["u-lead"] }),
    });
    expect(nonAdminApprovers.status).toBe(403);

    h.setUser("u-admin", "admin");
    const adminApprovers = await h.routes.request("/workspaces/ws-1/approvers", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ restrictLeaveApprovers: true, approverUserIds: ["u-lead"] }),
    });
    expect(adminApprovers.status).toBe(200);

    h.setUser("u-rama", "member");
    const probeRes = await h.routes.request("/workspaces/ws-1/timeoff/2026-12_doesnotexist/decision", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ decision: "approved" }),
    });
    expect(probeRes.status).toBe(403);

    h.setUser("u-lead", "member");
    const approveRes = await h.routes.request(`/workspaces/ws-1/timeoff/${leave.id}/decision`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ decision: "approved" }),
    });
    expect(approveRes.status).toBe(200);

    h.setUser("u-rama", "member");
    const delForbidden = await h.routes.request(`/workspaces/ws-1/timeoff/${leave.id}`, {
      method: "DELETE",
    });
    expect(delForbidden.status).toBe(403);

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

  it("propagates STORAGE_ERROR 500 and preserves worklogs across project.moved, task.moved, and task.deleted", async () => {
    const h = createTestHarness();
    const today = todayUtc();
    h.getStorage("ws-1").failNextSet = true;
    const errRes = await h.routes.request("/projects/proj-1/tasks/t1/effort", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ planDays: 1 }),
    });
    expect(errRes.status).toBe(500);
    expect((await errRes.json()) as { code: string }).toMatchObject({ code: "STORAGE_ERROR" });

    // Seed effort + worklog in ws-1/proj-1
    await h.routes.request("/projects/proj-1/tasks/t1/effort", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ planDays: 4 }),
    });
    await h.routes.request(`/projects/proj-1/tasks/t1/worklogs/${today}/u-member`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ actualDays: 1.5, note: "Carried", isBlocker: false }),
    });

    // task.moved proj-1 -> proj-2 preserves worklogs
    await h.emit("task.moved", {
      workspaceId: "ws-1",
      projectId: "proj-2",
      taskId: "t1",
      fromProjectId: "proj-1",
      toProjectId: "proj-2",
      actorId: "u-admin",
    });
    expect(await h.getStorage("ws-1").get("task:project:proj-1:task:t1")).toBeUndefined();
    const movedDoc = await h.getStorage("ws-1").get<TaskEffortDocument>("task:project:proj-2:task:t1");
    expect(movedDoc?.worklogs?.[today]?.["u-member"]?.actualDays).toBe(1.5);

    // project.moved ws-1 -> ws-2 preserves worklogs
    await h.emit("project.moved", {
      workspaceId: "ws-2",
      projectId: "proj-2",
      fromWorkspaceId: "ws-1",
      toWorkspaceId: "ws-2",
      actorId: "u-admin",
    });
    expect(await h.getStorage("ws-1").get("task:project:proj-2:task:t1")).toBeUndefined();
    const wsMovedDoc = await h.getStorage("ws-2").get<TaskEffortDocument>("task:project:proj-2:task:t1");
    expect(wsMovedDoc?.worklogs?.[today]?.["u-member"]?.actualDays).toBe(1.5);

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
