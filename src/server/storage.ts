import { randomUUID } from "node:crypto";
import type { PluginLogger, PluginStorage } from "@kaneo/plugin-sdk/server";
import {
  addDaysUtc,
  enumerateMonthPrefixes,
  SERVER_DATE_CUSHION_DAYS,
  todayUtc,
} from "../shared/dates.js";
import { roundCentiDays } from "../shared/rollup.js";
import {
  MAX_DAILY_ACTUAL_DAYS,
  type HolidayRecord,
  type TaskEffortDocument,
  type TimeoffRecord,
  type WorkspaceApproversConfig,
} from "../shared/schemas.js";

export const MAX_STORAGE_KEY_LENGTH = 512;
export const MAX_LIST_LIMIT = 1000;
export const DB_CONCURRENCY_LIMIT = 8;
export const APPROVERS_CONFIG_KEY = "config:approvers";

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

function assertExpectedUpdatedAt(
  existing: TaskEffortDocument | undefined,
  expectedUpdatedAt: string | null | undefined,
): void {
  if (expectedUpdatedAt === undefined) return;
  if (expectedUpdatedAt === null) {
    if (existing !== undefined) {
      throw new HttpDomainError(409, "CONFLICT", "Task effort document already exists");
    }
    return;
  }
  if (!existing || existing.updatedAt !== expectedUpdatedAt) {
    throw new HttpDomainError(409, "CONFLICT", "Task effort document has been modified");
  }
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
    assertExpectedUpdatedAt(existing, input.expectedUpdatedAt);

    const now = new Date().toISOString();
    const record: TaskEffortDocument = {
      planDays: roundCentiDays(input.planDays),
      dailyLogs: existing?.dailyLogs ?? {},
      updatedAt: now,
      updatedBy: actorId,
    };
    await wrapStorage("task effort set", () => storage.set(key, record));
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
  },
): Promise<TaskEffortDocument> {
  return withEntityLock(`task:${workspaceId}:${taskId}`, async () => {
    const key = taskStorageKey(projectId, taskId);
    const existing = await wrapStorage("task daily get", () =>
      storage.get<TaskEffortDocument>(key),
    );
    assertExpectedUpdatedAt(existing, input.expectedUpdatedAt);

    const now = new Date().toISOString();
    const record: TaskEffortDocument = {
      planDays:
        input.planDays !== undefined
          ? roundCentiDays(input.planDays)
          : roundCentiDays(existing?.planDays ?? 0),
      dailyLogs: {
        ...(existing?.dailyLogs ?? {}),
        [date]: {
          actualDays: roundCentiDays(input.actualDays),
          note: input.note,
          isBlocker: input.isBlocker,
          updatedAt: now,
          updatedBy: actorId,
        },
      },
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
    const prevEntry = existing?.dailyLogs[date];
    const nextActual = roundCentiDays(
      Math.min(MAX_DAILY_ACTUAL_DAYS, Math.max(0, (prevEntry?.actualDays ?? 0) + deltaActualDays)),
    );
    const now = new Date().toISOString();
    const record: TaskEffortDocument = {
      planDays: roundCentiDays(existing?.planDays ?? 0),
      dailyLogs: {
        ...(existing?.dailyLogs ?? {}),
        [date]: {
          actualDays: nextActual,
          note: prevEntry?.note ?? "",
          isBlocker: prevEntry?.isBlocker ?? false,
          updatedAt: now,
          updatedBy: actorId,
        },
      },
      updatedAt: now,
      updatedBy: actorId,
    };
    await wrapStorage("task daily patch set", () => storage.set(key, record));
    return record;
  });
}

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
): Promise<TimeoffRecord> {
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
