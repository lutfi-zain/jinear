import { randomUUID } from "node:crypto";
import type { PluginLogger, PluginStorage } from "@kaneo/plugin-sdk/server";
import {
  addDaysUtc,
  enumerateMonthPrefixes,
  isWithinUtcWindow,
  SERVER_DATE_CUSHION_DAYS,
  todayUtc,
} from "../shared/dates.js";
import { roundCentiDays } from "../shared/rollup.js";
import {
  getEffectivePlanUpdatedAt,
  MAX_DAILY_ACTUAL_DAYS,
  MAX_SHARED_VIEWS,
  MAX_SHARED_VIEWS_BYTES,
  MAX_TASK_WORKLOG_ENTRIES,
  RESERVED_OBJECT_KEYS,
  type DashboardLayoutRecord,
  type DashboardRow,
  type HolidayRecord,
  type SavedQueryRecord,
  type SavedViewConfig,
  type SavedViewRecord,
  type ShareVisibility,
  type SharedSavedViewsDocument,
  type TaskEffortDocument,
  type TimeoffRecord,
  type VisualizationRecord,
  type VizOptions,
  type VizType,
  type WorklogEntry,
  type WorkspaceApproversConfig,
} from "../shared/schemas.js";

export const MAX_STORAGE_KEY_LENGTH = 512;
export const MAX_LIST_LIMIT = 1000;
export const DB_CONCURRENCY_LIMIT = 8;
export const APPROVERS_CONFIG_KEY = "config:approvers";
export const SAVED_VIEWS_CONFIG_KEY = "config:saved-views";

export class HttpDomainError extends Error {
  readonly status: 400 | 403 | 404 | 409 | 500;
  readonly code: string;

  constructor(status: 400 | 403 | 404 | 409 | 500, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export class StorageError extends HttpDomainError {
  constructor(message: string, cause?: unknown) {
    super(500, "STORAGE_ERROR", cause instanceof Error ? `${message}: ${cause.message}` : message);
  }
}

export function projectTaskPrefix(projectId: string): string {
  return `task:project:${projectId}:task:`;
}

export function taskStorageKey(projectId: string, taskId: string): string {
  const key = `${projectTaskPrefix(projectId)}${taskId}`;
  if (key.length > MAX_STORAGE_KEY_LENGTH) {
    throw new HttpDomainError(400, "KEY_TOO_LONG", "Storage key exceeds 512 characters");
  }
  return key;
}

export function timeoffStorageKey(leaveId: string): string {
  const key = `timeoff:${leaveId}`;
  if (key.length > MAX_STORAGE_KEY_LENGTH) {
    throw new HttpDomainError(400, "KEY_TOO_LONG", "Storage key exceeds 512 characters");
  }
  return key;
}

export function holidayStorageKey(holidayId: string): string {
  const key = `holiday:${holidayId}`;
  if (key.length > MAX_STORAGE_KEY_LENGTH) {
    throw new HttpDomainError(400, "KEY_TOO_LONG", "Storage key exceeds 512 characters");
  }
  return key;
}

const mutexQueues = new Map<string, Promise<void>>();

export async function withEntityLock<T>(lockKey: string, fn: () => Promise<T>): Promise<T> {
  const prev = mutexQueues.get(lockKey) ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  const tail = prev.then(() => current);
  mutexQueues.set(lockKey, tail);

  try {
    await prev;
    return await fn();
  } finally {
    release();
    if (mutexQueues.get(lockKey) === tail) {
      mutexQueues.delete(lockKey);
    }
  }
}

export async function withSortedLocks<T>(lockKeys: string[], fn: () => Promise<T>): Promise<T> {
  const sorted = [...new Set(lockKeys)].sort();
  const runAt = (index: number): Promise<T> => {
    if (index >= sorted.length) return fn();
    return withEntityLock(sorted[index]!, () => runAt(index + 1));
  };
  return runAt(0);
}

export async function mapWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;
  const workerCount = Math.min(Math.max(1, limit), items.length);
  const workers = Array.from({ length: workerCount }, async () => {
    while (true) {
      const idx = nextIndex++;
      if (idx >= items.length) break;
      results[idx] = await fn(items[idx]!);
    }
  });
  await Promise.all(workers);
  return results;
}

async function wrapStorage<T>(op: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof HttpDomainError) throw err;
    throw new StorageError(`Storage failure during ${op}`, err);
  }
}

function assertExpectedTimestamp(
  actual: string | null,
  expected: string | null | undefined,
  message: string,
): void {
  if (expected === undefined) return;
  if (expected === null) {
    if (actual !== null) {
      throw new HttpDomainError(409, "CONFLICT", message);
    }
    return;
  }
  if (actual !== expected) {
    throw new HttpDomainError(409, "CONFLICT", message);
  }
}

function cloneWorklogsMap(
  raw: TaskEffortDocument["worklogs"],
): Record<string, Record<string, WorklogEntry>> {
  const copy: Record<string, Record<string, WorklogEntry>> = {};
  if (!raw) return copy;
  for (const date of Object.keys(raw)) {
    if (RESERVED_OBJECT_KEYS.has(date)) continue;
    const byUser = raw[date];
    if (!byUser) continue;
    const userCopy: Record<string, WorklogEntry> = {};
    for (const uid of Object.keys(byUser)) {
      if (RESERVED_OBJECT_KEYS.has(uid)) continue;
      const entry = byUser[uid];
      if (entry) userCopy[uid] = { ...entry };
    }
    if (Object.keys(userCopy).length > 0) {
      copy[date] = userCopy;
    }
  }
  return copy;
}

function cloneDailyLogsWithoutDate(
  raw: TaskEffortDocument["dailyLogs"] | undefined,
  dateToRetire: string,
): TaskEffortDocument["dailyLogs"] {
  const copy: TaskEffortDocument["dailyLogs"] = {};
  if (!raw) return copy;
  for (const d of Object.keys(raw)) {
    if (d === dateToRetire || RESERVED_OBJECT_KEYS.has(d)) continue;
    const entry = raw[d];
    if (entry) copy[d] = { ...entry };
  }
  return copy;
}

/**
 * Materializes legacy `dailyLogs[date]` into `worklogs[date][legacy.updatedBy || "unassigned"]`
 * in memory BEFORE concurrency validation so first-time V2 edits never false-409.
 */
function materializeDateInWorklogs(
  existing: TaskEffortDocument | undefined,
  date: string,
): Record<string, Record<string, WorklogEntry>> {
  const worklogs = cloneWorklogsMap(existing?.worklogs);
  if (!Object.hasOwn(worklogs, date) && existing?.dailyLogs && Object.hasOwn(existing.dailyLogs, date)) {
    const legacy = existing.dailyLogs[date];
    if (legacy) {
      const legacyUserId =
        legacy.updatedBy && !RESERVED_OBJECT_KEYS.has(legacy.updatedBy)
          ? legacy.updatedBy
          : "unassigned";
      worklogs[date] = { [legacyUserId]: { ...legacy } };
    }
  }
  return worklogs;
}

function countWorklogEntries(worklogs: Record<string, Record<string, WorklogEntry>>): number {
  let count = 0;
  for (const date of Object.keys(worklogs)) {
    count += Object.keys(worklogs[date] ?? {}).length;
  }
  return count;
}

function preservePlanUpdatedAt(existing: TaskEffortDocument | undefined): string | null {
  if (!existing) return null;
  return existing.planUpdatedAt === undefined ? existing.updatedAt : existing.planUpdatedAt;
}

export async function getProjectSummary(
  storage: PluginStorage,
  projectId: string,
  log?: PluginLogger,
): Promise<{ tasks: Record<string, TaskEffortDocument>; truncated: boolean }> {
  const prefix = projectTaskPrefix(projectId);
  const entries = await wrapStorage("project summary list", () =>
    storage.list<TaskEffortDocument>({ prefix, limit: MAX_LIST_LIMIT }),
  );
  const truncated = entries.length >= MAX_LIST_LIMIT;
  if (truncated) {
    log?.warn(`Project ${projectId} summary reached ${MAX_LIST_LIMIT}-key list limit (truncated=true)`);
  }
  const tasks: Record<string, TaskEffortDocument> = {};
  for (const entry of entries) {
    const taskId = entry.key.slice(prefix.length);
    if (taskId) tasks[taskId] = entry.value;
  }
  return { tasks, truncated };
}

export async function getProjectSummaryBatch(
  storage: PluginStorage,
  projectId: string,
  taskIds: string[],
): Promise<{ tasks: Record<string, TaskEffortDocument> }> {
  const uniqueIds = [...new Set(taskIds)];
  const tasks: Record<string, TaskEffortDocument> = {};
  await mapWithConcurrency(uniqueIds, DB_CONCURRENCY_LIMIT, async (taskId) => {
    const doc = await wrapStorage("summary batch get", () =>
      storage.get<TaskEffortDocument>(taskStorageKey(projectId, taskId)),
    );
    if (doc) tasks[taskId] = doc;
  });
  return { tasks };
}

export async function upsertTaskEffort(
  storage: PluginStorage,
  workspaceId: string,
  projectId: string,
  taskId: string,
  actorId: string,
  input: { planDays: number; expectedUpdatedAt?: string | null },
): Promise<TaskEffortDocument> {
  return withEntityLock(`task:${workspaceId}:${taskId}`, async () => {
    const key = taskStorageKey(projectId, taskId);
    const existing = await wrapStorage("task effort get", () =>
      storage.get<TaskEffortDocument>(key),
    );
    assertExpectedTimestamp(
      getEffectivePlanUpdatedAt(existing),
      input.expectedUpdatedAt,
      "Task effort plan has been modified concurrently",
    );

    const now = new Date().toISOString();
    const record: TaskEffortDocument = {
      planDays: roundCentiDays(input.planDays),
      planUpdatedAt: now,
      dailyLogs: existing?.dailyLogs ?? {},
      ...(existing?.worklogs ? { worklogs: cloneWorklogsMap(existing.worklogs) } : {}),
      updatedAt: now,
      updatedBy: actorId,
    };
    await wrapStorage("task effort set", () => storage.set(key, record));
    return record;
  });
}

export async function upsertTaskWorklog(
  storage: PluginStorage,
  workspaceId: string,
  projectId: string,
  taskId: string,
  date: string,
  targetUserId: string,
  actorId: string,
  input: {
    actualDays: number;
    note: string;
    isBlocker: boolean;
    expectedEntryUpdatedAt?: string | null;
  },
): Promise<TaskEffortDocument> {
  return withEntityLock(`task:${workspaceId}:${taskId}`, async () => {
    const key = taskStorageKey(projectId, taskId);
    const existing = await wrapStorage("task worklog get", () =>
      storage.get<TaskEffortDocument>(key),
    );
    const worklogs = materializeDateInWorklogs(existing, date);
    const currentEntryUpdatedAt =
      Object.hasOwn(worklogs, date) && Object.hasOwn(worklogs[date]!, targetUserId)
        ? worklogs[date]![targetUserId]!.updatedAt
        : null;

    assertExpectedTimestamp(
      currentEntryUpdatedAt,
      input.expectedEntryUpdatedAt,
      "Worklog entry has been modified concurrently",
    );

    const now = new Date().toISOString();
    if (!Object.hasOwn(worklogs, date)) {
      worklogs[date] = {};
    }
    worklogs[date]![targetUserId] = {
      actualDays: roundCentiDays(input.actualDays),
      note: input.note,
      isBlocker: input.isBlocker,
      updatedAt: now,
      updatedBy: actorId,
    };

    if (countWorklogEntries(worklogs) > MAX_TASK_WORKLOG_ENTRIES) {
      throw new HttpDomainError(
        400,
        "VALIDATION_ERROR",
        `Task worklog entries cannot exceed ${MAX_TASK_WORKLOG_ENTRIES}`,
      );
    }

    const record: TaskEffortDocument = {
      planDays: roundCentiDays(existing?.planDays ?? 0),
      planUpdatedAt: preservePlanUpdatedAt(existing),
      dailyLogs: cloneDailyLogsWithoutDate(existing?.dailyLogs, date),
      worklogs,
      updatedAt: now,
      updatedBy: actorId,
    };
    await wrapStorage("task worklog set", () => storage.set(key, record));
    return record;
  });
}

export async function deleteTaskWorklog(
  storage: PluginStorage,
  workspaceId: string,
  projectId: string,
  taskId: string,
  date: string,
  targetUserId: string,
  actorId: string,
  expectedEntryUpdatedAt?: string | null,
): Promise<TaskEffortDocument | null> {
  return withEntityLock(`task:${workspaceId}:${taskId}`, async () => {
    const key = taskStorageKey(projectId, taskId);
    const existing = await wrapStorage("task worklog delete get", () =>
      storage.get<TaskEffortDocument>(key),
    );
    if (!existing) {
      assertExpectedTimestamp(
        null,
        expectedEntryUpdatedAt,
        "Worklog entry does not match expected timestamp",
      );
      return null;
    }

    const worklogs = materializeDateInWorklogs(existing, date);
    const currentEntryUpdatedAt =
      Object.hasOwn(worklogs, date) && Object.hasOwn(worklogs[date]!, targetUserId)
        ? worklogs[date]![targetUserId]!.updatedAt
        : null;

    assertExpectedTimestamp(
      currentEntryUpdatedAt,
      expectedEntryUpdatedAt,
      "Worklog entry has been modified concurrently",
    );

    if (Object.hasOwn(worklogs, date)) {
      delete worklogs[date]![targetUserId];
      if (Object.keys(worklogs[date]!).length === 0) {
        delete worklogs[date];
      }
    }

    const now = new Date().toISOString();
    const record: TaskEffortDocument = {
      planDays: roundCentiDays(existing.planDays),
      planUpdatedAt: preservePlanUpdatedAt(existing),
      dailyLogs: cloneDailyLogsWithoutDate(existing.dailyLogs, date),
      worklogs,
      updatedAt: now,
      updatedBy: actorId,
    };
    await wrapStorage("task worklog delete set", () => storage.set(key, record));
    return record;
  });
}

export async function upsertTaskDailyLog(
  storage: PluginStorage,
  workspaceId: string,
  projectId: string,
  taskId: string,
  date: string,
  actorId: string,
  input: {
    actualDays: number;
    note: string;
    isBlocker: boolean;
    planDays?: number;
    expectedUpdatedAt?: string | null;
    expectedPlanUpdatedAt?: string | null;
    expectedEntryUpdatedAt?: string | null;
  },
): Promise<TaskEffortDocument> {
  return withEntityLock(`task:${workspaceId}:${taskId}`, async () => {
    const key = taskStorageKey(projectId, taskId);
    const existing = await wrapStorage("task daily get", () =>
      storage.get<TaskEffortDocument>(key),
    );
    const worklogs = materializeDateInWorklogs(existing, date);
    const currentEntryUpdatedAt =
      Object.hasOwn(worklogs, date) && Object.hasOwn(worklogs[date]!, actorId)
        ? worklogs[date]![actorId]!.updatedAt
        : null;

    if (
      input.expectedPlanUpdatedAt !== undefined ||
      input.expectedEntryUpdatedAt !== undefined
    ) {
      assertExpectedTimestamp(
        getEffectivePlanUpdatedAt(existing),
        input.expectedPlanUpdatedAt,
        "Task effort plan has been modified concurrently",
      );
      assertExpectedTimestamp(
        currentEntryUpdatedAt,
        input.expectedEntryUpdatedAt,
        "Worklog entry has been modified concurrently",
      );
    } else if (input.expectedUpdatedAt !== undefined) {
      assertExpectedTimestamp(
        existing?.updatedAt ?? null,
        input.expectedUpdatedAt,
        "Task effort document has been modified",
      );
    }

    const now = new Date().toISOString();
    if (!Object.hasOwn(worklogs, date)) {
      worklogs[date] = {};
    }
    worklogs[date]![actorId] = {
      actualDays: roundCentiDays(input.actualDays),
      note: input.note,
      isBlocker: input.isBlocker,
      updatedAt: now,
      updatedBy: actorId,
    };

    if (countWorklogEntries(worklogs) > MAX_TASK_WORKLOG_ENTRIES) {
      throw new HttpDomainError(
        400,
        "VALIDATION_ERROR",
        `Task worklog entries cannot exceed ${MAX_TASK_WORKLOG_ENTRIES}`,
      );
    }

    const record: TaskEffortDocument = {
      planDays:
        input.planDays !== undefined
          ? roundCentiDays(input.planDays)
          : roundCentiDays(existing?.planDays ?? 0),
      planUpdatedAt:
        input.planDays !== undefined ? now : preservePlanUpdatedAt(existing),
      dailyLogs: cloneDailyLogsWithoutDate(existing?.dailyLogs, date),
      worklogs,
      updatedAt: now,
      updatedBy: actorId,
    };
    await wrapStorage("task daily set", () => storage.set(key, record));
    return record;
  });
}

export async function patchTaskDailyLog(
  storage: PluginStorage,
  workspaceId: string,
  projectId: string,
  taskId: string,
  date: string,
  actorId: string,
  deltaActualDays: number,
): Promise<TaskEffortDocument> {
  return withEntityLock(`task:${workspaceId}:${taskId}`, async () => {
    const key = taskStorageKey(projectId, taskId);
    const existing = await wrapStorage("task daily patch get", () =>
      storage.get<TaskEffortDocument>(key),
    );
    const worklogs = materializeDateInWorklogs(existing, date);
    const prevEntry =
      Object.hasOwn(worklogs, date) && Object.hasOwn(worklogs[date]!, actorId)
        ? worklogs[date]![actorId]
        : undefined;
    const nextActual = roundCentiDays(
      Math.min(MAX_DAILY_ACTUAL_DAYS, Math.max(0, (prevEntry?.actualDays ?? 0) + deltaActualDays)),
    );
    const now = new Date().toISOString();
    if (!Object.hasOwn(worklogs, date)) {
      worklogs[date] = {};
    }
    worklogs[date]![actorId] = {
      actualDays: nextActual,
      note: prevEntry?.note ?? "",
      isBlocker: prevEntry?.isBlocker ?? false,
      updatedAt: now,
      updatedBy: actorId,
    };

    if (countWorklogEntries(worklogs) > MAX_TASK_WORKLOG_ENTRIES) {
      throw new HttpDomainError(
        400,
        "VALIDATION_ERROR",
        `Task worklog entries cannot exceed ${MAX_TASK_WORKLOG_ENTRIES}`,
      );
    }

    const record: TaskEffortDocument = {
      planDays: roundCentiDays(existing?.planDays ?? 0),
      planUpdatedAt: preservePlanUpdatedAt(existing),
      dailyLogs: cloneDailyLogsWithoutDate(existing?.dailyLogs, date),
      worklogs,
      updatedAt: now,
      updatedBy: actorId,
    };
    await wrapStorage("task daily patch set", () => storage.set(key, record));
    return record;
  });
}

// ---------------------------------------------------------------------------
// Single-Document Shared Saved Views (`config:saved-views`)
// ---------------------------------------------------------------------------

async function readSharedSavedViewsDoc(
  storage: PluginStorage,
): Promise<SharedSavedViewsDocument> {
  const doc = await wrapStorage("saved views get", () =>
    storage.get<SharedSavedViewsDocument>(SAVED_VIEWS_CONFIG_KEY),
  );
  return doc ?? { views: [], updatedAt: null };
}

function assertSavedViewsSizeLimit(doc: SharedSavedViewsDocument): void {
  const bytes = Buffer.byteLength(JSON.stringify(doc), "utf8");
  if (bytes > MAX_SHARED_VIEWS_BYTES) {
    throw new HttpDomainError(
      400,
      "VALIDATION_ERROR",
      `Shared saved views document exceeds ${MAX_SHARED_VIEWS_BYTES} bytes`,
    );
  }
}

export async function listSharedSavedViews(
  storage: PluginStorage,
): Promise<{ views: SavedViewRecord[]; updatedAt: string | null }> {
  const doc = await readSharedSavedViewsDoc(storage);
  const views = [...doc.views].sort((a, b) => a.name.localeCompare(b.name));
  return { views, updatedAt: doc.updatedAt };
}

export async function createSharedSavedView(
  storage: PluginStorage,
  workspaceId: string,
  actorId: string,
  input: { name: string; config: SavedViewConfig },
): Promise<SavedViewRecord> {
  return withEntityLock(`config:saved-views:${workspaceId}`, async () => {
    const doc = await readSharedSavedViewsDoc(storage);
    if (doc.views.length >= MAX_SHARED_VIEWS) {
      throw new HttpDomainError(
        400,
        "VALIDATION_ERROR",
        `Workspace cannot store more than ${MAX_SHARED_VIEWS} shared saved views`,
      );
    }
    const now = new Date().toISOString();
    const view: SavedViewRecord = {
      id: `ws_${randomUUID().replace(/-/g, "").slice(0, 16)}`,
      workspaceId,
      name: input.name.trim(),
      ownerUserId: actorId,
      config: input.config,
      createdAt: now,
      updatedAt: now,
    };
    const nextDoc: SharedSavedViewsDocument = {
      views: [...doc.views, view],
      updatedAt: now,
    };
    assertSavedViewsSizeLimit(nextDoc);
    await wrapStorage("saved views set", () => storage.set(SAVED_VIEWS_CONFIG_KEY, nextDoc));
    return view;
  });
}

export async function updateSharedSavedView(
  storage: PluginStorage,
  workspaceId: string,
  viewId: string,
  actorId: string,
  isManageSettingsAdmin: boolean,
  input: { name: string; config: SavedViewConfig; expectedUpdatedAt?: string | null },
): Promise<SavedViewRecord> {
  return withEntityLock(`config:saved-views:${workspaceId}`, async () => {
    const doc = await readSharedSavedViewsDoc(storage);
    const idx = doc.views.findIndex((v) => v.id === viewId);
    if (idx === -1) {
      throw new HttpDomainError(404, "NOT_FOUND", "Saved view not found");
    }
    const existing = doc.views[idx]!;
    if (existing.ownerUserId !== actorId && !isManageSettingsAdmin) {
      throw new HttpDomainError(
        403,
        "FORBIDDEN",
        "Only the creator or a Workspace Admin can update this shared view",
      );
    }
    assertExpectedTimestamp(
      existing.updatedAt,
      input.expectedUpdatedAt,
      "Saved view has been modified concurrently",
    );

    const now = new Date().toISOString();
    const updated: SavedViewRecord = {
      ...existing,
      name: input.name.trim(),
      config: input.config,
      updatedAt: now,
    };
    const nextViews = [...doc.views];
    nextViews[idx] = updated;
    const nextDoc: SharedSavedViewsDocument = { views: nextViews, updatedAt: now };
    assertSavedViewsSizeLimit(nextDoc);
    await wrapStorage("saved views set", () => storage.set(SAVED_VIEWS_CONFIG_KEY, nextDoc));
    return updated;
  });
}

export async function deleteSharedSavedView(
  storage: PluginStorage,
  workspaceId: string,
  viewId: string,
  actorId: string,
  isManageSettingsAdmin: boolean,
): Promise<{ deleted: true }> {
  return withEntityLock(`config:saved-views:${workspaceId}`, async () => {
    const doc = await readSharedSavedViewsDoc(storage);
    const existing = doc.views.find((v) => v.id === viewId);
    if (!existing) {
      throw new HttpDomainError(404, "NOT_FOUND", "Saved view not found");
    }
    if (existing.ownerUserId !== actorId && !isManageSettingsAdmin) {
      throw new HttpDomainError(
        403,
        "FORBIDDEN",
        "Only the creator or a Workspace Admin can delete this shared view",
      );
    }
    const now = new Date().toISOString();
    const nextDoc: SharedSavedViewsDocument = {
      views: doc.views.filter((v) => v.id !== viewId),
      updatedAt: now,
    };
    await wrapStorage("saved views set", () => storage.set(SAVED_VIEWS_CONFIG_KEY, nextDoc));
    return { deleted: true };
  });
}

// ---------------------------------------------------------------------------
// Approvers, Time-Off & Holidays
// ---------------------------------------------------------------------------

export async function getApproversConfig(
  storage: PluginStorage,
): Promise<WorkspaceApproversConfig> {
  const existing = await wrapStorage("approvers get", () =>
    storage.get<WorkspaceApproversConfig>(APPROVERS_CONFIG_KEY),
  );
  return (
    existing ?? {
      restrictLeaveApprovers: false,
      approverUserIds: [],
      updatedAt: null,
      updatedBy: null,
    }
  );
}

export async function updateApproversConfig(
  storage: PluginStorage,
  workspaceId: string,
  actorId: string,
  input: { restrictLeaveApprovers: boolean; approverUserIds: string[] },
): Promise<WorkspaceApproversConfig> {
  return withEntityLock(`approvers:${workspaceId}`, async () => {
    const config: WorkspaceApproversConfig = {
      restrictLeaveApprovers: input.restrictLeaveApprovers,
      approverUserIds: [...new Set(input.approverUserIds)],
      updatedAt: new Date().toISOString(),
      updatedBy: actorId,
    };
    await wrapStorage("approvers set", () => storage.set(APPROVERS_CONFIG_KEY, config));
    return config;
  });
}

export async function listTimeoffAndHolidays(
  storage: PluginStorage,
  fromDate: string,
  toDate: string,
  refTodayUtc: string = todayUtc(),
): Promise<{
  entries: TimeoffRecord[];
  holidays: HolidayRecord[];
  timeoffTruncated: boolean;
  holidayTruncated: boolean;
}> {
  const minWindow = addDaysUtc(refTodayUtc, -SERVER_DATE_CUSHION_DAYS);
  const maxWindow = addDaysUtc(refTodayUtc, SERVER_DATE_CUSHION_DAYS);
  const rawScanFrom = addDaysUtc(fromDate, -365);
  const scanFrom = rawScanFrom < minWindow ? minWindow : rawScanFrom;
  const scanTo = toDate > maxWindow ? maxWindow : toDate;
  const monthPrefixes = scanFrom <= scanTo ? enumerateMonthPrefixes(scanFrom, scanTo) : [];

  let timeoffTruncated = false;
  const seenLeaveIds = new Set<string>();
  const entries: TimeoffRecord[] = [];

  const monthResults = await mapWithConcurrency(monthPrefixes, DB_CONCURRENCY_LIMIT, async (ym) => {
    const list = await wrapStorage(`timeoff list ${ym}`, () =>
      storage.list<TimeoffRecord>({ prefix: `timeoff:${ym}_`, limit: MAX_LIST_LIMIT }),
    );
    return list;
  });

  for (const monthList of monthResults) {
    if (monthList.length >= MAX_LIST_LIMIT) timeoffTruncated = true;
    for (const item of monthList) {
      const rec = item.value;
      if (seenLeaveIds.has(rec.id)) continue;
      seenLeaveIds.add(rec.id);
      if (rec.endDate >= fromDate && rec.startDate <= toDate) {
        entries.push(rec);
      }
    }
  }
  entries.sort((a, b) => a.startDate.localeCompare(b.startDate) || a.id.localeCompare(b.id));

  const holidayList = await wrapStorage("holiday list", () =>
    storage.list<HolidayRecord>({ prefix: "holiday:", limit: MAX_LIST_LIMIT }),
  );
  const holidayTruncated = holidayList.length >= MAX_LIST_LIMIT;
  const holidays = holidayList
    .map((h) => h.value)
    .filter((h) => h.endDate >= fromDate && h.startDate <= toDate)
    .sort((a, b) => a.startDate.localeCompare(b.startDate) || a.id.localeCompare(b.id));

  return { entries, holidays, timeoffTruncated, holidayTruncated };
}

export async function createTimeoff(
  storage: PluginStorage,
  workspaceId: string,
  actorId: string,
  input: {
    kind: "full_day" | "half_day";
    userId: string;
    memberName: string;
    startDate: string;
    endDate: string;
    note: string;
    initialStatus: "waiting_approval" | "approved";
  },
  isManageSettingsAdmin: boolean,
  refTodayUtc: string = todayUtc(),
): Promise<TimeoffRecord> {
  if (
    !isWithinUtcWindow(
      input.startDate,
      -SERVER_DATE_CUSHION_DAYS,
      SERVER_DATE_CUSHION_DAYS,
      refTodayUtc,
    )
  ) {
    throw new HttpDomainError(
      400,
      "DATE_OUT_OF_RANGE",
      "Time-off startDate must be within ±366 days of today (UTC)",
    );
  }

  const ym = input.startDate.slice(0, 7);
  const leaveId = `${ym}_${randomUUID().replace(/-/g, "").slice(0, 12)}`;
  const config = await getApproversConfig(storage);
  const isAuthorizedApprover =
    !config.restrictLeaveApprovers ||
    isManageSettingsAdmin ||
    config.approverUserIds.includes(actorId);

  if (input.initialStatus === "approved" && config.restrictLeaveApprovers && !isAuthorizedApprover) {
    throw new HttpDomainError(
      403,
      "FORBIDDEN",
      "Only designated approvers or workspace admins may create pre-approved leaves in Restricted Mode",
    );
  }

  return withEntityLock(`timeoff:${workspaceId}:${leaveId}`, async () => {
    const now = new Date().toISOString();
    const record: TimeoffRecord = {
      id: leaveId,
      kind: input.kind,
      status: input.initialStatus,
      userId: input.userId,
      memberName: input.memberName,
      startDate: input.startDate,
      endDate: input.endDate,
      note: input.note,
      createdBy: actorId,
      createdAt: now,
      decidedBy: input.initialStatus === "approved" ? actorId : null,
      decidedAt: input.initialStatus === "approved" ? now : null,
    };
    await wrapStorage("timeoff set", () => storage.set(timeoffStorageKey(leaveId), record));
    return record;
  });
}

export async function decideTimeoff(
  storage: PluginStorage,
  workspaceId: string,
  leaveId: string,
  actorId: string,
  decision: "approved" | "rejected",
  isManageSettingsAdmin: boolean,
): Promise<TimeoffRecord> {
  return withEntityLock(`timeoff:${workspaceId}:${leaveId}`, async () => {
    const config = await getApproversConfig(storage);
    const canDecide =
      !config.restrictLeaveApprovers ||
      isManageSettingsAdmin ||
      config.approverUserIds.includes(actorId);

    // Authorization check MUST precede missing (404) or state (409) checks
    if (!canDecide) {
      throw new HttpDomainError(
        403,
        "FORBIDDEN",
        "You are not authorized to approve or reject leave requests in this workspace",
      );
    }

    const key = timeoffStorageKey(leaveId);
    const existing = await wrapStorage("timeoff decision get", () =>
      storage.get<TimeoffRecord>(key),
    );
    if (!existing) {
      throw new HttpDomainError(404, "NOT_FOUND", "Time-off record not found");
    }
    if (existing.status !== "waiting_approval") {
      throw new HttpDomainError(409, "CONFLICT", "Time-off record has already been decided");
    }

    const updated: TimeoffRecord = {
      ...existing,
      status: decision,
      decidedBy: actorId,
      decidedAt: new Date().toISOString(),
    };
    await wrapStorage("timeoff decision set", () => storage.set(key, updated));
    return updated;
  });
}

export async function deleteTimeoff(
  storage: PluginStorage,
  workspaceId: string,
  leaveId: string,
  actorId: string,
  isManageSettingsAdmin: boolean,
): Promise<{ deleted: true; id: string }> {
  return withEntityLock(`timeoff:${workspaceId}:${leaveId}`, async () => {
    const key = timeoffStorageKey(leaveId);
    const existing = await wrapStorage("timeoff delete get", () =>
      storage.get<TimeoffRecord>(key),
    );
    if (!existing) {
      throw new HttpDomainError(404, "NOT_FOUND", "Time-off record not found");
    }

    const config = await getApproversConfig(storage);
    if (config.restrictLeaveApprovers) {
      const isAuthorizedApprover =
        isManageSettingsAdmin || config.approverUserIds.includes(actorId);
      if (existing.status === "approved") {
        if (!isAuthorizedApprover) {
          throw new HttpDomainError(
            403,
            "FORBIDDEN",
            "Only designated approvers or admins can delete approved leaves in Restricted Mode",
          );
        }
      } else {
        const isOwner = existing.createdBy === actorId || existing.userId === actorId;
        if (!isOwner && !isAuthorizedApprover) {
          throw new HttpDomainError(
            403,
            "FORBIDDEN",
            "Only the leave owner, creator, or designated approver can delete this leave",
          );
        }
      }
    }

    await wrapStorage("timeoff delete", () => storage.delete(key));
    return { deleted: true, id: leaveId };
  });
}

export async function createHoliday(
  storage: PluginStorage,
  actorId: string,
  input: { startDate: string; endDate: string; note: string },
): Promise<HolidayRecord> {
  const id = `${input.startDate}_${randomUUID().replace(/-/g, "").slice(0, 8)}`;
  const record: HolidayRecord = {
    id,
    startDate: input.startDate,
    endDate: input.endDate,
    note: input.note,
    createdBy: actorId,
    createdAt: new Date().toISOString(),
  };
  await wrapStorage("holiday set", () => storage.set(holidayStorageKey(id), record));
  return record;
}

export async function deleteHoliday(
  storage: PluginStorage,
  holidayId: string,
): Promise<{ deleted: true; id: string }> {
  const key = holidayStorageKey(holidayId);
  const existing = await wrapStorage("holiday delete get", () =>
    storage.get<HolidayRecord>(key),
  );
  if (!existing) {
    throw new HttpDomainError(404, "NOT_FOUND", "Workspace holiday not found");
  }
  await wrapStorage("holiday delete", () => storage.delete(key));
  return { deleted: true, id: holidayId };
}

// ---------------------------------------------------------------------------
// Dashboard Builder v3: Per-Key Queries, Visualizations & Layouts with ACL
// ---------------------------------------------------------------------------

type ShareableRecord = {
  id: string;
  workspaceId: string;
  name: string;
  ownerUserId: string;
  visibility: ShareVisibility;
  sharedUserIds: string[];
  createdAt: string;
  updatedAt: string;
};

function canReadShareable(
  record: ShareableRecord,
  actorId: string,
  isManageSettingsAdmin: boolean,
): boolean {
  if (isManageSettingsAdmin) return true;
  if (record.ownerUserId === actorId) return true;
  if (record.visibility === "workspace") return true;
  if (record.visibility === "users" && record.sharedUserIds.includes(actorId)) return true;
  return false;
}

function assertCanWriteShareable(
  record: ShareableRecord,
  actorId: string,
  isManageSettingsAdmin: boolean,
  label: string,
): void {
  if (record.ownerUserId !== actorId && !isManageSettingsAdmin) {
    throw new HttpDomainError(
      403,
      "FORBIDDEN",
      `Only the owner or a Workspace Admin can modify this ${label}`,
    );
  }
}

function assertCanCreateVisibility(
  visibility: ShareVisibility,
  canShareWorkspace: boolean,
  label: string,
): void {
  if ((visibility === "workspace" || visibility === "users") && !canShareWorkspace) {
    throw new HttpDomainError(
      403,
      "FORBIDDEN",
      `Sharing ${label} with workspace or other users requires task update permission`,
    );
  }
}

async function listShareableByPrefix<T extends ShareableRecord>(
  storage: PluginStorage,
  prefix: string,
  actorId: string,
  isManageSettingsAdmin: boolean,
): Promise<T[]> {
  const entries = await wrapStorage(`list ${prefix}`, () =>
    storage.list<T>({ prefix, limit: MAX_LIST_LIMIT }),
  );
  return entries
    .map((e) => e.value)
    .filter((rec) => rec && canReadShareable(rec, actorId, isManageSettingsAdmin))
    .sort((a, b) => a.name.localeCompare(b.name));
}

// Queries (`query:<id>`)
export async function listSavedQueries(
  storage: PluginStorage,
  actorId: string,
  isManageSettingsAdmin: boolean,
): Promise<{ queries: SavedQueryRecord[] }> {
  const queries = await listShareableByPrefix<SavedQueryRecord>(
    storage,
    "query:",
    actorId,
    isManageSettingsAdmin,
  );
  return { queries };
}

export async function createSavedQuery(
  storage: PluginStorage,
  workspaceId: string,
  actorId: string,
  canShareWorkspace: boolean,
  input: {
    name: string;
    description: string;
    visibility: ShareVisibility;
    sharedUserIds: string[];
    config: SavedViewConfig;
    aql?: string;
  },
): Promise<SavedQueryRecord> {
  assertCanCreateVisibility(input.visibility, canShareWorkspace, "queries");
  const now = new Date().toISOString();
  const id = `q_${randomUUID().replace(/-/g, "").slice(0, 14)}`;
  const record: SavedQueryRecord = {
    id,
    workspaceId,
    name: input.name.trim(),
    description: input.description,
    ownerUserId: actorId,
    visibility: input.visibility,
    sharedUserIds: input.visibility === "users" ? [...new Set(input.sharedUserIds)] : [],
    config: input.config,
    ...(input.aql ? { aql: input.aql } : {}),
    createdAt: now,
    updatedAt: now,
  };
  await wrapStorage("saved query set", () => storage.set(`query:${id}`, record));
  return record;
}

export async function updateSavedQuery(
  storage: PluginStorage,
  workspaceId: string,
  queryId: string,
  actorId: string,
  isManageSettingsAdmin: boolean,
  canShareWorkspace: boolean,
  input: {
    name: string;
    description: string;
    visibility: ShareVisibility;
    sharedUserIds: string[];
    config: SavedViewConfig;
    aql?: string;
  },
): Promise<SavedQueryRecord> {
  return withEntityLock(`query:${workspaceId}:${queryId}`, async () => {
    const key = `query:${queryId}`;
    const existing = await wrapStorage("saved query get", () =>
      storage.get<SavedQueryRecord>(key),
    );
    if (!existing) {
      throw new HttpDomainError(404, "NOT_FOUND", "Saved query not found");
    }
    assertCanWriteShareable(existing, actorId, isManageSettingsAdmin, "query");
    assertCanCreateVisibility(input.visibility, canShareWorkspace, "queries");
    const updated: SavedQueryRecord = {
      ...existing,
      name: input.name.trim(),
      description: input.description,
      visibility: input.visibility,
      sharedUserIds: input.visibility === "users" ? [...new Set(input.sharedUserIds)] : [],
      config: input.config,
      ...(input.aql !== undefined ? { aql: input.aql } : {}),
      updatedAt: new Date().toISOString(),
    };
    await wrapStorage("saved query set", () => storage.set(key, updated));
    return updated;
  });
}

export async function deleteSavedQuery(
  storage: PluginStorage,
  workspaceId: string,
  queryId: string,
  actorId: string,
  isManageSettingsAdmin: boolean,
): Promise<{ deleted: true; id: string }> {
  return withEntityLock(`query:${workspaceId}:${queryId}`, async () => {
    const key = `query:${queryId}`;
    const existing = await wrapStorage("saved query delete get", () =>
      storage.get<SavedQueryRecord>(key),
    );
    if (!existing) {
      throw new HttpDomainError(404, "NOT_FOUND", "Saved query not found");
    }
    assertCanWriteShareable(existing, actorId, isManageSettingsAdmin, "query");
    await wrapStorage("saved query delete", () => storage.delete(key));
    return { deleted: true, id: queryId };
  });
}

// Visualizations (`viz:<id>`)
export async function listVisualizations(
  storage: PluginStorage,
  actorId: string,
  isManageSettingsAdmin: boolean,
): Promise<{ visualizations: VisualizationRecord[] }> {
  const visualizations = await listShareableByPrefix<VisualizationRecord>(
    storage,
    "viz:",
    actorId,
    isManageSettingsAdmin,
  );
  return { visualizations };
}

export async function createVisualization(
  storage: PluginStorage,
  workspaceId: string,
  actorId: string,
  canShareWorkspace: boolean,
  input: {
    name: string;
    description: string;
    queryId: string;
    vizType: VizType;
    options: VizOptions;
    visibility: ShareVisibility;
    sharedUserIds: string[];
  },
): Promise<VisualizationRecord> {
  assertCanCreateVisibility(input.visibility, canShareWorkspace, "visualizations");
  const now = new Date().toISOString();
  const id = `viz_${randomUUID().replace(/-/g, "").slice(0, 14)}`;
  const record: VisualizationRecord = {
    id,
    workspaceId,
    name: input.name.trim(),
    description: input.description,
    queryId: input.queryId,
    vizType: input.vizType,
    options: input.options,
    ownerUserId: actorId,
    visibility: input.visibility,
    sharedUserIds: input.visibility === "users" ? [...new Set(input.sharedUserIds)] : [],
    createdAt: now,
    updatedAt: now,
  };
  await wrapStorage("visualization set", () => storage.set(`viz:${id}`, record));
  return record;
}

export async function updateVisualization(
  storage: PluginStorage,
  workspaceId: string,
  vizId: string,
  actorId: string,
  isManageSettingsAdmin: boolean,
  canShareWorkspace: boolean,
  input: {
    name: string;
    description: string;
    queryId: string;
    vizType: VizType;
    options: VizOptions;
    visibility: ShareVisibility;
    sharedUserIds: string[];
  },
): Promise<VisualizationRecord> {
  return withEntityLock(`viz:${workspaceId}:${vizId}`, async () => {
    const key = `viz:${vizId}`;
    const existing = await wrapStorage("visualization get", () =>
      storage.get<VisualizationRecord>(key),
    );
    if (!existing) {
      throw new HttpDomainError(404, "NOT_FOUND", "Visualization not found");
    }
    assertCanWriteShareable(existing, actorId, isManageSettingsAdmin, "visualization");
    assertCanCreateVisibility(input.visibility, canShareWorkspace, "visualizations");
    const updated: VisualizationRecord = {
      ...existing,
      name: input.name.trim(),
      description: input.description,
      queryId: input.queryId,
      vizType: input.vizType,
      options: input.options,
      visibility: input.visibility,
      sharedUserIds: input.visibility === "users" ? [...new Set(input.sharedUserIds)] : [],
      updatedAt: new Date().toISOString(),
    };
    await wrapStorage("visualization set", () => storage.set(key, updated));
    return updated;
  });
}

export async function deleteVisualization(
  storage: PluginStorage,
  workspaceId: string,
  vizId: string,
  actorId: string,
  isManageSettingsAdmin: boolean,
): Promise<{ deleted: true; id: string }> {
  return withEntityLock(`viz:${workspaceId}:${vizId}`, async () => {
    const key = `viz:${vizId}`;
    const existing = await wrapStorage("visualization delete get", () =>
      storage.get<VisualizationRecord>(key),
    );
    if (!existing) {
      throw new HttpDomainError(404, "NOT_FOUND", "Visualization not found");
    }
    assertCanWriteShareable(existing, actorId, isManageSettingsAdmin, "visualization");
    await wrapStorage("visualization delete", () => storage.delete(key));
    return { deleted: true, id: vizId };
  });
}

// Dashboard Layouts (`dash:<id>`)
export async function listDashboardLayouts(
  storage: PluginStorage,
  actorId: string,
  isManageSettingsAdmin: boolean,
): Promise<{ dashboards: DashboardLayoutRecord[] }> {
  const dashboards = await listShareableByPrefix<DashboardLayoutRecord>(
    storage,
    "dash:",
    actorId,
    isManageSettingsAdmin,
  );
  return { dashboards };
}

export async function createDashboardLayout(
  storage: PluginStorage,
  workspaceId: string,
  actorId: string,
  canShareWorkspace: boolean,
  input: {
    name: string;
    description: string;
    visibility: ShareVisibility;
    sharedUserIds: string[];
    rows: DashboardRow[];
  },
): Promise<DashboardLayoutRecord> {
  assertCanCreateVisibility(input.visibility, canShareWorkspace, "dashboards");
  const now = new Date().toISOString();
  const id = `dash_${randomUUID().replace(/-/g, "").slice(0, 14)}`;
  const record: DashboardLayoutRecord = {
    id,
    workspaceId,
    name: input.name.trim(),
    description: input.description,
    ownerUserId: actorId,
    visibility: input.visibility,
    sharedUserIds: input.visibility === "users" ? [...new Set(input.sharedUserIds)] : [],
    rows: input.rows,
    createdAt: now,
    updatedAt: now,
  };
  await wrapStorage("dashboard set", () => storage.set(`dash:${id}`, record));
  return record;
}

export async function updateDashboardLayout(
  storage: PluginStorage,
  workspaceId: string,
  dashId: string,
  actorId: string,
  isManageSettingsAdmin: boolean,
  canShareWorkspace: boolean,
  input: {
    name: string;
    description: string;
    visibility: ShareVisibility;
    sharedUserIds: string[];
    rows: DashboardRow[];
  },
): Promise<DashboardLayoutRecord> {
  return withEntityLock(`dash:${workspaceId}:${dashId}`, async () => {
    const key = `dash:${dashId}`;
    const existing = await wrapStorage("dashboard get", () =>
      storage.get<DashboardLayoutRecord>(key),
    );
    if (!existing) {
      throw new HttpDomainError(404, "NOT_FOUND", "Dashboard not found");
    }
    assertCanWriteShareable(existing, actorId, isManageSettingsAdmin, "dashboard");
    assertCanCreateVisibility(input.visibility, canShareWorkspace, "dashboards");
    const updated: DashboardLayoutRecord = {
      ...existing,
      name: input.name.trim(),
      description: input.description,
      visibility: input.visibility,
      sharedUserIds: input.visibility === "users" ? [...new Set(input.sharedUserIds)] : [],
      rows: input.rows,
      updatedAt: new Date().toISOString(),
    };
    await wrapStorage("dashboard set", () => storage.set(key, updated));
    return updated;
  });
}

export async function deleteDashboardLayout(
  storage: PluginStorage,
  workspaceId: string,
  dashId: string,
  actorId: string,
  isManageSettingsAdmin: boolean,
): Promise<{ deleted: true; id: string }> {
  return withEntityLock(`dash:${workspaceId}:${dashId}`, async () => {
    const key = `dash:${dashId}`;
    const existing = await wrapStorage("dashboard delete get", () =>
      storage.get<DashboardLayoutRecord>(key),
    );
    if (!existing) {
      throw new HttpDomainError(404, "NOT_FOUND", "Dashboard not found");
    }
    assertCanWriteShareable(existing, actorId, isManageSettingsAdmin, "dashboard");
    await wrapStorage("dashboard delete", () => storage.delete(key));
    return { deleted: true, id: dashId };
  });
}
