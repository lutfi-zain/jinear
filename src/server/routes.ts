import type { ServerContext } from "@kaneo/plugin-sdk/server";
import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import type { z } from "zod";
import {
  addDaysUtc,
  isWithinUtcWindow,
  SERVER_DATE_CUSHION_DAYS,
  todayUtc,
} from "../shared/dates.js";
import {
  calendarDateSchema,
  createHolidayBodySchema,
  createSavedViewBodySchema,
  createTimeoffBodySchema,
  decideTimeoffBodySchema,
  patchDailyBodySchema,
  putApproversBodySchema,
  putDailyBodySchema,
  putEffortBodySchema,
  putWorklogBodySchema,
  safeUserIdSchema,
  summaryBatchBodySchema,
  timeoffQuerySchema,
  updateSavedViewBodySchema,
  upsertDashboardLayoutBodySchema,
  upsertSavedQueryBodySchema,
  upsertVisualizationBodySchema,
  urlSafeIdSchema,
} from "../shared/schemas.js";
import {
  MCP_CONTRACT_VERSION,
  MCP_NAMESPACE,
  type McpRegistrationStatus,
} from "./mcp-tools.js";
import type { agileSettings } from "./settings.js";
import {
  createDashboardLayout,
  createHoliday,
  createSavedQuery,
  createSharedSavedView,
  createTimeoff,
  createVisualization,
  decideTimeoff,
  deleteDashboardLayout,
  deleteHoliday,
  deleteSavedQuery,
  deleteSharedSavedView,
  deleteTaskWorklog,
  deleteTimeoff,
  deleteVisualization,
  getApproversConfig,
  getProjectSummary,
  getProjectSummaryBatch,
  HttpDomainError,
  listDashboardLayouts,
  listSavedQueries,
  listSharedSavedViews,
  listTimeoffAndHolidays,
  listVisualizations,
  patchTaskDailyLog,
  StorageError,
  updateApproversConfig,
  updateDashboardLayout,
  updateSavedQuery,
  updateSharedSavedView,
  updateVisualization,
  upsertTaskDailyLog,
  upsertTaskEffort,
  upsertTaskWorklog,
} from "./storage.js";

type AgileServerContext = ServerContext<unknown, typeof agileSettings>;

function parseParam<T>(schema: z.ZodType<T>, raw: string, label: string): T {
  const res = schema.safeParse(raw);
  if (!res.success) {
    throw new HttpDomainError(
      400,
      "VALIDATION_ERROR",
      `Invalid ${label}: ${res.error.issues[0]?.message ?? "invalid"}`,
    );
  }
  return res.data;
}

async function parseJsonBody<S extends z.ZodTypeAny>(c: Context, schema: S): Promise<z.output<S>> {
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    throw new HttpDomainError(400, "INVALID_JSON", "Request body must be valid JSON");
  }
  const res = schema.safeParse(raw);
  if (!res.success) {
    throw new HttpDomainError(
      400,
      "VALIDATION_ERROR",
      res.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; "),
    );
  }
  return res.data as z.output<S>;
}

async function runGuardCheck(
  guardMiddleware: (c: never, next: () => Promise<void>) => Promise<unknown>,
  c: Context,
): Promise<boolean> {
  let passed = false;
  let probeRes: Response | undefined;
  // Isolate probe c.res mutations so Hono never marks the live Context `c` finalized
  const probeCtx = new Proxy(c, {
    get(target, prop) {
      if (prop === "res") return probeRes;
      if (prop === "finalized") return false;
      const val = Reflect.get(target, prop, target);
      return typeof val === "function" ? val.bind(target) : val;
    },
    set(target, prop, value) {
      if (prop === "res") {
        probeRes = value as Response;
        return true;
      }
      return Reflect.set(target, prop, value, target);
    },
  });
  try {
    const result = await guardMiddleware(probeCtx as never, async () => {
      passed = true;
      probeRes = new Response(null, { status: 200 });
    });
    if (passed) return true;
    if (result instanceof Response) {
      if (result.status === 401 || result.status === 403 || result.status === 404) {
        return false;
      }
      if (result.status >= 500) {
        throw new StorageError(`Authorization check failed with status ${result.status}`);
      }
    }
    return false;
  } catch (err) {
    const e = err as { status?: number; code?: string; message?: string };
    if (
      e?.status === 401 ||
      e?.status === 403 ||
      e?.status === 404 ||
      e?.code === "UNAUTHORIZED" ||
      e?.code === "FORBIDDEN" ||
      e?.code === "NOT_FOUND" ||
      /insufficient permissions|forbidden|unauthorized|not found/i.test(e?.message ?? "")
    ) {
      return false;
    }
    throw err;
  }
}

async function checkManageSettings(kaneo: AgileServerContext, c: Context): Promise<boolean> {
  const guardMiddleware = kaneo.guard.workspace("workspaceId", {
    workspace: ["manage_settings"],
  });
  return runGuardCheck(guardMiddleware as never, c);
}

/**
 * Task-bound Workspace Admin check for project/task routes that do not have `:workspaceId`
 * as a URL parameter.
 */
async function checkTaskManageSettings(kaneo: AgileServerContext, c: Context): Promise<boolean> {
  const guardMiddleware = kaneo.guard.task(
    "taskId",
    { workspace: ["manage_settings"] },
    { projectParam: "projectId" },
  );
  return runGuardCheck(guardMiddleware as never, c);
}

const DEFAULT_MCP_STATUS: McpRegistrationStatus = Object.freeze({
  hostSupported: false,
  contractVersion: MCP_CONTRACT_VERSION,
  namespace: MCP_NAMESPACE,
  registeredTools: Object.freeze([]),
});

export function registerAgileRoutes(
  kaneo: AgileServerContext,
  mcpStatus: McpRegistrationStatus = DEFAULT_MCP_STATUS,
): void {
  const { routes, guard, log } = kaneo;

  routes.onError((err, c) => {
    if (err instanceof HttpDomainError) {
      return c.json({ message: err.message, code: err.code }, err.status);
    }
    const maybeHttp = err as { status?: number; code?: string; getResponse?: () => Response };
    if (err instanceof HTTPException || typeof maybeHttp?.getResponse === "function") {
      return maybeHttp.getResponse!();
    }
    if (typeof maybeHttp?.status === "number" && maybeHttp.status >= 400 && maybeHttp.status < 600) {
      return c.json(
        { message: err.message, code: maybeHttp.code ?? "HTTP_ERROR" },
        maybeHttp.status as 400 | 401 | 403 | 404 | 409 | 500,
      );
    }
    if (/insufficient permissions|forbidden/i.test(err.message)) {
      return c.json({ message: err.message, code: "FORBIDDEN" }, 403);
    }
    if (/unauthorized/i.test(err.message)) {
      return c.json({ message: err.message, code: "UNAUTHORIZED" }, 401);
    }
    log.error("Unhandled plugin route error:", err);
    return c.json(
      {
        message: err instanceof Error ? err.message : "Internal storage error",
        code: "STORAGE_ERROR",
      },
      500,
    );
  });

  // 1. GET /projects/:projectId/summary
  routes.get(
    "/projects/:projectId/summary",
    guard.project("projectId", { project: ["read"] }),
    async (c) => {
      const workspaceId = c.get("workspaceId");
      const projectId = parseParam(urlSafeIdSchema, c.req.param("projectId"), "projectId");
      const result = await getProjectSummary(kaneo.storage(workspaceId), projectId, log);
      return c.json(result, 200);
    },
  );

  // 2. POST /projects/:projectId/summary/batch
  routes.post(
    "/projects/:projectId/summary/batch",
    guard.project("projectId", { project: ["read"] }),
    async (c) => {
      const workspaceId = c.get("workspaceId");
      const projectId = parseParam(urlSafeIdSchema, c.req.param("projectId"), "projectId");
      const body = await parseJsonBody(c, summaryBatchBodySchema);
      const result = await getProjectSummaryBatch(kaneo.storage(workspaceId), projectId, body.taskIds);
      return c.json(result, 200);
    },
  );

  // 3. PUT /projects/:projectId/tasks/:taskId/effort
  routes.put(
    "/projects/:projectId/tasks/:taskId/effort",
    guard.task("taskId", { task: ["update"] }, { projectParam: "projectId" }),
    async (c) => {
      const workspaceId = c.get("workspaceId");
      const actorId = c.get("userId");
      const projectId = parseParam(urlSafeIdSchema, c.req.param("projectId"), "projectId");
      const taskId = parseParam(urlSafeIdSchema, c.req.param("taskId"), "taskId");
      const body = await parseJsonBody(c, putEffortBodySchema);
      const record = await upsertTaskEffort(
        kaneo.storage(workspaceId),
        workspaceId,
        projectId,
        taskId,
        actorId,
        body,
      );
      return c.json({ record }, 200);
    },
  );

  // 3b. PUT /projects/:projectId/tasks/:taskId/worklogs/:date/:userId
  routes.put(
    "/projects/:projectId/tasks/:taskId/worklogs/:date/:userId",
    guard.task("taskId", { task: ["update"] }, { projectParam: "projectId" }),
    async (c) => {
      const workspaceId = c.get("workspaceId");
      const actorId = c.get("userId");
      const projectId = parseParam(urlSafeIdSchema, c.req.param("projectId"), "projectId");
      const taskId = parseParam(urlSafeIdSchema, c.req.param("taskId"), "taskId");
      const date = parseParam(calendarDateSchema, c.req.param("date"), "date");
      const targetUserId = parseParam(safeUserIdSchema, c.req.param("userId"), "userId");

      if (targetUserId !== actorId) {
        const isAdmin = await checkTaskManageSettings(kaneo, c);
        if (!isAdmin) {
          throw new HttpDomainError(
            403,
            "FORBIDDEN",
            "Only Workspace Admins can log work for another user",
          );
        }
      }

      const body = await parseJsonBody(c, putWorklogBodySchema);
      const record = await upsertTaskWorklog(
        kaneo.storage(workspaceId),
        workspaceId,
        projectId,
        taskId,
        date,
        targetUserId,
        actorId,
        body,
      );
      return c.json({ record }, 200);
    },
  );

  // 3c. DELETE /projects/:projectId/tasks/:taskId/worklogs/:date/:userId
  routes.delete(
    "/projects/:projectId/tasks/:taskId/worklogs/:date/:userId",
    guard.task("taskId", { task: ["update"] }, { projectParam: "projectId" }),
    async (c) => {
      const workspaceId = c.get("workspaceId");
      const actorId = c.get("userId");
      const projectId = parseParam(urlSafeIdSchema, c.req.param("projectId"), "projectId");
      const taskId = parseParam(urlSafeIdSchema, c.req.param("taskId"), "taskId");
      const date = parseParam(calendarDateSchema, c.req.param("date"), "date");
      const targetUserId = parseParam(safeUserIdSchema, c.req.param("userId"), "userId");

      if (targetUserId !== actorId) {
        const isAdmin = await checkTaskManageSettings(kaneo, c);
        if (!isAdmin) {
          throw new HttpDomainError(
            403,
            "FORBIDDEN",
            "Only Workspace Admins can delete worklogs for another user",
          );
        }
      }

      const rawExpected = c.req.query("expectedEntryUpdatedAt");
      const expectedEntryUpdatedAt =
        rawExpected === undefined ? undefined : rawExpected === "null" ? null : rawExpected;

      const record = await deleteTaskWorklog(
        kaneo.storage(workspaceId),
        workspaceId,
        projectId,
        taskId,
        date,
        targetUserId,
        actorId,
        expectedEntryUpdatedAt,
      );
      return c.json({ record }, 200);
    },
  );

  // 4. PUT /projects/:projectId/tasks/:taskId/daily/:date (V1 alias + decoupled concurrency)
  routes.put(
    "/projects/:projectId/tasks/:taskId/daily/:date",
    guard.task("taskId", { task: ["update"] }, { projectParam: "projectId" }),
    async (c) => {
      const workspaceId = c.get("workspaceId");
      const actorId = c.get("userId");
      const projectId = parseParam(urlSafeIdSchema, c.req.param("projectId"), "projectId");
      const taskId = parseParam(urlSafeIdSchema, c.req.param("taskId"), "taskId");
      const date = parseParam(calendarDateSchema, c.req.param("date"), "date");
      const body = await parseJsonBody(c, putDailyBodySchema);
      const record = await upsertTaskDailyLog(
        kaneo.storage(workspaceId),
        workspaceId,
        projectId,
        taskId,
        date,
        actorId,
        body,
      );
      return c.json({ record }, 200);
    },
  );

  // 5. PATCH /projects/:projectId/tasks/:taskId/daily/:date (V1 alias targeting actorId)
  routes.patch(
    "/projects/:projectId/tasks/:taskId/daily/:date",
    guard.task("taskId", { task: ["update"] }, { projectParam: "projectId" }),
    async (c) => {
      const workspaceId = c.get("workspaceId");
      const actorId = c.get("userId");
      const projectId = parseParam(urlSafeIdSchema, c.req.param("projectId"), "projectId");
      const taskId = parseParam(urlSafeIdSchema, c.req.param("taskId"), "taskId");
      const date = parseParam(calendarDateSchema, c.req.param("date"), "date");
      const body = await parseJsonBody(c, patchDailyBodySchema);
      const record = await patchTaskDailyLog(
        kaneo.storage(workspaceId),
        workspaceId,
        projectId,
        taskId,
        date,
        actorId,
        body.deltaActualDays,
      );
      return c.json({ record }, 200);
    },
  );

  // 6. GET /workspaces/:workspaceId/timeoff
  routes.get(
    "/workspaces/:workspaceId/timeoff",
    guard.workspace("workspaceId", { workspace: ["read"] }),
    async (c) => {
      const workspaceId = c.get("workspaceId");
      const q = c.req.query();
      const rawQuery = {
        from: q.from,
        to: q.to,
      };
      const parsed = timeoffQuerySchema.safeParse(rawQuery);
      if (!parsed.success) {
        throw new HttpDomainError(
          400,
          "VALIDATION_ERROR",
          parsed.error.issues[0]?.message ?? "Invalid timeoff query",
        );
      }

      const refToday = todayUtc();
      const fromDate =
        parsed.data.from ?? addDaysUtc(refToday, -SERVER_DATE_CUSHION_DAYS);
      const toDate =
        parsed.data.to ?? addDaysUtc(refToday, SERVER_DATE_CUSHION_DAYS);

      if (
        !isWithinUtcWindow(fromDate, -SERVER_DATE_CUSHION_DAYS, SERVER_DATE_CUSHION_DAYS, refToday) ||
        !isWithinUtcWindow(toDate, -SERVER_DATE_CUSHION_DAYS, SERVER_DATE_CUSHION_DAYS, refToday)
      ) {
        throw new HttpDomainError(
          400,
          "DATE_OUT_OF_RANGE",
          "Query date range must be within ±366 days of today (UTC)",
        );
      }

      const storage = kaneo.storage(workspaceId);
      const [{ entries, holidays, timeoffTruncated, holidayTruncated }, approvers] =
        await Promise.all([
          listTimeoffAndHolidays(storage, fromDate, toDate, refToday),
          getApproversConfig(storage),
        ]);

      return c.json(
        {
          entries,
          holidays,
          timeoffTruncated,
          holidayTruncated,
          restrictLeaveApprovers: approvers.restrictLeaveApprovers,
          approverUserIds: approvers.approverUserIds,
        },
        200,
      );
    },
  );

  // 7. POST /workspaces/:workspaceId/timeoff
  routes.post(
    "/workspaces/:workspaceId/timeoff",
    guard.workspace("workspaceId", { workspace: ["read"], task: ["update"] }),
    async (c) => {
      const workspaceId = c.get("workspaceId");
      const actorId = c.get("userId");
      const body = await parseJsonBody(c, createTimeoffBodySchema);
      const isAdmin = await checkManageSettings(kaneo, c);
      const record = await createTimeoff(
        kaneo.storage(workspaceId),
        workspaceId,
        actorId,
        body,
        isAdmin,
      );
      return c.json({ record }, 201);
    },
  );

  // 8. POST /workspaces/:workspaceId/timeoff/:leaveId/decision
  routes.post(
    "/workspaces/:workspaceId/timeoff/:leaveId/decision",
    guard.workspace("workspaceId", { workspace: ["read"], task: ["update"] }),
    async (c) => {
      const workspaceId = c.get("workspaceId");
      const actorId = c.get("userId");
      const leaveId = parseParam(urlSafeIdSchema, c.req.param("leaveId"), "leaveId");
      const body = await parseJsonBody(c, decideTimeoffBodySchema);
      const isAdmin = await checkManageSettings(kaneo, c);
      const record = await decideTimeoff(
        kaneo.storage(workspaceId),
        workspaceId,
        leaveId,
        actorId,
        body.decision,
        isAdmin,
      );
      return c.json({ record }, 200);
    },
  );

  // 9. DELETE /workspaces/:workspaceId/timeoff/:leaveId
  routes.delete(
    "/workspaces/:workspaceId/timeoff/:leaveId",
    guard.workspace("workspaceId", { workspace: ["read"], task: ["update"] }),
    async (c) => {
      const workspaceId = c.get("workspaceId");
      const actorId = c.get("userId");
      const leaveId = parseParam(urlSafeIdSchema, c.req.param("leaveId"), "leaveId");
      const isAdmin = await checkManageSettings(kaneo, c);
      const result = await deleteTimeoff(
        kaneo.storage(workspaceId),
        workspaceId,
        leaveId,
        actorId,
        isAdmin,
      );
      return c.json(result, 200);
    },
  );

  // 10. POST /workspaces/:workspaceId/holidays
  routes.post(
    "/workspaces/:workspaceId/holidays",
    guard.workspace("workspaceId", { workspace: ["manage_settings"] }),
    async (c) => {
      const workspaceId = c.get("workspaceId");
      const actorId = c.get("userId");
      const body = await parseJsonBody(c, createHolidayBodySchema);
      const record = await createHoliday(kaneo.storage(workspaceId), actorId, body);
      return c.json({ record }, 201);
    },
  );

  // 11. DELETE /workspaces/:workspaceId/holidays/:holidayId
  routes.delete(
    "/workspaces/:workspaceId/holidays/:holidayId",
    guard.workspace("workspaceId", { workspace: ["manage_settings"] }),
    async (c) => {
      const workspaceId = c.get("workspaceId");
      const holidayId = parseParam(urlSafeIdSchema, c.req.param("holidayId"), "holidayId");
      const result = await deleteHoliday(kaneo.storage(workspaceId), holidayId);
      return c.json(result, 200);
    },
  );

  // 12a. GET /workspaces/:workspaceId/approvers
  routes.get(
    "/workspaces/:workspaceId/approvers",
    guard.workspace("workspaceId", { workspace: ["read"] }),
    async (c) => {
      const workspaceId = c.get("workspaceId");
      const config = await getApproversConfig(kaneo.storage(workspaceId));
      return c.json(config, 200);
    },
  );

  // 12b. PUT /workspaces/:workspaceId/approvers
  routes.put(
    "/workspaces/:workspaceId/approvers",
    guard.workspace("workspaceId", { workspace: ["manage_settings"] }),
    async (c) => {
      const workspaceId = c.get("workspaceId");
      const actorId = c.get("userId");
      const body = await parseJsonBody(c, putApproversBodySchema);
      const config = await updateApproversConfig(
        kaneo.storage(workspaceId),
        workspaceId,
        actorId,
        body,
      );
      return c.json({ config }, 200);
    },
  );

  // 13a. GET /workspaces/:workspaceId/views (single-doc shared saved views)
  routes.get(
    "/workspaces/:workspaceId/views",
    guard.workspace("workspaceId", { workspace: ["read"] }),
    async (c) => {
      const workspaceId = c.get("workspaceId");
      const result = await listSharedSavedViews(kaneo.storage(workspaceId));
      return c.json(result, 200);
    },
  );

  // 13b. POST /workspaces/:workspaceId/views
  routes.post(
    "/workspaces/:workspaceId/views",
    guard.workspace("workspaceId", { workspace: ["read"], task: ["update"] }),
    async (c) => {
      const workspaceId = c.get("workspaceId");
      const actorId = c.get("userId");
      const body = await parseJsonBody(c, createSavedViewBodySchema);
      const view = await createSharedSavedView(kaneo.storage(workspaceId), workspaceId, actorId, body);
      return c.json({ view }, 201);
    },
  );

  // 13c. PUT /workspaces/:workspaceId/views/:viewId
  routes.put(
    "/workspaces/:workspaceId/views/:viewId",
    guard.workspace("workspaceId", { workspace: ["read"], task: ["update"] }),
    async (c) => {
      const workspaceId = c.get("workspaceId");
      const actorId = c.get("userId");
      const viewId = parseParam(urlSafeIdSchema, c.req.param("viewId"), "viewId");
      const body = await parseJsonBody(c, updateSavedViewBodySchema);
      const isAdmin = await checkManageSettings(kaneo, c);
      const view = await updateSharedSavedView(
        kaneo.storage(workspaceId),
        workspaceId,
        viewId,
        actorId,
        isAdmin,
        body,
      );
      return c.json({ view }, 200);
    },
  );

  // 13d. DELETE /workspaces/:workspaceId/views/:viewId
  routes.delete(
    "/workspaces/:workspaceId/views/:viewId",
    guard.workspace("workspaceId", { workspace: ["read"], task: ["update"] }),
    async (c) => {
      const workspaceId = c.get("workspaceId");
      const actorId = c.get("userId");
      const viewId = parseParam(urlSafeIdSchema, c.req.param("viewId"), "viewId");
      const isAdmin = await checkManageSettings(kaneo, c);
      const result = await deleteSharedSavedView(
        kaneo.storage(workspaceId),
        workspaceId,
        viewId,
        actorId,
        isAdmin,
      );
      return c.json(result, 200);
    },
  );

  // 14. GET /workspaces/:workspaceId/mcp-status
  routes.get(
    "/workspaces/:workspaceId/mcp-status",
    guard.workspace("workspaceId", { workspace: ["read"] }),
    async (c) => {
      return c.json(mcpStatus, 200);
    },
  );

  // Helper: check if caller can share items across workspace or to other users
  const checkCanShare = (c: Context) =>
    runGuardCheck(
      guard.workspace("workspaceId", { workspace: ["read"], task: ["update"] }) as never,
      c,
    );

  // 15. Queries Library (/workspaces/:workspaceId/queries)
  routes.get(
    "/workspaces/:workspaceId/queries",
    guard.workspace("workspaceId", { workspace: ["read"] }),
    async (c) => {
      const workspaceId = c.get("workspaceId");
      const actorId = c.get("userId");
      const isAdmin = await checkManageSettings(kaneo, c);
      return c.json(await listSavedQueries(kaneo.storage(workspaceId), actorId, isAdmin), 200);
    },
  );

  routes.post(
    "/workspaces/:workspaceId/queries",
    guard.workspace("workspaceId", { workspace: ["read"] }),
    async (c) => {
      const workspaceId = c.get("workspaceId");
      const actorId = c.get("userId");
      const body = await parseJsonBody(c, upsertSavedQueryBodySchema);
      const canShare = await checkCanShare(c);
      const query = await createSavedQuery(kaneo.storage(workspaceId), workspaceId, actorId, canShare, body);
      return c.json({ query }, 201);
    },
  );

  routes.put(
    "/workspaces/:workspaceId/queries/:queryId",
    guard.workspace("workspaceId", { workspace: ["read"] }),
    async (c) => {
      const workspaceId = c.get("workspaceId");
      const actorId = c.get("userId");
      const queryId = parseParam(urlSafeIdSchema, c.req.param("queryId"), "queryId");
      const body = await parseJsonBody(c, upsertSavedQueryBodySchema);
      const [isAdmin, canShare] = await Promise.all([
        checkManageSettings(kaneo, c),
        checkCanShare(c),
      ]);
      const query = await updateSavedQuery(
        kaneo.storage(workspaceId),
        workspaceId,
        queryId,
        actorId,
        isAdmin,
        canShare,
        body,
      );
      return c.json({ query }, 200);
    },
  );

  routes.delete(
    "/workspaces/:workspaceId/queries/:queryId",
    guard.workspace("workspaceId", { workspace: ["read"] }),
    async (c) => {
      const workspaceId = c.get("workspaceId");
      const actorId = c.get("userId");
      const queryId = parseParam(urlSafeIdSchema, c.req.param("queryId"), "queryId");
      const isAdmin = await checkManageSettings(kaneo, c);
      return c.json(
        await deleteSavedQuery(kaneo.storage(workspaceId), workspaceId, queryId, actorId, isAdmin),
        200,
      );
    },
  );

  // 16. Visualizations Library (/workspaces/:workspaceId/visualizations)
  routes.get(
    "/workspaces/:workspaceId/visualizations",
    guard.workspace("workspaceId", { workspace: ["read"] }),
    async (c) => {
      const workspaceId = c.get("workspaceId");
      const actorId = c.get("userId");
      const isAdmin = await checkManageSettings(kaneo, c);
      return c.json(await listVisualizations(kaneo.storage(workspaceId), actorId, isAdmin), 200);
    },
  );

  routes.post(
    "/workspaces/:workspaceId/visualizations",
    guard.workspace("workspaceId", { workspace: ["read"] }),
    async (c) => {
      const workspaceId = c.get("workspaceId");
      const actorId = c.get("userId");
      const body = await parseJsonBody(c, upsertVisualizationBodySchema);
      const canShare = await checkCanShare(c);
      const visualization = await createVisualization(
        kaneo.storage(workspaceId),
        workspaceId,
        actorId,
        canShare,
        body,
      );
      return c.json({ visualization }, 201);
    },
  );

  routes.put(
    "/workspaces/:workspaceId/visualizations/:vizId",
    guard.workspace("workspaceId", { workspace: ["read"] }),
    async (c) => {
      const workspaceId = c.get("workspaceId");
      const actorId = c.get("userId");
      const vizId = parseParam(urlSafeIdSchema, c.req.param("vizId"), "vizId");
      const body = await parseJsonBody(c, upsertVisualizationBodySchema);
      const [isAdmin, canShare] = await Promise.all([
        checkManageSettings(kaneo, c),
        checkCanShare(c),
      ]);
      const visualization = await updateVisualization(
        kaneo.storage(workspaceId),
        workspaceId,
        vizId,
        actorId,
        isAdmin,
        canShare,
        body,
      );
      return c.json({ visualization }, 200);
    },
  );

  routes.delete(
    "/workspaces/:workspaceId/visualizations/:vizId",
    guard.workspace("workspaceId", { workspace: ["read"] }),
    async (c) => {
      const workspaceId = c.get("workspaceId");
      const actorId = c.get("userId");
      const vizId = parseParam(urlSafeIdSchema, c.req.param("vizId"), "vizId");
      const isAdmin = await checkManageSettings(kaneo, c);
      return c.json(
        await deleteVisualization(kaneo.storage(workspaceId), workspaceId, vizId, actorId, isAdmin),
        200,
      );
    },
  );

  // 17. Dashboard Layouts (/workspaces/:workspaceId/dashboards)
  routes.get(
    "/workspaces/:workspaceId/dashboards",
    guard.workspace("workspaceId", { workspace: ["read"] }),
    async (c) => {
      const workspaceId = c.get("workspaceId");
      const actorId = c.get("userId");
      const isAdmin = await checkManageSettings(kaneo, c);
      return c.json(await listDashboardLayouts(kaneo.storage(workspaceId), actorId, isAdmin), 200);
    },
  );

  routes.post(
    "/workspaces/:workspaceId/dashboards",
    guard.workspace("workspaceId", { workspace: ["read"] }),
    async (c) => {
      const workspaceId = c.get("workspaceId");
      const actorId = c.get("userId");
      const body = await parseJsonBody(c, upsertDashboardLayoutBodySchema);
      const canShare = await checkCanShare(c);
      const dashboard = await createDashboardLayout(
        kaneo.storage(workspaceId),
        workspaceId,
        actorId,
        canShare,
        body,
      );
      return c.json({ dashboard }, 201);
    },
  );

  routes.put(
    "/workspaces/:workspaceId/dashboards/:dashId",
    guard.workspace("workspaceId", { workspace: ["read"] }),
    async (c) => {
      const workspaceId = c.get("workspaceId");
      const actorId = c.get("userId");
      const dashId = parseParam(urlSafeIdSchema, c.req.param("dashId"), "dashId");
      const body = await parseJsonBody(c, upsertDashboardLayoutBodySchema);
      const [isAdmin, canShare] = await Promise.all([
        checkManageSettings(kaneo, c),
        checkCanShare(c),
      ]);
      const dashboard = await updateDashboardLayout(
        kaneo.storage(workspaceId),
        workspaceId,
        dashId,
        actorId,
        isAdmin,
        canShare,
        body,
      );
      return c.json({ dashboard }, 200);
    },
  );

  routes.delete(
    "/workspaces/:workspaceId/dashboards/:dashId",
    guard.workspace("workspaceId", { workspace: ["read"] }),
    async (c) => {
      const workspaceId = c.get("workspaceId");
      const actorId = c.get("userId");
      const dashId = parseParam(urlSafeIdSchema, c.req.param("dashId"), "dashId");
      const isAdmin = await checkManageSettings(kaneo, c);
      return c.json(
        await deleteDashboardLayout(kaneo.storage(workspaceId), workspaceId, dashId, actorId, isAdmin),
        200,
      );
    },
  );
}
