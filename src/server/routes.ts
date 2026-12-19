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
  createTimeoffBodySchema,
  decideTimeoffBodySchema,
  patchDailyBodySchema,
  putApproversBodySchema,
  putDailyBodySchema,
  putEffortBodySchema,
  summaryBatchBodySchema,
  timeoffQuerySchema,
  urlSafeIdSchema,
} from "../shared/schemas.js";
import type { agileSettings } from "./settings.js";
import {
  createHoliday,
  createTimeoff,
  decideTimeoff,
  deleteHoliday,
  deleteTimeoff,
  getApproversConfig,
  getProjectSummary,
  getProjectSummaryBatch,
  HttpDomainError,
  listTimeoffAndHolidays,
  patchTaskDailyLog,
  StorageError,
  updateApproversConfig,
  upsertTaskDailyLog,
  upsertTaskEffort,
} from "./storage.js";

type AgileServerContext = ServerContext<unknown, typeof agileSettings>;

function parseParam<T>(schema: z.ZodType<T>, raw: string, label: string): T {
  const res = schema.safeParse(raw);
  if (!res.success) {
    throw new HttpDomainError(400, "VALIDATION_ERROR", `Invalid ${label}: ${res.error.issues[0]?.message ?? "invalid"}`);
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

async function checkManageSettings(kaneo: AgileServerContext, c: Context): Promise<boolean> {
  const guardMiddleware = kaneo.guard.workspace("workspaceId", {
    workspace: ["manage_settings"],
  });
  let passed = false;
  try {
    const result = await guardMiddleware(c as never, async () => {
      passed = true;
      // Satisfy Hono combine/every middleware expectations that c.res exists after next()
      c.res = new Response(null, { status: 200 });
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

export function registerAgileRoutes(kaneo: AgileServerContext): void {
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

  // 4. PUT /projects/:projectId/tasks/:taskId/daily/:date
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

  // 5. PATCH /projects/:projectId/tasks/:taskId/daily/:date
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
      const refToday = todayUtc();
      if (
        !isWithinUtcWindow(
          body.startDate,
          -SERVER_DATE_CUSHION_DAYS,
          SERVER_DATE_CUSHION_DAYS,
          refToday,
        )
      ) {
        throw new HttpDomainError(
          400,
          "DATE_OUT_OF_RANGE",
          "Time-off startDate must be within ±366 days of today (UTC)",
        );
      }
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
}
