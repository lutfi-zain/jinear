import type { PluginStorage } from "@kaneo/plugin-sdk/server";
import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import {
  registerAgileMcpTools,
  type McpCapableServerContext,
  type McpToolEnvelope,
  type PluginMcpCoreReadClient,
  type PluginMcpHandlerContext,
  type PluginMcpToolDefinition,
} from "../src/server/mcp-tools";
import { registerAgileRoutes } from "../src/server/routes";
import { createSharedSavedView } from "../src/server/storage";
import { todayUtc } from "../src/shared/dates";
import type { SavedViewConfig, TaskEffortDocument } from "../src/shared/schemas";

function createMemoryStorage(): PluginStorage & { raw: Map<string, unknown> } {
  const raw = new Map<string, unknown>();
  return {
    raw,
    async get<T>(key: string) {
      return raw.get(key) as T | undefined;
    },
    async set(key: string, value: unknown) {
      raw.set(key, value);
    },
    async delete(key: string) {
      raw.delete(key);
    },
    async list<T>(options?: { prefix?: string; limit?: number }) {
      const prefix = options?.prefix ?? "";
      const limit = options?.limit ?? 1000;
      return [...raw.keys()]
        .filter((k) => k.startsWith(prefix))
        .sort()
        .slice(0, limit)
        .map((key) => ({
          key,
          value: raw.get(key) as T,
          updatedAt: new Date().toISOString(),
        }));
    },
  };
}

function makeMcpHost(version?: number) {
  const tools = new Map<string, PluginMcpToolDefinition>();
  const infos: unknown[][] = [];
  const routes = new Hono<{ Variables: { userId: string; workspaceId: string } }>();
  const storage = createMemoryStorage();

  const kaneo = {
    plugin: { id: "kaneo-plugin-agile", version: "0.1.0" },
    options: {},
    log: {
      info: (...args: unknown[]) => infos.push(args),
      warn: () => {},
      error: () => {},
    },
    routes,
    webhooks: new Hono(),
    guard: {
      workspace: () => async (c: { set: (k: string, v: string) => void }, next: () => Promise<void>) => {
        c.set("userId", "user-rs");
        c.set("workspaceId", "ws-lab");
        await next();
      },
      project: () => async (_c: unknown, next: () => Promise<void>) => next(),
      task: () => async (_c: unknown, next: () => Promise<void>) => next(),
    },
    on: () => {},
    storage: () => storage,
    settings: async () => ({
      workingDays: ["mon", "tue", "wed", "thu", "fri"],
      dailyCapacityDays: 1,
      mirrorCustomFields: false,
    }),
    enabledWorkspaces: async () => ["ws-lab"],
    schedule: () => {},
    ...(version !== undefined
      ? {
          capabilities: { mcpToolsVersion: version },
          registerMcpTool: (def: PluginMcpToolDefinition) => {
            const fullName = `${def.mcpNamespace ?? "kaneo-plugin-agile"}_${def.name}`;
            tools.set(fullName, def);
          },
        }
      : {}),
  } as unknown as McpCapableServerContext;

  const status = registerAgileMcpTools(kaneo);
  registerAgileRoutes(kaneo, status);
  return { tools, status, infos, routes, storage };
}

function makeCoreClient(overrides?: Partial<PluginMcpCoreReadClient>): PluginMcpCoreReadClient {
  return {
    listAccessibleProjects: async () => [
      { id: "proj-prc", slug: "PRC", name: "Pricing Gov", archivedAt: null },
      { id: "proj-med", slug: "MED", name: "Medical", archivedAt: null },
    ],
    listProjectTasks: async (projectId) => {
      if (projectId === "proj-prc") {
        return [
          {
            id: "task-prc-14",
            number: 14,
            title: "Pricing parser",
            status: "in-progress",
            isFinalStatus: false,
            archivedAt: null,
            assigneeId: "user-rs",
            startDate: "2026-12-01",
            dueDate: "2026-12-24",
          },
        ];
      }
      return [
        {
          id: "task-med-19",
          number: 19,
          title: "Med flow",
          status: "in-progress",
          isFinalStatus: false,
          archivedAt: null,
          assigneeId: "user-dk",
          startDate: "2026-12-05",
          dueDate: "2026-12-22",
        },
      ];
    },
    listProjectRelations: async () => [],
    listWorkspaceLabels: async () => [
      { id: "l1", name: "product-dev", color: "#111", taskId: null, workspaceId: "ws-lab" },
      { id: "l2", name: "product-dev", color: "#111", taskId: "task-prc-14", workspaceId: "ws-lab" },
    ],
    listWorkspaceMembers: async () => [
      { id: "user-rs", name: "Rama S.", role: "admin" },
      { id: "user-dk", name: "Dimas K.", role: "member" },
    ],
    ...overrides,
  };
}

describe("MCP plugin tools registration & version-gated degradation", () => {
  it("skips registration cleanly on v2.50.0 and on incompatible contract versions", async () => {
    const v250 = makeMcpHost(undefined);
    expect(v250.status).toEqual({
      hostSupported: false,
      contractVersion: 1,
      namespace: "agile",
      registeredTools: [],
    });
    expect(v250.tools.size).toBe(0);

    const v2 = makeMcpHost(2);
    expect(v2.status.hostSupported).toBe(false);
    expect(v2.tools.size).toBe(0);

    const v1 = makeMcpHost(1);
    expect(v1.status.hostSupported).toBe(true);
    expect(v1.status.registeredTools).toEqual([
      "agile_set_effort",
      "agile_log_work",
      "agile_list_worklogs",
      "agile_set_timeoff",
      "agile_run_pivot",
      "agile_manage_query",
      "agile_manage_visualization",
      "agile_manage_dashboard",
    ]);

    const res = await v1.routes.request("/workspaces/ws-lab/mcp-status");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(v1.status);
  });

  it("executes agile_set_effort, agile_log_work (with auth/member checks), and agile_list_worklogs (O(1) & single-project)", async () => {
    const host = makeMcpHost(1);
    const core = makeCoreClient();
    const ctx: PluginMcpHandlerContext = {
      workspaceId: "ws-lab",
      userId: "user-dk",
      isWorkspaceAdmin: false,
      storage: host.storage,
      settings: {
        workingDays: ["mon", "tue", "wed", "thu", "fri"],
        dailyCapacityDays: 1,
        mirrorCustomFields: true,
      },
      core,
    };

    const setEffort = host.tools.get("agile_set_effort")!;
    const effRes = (await setEffort.handler(
      setEffort.inputSchema.parse({
        workspaceId: "ws-lab",
        projectId: "proj-prc",
        taskId: "task-prc-14",
        planDays: 4.0,
      }),
      ctx,
    )) as McpToolEnvelope<{ record: TaskEffortDocument }>;
    expect(effRes.ok).toBe(true);
    if (effRes.ok) {
      expect(effRes.data.record.planDays).toBe(4.0);
      expect(effRes.warnings).toContain("MIRROR_CUSTOM_FIELDS_DEFERRED");
    }

    const logWork = host.tools.get("agile_log_work")!;
    // Non-admin logging for another user -> FORBIDDEN
    const crossUser = (await logWork.handler(
      logWork.inputSchema.parse({
        workspaceId: "ws-lab",
        projectId: "proj-prc",
        taskId: "task-prc-14",
        userId: "user-rs",
        date: "2026-12-21",
        actualDays: 1,
      }),
      ctx,
    )) as McpToolEnvelope;
    expect(crossUser).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });

    // Unknown workspace member -> VALIDATION_ERROR
    const unknownUser = (await logWork.handler(
      logWork.inputSchema.parse({
        workspaceId: "ws-lab",
        projectId: "proj-prc",
        taskId: "task-prc-14",
        userId: "user-ghost",
        date: "2026-12-21",
        actualDays: 1,
      }),
      { ...ctx, isWorkspaceAdmin: true },
    )) as McpToolEnvelope;
    expect(unknownUser).toMatchObject({ ok: false, error: { code: "VALIDATION_ERROR" } });

    // Self write succeeds
    const selfLog = (await logWork.handler(
      logWork.inputSchema.parse({
        workspaceId: "ws-lab",
        projectId: "proj-prc",
        taskId: "task-prc-14",
        userId: "user-dk",
        date: "2026-12-21",
        actualDays: 1.5,
        note: "MCP work",
      }),
      ctx,
    )) as McpToolEnvelope<{ record: TaskEffortDocument }>;
    expect(selfLog.ok).toBe(true);

    // O(1) list_worklogs with projectId + taskId
    const listWorklogs = host.tools.get("agile_list_worklogs")!;
    const o1 = (await listWorklogs.handler(
      listWorklogs.inputSchema.parse({
        workspaceId: "ws-lab",
        projectId: "proj-prc",
        taskId: "task-prc-14",
      }),
      ctx,
    )) as McpToolEnvelope<{ entries: Array<{ taskKey: string | null; actualDays: number }> }>;
    expect(o1.ok).toBe(true);
    if (o1.ok) {
      expect(o1.data.entries).toHaveLength(1);
      expect(o1.data.entries[0]?.taskKey).toBeNull();
      expect(o1.data.entries[0]?.actualDays).toBe(1.5);
    }

    // Single-project list_worklogs (projectId without taskId) populates taskKey
    const singleProj = (await listWorklogs.handler(
      listWorklogs.inputSchema.parse({
        workspaceId: "ws-lab",
        projectId: "proj-prc",
      }),
      ctx,
    )) as McpToolEnvelope<{ entries: Array<{ taskKey: string | null }> }>;
    expect(singleProj.ok).toBe(true);
    if (singleProj.ok) {
      expect(singleProj.data.entries[0]?.taskKey).toBe("PRC-14");
    }

    // Inaccessible projectId -> NOT_FOUND
    const missingProj = (await listWorklogs.handler(
      listWorklogs.inputSchema.parse({
        workspaceId: "ws-lab",
        projectId: "proj-secret",
      }),
      ctx,
    )) as McpToolEnvelope;
    expect(missingProj).toMatchObject({ ok: false, error: { code: "NOT_FOUND" } });
  });

  it("enforces agile_set_timeoff auth and executes agile_run_pivot by name, filterOverrides, point-read fallback, and 200x50 cap", async () => {
    const host = makeMcpHost(1);
    const today = todayUtc();
    const core = makeCoreClient();
    const adminCtx: PluginMcpHandlerContext = {
      workspaceId: "ws-lab",
      userId: "user-rs",
      isWorkspaceAdmin: true,
      storage: host.storage,
      settings: {
        workingDays: ["mon", "tue", "wed", "thu", "fri"],
        dailyCapacityDays: 1,
        mirrorCustomFields: false,
      },
      core,
    };

    // Timeoff: non-admin cannot create for another user
    const setTimeoff = host.tools.get("agile_set_timeoff")!;
    const crossLeave = (await setTimeoff.handler(
      setTimeoff.inputSchema.parse({
        workspaceId: "ws-lab",
        action: "create",
        kind: "full_day",
        userId: "user-rs",
        startDate: today,
        endDate: today,
      }),
      { ...adminCtx, userId: "user-dk", isWorkspaceAdmin: false },
    )) as McpToolEnvelope;
    expect(crossLeave).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });

    // Admin creates & approves leave
    const createdLeave = (await setTimeoff.handler(
      setTimeoff.inputSchema.parse({
        workspaceId: "ws-lab",
        action: "create",
        kind: "full_day",
        userId: "user-rs",
        startDate: today,
        endDate: today,
        initialStatus: "approved",
      }),
      adminCtx,
    )) as McpToolEnvelope<{ leave: { id: string; status: string } }>;
    expect(createdLeave.ok).toBe(true);

    // Save a shared view and invoke agile_run_pivot by case-insensitive name + filterOverrides
    const sharedConfig: SavedViewConfig = {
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
    await createSharedSavedView(host.storage, "ws-lab", "user-rs", {
      name: "Q4 Capacity Audit",
      config: sharedConfig,
    });

    const logWork = host.tools.get("agile_log_work")!;
    await logWork.handler(
      logWork.inputSchema.parse({
        workspaceId: "ws-lab",
        projectId: "proj-prc",
        taskId: "task-prc-14",
        userId: "user-rs",
        date: "2026-12-21",
        actualDays: 2.0,
      }),
      adminCtx,
    );

    const runPivot = host.tools.get("agile_run_pivot")!;
    const pivotRes = (await runPivot.handler(
      runPivot.inputSchema.parse({
        workspaceId: "ws-lab",
        savedViewId: "q4 capacity audit",
        filterOverrides: { from: "2026-12-01", to: "2026-12-31" },
        today: "2026-12-21",
      }),
      adminCtx,
    )) as McpToolEnvelope<{
      mode: "pivot";
      rows: Array<{ key: string; summary: { windowLogged: number } }>;
      fullTotals: { windowLogged: number };
      truncated: boolean;
    }>;
    expect(pivotRes.ok).toBe(true);
    if (pivotRes.ok) {
      expect(pivotRes.data.fullTotals.windowLogged).toBe(2.0);
      expect(pivotRes.data.truncated).toBe(false);
    }

    // 200-row & 50-col cap test (210 tasks, 55 labels)
    const manyTasks = Array.from({ length: 210 }, (_, i) => ({
      id: `t-${i}`,
      number: i + 1,
      title: `Task ${i}`,
      status: "in-progress",
      isFinalStatus: false,
      archivedAt: null,
      assigneeId: "user-rs",
      startDate: "2026-12-01",
      dueDate: "2026-12-24",
    }));
    const manyLabels = Array.from({ length: 55 }, (_, i) => ({
      id: `lbl-${i}`,
      name: `label-${String(i).padStart(2, "0")}`,
      color: "#111",
      taskId: `t-${i}`,
      workspaceId: "ws-lab",
    }));

    const cappedRes = (await runPivot.handler(
      runPivot.inputSchema.parse({
        workspaceId: "ws-lab",
        config: {
          mode: "pivot",
          rows: "project_task",
          cols: "label",
          metrics: ["logged", "estimate"],
          filters: {
            projectIds: ["proj-prc"],
            assigneeIds: [],
            statusSlugs: [],
            labelNames: [],
            from: null,
            to: null,
          },
          inheritParentLabels: true,
          labelFilter: { names: [] },
          includeTimeOffRows: true,
        },
        today: "2026-12-21",
      }),
      {
        ...adminCtx,
        core: makeCoreClient({
          listProjectTasks: async () => manyTasks,
          listWorkspaceLabels: async () => manyLabels,
        }),
      },
    )) as McpToolEnvelope<{
      columns: Array<{ key: string }>;
      rows: Array<{ key: string }>;
      truncated: boolean;
    }>;

    expect(cappedRes.ok).toBe(true);
    if (cappedRes.ok) {
      expect(cappedRes.data.rows.length).toBe(200);
      expect(cappedRes.data.columns.length).toBe(50);
      expect(cappedRes.data.truncated).toBe(true);
    }
  });

  it("executes agile_manage_query (CRUD + run_aql v2), agile_manage_visualization, and agile_manage_dashboard", async () => {
    const host = makeMcpHost(1);
    const core = makeCoreClient();
    const ctx: PluginMcpHandlerContext = {
      workspaceId: "ws-lab",
      userId: "user-rs",
      isWorkspaceAdmin: true,
      storage: host.storage,
      settings: {
        workingDays: ["mon", "tue", "wed", "thu", "fri"],
        dailyCapacityDays: 1,
        mirrorCustomFields: false,
      },
      core,
    };

    const manageQuery = host.tools.get("agile_manage_query")!;
    const createQ = (await manageQuery.handler(
      manageQuery.inputSchema.parse({
        workspaceId: "ws-lab",
        action: "create",
        name: "MCP AQL Query",
        visibility: "users",
        sharedUserIds: ["user-dk"],
        aql: 'FROM worklogs SELECT logged, estimate GROUP BY assignee COLS label WINDOW this_month HAVING logged >= 0 ORDER BY logged DESC LIMIT 5',
      }),
      ctx,
    )) as McpToolEnvelope<{ query: { id: string; name: string } }>;
    expect(createQ.ok).toBe(true);
    if (!createQ.ok) return;

    const runRes = (await manageQuery.handler(
      manageQuery.inputSchema.parse({
        workspaceId: "ws-lab",
        action: "run_aql",
        aql: 'FROM worklogs SELECT logged GROUP BY assignee COLS label WINDOW this_month ORDER BY logged DESC LIMIT 2',
        today: "2026-12-22",
      }),
      ctx,
    )) as McpToolEnvelope<{ rows: unknown[]; resolvedWindow: { from: string; to: string } }>;
    expect(runRes.ok).toBe(true);
    if (runRes.ok) {
      expect(runRes.data.resolvedWindow).toEqual({ from: "2026-12-01", to: "2026-12-31" });
      expect(runRes.data.rows.length).toBeLessThanOrEqual(2);
    }

    const manageViz = host.tools.get("agile_manage_visualization")!;
    const createV = (await manageViz.handler(
      manageViz.inputSchema.parse({
        workspaceId: "ws-lab",
        action: "create",
        name: "MCP Donut",
        queryId: createQ.data.query.id,
        vizType: "donut",
        visibility: "workspace",
      }),
      ctx,
    )) as McpToolEnvelope<{ visualization: { id: string; vizType: string } }>;
    expect(createV.ok).toBe(true);
    if (!createV.ok) return;

    const manageDash = host.tools.get("agile_manage_dashboard")!;
    const createD = (await manageDash.handler(
      manageDash.inputSchema.parse({
        workspaceId: "ws-lab",
        action: "create",
        name: "MCP Executive Board",
        visibility: "users",
        sharedUserIds: ["user-dk"],
        rows: [
          {
            id: "row-1",
            title: "Main",
            columns: [{ id: "col-1", span: 12, items: [{ kind: "viz", vizId: createV.data.visualization.id }] }],
          },
        ],
      }),
      ctx,
    )) as McpToolEnvelope<{ dashboard: { id: string; name: string } }>;
    expect(createD.ok).toBe(true);
    if (!createD.ok) return;

    // Shared member user-dk can list the dashboard
    const listDk = (await manageDash.handler(
      manageDash.inputSchema.parse({ workspaceId: "ws-lab", action: "list" }),
      { ...ctx, userId: "user-dk", isWorkspaceAdmin: false },
    )) as McpToolEnvelope<{ dashboards: Array<{ id: string }> }>;
    expect(listDk.ok).toBe(true);
    if (listDk.ok) {
      expect(listDk.data.dashboards.map((d) => d.id)).toContain(createD.data.dashboard.id);
    }
  });
});
