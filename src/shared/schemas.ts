import { z } from "zod";
import {
  isValidCalendarDate,
  spanDaysInclusive,
  WEEKDAYS,
  type Weekday,
} from "./dates.js";

export const PLUGIN_ID = "agile";
export const MAX_NOTE_LENGTH = 1000;
export const MAX_PLAN_DAYS = 365;
export const MAX_DAILY_ACTUAL_DAYS = 3;
export const MAX_TIMEOFF_SPAN_DAYS = 365;
export const MAX_BATCH_IDS = 200;
export const MAX_APPROVER_IDS = 500;
export const MAX_TASK_WORKLOG_ENTRIES = 2000;
export const MAX_SHARED_VIEWS = 30;
export const MAX_SHARED_VIEWS_BYTES = 65_536;
export const MAX_SAVED_VIEW_FILTER_ITEMS = 100;
export const MAX_SAVED_VIEW_LABEL_FILTER_ITEMS = 50;
export const MAX_PIVOT_SPAN_DAYS = 732;
export const MAX_MCP_PROJECTS = 50;
export const MAX_MCP_HYDRATED_TASKS = 5000;
export const MAX_MCP_POINT_READS = 500;
export const MAX_MCP_PIVOT_ROWS = 200;
export const MAX_MCP_PIVOT_COLS = 50;
export const DEFAULT_WORKING_DAYS: Weekday[] = ["mon", "tue", "wed", "thu", "fri"];
export const DEFAULT_DAILY_CAPACITY_DAYS = 1.0;

/**
 * Standard work categories aligned with Mas Kevin's `draft 2026.xlsx` Sheet 1
 * (Man-Days Plan vs Actual capacity matrix).
 */
export const STANDARD_WORK_CATEGORIES = [
  "System Enhancement",
  "Tech / Security Upgrade",
  "Regulatory",
  "Platform Integration",
  "Operational Support",
  "Product Development",
] as const;
export type StandardWorkCategory = (typeof STANDARD_WORK_CATEGORIES)[number];

export const URL_SAFE_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;
export const RESERVED_OBJECT_KEYS = new Set(["__proto__", "constructor", "prototype"]);

export const urlSafeIdSchema = z
  .string()
  .regex(URL_SAFE_ID_RE, "ID must be 1-128 URL-safe characters [A-Za-z0-9_-]");

export const safeUserIdSchema = z
  .string()
  .trim()
  .min(1, "userId is required")
  .max(128, "userId must be at most 128 characters")
  .refine((v) => !/[\s/\\]/.test(v), "userId cannot contain whitespace or slashes")
  .refine((v) => !RESERVED_OBJECT_KEYS.has(v), "Reserved prototype key is not allowed as userId");

export const calendarDateSchema = z
  .string()
  .refine(isValidCalendarDate, "Must be a valid YYYY-MM-DD calendar date");

export const dailyLogEntrySchema = z.object({
  actualDays: z.number().finite().min(0).max(MAX_DAILY_ACTUAL_DAYS),
  note: z.string().max(MAX_NOTE_LENGTH),
  isBlocker: z.boolean(),
  updatedAt: z.string(),
  updatedBy: z.string(),
});
export type DailyLogEntry = z.infer<typeof dailyLogEntrySchema>;

export const worklogEntrySchema = dailyLogEntrySchema;
export type WorklogEntry = z.infer<typeof worklogEntrySchema>;

export const taskEffortDocumentSchema = z.object({
  planDays: z.number().finite().min(0).max(MAX_PLAN_DAYS),
  planUpdatedAt: z.string().nullable().optional(),
  dailyLogs: z.record(calendarDateSchema, dailyLogEntrySchema),
  worklogs: z.record(calendarDateSchema, z.record(safeUserIdSchema, worklogEntrySchema)).optional(),
  updatedAt: z.string(),
  updatedBy: z.string(),
});
export type TaskEffortDocument = z.infer<typeof taskEffortDocumentSchema>;

/**
 * Resolves the authoritative plan concurrency timestamp while preserving explicit `null`
 * on worklog-first documents (never use `planUpdatedAt ?? updatedAt`).
 */
export function getEffectivePlanUpdatedAt(
  doc: Pick<TaskEffortDocument, "planUpdatedAt" | "updatedAt"> | null | undefined,
): string | null {
  if (!doc) return null;
  return doc.planUpdatedAt === undefined ? doc.updatedAt : doc.planUpdatedAt;
}

export const putEffortBodySchema = z.object({
  planDays: z.number().finite().min(0).max(MAX_PLAN_DAYS),
  expectedUpdatedAt: z.string().nullable().optional(),
});

export const putWorklogBodySchema = z.object({
  actualDays: z.number().finite().min(0).max(MAX_DAILY_ACTUAL_DAYS),
  note: z.string().max(MAX_NOTE_LENGTH).default(""),
  isBlocker: z.boolean().default(false),
  expectedEntryUpdatedAt: z.string().nullable().optional(),
});

export const putDailyBodySchema = z.object({
  actualDays: z.number().finite().min(0).max(MAX_DAILY_ACTUAL_DAYS),
  note: z.string().max(MAX_NOTE_LENGTH),
  isBlocker: z.boolean(),
  planDays: z.number().finite().min(0).max(MAX_PLAN_DAYS).optional(),
  expectedUpdatedAt: z.string().nullable().optional(),
  expectedPlanUpdatedAt: z.string().nullable().optional(),
  expectedEntryUpdatedAt: z.string().nullable().optional(),
});

export const patchDailyBodySchema = z.object({
  deltaActualDays: z.number().finite().min(-MAX_DAILY_ACTUAL_DAYS).max(MAX_DAILY_ACTUAL_DAYS),
});

export const summaryBatchBodySchema = z.object({
  taskIds: z.array(urlSafeIdSchema).max(MAX_BATCH_IDS),
});

export const pivotModeSchema = z.enum(["pivot", "flat_worklog"]);
export type PivotMode = z.infer<typeof pivotModeSchema>;

export const pivotRowAxisSchema = z.enum(["assignee", "project", "story", "project_task", "label", "status"]);
export type PivotRowAxis = z.infer<typeof pivotRowAxisSchema>;

export const pivotColAxisSchema = z.enum(["label", "assignee", "month", "week", "project", "none"]);
export type PivotColAxis = z.infer<typeof pivotColAxisSchema>;

export const pivotMetricSchema = z.enum([
  "logged",
  "estimate",
  "remaining",
  "timeoff",
  "capacity_delta",
  "unscheduled",
  "overdue",
]);
export type PivotMetric = z.infer<typeof pivotMetricSchema>;

const boundedFilterTokenSchema = z.string().trim().min(1).max(128);

export const savedViewFiltersSchema = z.object({
  projectIds: z.array(boundedFilterTokenSchema).max(MAX_SAVED_VIEW_FILTER_ITEMS).default([]),
  assigneeIds: z.array(boundedFilterTokenSchema).max(MAX_SAVED_VIEW_FILTER_ITEMS).default([]),
  statusSlugs: z.array(boundedFilterTokenSchema).max(MAX_SAVED_VIEW_FILTER_ITEMS).default([]),
  labelNames: z.array(boundedFilterTokenSchema).max(MAX_SAVED_VIEW_FILTER_ITEMS).default([]),
  from: calendarDateSchema.nullable().default(null),
  to: calendarDateSchema.nullable().default(null),
});
export type SavedViewFilters = z.infer<typeof savedViewFiltersSchema>;

export const savedViewConfigSchema = z
  .object({
    mode: pivotModeSchema,
    rows: pivotRowAxisSchema,
    cols: pivotColAxisSchema,
    metrics: z.array(pivotMetricSchema).min(1).max(7),
    filters: savedViewFiltersSchema.default({
      projectIds: [],
      assigneeIds: [],
      statusSlugs: [],
      labelNames: [],
      from: null,
      to: null,
    }),
    inheritParentLabels: z.boolean().default(true),
    labelFilter: z
      .object({
        names: z.array(boundedFilterTokenSchema).max(MAX_SAVED_VIEW_LABEL_FILTER_ITEMS).default([]),
      })
      .default({ names: [] }),
    includeTimeOffRows: z.boolean().default(true),
  })
  .superRefine((cfg, ctx) => {
    if (cfg.filters.from !== null && cfg.filters.to !== null) {
      if (cfg.filters.from > cfg.filters.to) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["filters", "to"],
          message: "filters.from must be <= filters.to",
        });
      } else if (spanDaysInclusive(cfg.filters.from, cfg.filters.to) > MAX_PIVOT_SPAN_DAYS) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["filters", "to"],
          message: `Date filter span cannot exceed ${MAX_PIVOT_SPAN_DAYS} days`,
        });
      }
    }

    if (cfg.mode === "flat_worklog") {
      if (cfg.rows !== "assignee") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["rows"],
          message: 'flat_worklog mode requires rows === "assignee"',
        });
      }
      if (cfg.cols !== "none") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["cols"],
          message: 'flat_worklog mode requires cols === "none"',
        });
      }
      return;
    }

    // Pivot mode constraints
    if ((cfg.rows as string) === (cfg.cols as string)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["cols"],
        message: "rows and cols cannot use the same axis",
      });
    }
    if (cfg.rows === "project_task" && cfg.cols === "project") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["cols"],
        message: 'rows "project_task" cannot be combined with cols "project"',
      });
    }
    const hasCapacityMetric =
      cfg.metrics.includes("timeoff") || cfg.metrics.includes("capacity_delta");
    if (hasCapacityMetric && cfg.rows !== "assignee") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["metrics"],
        message: 'Metrics "timeoff" and "capacity_delta" require rows === "assignee"',
      });
    }
    const hasTimeBucketMetric =
      cfg.metrics.includes("unscheduled") || cfg.metrics.includes("overdue");
    if (hasTimeBucketMetric && cfg.cols !== "month" && cfg.cols !== "week") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["metrics"],
        message: 'Metrics "unscheduled" and "overdue" require cols === "month" or "week"',
      });
    }
  });
export type SavedViewConfig = z.infer<typeof savedViewConfigSchema>;

export const savedViewRecordSchema = z.object({
  id: urlSafeIdSchema,
  workspaceId: z.string().min(1),
  name: z.string().trim().min(1).max(80),
  ownerUserId: z.string().min(1),
  config: savedViewConfigSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type SavedViewRecord = z.infer<typeof savedViewRecordSchema>;

export const sharedSavedViewsDocumentSchema = z.object({
  views: z.array(savedViewRecordSchema).max(MAX_SHARED_VIEWS),
  updatedAt: z.string().nullable(),
});
export type SharedSavedViewsDocument = z.infer<typeof sharedSavedViewsDocumentSchema>;

export const createSavedViewBodySchema = z.object({
  name: z.string().trim().min(1).max(80),
  config: savedViewConfigSchema,
});

export const updateSavedViewBodySchema = z.object({
  name: z.string().trim().min(1).max(80),
  config: savedViewConfigSchema,
  expectedUpdatedAt: z.string().nullable().optional(),
});

// ---------------------------------------------------------------------------
// Dashboard Builder v3: Queries, Visualizations, Layouts & Sharing ACL
// ---------------------------------------------------------------------------

export const shareVisibilitySchema = z.enum(["personal", "users", "workspace"]);
export type ShareVisibility = z.infer<typeof shareVisibilitySchema>;

export const vizTypeSchema = z.enum([
  "table",
  "flat",
  "bar",
  "column",
  "stacked_bar",
  "donut",
  "kpi",
  "progress",
]);
export type VizType = z.infer<typeof vizTypeSchema>;

export const kpiMetricKeySchema = z.enum([
  "story_completion",
  "effort_burn",
  "team_capacity",
  "attention_needed",
  "total_logged",
  "total_plan",
  "total_remaining",
  "total_timeoff",
]);
export type KpiMetricKeySchema = z.infer<typeof kpiMetricKeySchema>;

export const sharedUserIdsSchema = z
  .array(safeUserIdSchema)
  .max(200)
  .default([])
  .transform((ids) => [...new Set(ids)]);

export const savedQueryRecordSchema = z.object({
  id: urlSafeIdSchema,
  workspaceId: z.string().min(1),
  name: z.string().trim().min(1).max(80),
  description: z.string().max(300).default(""),
  ownerUserId: z.string().min(1),
  visibility: shareVisibilitySchema.default("personal"),
  sharedUserIds: sharedUserIdsSchema,
  config: savedViewConfigSchema,
  aql: z.string().max(2000).optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type SavedQueryRecord = z.infer<typeof savedQueryRecordSchema>;

export const upsertSavedQueryBodySchema = z.object({
  name: z.string().trim().min(1).max(80),
  description: z.string().max(300).default(""),
  visibility: shareVisibilitySchema.default("personal"),
  sharedUserIds: sharedUserIdsSchema,
  config: savedViewConfigSchema,
  aql: z.string().max(2000).optional(),
});

export const vizOptionsSchema = z.object({
  accentColor: z.string().max(32).optional(),
  metricKey: kpiMetricKeySchema.optional(),
  showLegend: z.boolean().default(true),
  showValues: z.boolean().default(true),
  limit: z.number().int().min(1).max(100).default(20),
});
export type VizOptions = z.infer<typeof vizOptionsSchema>;

export const visualizationRecordSchema = z.object({
  id: urlSafeIdSchema,
  workspaceId: z.string().min(1),
  name: z.string().trim().min(1).max(80),
  description: z.string().max(300).default(""),
  queryId: z.string().trim().min(1).max(128),
  vizType: vizTypeSchema,
  options: vizOptionsSchema.default({ showLegend: true, showValues: true, limit: 20 }),
  ownerUserId: z.string().min(1),
  visibility: shareVisibilitySchema.default("personal"),
  sharedUserIds: sharedUserIdsSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type VisualizationRecord = z.infer<typeof visualizationRecordSchema>;

export const upsertVisualizationBodySchema = z.object({
  name: z.string().trim().min(1).max(80),
  description: z.string().max(300).default(""),
  queryId: z.string().trim().min(1).max(128),
  vizType: vizTypeSchema,
  options: vizOptionsSchema.default({ showLegend: true, showValues: true, limit: 20 }),
  visibility: shareVisibilitySchema.default("personal"),
  sharedUserIds: sharedUserIdsSchema,
});

export const dashboardSlotItemSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("viz"),
    vizId: z.string().trim().min(1).max(128),
    titleOverride: z.string().max(80).optional(),
  }),
  z.object({
    kind: z.literal("query"),
    queryId: z.string().trim().min(1).max(128),
    vizType: vizTypeSchema.default("table"),
    titleOverride: z.string().max(80).optional(),
  }),
  z.object({
    kind: z.literal("kpi"),
    metricKey: kpiMetricKeySchema,
    titleOverride: z.string().max(80).optional(),
  }),
  z.object({
    kind: z.literal("op"),
    opType: z.enum(["capacity", "blockers", "leave_queue", "story_health"]),
    titleOverride: z.string().max(80).optional(),
  }),
]);
export type DashboardSlotItem = z.infer<typeof dashboardSlotItemSchema>;

export const dashboardColumnSchema = z.object({
  id: urlSafeIdSchema,
  span: z.number().int().min(1).max(12),
  items: z.array(dashboardSlotItemSchema).max(12).default([]),
});
export type DashboardColumn = z.infer<typeof dashboardColumnSchema>;

export const dashboardRowSchema = z.object({
  id: urlSafeIdSchema,
  title: z.string().max(80).optional(),
  columns: z.array(dashboardColumnSchema).min(1).max(4),
});
export type DashboardRow = z.infer<typeof dashboardRowSchema>;

export const dashboardLayoutRecordSchema = z.object({
  id: urlSafeIdSchema,
  workspaceId: z.string().min(1),
  name: z.string().trim().min(1).max(80),
  description: z.string().max(300).default(""),
  ownerUserId: z.string().min(1),
  visibility: shareVisibilitySchema.default("personal"),
  sharedUserIds: sharedUserIdsSchema,
  rows: z.array(dashboardRowSchema).max(20).default([]),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type DashboardLayoutRecord = z.infer<typeof dashboardLayoutRecordSchema>;

export const upsertDashboardLayoutBodySchema = z.object({
  name: z.string().trim().min(1).max(80),
  description: z.string().max(300).default(""),
  visibility: shareVisibilitySchema.default("personal"),
  sharedUserIds: sharedUserIdsSchema,
  rows: z.array(dashboardRowSchema).max(20).default([]),
});

export const timeoffKindSchema = z.enum(["full_day", "half_day"]);
export type TimeoffKind = z.infer<typeof timeoffKindSchema>;

export const timeoffStatusSchema = z.enum(["waiting_approval", "approved", "rejected"]);
export type TimeoffStatus = z.infer<typeof timeoffStatusSchema>;

export const timeoffRecordSchema = z.object({
  id: z.string(),
  kind: timeoffKindSchema,
  status: timeoffStatusSchema,
  userId: z.string(),
  memberName: z.string(),
  startDate: calendarDateSchema,
  endDate: calendarDateSchema,
  note: z.string().max(MAX_NOTE_LENGTH),
  createdBy: z.string(),
  createdAt: z.string(),
  decidedBy: z.string().nullable(),
  decidedAt: z.string().nullable(),
});
export type TimeoffRecord = z.infer<typeof timeoffRecordSchema>;

export const holidayRecordSchema = z.object({
  id: z.string(),
  startDate: calendarDateSchema,
  endDate: calendarDateSchema,
  note: z.string().max(MAX_NOTE_LENGTH),
  createdBy: z.string(),
  createdAt: z.string(),
});
export type HolidayRecord = z.infer<typeof holidayRecordSchema>;

export const workspaceApproversConfigSchema = z.object({
  restrictLeaveApprovers: z.boolean(),
  approverUserIds: z.array(urlSafeIdSchema),
  updatedAt: z.string().nullable(),
  updatedBy: z.string().nullable(),
});
export type WorkspaceApproversConfig = z.infer<typeof workspaceApproversConfigSchema>;

export const createTimeoffBodySchema = z
  .object({
    kind: timeoffKindSchema,
    userId: urlSafeIdSchema,
    memberName: z.string().trim().min(1).max(120),
    startDate: calendarDateSchema,
    endDate: calendarDateSchema,
    note: z.string().max(MAX_NOTE_LENGTH).default(""),
    initialStatus: z.enum(["waiting_approval", "approved"]).optional().default("waiting_approval"),
  })
  .refine((v) => v.startDate <= v.endDate, {
    message: "startDate must be <= endDate",
    path: ["endDate"],
  })
  .refine((v) => spanDaysInclusive(v.startDate, v.endDate) <= MAX_TIMEOFF_SPAN_DAYS, {
    message: `Time-off span cannot exceed ${MAX_TIMEOFF_SPAN_DAYS} days`,
    path: ["endDate"],
  });

export const decideTimeoffBodySchema = z.object({
  decision: z.enum(["approved", "rejected"]),
});

export const createHolidayBodySchema = z
  .object({
    startDate: calendarDateSchema,
    endDate: calendarDateSchema.optional(),
    note: z.string().max(MAX_NOTE_LENGTH).default(""),
  })
  .transform((v) => ({
    startDate: v.startDate,
    endDate: v.endDate ?? v.startDate,
    note: v.note,
  }))
  .refine((v) => v.startDate <= v.endDate, {
    message: "startDate must be <= endDate",
    path: ["endDate"],
  })
  .refine((v) => spanDaysInclusive(v.startDate, v.endDate) <= MAX_TIMEOFF_SPAN_DAYS, {
    message: `Holiday span cannot exceed ${MAX_TIMEOFF_SPAN_DAYS} days`,
    path: ["endDate"],
  });

export const putApproversBodySchema = z.object({
  restrictLeaveApprovers: z.boolean(),
  approverUserIds: z
    .array(urlSafeIdSchema)
    .max(MAX_APPROVER_IDS)
    .transform((ids) => [...new Set(ids)]),
});

export const timeoffQuerySchema = z
  .object({
    from: calendarDateSchema.optional(),
    to: calendarDateSchema.optional(),
  })
  .refine((v) => (v.from === undefined) === (v.to === undefined), {
    message: "Both start and end query parameters must be provided together",
  })
  .refine((v) => !v.from || !v.to || v.from <= v.to, {
    message: "Start date must be <= end date",
  });

export type AgileSettings = {
  workingDays: Weekday[];
  dailyCapacityDays: number;
  mirrorCustomFields: boolean;
};

export function sanitizeAgileSettings(
  raw: Partial<AgileSettings> | Record<string, unknown> | undefined,
): AgileSettings {
  const validSet = new Set<string>(WEEKDAYS);
  const rawDays = Array.isArray(raw?.workingDays)
    ? raw.workingDays.filter((d): d is Weekday => typeof d === "string" && validSet.has(d))
    : [];
  const workingDays: Weekday[] =
    rawDays.length > 0 ? [...new Set(rawDays)] : [...DEFAULT_WORKING_DAYS];

  const rawCap = Number(raw?.dailyCapacityDays);
  const dailyCapacityDays = Number.isFinite(rawCap)
    ? Math.min(3, Math.max(0.25, rawCap))
    : DEFAULT_DAILY_CAPACITY_DAYS;

  const mirrorCustomFields = Boolean(raw?.mirrorCustomFields);
  return { workingDays, dailyCapacityDays, mirrorCustomFields };
}
