import type {
  PermissionRequirement,
  PluginStorage,
  ServerContext,
  SettingsValues,
} from "@kaneo/plugin-sdk/server";
import { z } from "zod";
import { applyAqlPostOps, parseAql } from "../shared/aql.js";
import {
  addDaysUtc,
  DEFAULT_TIMEOFF_LOOKBACK_DAYS,
  spanDaysInclusive,
  todayUtc,
} from "../shared/dates.js";
import {
  BUILT_IN_STARTER_VIEWS,
  computeFlatWorklogs,
  computePivot,
  resolvePivotTimeWindow,
  resolveTimeoffQueryWindow,
  type PivotColumn,
  type PivotTaskInput,
  type WorkspaceLabelDTO,
} from "../shared/pivot.js";
import { normalizeTaskWorklogs, type TaskRelationDTO } from "../shared/rollup.js";
import {
  calendarDateSchema,
  dashboardRowSchema,
  MAX_DAILY_ACTUAL_DAYS,
  MAX_MCP_HYDRATED_TASKS,
  MAX_MCP_PIVOT_COLS,
  MAX_MCP_PIVOT_ROWS,
  MAX_MCP_POINT_READS,
  MAX_MCP_PROJECTS,
  MAX_NOTE_LENGTH,
  MAX_PLAN_DAYS,
  MAX_TIMEOFF_SPAN_DAYS,
  safeUserIdSchema,
  sanitizeAgileSettings,
  savedViewConfigSchema,
  savedViewFiltersSchema,
  sharedUserIdsSchema,
  shareVisibilitySchema,
  timeoffKindSchema,
  urlSafeIdSchema,
  vizOptionsSchema,
  vizTypeSchema,
  type HolidayRecord,
  type SavedViewConfig,
  type TaskEffortDocument,
  type TimeoffRecord,
} from "../shared/schemas.js";
import type { agileSettings } from "./settings.js";
import {
  createDashboardLayout,
  createSavedQuery,
  createTimeoff,
  createVisualization,
  decideTimeoff,
  deleteDashboardLayout,
  deleteSavedQuery,
  deleteTaskWorklog,
  deleteTimeoff,
  deleteVisualization,
  getProjectSummary,
  HttpDomainError,
  listDashboardLayouts,
  listSavedQueries,
  listSharedSavedViews,
  listTimeoffAndHolidays,
  listVisualizations,
  mapWithConcurrency,
  taskStorageKey,
  updateDashboardLayout,
  updateSavedQuery,
  updateVisualization,
  upsertTaskEffort,
  upsertTaskWorklog,
} from "./storage.js";

export const MCP_CONTRACT_VERSION = 1 as const;
export const MCP_NAMESPACE = "agile" as const;
const MCP_CONCURRENCY = 4;

export type PluginMcpCoreReadClient = {
  listAccessibleProjects(): Promise<
    Array<{ id: string; slug: string; name: string; archivedAt: string | null }>
  >;
  listProjectTasks(projectId: string): Promise<
    Array<{
      id: string;
      number: number | null;
      title: string;
      status: string;
      isFinalStatus: boolean;
      archivedAt: string | null;
      assigneeId: string | null;
      startDate: string | null;
      dueDate: string | null;
    }>
  >;
  listProjectRelations(projectId: string): Promise<
    Array<{
      id: string;
      sourceTaskId: string;
      targetTaskId: string;
      relationType: string;
    }>
  >;
  listWorkspaceLabels(): Promise<WorkspaceLabelDTO[]>;
  listWorkspaceMembers(): Promise<Array<{ id: string; name: string; role: string }>>;
};

export type PluginMcpHandlerContext = {
  workspaceId: string;
  userId: string;
  isWorkspaceAdmin: boolean;
  storage: PluginStorage;
  settings: SettingsValues<typeof agileSettings>;
  core: PluginMcpCoreReadClient;
};

export type PluginMcpToolDefinition<TInput extends z.ZodTypeAny = z.ZodTypeAny> = {
  name: string;
  mcpNamespace?: string;
  description: string;
  mode: "read" | "write";
  permissions: PermissionRequirement;
  resourceBindings?: {
    workspaceParam: string;
    projectParam?: string;
    taskParam?: string;
  };
  inputSchema: TInput;
  handler: (input: z.output<TInput>, ctx: PluginMcpHandlerContext) => Promise<unknown>;
};

export type McpCapableServerContext = ServerContext<unknown, typeof agileSettings> & {
  capabilities?: { mcpToolsVersion?: number };
  registerMcpTool?: <TInput extends z.ZodTypeAny>(def: PluginMcpToolDefinition<TInput>) => void;
};

export type McpRegistrationStatus = Readonly<{
  hostSupported: boolean;
  contractVersion: typeof MCP_CONTRACT_VERSION;
  namespace: typeof MCP_NAMESPACE;
  registeredTools: readonly string[];
}>;

export type McpErrorCode =
  | "VALIDATION_ERROR"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "STORAGE_ERROR";

export type McpToolEnvelope<T = unknown> =
  | { ok: true; data: T; warnings?: string[] }
  | { ok: false; error: { code: McpErrorCode; message: string } };

function mcpOk<T>(data: T, warnings?: string[]): McpToolEnvelope<T> {
  return warnings && warnings.length > 0 ? { ok: true, data, warnings } : { ok: true, data };
}

function mcpErr(code: McpErrorCode, message: string): McpToolEnvelope<never> {
  return { ok: false, error: { code, message } };
}

function mapDomainError(err: unknown): McpToolEnvelope<never> {
  if (err instanceof HttpDomainError) {
    const code: McpErrorCode =
      err.status === 400
        ? "VALIDATION_ERROR"
        : err.status === 403
          ? "FORBIDDEN"
          : err.status === 404
            ? "NOT_FOUND"
            : err.status === 409
              ? "CONFLICT"
              : "STORAGE_ERROR";
    return mcpErr(code, err.message);
  }
  return mcpErr("STORAGE_ERROR", err instanceof Error ? err.message : "Unexpected error");
}

const setEffortInputSchema = z.object({
  workspaceId: urlSafeIdSchema,
  projectId: urlSafeIdSchema,
  taskId: urlSafeIdSchema,
  planDays: z.number().finite().min(0).max(MAX_PLAN_DAYS),
  expectedUpdatedAt: z.string().nullable().optional(),
});

const logWorkInputSchema = z
  .object({
    workspaceId: urlSafeIdSchema,
    projectId: urlSafeIdSchema,
    taskId: urlSafeIdSchema,
    userId: safeUserIdSchema,
    date: calendarDateSchema,
    actualDays: z.number().finite().min(0).max(MAX_DAILY_ACTUAL_DAYS).optional(),
    note: z.string().max(MAX_NOTE_LENGTH).default(""),
    isBlocker: z.boolean().default(false),
    clear: z.boolean().default(false),
    expectedEntryUpdatedAt: z.string().nullable().optional(),
  })
  .refine((v) => v.clear || v.actualDays !== undefined, {
    message: "actualDays is required unless clear is true",
    path: ["actualDays"],
  });

const listWorklogsInputSchema = z
  .object({
    workspaceId: urlSafeIdSchema,
    projectId: urlSafeIdSchema.optional(),
    taskId: urlSafeIdSchema.optional(),
    projectIds: z.array(urlSafeIdSchema).max(100).optional(),
    userId: safeUserIdSchema.optional(),
    from: calendarDateSchema.optional(),
    to: calendarDateSchema.optional(),
    limit: z.number().int().min(1).max(500).default(200),
  })
  .superRefine((v, ctx) => {
    if (v.taskId && !v.projectId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["projectId"],
        message: "projectId is required when taskId is supplied",
      });
    }
    if (v.projectId && v.projectIds && v.projectIds.length > 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["projectIds"],
        message: "Specify either projectId or projectIds, not both",
      });
    }
    if (v.from && v.to && v.from > v.to) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["to"],
        message: "from must be <= to",
      });
    }
  });

const setTimeoffInputSchema = z
  .discriminatedUnion("action", [
    z.object({
      workspaceId: urlSafeIdSchema,
      action: z.literal("create"),
      kind: timeoffKindSchema,
      userId: safeUserIdSchema.optional(),
      startDate: calendarDateSchema,
      endDate: calendarDateSchema,
      note: z.string().max(MAX_NOTE_LENGTH).default(""),
      initialStatus: z.enum(["waiting_approval", "approved"]).default("waiting_approval"),
    }),
    z.object({
      workspaceId: urlSafeIdSchema,
      action: z.literal("decide"),
      leaveId: urlSafeIdSchema,
      decision: z.enum(["approved", "rejected"]),
    }),
    z.object({
      workspaceId: urlSafeIdSchema,
      action: z.literal("delete"),
      leaveId: urlSafeIdSchema,
    }),
  ])
  .superRefine((v, ctx) => {
    if (v.action !== "create") return;
    if (v.startDate > v.endDate) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["endDate"],
        message: "startDate must be <= endDate",
      });
    } else if (spanDaysInclusive(v.startDate, v.endDate) > MAX_TIMEOFF_SPAN_DAYS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["endDate"],
        message: `Time-off span cannot exceed ${MAX_TIMEOFF_SPAN_DAYS} days`,
      });
    }
  });

const runPivotInputSchema = z
  .object({
    workspaceId: urlSafeIdSchema,
    savedViewId: z.string().trim().min(1).max(128).optional(),
    filterOverrides: savedViewFiltersSchema.partial().optional(),
    config: savedViewConfigSchema.optional(),
    today: calendarDateSchema.optional(),
  })
  .superRefine((v, ctx) => {
    const hasView = Boolean(v.savedViewId);
    const hasConfig = Boolean(v.config);
    if (hasView === hasConfig) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["savedViewId"],
        message: "Provide exactly one of savedViewId or config",
      });
    }
    if (v.filterOverrides && !hasView) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["filterOverrides"],
        message: "filterOverrides is only allowed when savedViewId is provided",
      });
    }
  });

async function hydrateProjectsForMcp(input: {
  ctx: PluginMcpHandlerContext;
  requestedProjectIds?: string[];
  includeRelations: boolean;
  log?: { warn: (...args: unknown[]) => void };
}): Promise<{
  projects: Array<{ id: string; slug: string; name: string }>;
  tasks: PivotTaskInput[];
  relationsByProjectId: Record<string, TaskRelationDTO[]>;
  effortByTaskId: Record<string, TaskEffortDocument>;
  partialScope: boolean;
  warnings: string[];
}> {
  const { ctx, requestedProjectIds, includeRelations, log } = input;
  const warnings = new Set<string>();
  let partialScope = false;

  const accessible = (await ctx.core.listAccessibleProjects()).filter((p) => !p.archivedAt);
  const accessibleById = new Map(accessible.map((p) => [p.id, p]));

  let selectedProjects = accessible;
  if (requestedProjectIds && requestedProjectIds.length > 0) {
    const uniqueReq = [...new Set(requestedProjectIds)];
    const matched: typeof accessible = [];
    for (const pid of uniqueReq) {
      const found = accessibleById.get(pid);
      if (found) matched.push(found);
      else partialScope = true;
    }
    selectedProjects = matched;
  }

  if (selectedProjects.length > MAX_MCP_PROJECTS) {
    selectedProjects = selectedProjects.slice(0, MAX_MCP_PROJECTS);
    partialScope = true;
  }

  const tasks: PivotTaskInput[] = [];
  const relationsByProjectId: Record<string, TaskRelationDTO[]> = {};
  const effortByTaskId: Record<string, TaskEffortDocument> = {};
  let remainingPointReads = MAX_MCP_POINT_READS;
  let hydratedTaskCount = 0;

  await mapWithConcurrency(selectedProjects, MCP_CONCURRENCY, async (project) => {
    try {
      const [rawTasks, rawRelations, summary] = await Promise.all([
        ctx.core.listProjectTasks(project.id),
        includeRelations ? ctx.core.listProjectRelations(project.id) : Promise.resolve([]),
        getProjectSummary(ctx.storage, project.id),
      ]);

      const activeTasks = rawTasks.filter((t) => !t.archivedAt);
      const allowedCount = Math.max(0, MAX_MCP_HYDRATED_TASKS - hydratedTaskCount);
      const slicedTasks = activeTasks.slice(0, allowedCount);
      if (slicedTasks.length < activeTasks.length) {
        partialScope = true;
      }
      hydratedTaskCount += slicedTasks.length;

      for (const t of slicedTasks) {
        tasks.push({ ...t, projectId: project.id });
      }
      if (includeRelations) {
        relationsByProjectId[project.id] = rawRelations;
      }
      for (const [tid, doc] of Object.entries(summary.tasks)) {
        effortByTaskId[tid] = doc;
      }

      // Inversion fallback on STORAGE_TRUNCATED: bounded global point-reads for missing active tasks
      if (summary.truncated) {
        const missingIds = slicedTasks
          .map((t) => t.id)
          .filter((tid) => !Object.hasOwn(summary.tasks, tid));
        if (missingIds.length > 0) {
          const canRead = Math.min(missingIds.length, remainingPointReads);
          remainingPointReads -= canRead;
          if (canRead < missingIds.length) {
            warnings.add("STORAGE_TRUNCATED");
            partialScope = true;
          }
          const idsToFetch = missingIds.slice(0, canRead);
          await mapWithConcurrency(idsToFetch, MCP_CONCURRENCY, async (tid) => {
            const doc = await ctx.storage.get<TaskEffortDocument>(taskStorageKey(project.id, tid));
            if (doc) effortByTaskId[tid] = doc;
          });
        }
      }
    } catch (err) {
      log?.warn(`MCP project hydration isolated error for ${project.id}:`, err);
      partialScope = true;
    }
  });

  if (partialScope) {
    warnings.add("PARTIAL_WORKSPACE_SCOPE");
  }

  return {
    projects: selectedProjects.map((p) => ({ id: p.id, slug: p.slug, name: p.name })),
    tasks,
    relationsByProjectId,
    effortByTaskId,
    partialScope,
    warnings: [...warnings],
  };
}

function capPivotColumns(
  columns: PivotColumn[],
  colAxis: SavedViewConfig["cols"],
): { columns: PivotColumn[]; truncated: boolean } {
  if (columns.length <= MAX_MCP_PIVOT_COLS) {
    return { columns, truncated: false };
  }
  const specialKinds = new Set(["overdue", "unscheduled", "beyond_window", "unlabeled"]);
  const special = columns.filter((c) => specialKinds.has(c.kind));
  const regular = columns.filter((c) => !specialKinds.has(c.kind));
  const keepCount = Math.max(0, MAX_MCP_PIVOT_COLS - special.length);
  const keptRegular =
    colAxis === "month" || colAxis === "week"
      ? regular.slice(-keepCount)
      : regular.slice(0, keepCount);
  return {
    columns: [...keptRegular, ...special],
    truncated: true,
  };
}

export function registerAgileMcpTools(kaneo: McpCapableServerContext): McpRegistrationStatus {
  const hostSupported =
    typeof kaneo.registerMcpTool === "function" &&
    kaneo.capabilities?.mcpToolsVersion === MCP_CONTRACT_VERSION;

  if (!hostSupported) {
    kaneo.log.info(
      `MCP registration skipped: host SDK lacks compatible registerMcpTool v${MCP_CONTRACT_VERSION}`,
    );
    return Object.freeze({
      hostSupported: false,
      contractVersion: MCP_CONTRACT_VERSION,
      namespace: MCP_NAMESPACE,
      registeredTools: Object.freeze([]),
    });
  }

  const register = kaneo.registerMcpTool!;
  const registered: string[] = [];

  const registerTool = <TInput extends z.ZodTypeAny>(def: PluginMcpToolDefinition<TInput>): void => {
    register({ ...def, mcpNamespace: MCP_NAMESPACE });
    registered.push(`${MCP_NAMESPACE}_${def.name}`);
  };

  // 1. agile_set_effort
  registerTool({
    name: "set_effort",
    description: "Set planned effort (planDays) on a Kaneo task without overwriting daily worklogs.",
    mode: "write",
    permissions: { task: ["update"] },
    resourceBindings: {
      workspaceParam: "workspaceId",
      projectParam: "projectId",
      taskParam: "taskId",
    },
    inputSchema: setEffortInputSchema,
    handler: async (input, ctx) => {
      try {
        const record = await upsertTaskEffort(
          ctx.storage,
          ctx.workspaceId,
          input.projectId,
          input.taskId,
          ctx.userId,
          { planDays: input.planDays, expectedUpdatedAt: input.expectedUpdatedAt },
        );
        const settings = sanitizeAgileSettings(ctx.settings);
        const warnings = settings.mirrorCustomFields ? ["MIRROR_CUSTOM_FIELDS_DEFERRED"] : undefined;
        return mcpOk({ record }, warnings);
      } catch (err) {
        return mapDomainError(err);
      }
    },
  });

  // 2. agile_log_work
  registerTool({
    name: "log_work",
    description: "Log, update, or clear a user's daily actual mandays worklog on a Kaneo task.",
    mode: "write",
    permissions: { task: ["update"] },
    resourceBindings: {
      workspaceParam: "workspaceId",
      projectParam: "projectId",
      taskParam: "taskId",
    },
    inputSchema: logWorkInputSchema,
    handler: async (input, ctx) => {
      try {
        if (input.userId !== ctx.userId && !ctx.isWorkspaceAdmin) {
          return mcpErr("FORBIDDEN", "Only Workspace Admins can log or clear worklogs for other users");
        }
        const members = await ctx.core.listWorkspaceMembers();
        if (!members.some((m) => m.id === input.userId)) {
          return mcpErr("VALIDATION_ERROR", `User ${input.userId} is not a workspace member`);
        }

        const record = input.clear
          ? await deleteTaskWorklog(
              ctx.storage,
              ctx.workspaceId,
              input.projectId,
              input.taskId,
              input.date,
              input.userId,
              ctx.userId,
              input.expectedEntryUpdatedAt,
            )
          : await upsertTaskWorklog(
              ctx.storage,
              ctx.workspaceId,
              input.projectId,
              input.taskId,
              input.date,
              input.userId,
              ctx.userId,
              {
                actualDays: input.actualDays!,
                note: input.note,
                isBlocker: input.isBlocker,
                expectedEntryUpdatedAt: input.expectedEntryUpdatedAt,
              },
            );

        const settings = sanitizeAgileSettings(ctx.settings);
        const warnings = settings.mirrorCustomFields ? ["MIRROR_CUSTOM_FIELDS_DEFERRED"] : undefined;
        return mcpOk({ record }, warnings);
      } catch (err) {
        return mapDomainError(err);
      }
    },
  });

  // 3. agile_list_worklogs
  registerTool({
    name: "list_worklogs",
    description:
      "List daily actual worklogs for a single task (O(1) via projectId+taskId), a single project, or accessible workspace projects.",
    mode: "read",
    permissions: { workspace: ["read"] },
    resourceBindings: { workspaceParam: "workspaceId" },
    inputSchema: listWorklogsInputSchema,
    handler: async (input, ctx) => {
      try {
        type WorklogListItem = {
          projectId: string;
          projectSlug: string;
          taskId: string;
          taskKey: string | null;
          date: string;
          userId: string;
          actualDays: number;
          note: string;
          isBlocker: boolean;
          updatedAt: string;
        };

        // Branch (a): projectId + taskId -> O(1) storage.get
        if (input.projectId && input.taskId) {
          const accessible = await ctx.core.listAccessibleProjects();
          const project = accessible.find((p) => p.id === input.projectId);
          if (!project) {
            return mcpErr("NOT_FOUND", `Project ${input.projectId} not found or inaccessible`);
          }
          const doc = await ctx.storage.get<TaskEffortDocument>(
            taskStorageKey(input.projectId, input.taskId),
          );
          const worklogs = normalizeTaskWorklogs(doc);
          const entries: WorklogListItem[] = [];
          for (const date of Object.keys(worklogs)) {
            if (input.from && date < input.from) continue;
            if (input.to && date > input.to) continue;
            const byUser = worklogs[date]!;
            for (const uid of Object.keys(byUser)) {
              if (input.userId && uid !== input.userId) continue;
              const entry = byUser[uid]!;
              entries.push({
                projectId: project.id,
                projectSlug: project.slug,
                taskId: input.taskId,
                taskKey: null,
                date,
                userId: uid,
                actualDays: entry.actualDays,
                note: entry.note,
                isBlocker: entry.isBlocker,
                updatedAt: entry.updatedAt,
              });
            }
          }
          entries.sort(
            (a, b) =>
              b.date.localeCompare(a.date) ||
              a.taskId.localeCompare(b.taskId) ||
              a.userId.localeCompare(b.userId),
          );
          const truncated = entries.length > input.limit;
          return mcpOk({
            entries: entries.slice(0, input.limit),
            truncated,
            partialScope: false,
            warnings: [],
          });
        }

        // Branch (b): projectId without taskId -> single project (must exist & be accessible)
        let requestedProjectIds = input.projectIds;
        if (input.projectId) {
          const accessible = (await ctx.core.listAccessibleProjects()).filter((p) => !p.archivedAt);
          if (!accessible.some((p) => p.id === input.projectId)) {
            return mcpErr("NOT_FOUND", `Project ${input.projectId} not found or inaccessible`);
          }
          requestedProjectIds = [input.projectId];
        }

        // Branch (b)/(c): hydrated projects
        const hydrated = await hydrateProjectsForMcp({
          ctx,
          requestedProjectIds,
          includeRelations: false,
          log: kaneo.log,
        });
        const projectById = new Map(hydrated.projects.map((p) => [p.id, p]));
        const entries: WorklogListItem[] = [];

        for (const task of hydrated.tasks) {
          const doc = hydrated.effortByTaskId[task.id];
          if (!doc) continue;
          const worklogs = normalizeTaskWorklogs(doc);
          const proj = projectById.get(task.projectId);
          const slug = proj?.slug ?? task.projectId;
          const taskKey = task.number !== null ? `${slug}-${task.number}` : task.id;
          for (const date of Object.keys(worklogs)) {
            if (input.from && date < input.from) continue;
            if (input.to && date > input.to) continue;
            const byUser = worklogs[date]!;
            for (const uid of Object.keys(byUser)) {
              if (input.userId && uid !== input.userId) continue;
              const entry = byUser[uid]!;
              entries.push({
                projectId: task.projectId,
                projectSlug: slug,
                taskId: task.id,
                taskKey,
                date,
                userId: uid,
                actualDays: entry.actualDays,
                note: entry.note,
                isBlocker: entry.isBlocker,
                updatedAt: entry.updatedAt,
              });
            }
          }
        }

        entries.sort(
          (a, b) =>
            b.date.localeCompare(a.date) ||
            a.taskId.localeCompare(b.taskId) ||
            a.userId.localeCompare(b.userId),
        );
        const truncated = entries.length > input.limit;
        return mcpOk({
          entries: entries.slice(0, input.limit),
          truncated,
          partialScope: hydrated.partialScope,
          warnings: hydrated.warnings,
        });
      } catch (err) {
        return mapDomainError(err);
      }
    },
  });

  // 4. agile_set_timeoff
  registerTool({
    name: "set_timeoff",
    description: "Create, approve/reject, or delete a workspace member time-off leave record.",
    mode: "write",
    permissions: { workspace: ["read"], task: ["update"] },
    resourceBindings: { workspaceParam: "workspaceId" },
    inputSchema: setTimeoffInputSchema,
    handler: async (input, ctx) => {
      try {
        if (input.action === "create") {
          const targetUserId = input.userId ?? ctx.userId;
          if (targetUserId !== ctx.userId && !ctx.isWorkspaceAdmin) {
            return mcpErr(
              "FORBIDDEN",
              "Only Workspace Admins can create time-off entries for other members",
            );
          }
          const members = await ctx.core.listWorkspaceMembers();
          const member = members.find((m) => m.id === targetUserId);
          if (!member) {
            return mcpErr("VALIDATION_ERROR", `User ${targetUserId} is not a workspace member`);
          }
          const leave = await createTimeoff(
            ctx.storage,
            ctx.workspaceId,
            ctx.userId,
            {
              kind: input.kind,
              userId: targetUserId,
              memberName: member.name,
              startDate: input.startDate,
              endDate: input.endDate,
              note: input.note,
              initialStatus: input.initialStatus,
            },
            ctx.isWorkspaceAdmin,
          );
          return mcpOk({ leave });
        }

        if (input.action === "decide") {
          const leave = await decideTimeoff(
            ctx.storage,
            ctx.workspaceId,
            input.leaveId,
            ctx.userId,
            input.decision,
            ctx.isWorkspaceAdmin,
          );
          return mcpOk({ leave });
        }

        const deleted = await deleteTimeoff(
          ctx.storage,
          ctx.workspaceId,
          input.leaveId,
          ctx.userId,
          ctx.isWorkspaceAdmin,
        );
        return mcpOk({ deleted: deleted.deleted, leaveId: deleted.id });
      } catch (err) {
        return mapDomainError(err);
      }
    },
  });

  // 5. agile_run_pivot
  registerTool({
    name: "run_pivot",
    description:
      "Execute a saved/starter or ad-hoc generic Pivot Matrix or Flat Worklog report scoped to caller-accessible projects.",
    mode: "read",
    permissions: { workspace: ["read"] },
    resourceBindings: { workspaceParam: "workspaceId" },
    inputSchema: runPivotInputSchema,
    handler: async (input, ctx) => {
      try {
        const refToday = input.today ?? todayUtc();
        let resolvedConfig: SavedViewConfig;

        if (input.savedViewId) {
          const needle = input.savedViewId.trim();
          const needleLower = needle.toLowerCase();
          const starter = BUILT_IN_STARTER_VIEWS.find(
            (v) => v.id === needle || v.name.toLowerCase() === needleLower,
          );
          if (starter) {
            resolvedConfig = starter.config;
          } else {
            const { views } = await listSharedSavedViews(ctx.storage);
            const saved = views.find(
              (v) => v.id === needle || v.name.toLowerCase() === needleLower,
            );
            if (!saved) {
              return mcpErr("NOT_FOUND", `Saved view "${input.savedViewId}" not found`);
            }
            resolvedConfig = saved.config;
          }

          if (input.filterOverrides) {
            const merged = savedViewConfigSchema.safeParse({
              ...resolvedConfig,
              filters: {
                ...resolvedConfig.filters,
                ...input.filterOverrides,
              },
            });
            if (!merged.success) {
              return mcpErr(
                "VALIDATION_ERROR",
                merged.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "),
              );
            }
            resolvedConfig = merged.data;
          }
        } else {
          resolvedConfig = input.config!;
        }

        const hydrated = await hydrateProjectsForMcp({
          ctx,
          requestedProjectIds: resolvedConfig.filters.projectIds,
          includeRelations: true,
          log: kaneo.log,
        });
        const extraWarnings = [...hydrated.warnings];

        // Workspace labels (graceful degradation to LABELS_UNAVAILABLE)
        let workspaceLabels: WorkspaceLabelDTO[] = [];
        try {
          workspaceLabels = await ctx.core.listWorkspaceLabels();
        } catch {
          extraWarnings.push("LABELS_UNAVAILABLE");
        }

        const members = await ctx.core.listWorkspaceMembers();
        const settings = sanitizeAgileSettings(ctx.settings);

        // Compute timeWindow when cols is month/week so resolveTimeoffQueryWindow gets exact bounds
        let timeWindow: { from: string; to: string } | null = null;
        if (
          resolvedConfig.mode === "pivot" &&
          (resolvedConfig.cols === "month" || resolvedConfig.cols === "week")
        ) {
          let earliestWorklog: string | null = null;
          let latestForecast: string | null = null;
          for (const t of hydrated.tasks) {
            const wl = normalizeTaskWorklogs(hydrated.effortByTaskId[t.id]);
            for (const d of Object.keys(wl)) {
              if (earliestWorklog === null || d < earliestWorklog) earliestWorklog = d;
            }
            const due = t.dueDate?.slice(0, 10) ?? t.startDate?.slice(0, 10) ?? null;
            if (!t.isFinalStatus && due && due >= refToday) {
              if (latestForecast === null || due > latestForecast) latestForecast = due;
            }
          }
          const resolved = resolvePivotTimeWindow(
            resolvedConfig,
            refToday,
            earliestWorklog,
            latestForecast,
          );
          timeWindow = { from: resolved.from, to: resolved.to };
        }

        const timeoffWindow = resolveTimeoffQueryWindow(resolvedConfig, refToday, timeWindow);
        let leaves: TimeoffRecord[] = [];
        let holidays: HolidayRecord[] = [];
        if (timeoffWindow) {
          const minDate = addDaysUtc(refToday, -DEFAULT_TIMEOFF_LOOKBACK_DAYS);
          const maxDate = addDaysUtc(refToday, DEFAULT_TIMEOFF_LOOKBACK_DAYS);
          const outOfBounds = timeoffWindow.to < minDate || timeoffWindow.from > maxDate;
          const clampedFrom = timeoffWindow.from < minDate ? minDate : timeoffWindow.from;
          const clampedTo = timeoffWindow.to > maxDate ? maxDate : timeoffWindow.to;
          if (outOfBounds || clampedFrom !== timeoffWindow.from || clampedTo !== timeoffWindow.to) {
            extraWarnings.push("TIMEOFF_WINDOW_CLAMPED");
          }
          if (!outOfBounds) {
            const timeoffRes = await listTimeoffAndHolidays(
              ctx.storage,
              clampedFrom,
              clampedTo,
              refToday,
            );
            leaves = timeoffRes.entries;
            holidays = timeoffRes.holidays;
            if (timeoffRes.timeoffTruncated || timeoffRes.holidayTruncated) {
              extraWarnings.push("STORAGE_TRUNCATED");
            }
          }
        }

        if (resolvedConfig.mode === "flat_worklog") {
          const flat = computeFlatWorklogs({
            config: resolvedConfig,
            projects: hydrated.projects,
            tasks: hydrated.tasks,
            relationsByProjectId: hydrated.relationsByProjectId,
            effortByTaskId: hydrated.effortByTaskId,
            workspaceLabels,
            members,
            leaves,
            holidays,
            workingDays: settings.workingDays,
            dailyCapacityDays: settings.dailyCapacityDays,
            today: refToday,
            extraWarnings,
          });
          const truncated = flat.entries.length > MAX_MCP_PIVOT_ROWS;
          return mcpOk({
            mode: "flat_worklog" as const,
            memberSummaries: flat.memberSummaries,
            entries: flat.entries.slice(0, MAX_MCP_PIVOT_ROWS),
            fullTotals: flat.fullTotals,
            truncated,
            partialScope: hydrated.partialScope,
            warnings: [...new Set(flat.warnings)],
          });
        }

        const pivot = computePivot({
          config: resolvedConfig,
          projects: hydrated.projects,
          tasks: hydrated.tasks,
          relationsByProjectId: hydrated.relationsByProjectId,
          effortByTaskId: hydrated.effortByTaskId,
          workspaceLabels,
          members,
          leaves,
          holidays,
          workingDays: settings.workingDays,
          dailyCapacityDays: settings.dailyCapacityDays,
          today: refToday,
          weekStartsOn: 1,
          extraWarnings,
        });

        const { columns: cappedCols, truncated: colsTruncated } = capPivotColumns(
          pivot.columns,
          resolvedConfig.cols,
        );
        const keptColKeys = new Set(cappedCols.map((c) => c.key));
        const rowsTruncated = pivot.rows.length > MAX_MCP_PIVOT_ROWS;
        const cappedRows = pivot.rows.slice(0, MAX_MCP_PIVOT_ROWS).map((row) => {
          const filteredCells: typeof row.cells = {};
          for (const key of Object.keys(row.cells)) {
            if (keptColKeys.has(key)) filteredCells[key] = row.cells[key]!;
          }
          return { ...row, cells: filteredCells };
        });

        return mcpOk({
          mode: "pivot" as const,
          columns: cappedCols,
          rows: cappedRows,
          fullTotals: pivot.fullTotals,
          truncated: rowsTruncated || colsTruncated,
          partialScope: hydrated.partialScope,
          warnings: [...new Set(pivot.warnings)],
        });
      } catch (err) {
        return mapDomainError(err);
      }
    },
  });

  // 6. agile_manage_query (CRUD + run_aql with AQL v2)
  const manageQueryInputSchema = z.discriminatedUnion("action", [
    z.object({ workspaceId: urlSafeIdSchema, action: z.literal("list") }),
    z.object({ workspaceId: urlSafeIdSchema, action: z.literal("get"), queryId: urlSafeIdSchema }),
    z.object({
      workspaceId: urlSafeIdSchema,
      action: z.literal("create"),
      name: z.string().trim().min(1).max(80),
      description: z.string().max(300).default(""),
      visibility: shareVisibilitySchema.default("personal"),
      sharedUserIds: sharedUserIdsSchema,
      config: savedViewConfigSchema.optional(),
      aql: z.string().max(2000).optional(),
    }),
    z.object({
      workspaceId: urlSafeIdSchema,
      action: z.literal("update"),
      queryId: urlSafeIdSchema,
      name: z.string().trim().min(1).max(80),
      description: z.string().max(300).default(""),
      visibility: shareVisibilitySchema.default("personal"),
      sharedUserIds: sharedUserIdsSchema,
      config: savedViewConfigSchema.optional(),
      aql: z.string().max(2000).optional(),
    }),
    z.object({ workspaceId: urlSafeIdSchema, action: z.literal("delete"), queryId: urlSafeIdSchema }),
    z.object({
      workspaceId: urlSafeIdSchema,
      action: z.literal("run_aql"),
      aql: z.string().min(1).max(2000),
      today: calendarDateSchema.optional(),
    }),
  ]);

  registerTool({
    name: "manage_query",
    description:
      "Manage saved Dashboard Studio queries (list, get, create, update, delete) with sharing ACL (personal, users, workspace), or execute AQL v2 directly (supports relative WINDOW, NOT IN/!=, HAVING, ORDER BY, LIMIT).",
    mode: "write",
    permissions: { workspace: ["read"] },
    resourceBindings: { workspaceParam: "workspaceId" },
    inputSchema: manageQueryInputSchema,
    handler: async (input, ctx) => {
      try {
        const refToday = todayUtc();
        if (input.action === "list") {
          const { queries } = await listSavedQueries(ctx.storage, ctx.userId, ctx.isWorkspaceAdmin);
          return mcpOk({ queries, starters: BUILT_IN_STARTER_VIEWS });
        }
        if (input.action === "get") {
          const { queries } = await listSavedQueries(ctx.storage, ctx.userId, ctx.isWorkspaceAdmin);
          const found = queries.find((q) => q.id === input.queryId);
          if (!found) return mcpErr("NOT_FOUND", `Query "${input.queryId}" not found or not accessible`);
          return mcpOk({ query: found });
        }
        if (input.action === "delete") {
          const deleted = await deleteSavedQuery(ctx.storage, ctx.workspaceId, input.queryId, ctx.userId, ctx.isWorkspaceAdmin);
          return mcpOk(deleted);
        }

        if (input.action === "run_aql") {
          const aqlToday = input.today ?? refToday;
          const accessibleProjects = await ctx.core.listAccessibleProjects();
          const slugMap: Record<string, string> = {};
          for (const p of accessibleProjects) {
            slugMap[p.slug.toLowerCase()] = p.id;
            slugMap[p.slug] = p.id;
          }
          const parsed = parseAql(input.aql, slugMap, aqlToday);
          if (!parsed.ok) return mcpErr("VALIDATION_ERROR", parsed.error);

          const hydrated = await hydrateProjectsForMcp({
            ctx,
            requestedProjectIds: parsed.config.filters.projectIds,
            includeRelations: true,
            log: kaneo.log,
          });
          const workspaceLabels = await ctx.core.listWorkspaceLabels().catch(() => [] as WorkspaceLabelDTO[]);
          const members = await ctx.core.listWorkspaceMembers();
          const settings = sanitizeAgileSettings(ctx.settings);
          const from = parsed.config.filters.from ?? aqlToday;
          const to = parsed.config.filters.to ?? aqlToday;
          const timeoffRes = await listTimeoffAndHolidays(ctx.storage, from, to, aqlToday);

          const baseInput = {
            config: parsed.config,
            projects: hydrated.projects,
            tasks: hydrated.tasks,
            relationsByProjectId: hydrated.relationsByProjectId,
            effortByTaskId: hydrated.effortByTaskId,
            workspaceLabels,
            members,
            leaves: timeoffRes.entries,
            holidays: timeoffRes.holidays,
            workingDays: settings.workingDays,
            dailyCapacityDays: settings.dailyCapacityDays,
            today: aqlToday,
            weekStartsOn: 1 as const,
            extraWarnings: hydrated.warnings,
          };

          const rawResult =
            parsed.config.mode === "flat_worklog"
              ? computeFlatWorklogs(baseInput)
              : computePivot(baseInput);
          const finalResult = applyAqlPostOps(rawResult, parsed.postOps);
          return mcpOk({
            ...finalResult,
            appliedPostOps: parsed.postOps,
            resolvedWindow: { from: parsed.config.filters.from, to: parsed.config.filters.to },
          });
        }

        // create / update
        let resolvedConfig = input.config;
        if (!resolvedConfig && input.aql) {
          const accessibleProjects = await ctx.core.listAccessibleProjects();
          const slugMap: Record<string, string> = {};
          for (const p of accessibleProjects) {
            slugMap[p.slug.toLowerCase()] = p.id;
            slugMap[p.slug] = p.id;
          }
          const parsed = parseAql(input.aql, slugMap, refToday);
          if (!parsed.ok) return mcpErr("VALIDATION_ERROR", parsed.error);
          resolvedConfig = parsed.config;
        }
        if (!resolvedConfig) {
          return mcpErr("VALIDATION_ERROR", "Either config or aql must be provided.");
        }

        const members = await ctx.core.listWorkspaceMembers();
        const caller = members.find((m) => m.id === ctx.userId);
        const canShare = ctx.isWorkspaceAdmin || Boolean(caller && caller.role !== "viewer");

        if (input.action === "create") {
          const query = await createSavedQuery(ctx.storage, ctx.workspaceId, ctx.userId, canShare, {
            name: input.name,
            description: input.description,
            visibility: input.visibility,
            sharedUserIds: input.sharedUserIds,
            config: resolvedConfig,
            aql: input.aql,
          });
          return mcpOk({ query });
        }

        const query = await updateSavedQuery(
          ctx.storage,
          ctx.workspaceId,
          input.queryId,
          ctx.userId,
          ctx.isWorkspaceAdmin,
          canShare,
          {
            name: input.name,
            description: input.description,
            visibility: input.visibility,
            sharedUserIds: input.sharedUserIds,
            config: resolvedConfig,
            aql: input.aql,
          },
        );
        return mcpOk({ query });
      } catch (err) {
        return mapDomainError(err);
      }
    },
  });

  // 7. agile_manage_visualization (CRUD with sharing ACL)
  const manageVizInputSchema = z.discriminatedUnion("action", [
    z.object({ workspaceId: urlSafeIdSchema, action: z.literal("list") }),
    z.object({ workspaceId: urlSafeIdSchema, action: z.literal("get"), vizId: urlSafeIdSchema }),
    z.object({
      workspaceId: urlSafeIdSchema,
      action: z.literal("create"),
      name: z.string().trim().min(1).max(80),
      description: z.string().max(300).default(""),
      queryId: z.string().trim().min(1).max(128),
      vizType: vizTypeSchema,
      options: vizOptionsSchema.default({ showLegend: true, showValues: true, limit: 20 }),
      visibility: shareVisibilitySchema.default("personal"),
      sharedUserIds: sharedUserIdsSchema,
    }),
    z.object({
      workspaceId: urlSafeIdSchema,
      action: z.literal("update"),
      vizId: urlSafeIdSchema,
      name: z.string().trim().min(1).max(80),
      description: z.string().max(300).default(""),
      queryId: z.string().trim().min(1).max(128),
      vizType: vizTypeSchema,
      options: vizOptionsSchema.default({ showLegend: true, showValues: true, limit: 20 }),
      visibility: shareVisibilitySchema.default("personal"),
      sharedUserIds: sharedUserIdsSchema,
    }),
    z.object({ workspaceId: urlSafeIdSchema, action: z.literal("delete"), vizId: urlSafeIdSchema }),
  ]);

  registerTool({
    name: "manage_visualization",
    description:
      "Manage reusable Dashboard Studio visualization cards (table, flat, bar, column, stacked_bar, donut, kpi, progress) with sharing ACL.",
    mode: "write",
    permissions: { workspace: ["read"] },
    resourceBindings: { workspaceParam: "workspaceId" },
    inputSchema: manageVizInputSchema,
    handler: async (input, ctx) => {
      try {
        if (input.action === "list") {
          return mcpOk(await listVisualizations(ctx.storage, ctx.userId, ctx.isWorkspaceAdmin));
        }
        if (input.action === "get") {
          const { visualizations } = await listVisualizations(ctx.storage, ctx.userId, ctx.isWorkspaceAdmin);
          const found = visualizations.find((v) => v.id === input.vizId);
          if (!found) return mcpErr("NOT_FOUND", `Visualization "${input.vizId}" not found or not accessible`);
          return mcpOk({ visualization: found });
        }
        if (input.action === "delete") {
          return mcpOk(await deleteVisualization(ctx.storage, ctx.workspaceId, input.vizId, ctx.userId, ctx.isWorkspaceAdmin));
        }
        const members = await ctx.core.listWorkspaceMembers();
        const caller = members.find((m) => m.id === ctx.userId);
        const canShare = ctx.isWorkspaceAdmin || Boolean(caller && caller.role !== "viewer");

        if (input.action === "create") {
          const visualization = await createVisualization(ctx.storage, ctx.workspaceId, ctx.userId, canShare, {
            name: input.name,
            description: input.description,
            queryId: input.queryId,
            vizType: input.vizType,
            options: input.options,
            visibility: input.visibility,
            sharedUserIds: input.sharedUserIds,
          });
          return mcpOk({ visualization });
        }
        const visualization = await updateVisualization(
          ctx.storage,
          ctx.workspaceId,
          input.vizId,
          ctx.userId,
          ctx.isWorkspaceAdmin,
          canShare,
          {
            name: input.name,
            description: input.description,
            queryId: input.queryId,
            vizType: input.vizType,
            options: input.options,
            visibility: input.visibility,
            sharedUserIds: input.sharedUserIds,
          },
        );
        return mcpOk({ visualization });
      } catch (err) {
        return mapDomainError(err);
      }
    },
  });

  // 8. agile_manage_dashboard (CRUD with Elementor rows/cols + sharing ACL)
  const manageDashboardInputSchema = z.discriminatedUnion("action", [
    z.object({ workspaceId: urlSafeIdSchema, action: z.literal("list") }),
    z.object({ workspaceId: urlSafeIdSchema, action: z.literal("get"), dashId: urlSafeIdSchema }),
    z.object({
      workspaceId: urlSafeIdSchema,
      action: z.literal("create"),
      name: z.string().trim().min(1).max(80),
      description: z.string().max(300).default(""),
      visibility: shareVisibilitySchema.default("personal"),
      sharedUserIds: sharedUserIdsSchema,
      rows: z.array(dashboardRowSchema).max(20).default([]),
    }),
    z.object({
      workspaceId: urlSafeIdSchema,
      action: z.literal("update"),
      dashId: urlSafeIdSchema,
      name: z.string().trim().min(1).max(80),
      description: z.string().max(300).default(""),
      visibility: shareVisibilitySchema.default("personal"),
      sharedUserIds: sharedUserIdsSchema,
      rows: z.array(dashboardRowSchema).max(20).default([]),
    }),
    z.object({ workspaceId: urlSafeIdSchema, action: z.literal("delete"), dashId: urlSafeIdSchema }),
  ]);

  registerTool({
    name: "manage_dashboard",
    description:
      "Manage multi-layout Elementor-style Dashboard layouts (rows, columns, viz/query/kpi/op slots) with sharing ACL (personal, users, workspace).",
    mode: "write",
    permissions: { workspace: ["read"] },
    resourceBindings: { workspaceParam: "workspaceId" },
    inputSchema: manageDashboardInputSchema,
    handler: async (input, ctx) => {
      try {
        if (input.action === "list") {
          return mcpOk(await listDashboardLayouts(ctx.storage, ctx.userId, ctx.isWorkspaceAdmin));
        }
        if (input.action === "get") {
          const { dashboards } = await listDashboardLayouts(ctx.storage, ctx.userId, ctx.isWorkspaceAdmin);
          const found = dashboards.find((d) => d.id === input.dashId);
          if (!found) return mcpErr("NOT_FOUND", `Dashboard "${input.dashId}" not found or not accessible`);
          return mcpOk({ dashboard: found });
        }
        if (input.action === "delete") {
          return mcpOk(await deleteDashboardLayout(ctx.storage, ctx.workspaceId, input.dashId, ctx.userId, ctx.isWorkspaceAdmin));
        }
        const members = await ctx.core.listWorkspaceMembers();
        const caller = members.find((m) => m.id === ctx.userId);
        const canShare = ctx.isWorkspaceAdmin || Boolean(caller && caller.role !== "viewer");

        if (input.action === "create") {
          const dashboard = await createDashboardLayout(ctx.storage, ctx.workspaceId, ctx.userId, canShare, {
            name: input.name,
            description: input.description,
            visibility: input.visibility,
            sharedUserIds: input.sharedUserIds,
            rows: input.rows,
          });
          return mcpOk({ dashboard });
        }
        const dashboard = await updateDashboardLayout(
          ctx.storage,
          ctx.workspaceId,
          input.dashId,
          ctx.userId,
          ctx.isWorkspaceAdmin,
          canShare,
          {
            name: input.name,
            description: input.description,
            visibility: input.visibility,
            sharedUserIds: input.sharedUserIds,
            rows: input.rows,
          },
        );
        return mcpOk({ dashboard });
      } catch (err) {
        return mapDomainError(err);
      }
    },
  });

  return Object.freeze({
    hostSupported: true,
    contractVersion: MCP_CONTRACT_VERSION,
    namespace: MCP_NAMESPACE,
    registeredTools: Object.freeze(registered),
  });
}
