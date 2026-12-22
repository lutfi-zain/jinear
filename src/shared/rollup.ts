import type { PluginTask } from "@kaneo/plugin-sdk/web";
import { normalizeTaskDates } from "./dates.js";
import {
  RESERVED_OBJECT_KEYS,
  type TaskEffortDocument,
  type WorklogEntry,
} from "./schemas.js";

export type TaskRelationDTO = {
  id: string;
  sourceTaskId: string;
  targetTaskId: string;
  relationType: string;
  createdAt?: string;
};

export type RollupTaskInput = Pick<
  PluginTask,
  "id" | "number" | "title" | "status" | "assigneeId" | "startDate" | "dueDate"
>;

export type StoryRollup = {
  planDays: number;
  actualDays: number;
  completedCount: number;
  totalCount: number;
  spanStartDate: string | null;
  spanDueDate: string | null;
  hasActiveBlocker: boolean;
  isParentRollup: boolean;
};

export type StoryNode<T extends RollupTaskInput = PluginTask> = {
  story: T;
  children: StoryNode<T>[];
  rollup: StoryRollup;
};

export type RollupComputationResult<T extends RollupTaskInput = PluginTask> = {
  roots: StoryNode<T>[];
  parentStories: StoryNode<T>[];
  standaloneTasks: StoryNode<T>[];
  nodeByTaskId: Map<string, StoryNode<T>>;
  parentsByChild: Map<string, string[]>;
  allLeafTaskIds: Set<string>;
  storyLeafTaskIds: Set<string>;
};

export function roundCentiDays(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Synthesizes unified multi-user daily worklogs (`date -> userId -> WorklogEntry`).
 * Uses `doc.worklogs[date]` when present; otherwise falls back to legacy
 * `doc.dailyLogs[date]` attributed strictly to `entry.updatedBy || "unassigned"`.
 */
export function normalizeTaskWorklogs(
  doc: TaskEffortDocument | undefined,
): Record<string, Record<string, WorklogEntry>> {
  const result: Record<string, Record<string, WorklogEntry>> = Object.create(null);
  if (!doc) return result;

  if (doc.worklogs) {
    for (const date of Object.keys(doc.worklogs)) {
      if (RESERVED_OBJECT_KEYS.has(date)) continue;
      const byUser = doc.worklogs[date];
      if (!byUser) continue;
      const cleanByUser: Record<string, WorklogEntry> = Object.create(null);
      let hasAny = false;
      for (const userId of Object.keys(byUser)) {
        if (RESERVED_OBJECT_KEYS.has(userId)) continue;
        const entry = byUser[userId];
        if (!entry) continue;
        cleanByUser[userId] = entry;
        hasAny = true;
      }
      if (hasAny) {
        result[date] = cleanByUser;
      }
    }
  }

  if (doc.dailyLogs) {
    for (const date of Object.keys(doc.dailyLogs)) {
      if (RESERVED_OBJECT_KEYS.has(date)) continue;
      if (Object.hasOwn(result, date)) continue;
      const legacy = doc.dailyLogs[date];
      if (!legacy) continue;
      const userId =
        legacy.updatedBy && !RESERVED_OBJECT_KEYS.has(legacy.updatedBy)
          ? legacy.updatedBy
          : "unassigned";
      const cleanByUser: Record<string, WorklogEntry> = Object.create(null);
      cleanByUser[userId] = legacy;
      result[date] = cleanByUser;
    }
  }

  return result;
}

export function computeTaskActualDays(doc: TaskEffortDocument | undefined): number {
  if (!doc) return 0;
  const worklogs = normalizeTaskWorklogs(doc);
  let total = 0;
  for (const date of Object.keys(worklogs)) {
    const byUser = worklogs[date]!;
    for (const userId of Object.keys(byUser)) {
      total += byUser[userId]!.actualDays;
    }
  }
  return roundCentiDays(total);
}

export function computeTaskActualDaysByUser(
  doc: TaskEffortDocument | undefined,
): Record<string, number> {
  const totals: Record<string, number> = {};
  if (!doc) return totals;
  const worklogs = normalizeTaskWorklogs(doc);
  for (const date of Object.keys(worklogs)) {
    const byUser = worklogs[date]!;
    for (const userId of Object.keys(byUser)) {
      totals[userId] = roundCentiDays((totals[userId] ?? 0) + byUser[userId]!.actualDays);
    }
  }
  return totals;
}

export function isTaskLatestBlockerActive(
  doc: TaskEffortDocument | undefined,
  isFinalColumn: boolean,
  todayDate: string,
): boolean {
  if (isFinalColumn || !doc) return false;
  const worklogs = normalizeTaskWorklogs(doc);
  let latestDate: string | null = null;
  let latestBlocker = false;
  for (const date of Object.keys(worklogs)) {
    if (date > todayDate) continue;
    if (latestDate === null || date > latestDate) {
      latestDate = date;
      const byUser = worklogs[date]!;
      latestBlocker = Object.keys(byUser).some((uid) => Boolean(byUser[uid]?.isBlocker));
    }
  }
  return latestBlocker;
}

function compareTasksForCycleBreak(a: RollupTaskInput, b: RollupTaskInput): number {
  const numA = a.number ?? Number.POSITIVE_INFINITY;
  const numB = b.number ?? Number.POSITIVE_INFINITY;
  if (numA !== numB) return numA - numB;
  return a.id.localeCompare(b.id);
}

/**
 * Builds an acyclic subtask DAG by iteratively breaking cycles (promoting the
 * lowest `(number ?? Infinity, id)` node in any cycle and severing edges
 * re-entering it) and computes bottom-up Story roll-ups in post-order.
 */
export function computeStoryRollups<T extends RollupTaskInput = PluginTask>(input: {
  allTasks: T[];
  relations: TaskRelationDTO[];
  effortByTaskId: Record<string, TaskEffortDocument>;
  finalStatusSlugs: Set<string>;
  todayDate: string;
}): RollupComputationResult<T> {
  const { allTasks, relations, effortByTaskId, finalStatusSlugs, todayDate } = input;
  const taskById = new Map<string, T>();
  for (const t of allTasks) taskById.set(t.id, t);

  const childrenByParent = new Map<string, Set<string>>();
  for (const t of allTasks) childrenByParent.set(t.id, new Set());

  for (const rel of relations) {
    if (rel.relationType !== "subtask") continue;
    if (!taskById.has(rel.sourceTaskId) || !taskById.has(rel.targetTaskId)) continue;
    if (rel.sourceTaskId === rel.targetTaskId) continue; // drop self-loop
    childrenByParent.get(rel.sourceTaskId)!.add(rel.targetTaskId);
  }

  // Run until completely acyclic (usually 1 pass, bounded by edge count)
  for (let pass = 0; pass <= relations.length; pass++) {
    let hadCycle = false;
    const state = new Map<string, 0 | 1 | 2>();
    const sortedIds = [...allTasks].sort(compareTasksForCycleBreak).map((t) => t.id);
    for (const startId of sortedIds) {
      if (state.get(startId) === 2) continue;
      const stack: Array<{ id: string; iter: Iterator<string> }> = [
        { id: startId, iter: [...(childrenByParent.get(startId) ?? [])].values() },
      ];
      state.set(startId, 1);
      while (stack.length > 0) {
        const top = stack[stack.length - 1]!;
        const next = top.iter.next();
        if (next.done) {
          state.set(top.id, 2);
          stack.pop();
          continue;
        }
        const childId = next.value;
        const childState = state.get(childId) ?? 0;
        if (childState === 1) {
          hadCycle = true;
          const cycleStartIdx = stack.findIndex((frame) => frame.id === childId);
          const cycleNodes = stack.slice(cycleStartIdx).map((f) => taskById.get(f.id)!);
          cycleNodes.sort(compareTasksForCycleBreak);
          const promotedRootId = cycleNodes[0]!.id;
          let severFrom = top.id;
          let severTo = childId;
          for (let i = cycleStartIdx; i < stack.length; i++) {
            const fromId = stack[i]!.id;
            const toId = i + 1 < stack.length ? stack[i + 1]!.id : childId;
            if (toId === promotedRootId) {
              severFrom = fromId;
              severTo = toId;
              break;
            }
          }
          childrenByParent.get(severFrom)?.delete(severTo);
          break;
        } else if (childState === 0) {
          state.set(childId, 1);
          stack.push({ id: childId, iter: [...(childrenByParent.get(childId) ?? [])].values() });
        }
      }
      if (hadCycle) break;
    }
    if (!hadCycle) break;
  }

  // Compute in-degree and deterministic parentsByChild after cycle breaking
  const inDegree = new Map<string, number>();
  const parentsByChild = new Map<string, string[]>();
  for (const t of allTasks) {
    inDegree.set(t.id, 0);
    parentsByChild.set(t.id, []);
  }
  for (const [parentId, childIds] of childrenByParent) {
    for (const childId of childIds) {
      inDegree.set(childId, (inDegree.get(childId) ?? 0) + 1);
      parentsByChild.get(childId)!.push(parentId);
    }
  }
  for (const [childId, parentIds] of parentsByChild) {
    if (parentIds.length > 1) {
      parentIds.sort((a, b) => compareTasksForCycleBreak(taskById.get(a)!, taskById.get(b)!));
      parentsByChild.set(childId, parentIds);
    }
  }

  // Iterative post-order traversal to compute reachable leaf descendants & roll-ups
  const leafDescendants = new Map<string, Set<string>>();
  const visited = new Set<string>();

  for (const t of allTasks) {
    if (visited.has(t.id)) continue;
    const stack: Array<{ id: string; expanded: boolean }> = [{ id: t.id, expanded: false }];
    while (stack.length > 0) {
      const top = stack[stack.length - 1]!;
      if (visited.has(top.id)) {
        stack.pop();
        continue;
      }
      const childIds = childrenByParent.get(top.id) ?? new Set<string>();
      if (!top.expanded && childIds.size > 0) {
        top.expanded = true;
        for (const cid of childIds) {
          if (!visited.has(cid)) stack.push({ id: cid, expanded: false });
        }
        continue;
      }
      stack.pop();
      visited.add(top.id);
      if (childIds.size === 0) {
        leafDescendants.set(top.id, new Set([top.id]));
      } else {
        const merged = new Set<string>();
        for (const cid of childIds) {
          for (const lid of leafDescendants.get(cid) ?? []) {
            merged.add(lid);
          }
        }
        leafDescendants.set(top.id, merged);
      }
    }
  }

  const rollupByTaskId = new Map<string, StoryRollup>();
  const allLeafTaskIds = new Set<string>();
  const storyLeafTaskIds = new Set<string>();

  for (const task of allTasks) {
    const childIds = childrenByParent.get(task.id) ?? new Set<string>();
    const isParent = childIds.size > 0;
    if (!isParent) {
      allLeafTaskIds.add(task.id);
      if ((inDegree.get(task.id) ?? 0) > 0) {
        storyLeafTaskIds.add(task.id);
      }
      const doc = effortByTaskId[task.id];
      const norm = normalizeTaskDates(task);
      const isFinal = finalStatusSlugs.has(task.status);
      rollupByTaskId.set(task.id, {
        planDays: roundCentiDays(doc?.planDays ?? 0),
        actualDays: computeTaskActualDays(doc),
        completedCount: isFinal ? 1 : 0,
        totalCount: 1,
        spanStartDate: norm?.startDate ?? null,
        spanDueDate: norm?.dueDate ?? null,
        hasActiveBlocker: isTaskLatestBlockerActive(doc, isFinal, todayDate),
        isParentRollup: false,
      });
    } else {
      const leaves = leafDescendants.get(task.id) ?? new Set<string>();
      let planDays = 0;
      let actualDays = 0;
      let completedCount = 0;
      let spanStartDate: string | null = null;
      let spanDueDate: string | null = null;
      let hasActiveBlocker = false;

      for (const lid of leaves) {
        const leafTask = taskById.get(lid);
        if (!leafTask) continue;
        const doc = effortByTaskId[lid];
        const isFinal = finalStatusSlugs.has(leafTask.status);
        const norm = normalizeTaskDates(leafTask);
        planDays += doc?.planDays ?? 0;
        actualDays += computeTaskActualDays(doc);
        if (isFinal) completedCount += 1;
        if (norm) {
          if (spanStartDate === null || norm.startDate < spanStartDate) {
            spanStartDate = norm.startDate;
          }
          if (spanDueDate === null || norm.dueDate > spanDueDate) {
            spanDueDate = norm.dueDate;
          }
        }
        if (isTaskLatestBlockerActive(doc, isFinal, todayDate)) {
          hasActiveBlocker = true;
        }
      }

      rollupByTaskId.set(task.id, {
        planDays: roundCentiDays(planDays),
        actualDays: roundCentiDays(actualDays),
        completedCount,
        totalCount: leaves.size,
        spanStartDate,
        spanDueDate,
        hasActiveBlocker,
        isParentRollup: true,
      });
    }
  }

  const nodeByTaskId = new Map<string, StoryNode<T>>();
  const buildNode = (taskId: string): StoryNode<T> => {
    const existing = nodeByTaskId.get(taskId);
    if (existing) return existing;
    const story = taskById.get(taskId)!;
    const childIds = [...(childrenByParent.get(taskId) ?? [])].sort((a, b) =>
      compareTasksForCycleBreak(taskById.get(a)!, taskById.get(b)!),
    );
    const node: StoryNode<T> = {
      story,
      children: childIds.map((cid) => buildNode(cid)),
      rollup: rollupByTaskId.get(taskId)!,
    };
    nodeByTaskId.set(taskId, node);
    return node;
  };

  const rootTasks = allTasks
    .filter((t) => (inDegree.get(t.id) ?? 0) === 0)
    .sort(compareTasksForCycleBreak);
  const roots = rootTasks.map((t) => buildNode(t.id));
  const parentStories = roots.filter((n) => n.rollup.isParentRollup);
  const standaloneTasks = roots.filter((n) => !n.rollup.isParentRollup);

  return {
    roots,
    parentStories,
    standaloneTasks,
    nodeByTaskId,
    parentsByChild,
    allLeafTaskIds,
    storyLeafTaskIds,
  };
}

export function getAncestorClosure(
  taskId: string,
  relations: TaskRelationDTO[],
  validTaskIds: Set<string>,
): string[] {
  const parentsByChild = new Map<string, string[]>();
  for (const rel of relations) {
    if (rel.relationType !== "subtask") continue;
    if (!validTaskIds.has(rel.sourceTaskId) || !validTaskIds.has(rel.targetTaskId)) continue;
    const list = parentsByChild.get(rel.targetTaskId) ?? [];
    list.push(rel.sourceTaskId);
    parentsByChild.set(rel.targetTaskId, list);
  }
  const visited = new Set<string>([taskId]);
  const ancestors: string[] = [];
  const queue = [...(parentsByChild.get(taskId) ?? [])];
  while (queue.length > 0) {
    const curr = queue.shift()!;
    if (visited.has(curr)) continue;
    visited.add(curr);
    ancestors.push(curr);
    for (const p of parentsByChild.get(curr) ?? []) {
      if (!visited.has(p)) queue.push(p);
    }
  }
  return ancestors;
}
