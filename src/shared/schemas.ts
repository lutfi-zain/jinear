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
export const DEFAULT_WORKING_DAYS: Weekday[] = ["mon", "tue", "wed", "thu", "fri"];
export const DEFAULT_DAILY_CAPACITY_DAYS = 1.0;

export const URL_SAFE_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;

export const urlSafeIdSchema = z
  .string()
  .regex(URL_SAFE_ID_RE, "ID must be 1-128 URL-safe characters [A-Za-z0-9_-]");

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

export const taskEffortDocumentSchema = z.object({
  planDays: z.number().finite().min(0).max(MAX_PLAN_DAYS),
  dailyLogs: z.record(calendarDateSchema, dailyLogEntrySchema),
  updatedAt: z.string(),
  updatedBy: z.string(),
});
export type TaskEffortDocument = z.infer<typeof taskEffortDocumentSchema>;

export const putEffortBodySchema = z.object({
  planDays: z.number().finite().min(0).max(MAX_PLAN_DAYS),
  expectedUpdatedAt: z.string().nullable().optional(),
});

export const putDailyBodySchema = z.object({
  actualDays: z.number().finite().min(0).max(MAX_DAILY_ACTUAL_DAYS),
  note: z.string().max(MAX_NOTE_LENGTH),
  isBlocker: z.boolean(),
  planDays: z.number().finite().min(0).max(MAX_PLAN_DAYS).optional(),
  expectedUpdatedAt: z.string().nullable().optional(),
});

export const patchDailyBodySchema = z.object({
  deltaActualDays: z.number().finite().min(-MAX_DAILY_ACTUAL_DAYS).max(MAX_DAILY_ACTUAL_DAYS),
});

export const summaryBatchBodySchema = z.object({
  taskIds: z.array(urlSafeIdSchema).max(MAX_BATCH_IDS),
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

export function sanitizeAgileSettings(raw: Partial<AgileSettings> | Record<string, unknown> | undefined): AgileSettings {
  const validSet = new Set<string>(WEEKDAYS);
  const rawDays = Array.isArray(raw?.workingDays)
    ? raw.workingDays.filter((d): d is Weekday => typeof d === "string" && validSet.has(d))
    : [];
  const workingDays: Weekday[] = rawDays.length > 0 ? [...new Set(rawDays)] : [...DEFAULT_WORKING_DAYS];

  const rawCap = Number(raw?.dailyCapacityDays);
  const dailyCapacityDays = Number.isFinite(rawCap)
    ? Math.min(3, Math.max(0.25, rawCap))
    : DEFAULT_DAILY_CAPACITY_DAYS;

  const mirrorCustomFields = Boolean(raw?.mirrorCustomFields);
  return { workingDays, dailyCapacityDays, mirrorCustomFields };
}
