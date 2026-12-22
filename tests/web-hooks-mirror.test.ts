import type { ApiClient, PluginTask, ToastApi } from "@kaneo/plugin-sdk/web";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  clampTimeoffWindow,
  mirrorProjectCustomFields,
  resetMirrorSessionStateForTests,
} from "../src/web/hooks/use-agile-queries";

function makeTask(id: string, number: number): PluginTask {
  return {
    id,
    projectId: "proj-1",
    number,
    title: id,
    description: null,
    status: "todo",
    priority: null,
    assigneeId: null,
    assigneeName: null,
    startDate: null,
    dueDate: null,
  };
}

describe("web hooks & Custom Field mirror helper", () => {
  beforeEach(() => {
    resetMirrorSessionStateForTests();
  });

  it("clamps timeoff query window to ±365d and marks wholly outside ranges as outOfBounds", () => {
    expect(clampTimeoffWindow("2020-01-01", "2020-01-14", "2026-12-19").outOfBounds).toBe(true);
    expect(clampTimeoffWindow("2025-10-01", "2026-12-25", "2026-12-19")).toEqual({
      from: "2025-12-19",
      to: "2026-12-25",
      outOfBounds: false,
      clamped: true,
    });
  });

  it("mirrors leaf and full ancestor Parent Story closure with two-decimal strings and deduplicates fields", async () => {
    const putCalls: Array<{ path: string; body: unknown }> = [];
    const postCalls: Array<{ path: string; body: unknown }> = [];
    let fieldsList = [
      { id: "cf-plan-hi", projectId: "proj-1", name: "Agile Plan (d)", type: "number", position: 5 },
      { id: "cf-plan-lo", projectId: "proj-1", name: "Agile Plan (d)", type: "number", position: 1 },
    ];

    const kaneoApi = {
      get: vi.fn(async (path: string) => {
        if (path === "/custom-field/project/proj-1") return fieldsList;
        if (path === "/task-relation/project/proj-1") {
          return [{ id: "r1", sourceTaskId: "story-1", targetTaskId: "leaf-1", relationType: "subtask" }];
        }
        return [];
      }),
      post: vi.fn(async (path: string, body: unknown) => {
        postCalls.push({ path, body });
        fieldsList = [
          ...fieldsList,
          { id: "cf-actual", projectId: "proj-1", name: "Agile Actual (d)", type: "number", position: 2 },
        ];
        return {};
      }),
      put: vi.fn(async (path: string, body: unknown) => {
        putCalls.push({ path, body });
        return {};
      }),
      patch: vi.fn(),
      delete: vi.fn(),
    } as unknown as ApiClient;

    const pluginApi = {
      get: vi.fn(async () => ({
        truncated: false,
        tasks: {
          "leaf-1": {
            planDays: 2,
            dailyLogs: {
              "2026-12-19": {
                actualDays: 1.5,
                note: "ok",
                isBlocker: false,
                updatedAt: "2026-12-19T00:00:00Z",
                updatedBy: "u1",
              },
            },
            updatedAt: "2026-12-19T00:00:00Z",
            updatedBy: "u1",
          },
        },
      })),
      post: vi.fn(),
      put: vi.fn(),
      patch: vi.fn(),
      delete: vi.fn(),
    } as unknown as ApiClient;

    await mirrorProjectCustomFields({
      kaneoApi,
      pluginApi,
      projectId: "proj-1",
      editedTaskId: "leaf-1",
      allTasks: [makeTask("story-1", 1), makeTask("leaf-1", 2)],
      finalStatusSlugs: new Set(["done"]),
      canUpdateProjects: true,
    });

    expect(postCalls).toHaveLength(1);
    expect(putCalls).toEqual([
      { path: "/custom-field/value", body: { taskId: "leaf-1", fieldId: "cf-plan-lo", value: "2.00" } },
      { path: "/custom-field/value", body: { taskId: "leaf-1", fieldId: "cf-actual", value: "1.50" } },
      { path: "/custom-field/value", body: { taskId: "story-1", fieldId: "cf-plan-lo", value: "2.00" } },
      { path: "/custom-field/value", body: { taskId: "story-1", fieldId: "cf-actual", value: "1.50" } },
    ]);
  });

  it("shows 403 toast at most once per session when updateProjects is false and fields are missing", async () => {
    const kaneoApi = {
      get: vi.fn(async () => []),
      post: vi.fn(),
      put: vi.fn(),
      patch: vi.fn(),
      delete: vi.fn(),
    } as unknown as ApiClient;
    const pluginApi = { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() } as unknown as ApiClient;
    const toast = { success: vi.fn(), error: vi.fn(), info: vi.fn() } as unknown as ToastApi;

    await mirrorProjectCustomFields({
      kaneoApi,
      pluginApi,
      projectId: "proj-1",
      editedTaskId: "leaf-1",
      allTasks: [makeTask("leaf-1", 1)],
      finalStatusSlugs: new Set(),
      canUpdateProjects: false,
      toast,
    });
    await mirrorProjectCustomFields({
      kaneoApi,
      pluginApi,
      projectId: "proj-1",
      editedTaskId: "leaf-1",
      allTasks: [makeTask("leaf-1", 1)],
      finalStatusSlugs: new Set(),
      canUpdateProjects: false,
      toast,
    });

    expect(toast.error).toHaveBeenCalledTimes(1);
  });
});
