import type { ApiClient, PluginTask, ToastApi, TranslateFunction } from "@kaneo/plugin-sdk/web";
import { useKaneoApi, usePluginApi, useToast, useT } from "@kaneo/plugin-sdk/web";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { addDaysUtc, DEFAULT_TIMEOFF_LOOKBACK_DAYS, todayLocal, todayUtc } from "../../shared/dates.js";
import { computeStoryRollups, getAncestorClosure, type TaskRelationDTO } from "../../shared/rollup.js";
import {
  MAX_BATCH_IDS,
  PLUGIN_ID,
  type HolidayRecord,
  type TaskEffortDocument,
  type TimeoffRecord,
  type WorkspaceApproversConfig,
} from "../../shared/schemas.js";

export type ProjectSummaryResponse = {
  tasks: Record<string, TaskEffortDocument>;
  truncated: boolean;
};

export type TimeoffResponse = {
  entries: TimeoffRecord[];
  holidays: HolidayRecord[];
  timeoffTruncated: boolean;
  holidayTruncated: boolean;
  restrictLeaveApprovers: boolean;
  approverUserIds: string[];
};

export type WorkspaceMemberDTO = {
  id: string;
  name: string;
  email: string;
  image: string | null;
  role: "owner" | "admin" | "member" | "viewer" | string;
};

export type WorkspaceCapabilitiesDTO = {
  manageSettings?: boolean;
  updateProjects?: boolean;
  updateTasks?: boolean;
  [key: string]: boolean | undefined;
};

export type CustomFieldDTO = {
  id: string;
  projectId: string;
  name: string;
  type: string;
  position: number;
};

export const agileKeys = {
  summary: (workspaceId: string, projectId: string) =>
    [PLUGIN_ID, "summary", workspaceId, projectId] as const,
  relations: (projectId: string) => [PLUGIN_ID, "relations", projectId] as const,
  members: (workspaceId: string) => [PLUGIN_ID, "members", workspaceId] as const,
  capabilities: (workspaceId: string) => [PLUGIN_ID, "capabilities", workspaceId] as const,
  timeoff: (workspaceId: string, from: string, to: string) =>
    [PLUGIN_ID, "timeoff", workspaceId, from, to] as const,
  approvers: (workspaceId: string) => [PLUGIN_ID, "approvers", workspaceId] as const,
  projects: (workspaceId: string) => [PLUGIN_ID, "projects", workspaceId] as const,
};

export async function fetchProjectSummaryWithBatch(
  pluginApi: ApiClient,
  projectId: string,
  activeTaskIds?: string[],
): Promise<ProjectSummaryResponse> {
  const summary = await pluginApi.get<ProjectSummaryResponse>(`/projects/${projectId}/summary`);
  if (!summary.truncated || !activeTaskIds || activeTaskIds.length === 0) {
    return summary;
  }
  const missingIds = activeTaskIds.filter((id) => !(id in summary.tasks));
  if (missingIds.length === 0) return summary;

  const merged: Record<string, TaskEffortDocument> = { ...summary.tasks };
  for (let i = 0; i < missingIds.length; i += MAX_BATCH_IDS) {
    const chunk = missingIds.slice(i, i + MAX_BATCH_IDS);
    const batch = await pluginApi.post<{ tasks: Record<string, TaskEffortDocument> }>(
      `/projects/${projectId}/summary/batch`,
      { taskIds: chunk },
    );
    Object.assign(merged, batch.tasks);
  }
  return { tasks: merged, truncated: true };
}

export function useProjectSummary(workspaceId: string, projectId: string, activeTaskIds?: string[]) {
  const pluginApi = usePluginApi();
  return useQuery({
    queryKey: agileKeys.summary(workspaceId, projectId),
    queryFn: () => fetchProjectSummaryWithBatch(pluginApi, projectId, activeTaskIds),
    enabled: Boolean(workspaceId && projectId),
  });
}

export function useProjectRelations(projectId: string) {
  const kaneoApi = useKaneoApi();
  return useQuery({
    queryKey: agileKeys.relations(projectId),
    queryFn: () => kaneoApi.get<TaskRelationDTO[]>(`/task-relation/project/${projectId}`),
    enabled: Boolean(projectId),
  });
}

export function useWorkspaceMembers(workspaceId: string) {
  const kaneoApi = useKaneoApi();
  return useQuery({
    queryKey: agileKeys.members(workspaceId),
    queryFn: () => kaneoApi.get<WorkspaceMemberDTO[]>(`/workspace/${workspaceId}/members`),
    enabled: Boolean(workspaceId),
  });
}

export function useWorkspaceCapabilities(workspaceId: string) {
  const kaneoApi = useKaneoApi();
  return useQuery({
    queryKey: agileKeys.capabilities(workspaceId),
    queryFn: () => kaneoApi.get<WorkspaceCapabilitiesDTO>(`/workspace/${workspaceId}/capabilities`),
    enabled: Boolean(workspaceId),
  });
}

export function clampTimeoffWindow(
  from: string,
  to: string,
  refToday: string = todayUtc(),
): { from: string; to: string; outOfBounds: boolean } {
  const minDate = addDaysUtc(refToday, -DEFAULT_TIMEOFF_LOOKBACK_DAYS);
  const maxDate = addDaysUtc(refToday, DEFAULT_TIMEOFF_LOOKBACK_DAYS);
  if (to < minDate || from > maxDate) {
    return { from, to, outOfBounds: true };
  }
  return {
    from: from < minDate ? minDate : from,
    to: to > maxDate ? maxDate : to,
    outOfBounds: false,
  };
}

export function useTimeoffData(workspaceId: string, from: string, to: string) {
  const pluginApi = usePluginApi();
  const clamped = clampTimeoffWindow(from, to);
  return useQuery({
    queryKey: agileKeys.timeoff(workspaceId, clamped.from, clamped.to),
    queryFn: async (): Promise<TimeoffResponse> => {
      if (clamped.outOfBounds) {
        return {
          entries: [],
          holidays: [],
          timeoffTruncated: false,
          holidayTruncated: false,
          restrictLeaveApprovers: false,
          approverUserIds: [],
        };
      }
      const params = new URLSearchParams({ from: clamped.from, to: clamped.to });
      return pluginApi.get<TimeoffResponse>(`/workspaces/${workspaceId}/timeoff?${params.toString()}`);
    },
    enabled: Boolean(workspaceId),
  });
}

export function useWorkspaceApprovers(workspaceId: string) {
  const pluginApi = usePluginApi();
  return useQuery({
    queryKey: agileKeys.approvers(workspaceId),
    queryFn: () => pluginApi.get<WorkspaceApproversConfig>(`/workspaces/${workspaceId}/approvers`),
    enabled: Boolean(workspaceId),
  });
}

// Per-project in-tab serialization queue and session-scoped 403 toast dedup
const mirrorQueues = new Map<string, Promise<void>>();
const mirror403ToastShown = new Set<string>();

export function resetMirrorSessionStateForTests(): void {
  mirrorQueues.clear();
  mirror403ToastShown.clear();
}

function enqueueProjectMirror(projectId: string, fn: () => Promise<void>): Promise<void> {
  const prev = mirrorQueues.get(projectId) ?? Promise.resolve();
  const next = prev.then(fn, fn);
  mirrorQueues.set(projectId, next);
  return next.finally(() => {
    if (mirrorQueues.get(projectId) === next) {
      mirrorQueues.delete(projectId);
    }
  });
}

function pickLowestPositionField(fields: CustomFieldDTO[], name: string): CustomFieldDTO | undefined {
  return fields
    .filter((f) => f.name === name && f.type === "number")
    .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id))[0];
}

export async function mirrorProjectCustomFields(input: {
  kaneoApi: ApiClient;
  pluginApi: ApiClient;
  projectId: string;
  editedTaskId: string;
  allTasks: PluginTask[];
  finalStatusSlugs: Set<string>;
  canUpdateProjects: boolean;
  toast?: ToastApi;
  t?: TranslateFunction;
}): Promise<void> {
  const {
    kaneoApi,
    pluginApi,
    projectId,
    editedTaskId,
    allTasks,
    finalStatusSlugs,
    canUpdateProjects,
    toast,
    t,
  } = input;

  return enqueueProjectMirror(projectId, async () => {
    const notifyForbiddenOnce = () => {
      if (!mirror403ToastShown.has("session")) {
        mirror403ToastShown.add("session");
        toast?.error(
          t?.("mirror.forbiddenOnce") ??
            "Cannot auto-create Custom Fields (requires project:update permission).",
        );
      }
    };

    let fields = await kaneoApi.get<CustomFieldDTO[]>(`/custom-field/project/${projectId}`);
    let planField = pickLowestPositionField(fields, "Agile Plan (d)");
    let actualField = pickLowestPositionField(fields, "Agile Actual (d)");

    if (!planField || !actualField) {
      if (!canUpdateProjects) {
        notifyForbiddenOnce();
        return;
      }
      try {
        if (!planField) {
          await kaneoApi.post("/custom-field", {
            projectId,
            name: "Agile Plan (d)",
            type: "number",
          });
        }
        if (!actualField) {
          await kaneoApi.post("/custom-field", {
            projectId,
            name: "Agile Actual (d)",
            type: "number",
          });
        }
        fields = await kaneoApi.get<CustomFieldDTO[]>(`/custom-field/project/${projectId}`);
        planField = pickLowestPositionField(fields, "Agile Plan (d)");
        actualField = pickLowestPositionField(fields, "Agile Actual (d)");
      } catch (err) {
        const status = (err as { status?: number })?.status;
        if (status === 403) {
          notifyForbiddenOnce();
          return;
        }
        throw err;
      }
    }

    if (!planField || !actualField) return;

    const activeTaskIds = allTasks.map((task) => task.id);
    const [summary, relations] = await Promise.all([
      fetchProjectSummaryWithBatch(pluginApi, projectId, activeTaskIds),
      kaneoApi.get<TaskRelationDTO[]>(`/task-relation/project/${projectId}`),
    ]);

    const rollups = computeStoryRollups({
      allTasks,
      relations,
      effortByTaskId: summary.tasks,
      finalStatusSlugs,
      todayDate: todayLocal(),
    });

    const validIds = new Set(activeTaskIds);
    const targetIds = [editedTaskId, ...getAncestorClosure(editedTaskId, relations, validIds)];

    for (const targetId of targetIds) {
      const node = rollups.nodeByTaskId.get(targetId);
      if (!node) continue;
      await kaneoApi.put("/custom-field/value", {
        taskId: targetId,
        fieldId: planField.id,
        value: node.rollup.planDays.toFixed(2),
      });
      await kaneoApi.put("/custom-field/value", {
        taskId: targetId,
        fieldId: actualField.id,
        value: node.rollup.actualDays.toFixed(2),
      });
    }
  });
}

export function useAgileMutations(input: {
  workspaceId: string;
  projectId?: string;
  allTasks?: PluginTask[];
  finalStatusSlugs?: Set<string>;
  mirrorCustomFields?: boolean;
  canUpdateProjects?: boolean;
}) {
  const pluginApi = usePluginApi();
  const kaneoApi = useKaneoApi();
  const queryClient = useQueryClient();
  const toast = useToast();
  const t = useT();

  const maybeMirror = async (editedTaskId: string) => {
    if (!input.mirrorCustomFields || !input.projectId || !input.allTasks) return;
    try {
      await mirrorProjectCustomFields({
        kaneoApi,
        pluginApi,
        projectId: input.projectId,
        editedTaskId,
        allTasks: input.allTasks,
        finalStatusSlugs: input.finalStatusSlugs ?? new Set(),
        canUpdateProjects: Boolean(input.canUpdateProjects),
        toast,
        t,
      });
    } catch {
      // Do not fail primary Agile storage save on mirror error
    }
  };

  const invalidateSummary = () => {
    if (input.projectId) {
      void queryClient.invalidateQueries({
        queryKey: agileKeys.summary(input.workspaceId, input.projectId),
      });
    }
  };

  const invalidateTimeoff = () => {
    void queryClient.invalidateQueries({
      queryKey: [PLUGIN_ID, "timeoff", input.workspaceId],
    });
    void queryClient.invalidateQueries({
      queryKey: agileKeys.approvers(input.workspaceId),
    });
  };

  const putEffort = useMutation({
    mutationFn: async (vars: { taskId: string; planDays: number; expectedUpdatedAt?: string | null }) => {
      if (!input.projectId) throw new Error("projectId required");
      return pluginApi.put<{ record: TaskEffortDocument }>(
        `/projects/${input.projectId}/tasks/${vars.taskId}/effort`,
        { planDays: vars.planDays, expectedUpdatedAt: vars.expectedUpdatedAt },
      );
    },
    onSuccess: async (_data, vars) => {
      invalidateSummary();
      await maybeMirror(vars.taskId);
    },
  });

  const putDaily = useMutation({
    mutationFn: async (vars: {
      taskId: string;
      date: string;
      actualDays: number;
      note: string;
      isBlocker: boolean;
      planDays?: number;
      expectedUpdatedAt?: string | null;
    }) => {
      if (!input.projectId) throw new Error("projectId required");
      return pluginApi.put<{ record: TaskEffortDocument }>(
        `/projects/${input.projectId}/tasks/${vars.taskId}/daily/${vars.date}`,
        {
          actualDays: vars.actualDays,
          note: vars.note,
          isBlocker: vars.isBlocker,
          planDays: vars.planDays,
          expectedUpdatedAt: vars.expectedUpdatedAt,
        },
      );
    },
    onSuccess: async (_data, vars) => {
      invalidateSummary();
      await maybeMirror(vars.taskId);
    },
  });

  const patchDaily = useMutation({
    mutationFn: async (vars: { taskId: string; date: string; deltaActualDays: number }) => {
      if (!input.projectId) throw new Error("projectId required");
      return pluginApi.patch<{ record: TaskEffortDocument }>(
        `/projects/${input.projectId}/tasks/${vars.taskId}/daily/${vars.date}`,
        { deltaActualDays: vars.deltaActualDays },
      );
    },
    onSuccess: async (_data, vars) => {
      invalidateSummary();
      await maybeMirror(vars.taskId);
    },
  });

  const createTimeoff = useMutation({
    mutationFn: (body: {
      kind: "full_day" | "half_day";
      userId: string;
      memberName: string;
      startDate: string;
      endDate: string;
      note: string;
      initialStatus?: "waiting_approval" | "approved";
    }) => pluginApi.post<{ record: TimeoffRecord }>(`/workspaces/${input.workspaceId}/timeoff`, body),
    onSuccess: invalidateTimeoff,
  });

  const decideTimeoff = useMutation({
    mutationFn: (vars: { leaveId: string; decision: "approved" | "rejected" }) =>
      pluginApi.post<{ record: TimeoffRecord }>(
        `/workspaces/${input.workspaceId}/timeoff/${vars.leaveId}/decision`,
        { decision: vars.decision },
      ),
    onSuccess: invalidateTimeoff,
  });

  const deleteTimeoff = useMutation({
    mutationFn: (leaveId: string) =>
      pluginApi.delete<{ deleted: true; id: string }>(
        `/workspaces/${input.workspaceId}/timeoff/${leaveId}`,
      ),
    onSuccess: invalidateTimeoff,
  });

  const createHoliday = useMutation({
    mutationFn: (body: { startDate: string; endDate?: string; note: string }) =>
      pluginApi.post<{ record: HolidayRecord }>(`/workspaces/${input.workspaceId}/holidays`, body),
    onSuccess: invalidateTimeoff,
  });

  const deleteHoliday = useMutation({
    mutationFn: (holidayId: string) =>
      pluginApi.delete<{ deleted: true; id: string }>(
        `/workspaces/${input.workspaceId}/holidays/${holidayId}`,
      ),
    onSuccess: invalidateTimeoff,
  });

  const updateApprovers = useMutation({
    mutationFn: (body: { restrictLeaveApprovers: boolean; approverUserIds: string[] }) =>
      pluginApi.put<{ config: WorkspaceApproversConfig }>(
        `/workspaces/${input.workspaceId}/approvers`,
        body,
      ),
    onSuccess: invalidateTimeoff,
  });

  return {
    putEffort,
    putDaily,
    patchDaily,
    createTimeoff,
    decideTimeoff,
    deleteTimeoff,
    createHoliday,
    deleteHoliday,
    updateApprovers,
  };
}
