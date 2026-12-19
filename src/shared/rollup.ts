import type { PluginTask } from "@kaneo/plugin-sdk/web";
import { normalizeTaskDates } from "./dates.js";
import type { TaskEffortDocument } from "./schemas.js";

export type TaskRelationDTO = {
  id: string;
  sourceTaskId: string;
  targetTaskId: string;
  relationType: string;
  createdAt?: string;
};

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

export type StoryNode = {
  story: PluginTask;
  children: StoryNode[];
  rollup: StoryRollup;
};

export type RollupComputationResult = {
  roots: StoryNode[];
  parentStories: StoryNode[];
  standaloneTasks: StoryNode[];
  nodeByTaskId: Map<string, StoryNode>;
  allLeafTaskIds: Set<string>;
  storyLeafTaskIds: Set<string>;
};

export function roundCentiDays(value: number): number {
  return Math.round(value * 100) / 100;
}

export function computeTaskActualDays(doc: TaskEffortDocument | undefined): number {
  if (!doc) return 0;
  let total = 0;
  for (const entry of Object.values(doc.dailyLogs)) {
    total += entry.actualDays;
  }
  return roundCentiDays(total);
}

export function isTaskLatestBlockerActive(
  doc: TaskEffortDocument | undefined,
  isFinalColumn: boolean,
  todayDate: string,
): boolean {
  if (isFinalColumn || !doc) return false;
  let latestDate: string | null = null;
  let latestBlocker = false;
  for (const [date, entry] of Object.entries(doc.dailyLogs)) {
    if (date <= todayDate && (latestDate === null || date > latestDate)) {
      latestDate = date;
      latestBlocker = entry.isBlocker;
    }
  }
  return latestBlocker;
}

function compareTasksForCycleBreak(a: PluginTask, b: PluginTask): number {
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
export function computeStoryRollups(input: {
  allTasks: PluginTask[];
  relations: TaskRelationDTO[];
  effortByTaskId: Record<string, TaskEffortDocument>;
  finalStatusSlugs: Set<string>;
  todayDate: string;
}): RollupComputationResult {
  const { allTasks, relations, effortByTaskId, finalStatusSlugs, todayDate } = input;
  const taskById = new Map<string, PluginTask>();
  for (const t of allTasks) taskById.set(t.id, t);

  const childrenByParent = new Map<string, Set<string>>();
  for (const t of allTasks) childrenByParent.set(t.id, new Set());

  for (const rel of relations) {
    if (rel.relationType !== "subtask") continue;
    if (!taskById.has(rel.sourceTaskId) || !taskById.has(rel.targetTaskId)) continue;
    if (rel.sourceTaskId === rel.targetTaskId) continue; // drop self-loop
    childrenByParent.get(rel.sourceTaskId)!.add(rel.targetTaskId);
  }

  // Iterative cycle detection & breaking
  const breakCycles = (): void => {
    const state = new Map<string, 0 | 1 | 2>(); // 0=unvisited, 1=visiting, 2=done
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
          // Cycle detected: find cycle slice in stack starting at childId
          const cycleStartIdx = stack.findIndex((frame) => frame.id === childId);
          const cycleNodes = stack.slice(cycleStartIdx).map((f) => taskById.get(f.id)!);
          cycleNodes.sort(compareTasksForCycleBreak);
          const promotedRootId = cycleNodes[0]!.id;

          // Sever any edge inside the cycle that points into promotedRootId
          let edgeToSever: [string, string] | null = null;
          for (let i = cycleStartIdx; i < stack.length; i++) {
            const fromId = stack[i]!.id;
            const toId = i + 1 < stack.length ? stack[i + 1]!.id : childId;
            if (toId === promotedRootId) {
              edgeToSever = [fromId, toId];
              break;
            }
          }
          if (!edgeToSever) {
            edgeToSever = [top.id, childId];
          }
          childrenByParent.get(edgeToSever[0])?.delete(edgeToSever[1]);
          // Restart cycle check from promotedRootId cleanly
          if (edgeToSever[0] !== top.id) {
            state.clear();
            break;
          }
        } else if (childState === 0) {
          state.set(childId, 1);
          stack.push({ id: childId, iter: [...(childrenByParent.get(childId) ?? [])].values() });
        }
      }
    }
  };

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
  void breakCycles;

  // Compute in-degree after cycle breaking to identify roots
  const inDegree = new Map<string, number>();
  for (const t of allTasks) inDegree.set(t.id, 0);
  for (const [, childIds] of childrenByParent) {
    for (const childId of childIds) {
      inDegree.set(childId, (inDegree.get(childId) ?? 0) + 1);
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

  const nodeByTaskId = new Map<string, StoryNode>();
  // Build StoryNodes iteratively (top-down from roots after DAG is guaranteed acyclic)
  const buildNode = (taskId: string): StoryNode => {
    const existing = nodeByTaskId.get(taskId);
    if (existing) return existing;
    const story = taskById.get(taskId)!;
    const childIds = [...(childrenByParent.get(taskId) ?? [])].sort((a, b) =>
      compareTasksForCycleBreak(taskById.get(a)!, taskById.get(b)!),
    );
    const node: StoryNode = {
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
