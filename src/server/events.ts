import type { ServerContext } from "@kaneo/plugin-sdk/server";
import type { TaskEffortDocument } from "../shared/schemas.js";
import type { agileSettings } from "./settings.js";
import {
  DB_CONCURRENCY_LIMIT,
  mapWithConcurrency,
  MAX_LIST_LIMIT,
  projectTaskPrefix,
  taskStorageKey,
  withEntityLock,
  withSortedLocks,
} from "./storage.js";

export const MAX_PROJECT_MOVE_BATCHES = 20;

type AgileServerContext = ServerContext<unknown, typeof agileSettings>;

function isNewerDocument(
  candidate: TaskEffortDocument | undefined,
  existing: TaskEffortDocument | undefined,
): boolean {
  if (!candidate) return false;
  if (!existing) return true;
  return candidate.updatedAt > existing.updatedAt;
}

export function registerAgileEvents(kaneo: AgileServerContext): void {
  const { on, storage, log } = kaneo;

  on("project.moved", async (event) => {
    const { projectId, fromWorkspaceId, toWorkspaceId } = event;
    if (fromWorkspaceId === toWorkspaceId) return;

    const sourceStorage = storage(fromWorkspaceId);
    const targetStorage = storage(toWorkspaceId);
    const prefix = projectTaskPrefix(projectId);
    const [wsA, wsB] = [fromWorkspaceId, toWorkspaceId].sort() as [string, string];

    for (let batch = 0; batch < MAX_PROJECT_MOVE_BATCHES; batch++) {
      const entries = await sourceStorage.list<TaskEffortDocument>({
        prefix,
        limit: MAX_LIST_LIMIT,
      });
      if (entries.length === 0) return;

      try {
        await mapWithConcurrency(entries, DB_CONCURRENCY_LIMIT, async (entry) => {
          const taskId = entry.key.slice(prefix.length);
          if (!taskId) return;
          await withSortedLocks(
            [`task:${wsA}:${taskId}`, `task:${wsB}:${taskId}`],
            async () => {
              const targetExisting = await targetStorage.get<TaskEffortDocument>(entry.key);
              if (isNewerDocument(entry.value, targetExisting)) {
                await targetStorage.set(entry.key, entry.value);
              }
              await sourceStorage.delete(entry.key);
            },
          );
        });
      } catch (err) {
        log.error(
          `project.moved migration aborted for project=${projectId} (${fromWorkspaceId} -> ${toWorkspaceId}) at batch ${batch + 1}:`,
          err,
        );
        return;
      }

      if (entries.length < MAX_LIST_LIMIT) {
        return;
      }
    }

    // Check if keys still remain after MAX_PROJECT_MOVE_BATCHES (20,000 keys)
    const remaining = await sourceStorage.list<TaskEffortDocument>({ prefix, limit: 1 });
    if (remaining.length > 0) {
      log.error(
        `project.moved migration exceeded ${MAX_PROJECT_MOVE_BATCHES * MAX_LIST_LIMIT} keys for project=${projectId} (${fromWorkspaceId} -> ${toWorkspaceId}); remaining keys left in source workspace`,
      );
    }
  });

  on("task.moved", async (event) => {
    const { workspaceId, taskId, fromProjectId, toProjectId } = event;
    if (fromProjectId === toProjectId) return;

    const wsStorage = storage(workspaceId);
    const sourceKey = taskStorageKey(fromProjectId, taskId);
    const targetKey = taskStorageKey(toProjectId, taskId);

    await withEntityLock(`task:${workspaceId}:${taskId}`, async () => {
      const sourceDoc = await wsStorage.get<TaskEffortDocument>(sourceKey);
      if (!sourceDoc) return;
      const targetDoc = await wsStorage.get<TaskEffortDocument>(targetKey);
      if (isNewerDocument(sourceDoc, targetDoc)) {
        await wsStorage.set(targetKey, sourceDoc);
      }
      await wsStorage.delete(sourceKey);
    });
  });

  on("task.deleted", async (event) => {
    const { workspaceId, projectId, taskId } = event;
    const wsStorage = storage(workspaceId);
    const key = taskStorageKey(projectId, taskId);
    await withEntityLock(`task:${workspaceId}:${taskId}`, async () => {
      await wsStorage.delete(key);
    });
  });
}
