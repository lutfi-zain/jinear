import type {
  ApiClient,
  PluginProjectColumn,
  PluginTask,
  ToastApi,
  TranslateFunction,
} from "@kaneo/plugin-sdk/web";
import { useKaneoApi, usePluginApi, useToast, useT } from "@kaneo/plugin-sdk/web";
import {
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { useMemo } from "react";
import {
  addDaysUtc,
  DEFAULT_TIMEOFF_LOOKBACK_DAYS,
  todayLocal,
  todayUtc,
} from "../../shared/dates.js";
import type { WorkspaceLabelDTO } from "../../shared/pivot.js";
import { computeStoryRollups, getAncestorClosure, type TaskRelationDTO } from "../../shared/rollup.js";
import {
  MAX_BATCH_IDS,
  PLUGIN_ID,
  type DashboardLayoutRecord,
  type DashboardRow,
  type HolidayRecord,
  type SavedQueryRecord,
  type SavedViewConfig,
  type SavedViewRecord,
  type ShareVisibility,
  type TaskEffortDocument,
  type TimeoffRecord,
  type VisualizationRecord,
  type VizOptions,
  type VizType,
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

export type WorkspaceProjectDTO = {
  id: string;
  name: string;
  slug: string;
  position?: number;
  archivedAt?: string | null;
};

export type CustomFieldDTO = {
  id: string;
  projectId: string;
  name: string;
  type: string;
  position: number;
};

export type SavedViewsResponse = {
  views: SavedViewRecord[];
  updatedAt: string | null;
};

export type McpStatusResponse = {
  hostSupported: boolean;
  contractVersion: number;
  namespace: string;
  registeredTools: string[];
};

export type ProjectBundleData = {
  project: WorkspaceProjectDTO;
  tasks: PluginTask[];
  columns: PluginProjectColumn[];
  finalStatusSlugs: Set<string>;
  relations: TaskRelationDTO[];
  effortByTaskId: Record<string, TaskEffortDocument>;
  summaryTruncated: boolean;
};

type RawTaskListPayload = {
  data?: {
    columns?: Array<{
      id: string;
      name: string;
      slug?: string;
      isFinal?: boolean;
      tasks?: PluginTask[];
    }>;
    plannedTasks?: PluginTask[];
    archivedTasks?: PluginTask[];
  };
  pagination?: {
    page: number;
    limit?: number;
    totalPages: number;
    relatedPage: number;
    relatedTotalPages: number;
  };
  columns?: Array<{
    id: string;
    name: string;
    slug?: string;
    isFinal?: boolean;
    tasks?: PluginTask[];
  }>;
  plannedTasks?: PluginTask[];
  archivedTasks?: PluginTask[];
};

export const INITIAL_WORKSPACE_PROJECT_BATCH = 10;
const PROJECT_SEMAPHORE_LIMIT = 4;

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
  workspaceLabels: (workspaceId: string) => [PLUGIN_ID, "workspace-labels", workspaceId] as const,
  savedViews: (workspaceId: string) => [PLUGIN_ID, "saved-views", workspaceId] as const,
  savedQueries: (workspaceId: string) => [PLUGIN_ID, "saved-queries", workspaceId] as const,
  visualizations: (workspaceId: string) => [PLUGIN_ID, "visualizations", workspaceId] as const,
  dashboards: (workspaceId: string) => [PLUGIN_ID, "dashboards", workspaceId] as const,
  mcpStatus: (workspaceId: string) => [PLUGIN_ID, "mcp-status", workspaceId] as const,
  projectBundle: (workspaceId: string, projectId: string) =>
    [PLUGIN_ID, "project-bundle", workspaceId, projectId] as const,
};

// Shared 4-slot client concurrency semaphore for atomic per-project hydration
let activeProjectFetches = 0;
const projectFetchQueue: Array<() => void> = [];

async function runWithProjectSemaphore<T>(fn: () => Promise<T>): Promise<T> {
  if (activeProjectFetches >= PROJECT_SEMAPHORE_LIMIT) {
    await new Promise<void>((resolve) => {
      projectFetchQueue.push(resolve);
    });
  }
  activeProjectFetches += 1;
  try {
    return await fn();
  } finally {
    activeProjectFetches -= 1;
    const next = projectFetchQueue.shift();
    if (next) next();
  }
}

function shouldRetryRequest(failureCount: number, error: unknown): boolean {
  const status = (error as { status?: number })?.status;
  if (status === 429 || status === 403 || status === 404 || status === 401) {
    return false;
  }
  return failureCount < 1;
}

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

export async function fetchProjectTasksAndColumns(
  kaneoApi: ApiClient,
  projectId: string,
): Promise<{
  tasks: PluginTask[];
  columns: PluginProjectColumn[];
  finalStatusSlugs: Set<string>;
}> {
  const seenTasks = new Map<string, PluginTask>();
  const columnsById = new Map<string, PluginProjectColumn>();
  const finalStatusSlugs = new Set<string>();

  const collect = (raw: RawTaskListPayload | PluginTask[]) => {
    if (Array.isArray(raw)) {
      for (const t of raw) seenTasks.set(t.id, t);
      return;
    }
    const container = raw.data ?? raw;
    for (const col of container.columns ?? []) {
      const slug = col.slug ?? col.id;
      if (!columnsById.has(col.id)) {
        columnsById.set(col.id, {
          id: col.id,
          slug,
          name: col.name,
          isFinal: Boolean(col.isFinal),
          position: columnsById.size,
        } as PluginProjectColumn);
      }
      if (col.isFinal) finalStatusSlugs.add(slug);
      for (const task of col.tasks ?? []) {
        seenTasks.set(task.id, task);
      }
    }
    for (const task of container.plannedTasks ?? []) {
      seenTasks.set(task.id, task);
    }
  };

  const first = await kaneoApi.get<RawTaskListPayload | PluginTask[]>(
    `/task/tasks/${projectId}?page=1&relatedPage=1&limit=100`,
  );
  collect(first);

  if (!Array.isArray(first) && first.pagination) {
    let page = 1;
    let relatedPage = 1;
    const pageLimit = first.pagination.limit ?? 100;
    const totalPages = first.pagination.totalPages ?? 1;
    const relatedTotalPages = first.pagination.relatedTotalPages ?? 1;
    while (page < totalPages || relatedPage < relatedTotalPages) {
      if (page < totalPages) page += 1;
      if (relatedPage < relatedTotalPages) relatedPage += 1;
      const next = await kaneoApi.get<RawTaskListPayload>(
        `/task/tasks/${projectId}?page=${page}&relatedPage=${relatedPage}&limit=${pageLimit}`,
      );
      collect(next);
    }
  }

  return {
    tasks: [...seenTasks.values()],
    columns: [...columnsById.values()],
    finalStatusSlugs,
  };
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

export function useWorkspaceProjects(workspaceId: string) {
  const kaneoApi = useKaneoApi();
  return useQuery({
    queryKey: agileKeys.projects(workspaceId),
    queryFn: async () => {
      const list = await kaneoApi.get<WorkspaceProjectDTO[]>(
        `/project?workspaceId=${workspaceId}&includeArchived=false`,
      );
      return [...(Array.isArray(list) ? list : [])]
        .filter((p) => !p.archivedAt)
        .sort((a, b) => (a.position ?? 0) - (b.position ?? 0) || a.name.localeCompare(b.name));
    },
    enabled: Boolean(workspaceId),
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    retry: shouldRetryRequest,
  });
}

export function useWorkspaceLabels(workspaceId: string) {
  const kaneoApi = useKaneoApi();
  return useQuery({
    queryKey: agileKeys.workspaceLabels(workspaceId),
    queryFn: async (): Promise<{ labels: WorkspaceLabelDTO[]; unavailable: boolean }> => {
      try {
        const res = await kaneoApi.get<WorkspaceLabelDTO[]>(`/label/workspace/${workspaceId}`);
        return { labels: Array.isArray(res) ? res : [], unavailable: false };
      } catch {
        return { labels: [], unavailable: true };
      }
    },
    enabled: Boolean(workspaceId),
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    retry: false,
  });
}

export function useSavedViews(workspaceId: string) {
  const pluginApi = usePluginApi();
  return useQuery({
    queryKey: agileKeys.savedViews(workspaceId),
    queryFn: async (): Promise<SavedViewsResponse> => {
      const res = await pluginApi.get<Partial<SavedViewsResponse>>(
        `/workspaces/${workspaceId}/views`,
      );
      return {
        views: Array.isArray(res?.views) ? res.views : [],
        updatedAt: res?.updatedAt ?? null,
      };
    },
    enabled: Boolean(workspaceId),
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    retry: shouldRetryRequest,
  });
}

export function useMcpStatus(workspaceId: string) {
  const pluginApi = usePluginApi();
  return useQuery({
    queryKey: agileKeys.mcpStatus(workspaceId),
    queryFn: async (): Promise<McpStatusResponse> => {
      const res = await pluginApi.get<Partial<McpStatusResponse>>(
        `/workspaces/${workspaceId}/mcp-status`,
      );
      return {
        hostSupported: Boolean(res?.hostSupported),
        contractVersion: res?.contractVersion ?? 1,
        namespace: res?.namespace ?? "agile",
        registeredTools: Array.isArray(res?.registeredTools) ? res.registeredTools : [],
      };
    },
    enabled: Boolean(workspaceId),
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    retry: false,
  });
}

export function useWorkspaceMembers(workspaceId: string) {
  const kaneoApi = useKaneoApi();
  return useQuery({
    queryKey: agileKeys.members(workspaceId),
    queryFn: () => kaneoApi.get<WorkspaceMemberDTO[]>(`/workspace/${workspaceId}/members`),
    enabled: Boolean(workspaceId),
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
}

export function useWorkspaceCapabilities(workspaceId: string) {
  const kaneoApi = useKaneoApi();
  return useQuery({
    queryKey: agileKeys.capabilities(workspaceId),
    queryFn: () => kaneoApi.get<WorkspaceCapabilitiesDTO>(`/workspace/${workspaceId}/capabilities`),
    enabled: Boolean(workspaceId),
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
}

/**
 * Atomic per-project workspace hydration using `useQueries` behind a shared
 * 4-slot concurrency semaphore. Delta-only on `Load remaining (+10)` and filter changes.
 */
export function useWorkspaceProjectBundles(
  workspaceId: string,
  projectLimit: number = INITIAL_WORKSPACE_PROJECT_BATCH,
  filterProjectIds?: string[],
) {
  const kaneoApi = useKaneoApi();
  const pluginApi = usePluginApi();
  const projectsQuery = useWorkspaceProjects(workspaceId);
  const allProjects = projectsQuery.data ?? [];

  const targetProjects = useMemo(() => {
    if (filterProjectIds && filterProjectIds.length > 0) {
      const set = new Set(filterProjectIds);
      const filtered = allProjects.filter((p) => set.has(p.id));
      return filtered.slice(0, projectLimit);
    }
    return allProjects.slice(0, projectLimit);
  }, [allProjects, filterProjectIds, projectLimit]);

  const bundleQueries = useQueries({
    queries: targetProjects.map((project) => ({
      queryKey: agileKeys.projectBundle(workspaceId, project.id),
      queryFn: () =>
        runWithProjectSemaphore(async (): Promise<ProjectBundleData> => {
          const { tasks, columns, finalStatusSlugs } = await fetchProjectTasksAndColumns(
            kaneoApi,
            project.id,
          );
          const relations =
            tasks.length > 1
              ? await kaneoApi
                  .get<TaskRelationDTO[]>(`/task-relation/project/${project.id}`)
                  .catch(() => [])
              : [];
          const summary =
            tasks.length > 0
              ? await fetchProjectSummaryWithBatch(
                  pluginApi,
                  project.id,
                  tasks.map((t) => t.id),
                )
              : { tasks: {}, truncated: false };
          return {
            project,
            tasks,
            columns,
            finalStatusSlugs,
            relations,
            effortByTaskId: summary.tasks,
            summaryTruncated: summary.truncated,
          };
        }),
      enabled: Boolean(workspaceId && project.id),
      staleTime: 60_000,
      refetchOnWindowFocus: false,
      retry: shouldRetryRequest,
    })),
  });

  return useMemo(() => {
    const bundles: ProjectBundleData[] = [];
    const failedProjects: WorkspaceProjectDTO[] = [];
    const tasks: PluginTask[] = [];
    const relationsByProjectId: Record<string, TaskRelationDTO[]> = {};
    const effortByTaskId: Record<string, TaskEffortDocument> = {};
    const columnsByProjectId: Record<string, PluginProjectColumn[]> = {};
    let anySummaryTruncated = false;

    for (let i = 0; i < targetProjects.length; i++) {
      const proj = targetProjects[i]!;
      const q = bundleQueries[i];
      if (q?.isError) {
        failedProjects.push(proj);
      } else if (q?.data) {
        const b = q.data;
        bundles.push(b);
        tasks.push(...b.tasks);
        relationsByProjectId[proj.id] = b.relations;
        columnsByProjectId[proj.id] = b.columns;
        Object.assign(effortByTaskId, b.effortByTaskId);
        if (b.summaryTruncated) anySummaryTruncated = true;
      }
    }

    const totalScopeCount =
      filterProjectIds && filterProjectIds.length > 0
        ? allProjects.filter((p) => filterProjectIds.includes(p.id)).length
        : allProjects.length;
    const hasMoreInScope = targetProjects.length < totalScopeCount;
    const hasMoreInWorkspace = targetProjects.length < allProjects.length;
    const isLoading =
      projectsQuery.isLoading || bundleQueries.some((q) => q.isLoading);
    const partialScope = failedProjects.length > 0 || hasMoreInScope || anySummaryTruncated;
    const workspaceComplete =
      !projectsQuery.isLoading &&
      !projectsQuery.isError &&
      !bundleQueries.some((q) => q.isLoading) &&
      failedProjects.length === 0 &&
      !hasMoreInWorkspace &&
      !anySummaryTruncated &&
      !(filterProjectIds && filterProjectIds.length > 0 && filterProjectIds.length < allProjects.length);

    return {
      allProjects,
      loadedProjects: bundles.map((b) => b.project),
      bundles,
      tasks,
      relationsByProjectId,
      effortByTaskId,
      columnsByProjectId,
      failedProjects,
      hasMoreProjects: hasMoreInScope,
      partialScope,
      workspaceComplete,
      anySummaryTruncated,
      isLoading,
      error: projectsQuery.error,
      refetch: async () => {
        await projectsQuery.refetch();
        await Promise.all(bundleQueries.map((q) => q.refetch()));
      },
    };
  }, [allProjects, targetProjects, bundleQueries, filterProjectIds, projectsQuery]);
}

export function clampTimeoffWindow(
  from: string,
  to: string,
  refToday: string = todayUtc(),
): { from: string; to: string; outOfBounds: boolean; clamped: boolean } {
  const minDate = addDaysUtc(refToday, -DEFAULT_TIMEOFF_LOOKBACK_DAYS);
  const maxDate = addDaysUtc(refToday, DEFAULT_TIMEOFF_LOOKBACK_DAYS);
  if (to < minDate || from > maxDate) {
    return { from, to, outOfBounds: true, clamped: true };
  }
  const nextFrom = from < minDate ? minDate : from;
  const nextTo = to > maxDate ? maxDate : to;
  return {
    from: nextFrom,
    to: nextTo,
    outOfBounds: false,
    clamped: nextFrom !== from || nextTo !== to,
  };
}

export function useTimeoffData(workspaceId: string, from: string | null, to: string | null) {
  const pluginApi = usePluginApi();
  const hasRange = Boolean(from && to);
  const clamped = hasRange
    ? clampTimeoffWindow(from!, to!)
    : { from: "", to: "", outOfBounds: false, clamped: false };

  const query = useQuery({
    queryKey: agileKeys.timeoff(workspaceId, clamped.from, clamped.to),
    queryFn: async (): Promise<TimeoffResponse> => {
      if (!hasRange || clamped.outOfBounds) {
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
    enabled: Boolean(workspaceId && hasRange),
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    placeholderData: (prev, prevQuery) =>
      prevQuery?.queryKey[1] === "timeoff" && prevQuery?.queryKey[2] === workspaceId
        ? prev
        : undefined,
  });

  return {
    ...query,
    timeoffOutOfBounds: clamped.outOfBounds,
    timeoffClamped: clamped.clamped,
  };
}

export function useSavedQueries(workspaceId: string) {
  const pluginApi = usePluginApi();
  return useQuery({
    queryKey: agileKeys.savedQueries(workspaceId),
    queryFn: () =>
      pluginApi.get<{ queries: SavedQueryRecord[] }>(`/workspaces/${workspaceId}/queries`),
    enabled: Boolean(workspaceId),
    staleTime: 30_000,
    retry: shouldRetryRequest,
  });
}

export function useVisualizations(workspaceId: string) {
  const pluginApi = usePluginApi();
  return useQuery({
    queryKey: agileKeys.visualizations(workspaceId),
    queryFn: () =>
      pluginApi.get<{ visualizations: VisualizationRecord[] }>(
        `/workspaces/${workspaceId}/visualizations`,
      ),
    enabled: Boolean(workspaceId),
    staleTime: 30_000,
    retry: shouldRetryRequest,
  });
}

export function useDashboardLayouts(workspaceId: string) {
  const pluginApi = usePluginApi();
  return useQuery({
    queryKey: agileKeys.dashboards(workspaceId),
    queryFn: () =>
      pluginApi.get<{ dashboards: DashboardLayoutRecord[] }>(
        `/workspaces/${workspaceId}/dashboards`,
      ),
    enabled: Boolean(workspaceId),
    staleTime: 30_000,
    retry: shouldRetryRequest,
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

// Per-project cache patching helpers
export function patchSummaryInCache(
  queryClient: QueryClient,
  workspaceId: string,
  projectId: string,
  taskId: string,
  record: TaskEffortDocument | null,
): void {
  queryClient.setQueryData<ProjectSummaryResponse>(
    agileKeys.summary(workspaceId, projectId),
    (prev) => {
      if (!prev) return prev;
      const nextTasks = { ...prev.tasks };
      if (record) nextTasks[taskId] = record;
      else delete nextTasks[taskId];
      return { ...prev, tasks: nextTasks };
    },
  );
  queryClient.setQueryData<ProjectBundleData>(
    agileKeys.projectBundle(workspaceId, projectId),
    (prev) => {
      if (!prev) return prev;
      const nextEffort = { ...prev.effortByTaskId };
      if (record) nextEffort[taskId] = record;
      else delete nextEffort[taskId];
      return { ...prev, effortByTaskId: nextEffort };
    },
  );
}

export function patchTaskInBundleCache(
  queryClient: QueryClient,
  workspaceId: string,
  projectId: string,
  taskId: string,
  patch: Partial<PluginTask>,
): void {
  queryClient.setQueryData<ProjectBundleData>(
    agileKeys.projectBundle(workspaceId, projectId),
    (prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        tasks: prev.tasks.map((task) => (task.id === taskId ? { ...task, ...patch } : task)),
      };
    },
  );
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

type MutationTargetOverride = {
  projectId?: string;
  allTasks?: PluginTask[];
  finalStatusSlugs?: Set<string>;
};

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

  const resolveProjectId = (override?: string): string => {
    const pid = override ?? input.projectId;
    if (!pid) throw new Error("projectId required");
    return pid;
  };

  const maybeMirror = async (editedTaskId: string, override?: MutationTargetOverride) => {
    const pid = override?.projectId ?? input.projectId;
    const tasks = override?.allTasks ?? input.allTasks;
    const slugs = override?.finalStatusSlugs ?? input.finalStatusSlugs ?? new Set<string>();
    if (!input.mirrorCustomFields || !pid || !tasks) return;
    try {
      await mirrorProjectCustomFields({
        kaneoApi,
        pluginApi,
        projectId: pid,
        editedTaskId,
        allTasks: tasks,
        finalStatusSlugs: slugs,
        canUpdateProjects: Boolean(input.canUpdateProjects),
        toast,
        t,
      });
    } catch {
      // Do not fail primary Agile storage save on mirror error
    }
  };

  const syncEffortCache = (projectId: string, taskId: string, record: TaskEffortDocument | null) => {
    patchSummaryInCache(queryClient, input.workspaceId, projectId, taskId, record);
    void queryClient.invalidateQueries({
      queryKey: agileKeys.summary(input.workspaceId, projectId),
    });
  };

  const invalidateTimeoff = () => {
    void queryClient.invalidateQueries({
      queryKey: [PLUGIN_ID, "timeoff", input.workspaceId],
    });
    void queryClient.invalidateQueries({
      queryKey: agileKeys.approvers(input.workspaceId),
    });
  };

  const invalidateSavedViews = () => {
    void queryClient.invalidateQueries({
      queryKey: agileKeys.savedViews(input.workspaceId),
    });
  };

  const putEffort = useMutation({
    mutationFn: async (
      vars: { taskId: string; planDays: number; expectedUpdatedAt?: string | null } & MutationTargetOverride,
    ) => {
      const pid = resolveProjectId(vars.projectId);
      return pluginApi.put<{ record: TaskEffortDocument }>(
        `/projects/${pid}/tasks/${vars.taskId}/effort`,
        { planDays: vars.planDays, expectedUpdatedAt: vars.expectedUpdatedAt },
      );
    },
    onSuccess: async (data, vars) => {
      const pid = resolveProjectId(vars.projectId);
      syncEffortCache(pid, vars.taskId, data.record);
      await maybeMirror(vars.taskId, vars);
    },
  });

  const putDaily = useMutation({
    mutationFn: async (
      vars: {
        taskId: string;
        date: string;
        actualDays: number;
        note: string;
        isBlocker: boolean;
        planDays?: number;
        expectedUpdatedAt?: string | null;
        expectedPlanUpdatedAt?: string | null;
        expectedEntryUpdatedAt?: string | null;
      } & MutationTargetOverride,
    ) => {
      const pid = resolveProjectId(vars.projectId);
      return pluginApi.put<{ record: TaskEffortDocument }>(
        `/projects/${pid}/tasks/${vars.taskId}/daily/${vars.date}`,
        {
          actualDays: vars.actualDays,
          note: vars.note,
          isBlocker: vars.isBlocker,
          planDays: vars.planDays,
          expectedUpdatedAt: vars.expectedUpdatedAt,
          expectedPlanUpdatedAt: vars.expectedPlanUpdatedAt,
          expectedEntryUpdatedAt: vars.expectedEntryUpdatedAt,
        },
      );
    },
    onSuccess: async (data, vars) => {
      const pid = resolveProjectId(vars.projectId);
      syncEffortCache(pid, vars.taskId, data.record);
      await maybeMirror(vars.taskId, vars);
    },
  });

  const patchDaily = useMutation({
    mutationFn: async (
      vars: { taskId: string; date: string; deltaActualDays: number } & MutationTargetOverride,
    ) => {
      const pid = resolveProjectId(vars.projectId);
      return pluginApi.patch<{ record: TaskEffortDocument }>(
        `/projects/${pid}/tasks/${vars.taskId}/daily/${vars.date}`,
        { deltaActualDays: vars.deltaActualDays },
      );
    },
    onSuccess: async (data, vars) => {
      const pid = resolveProjectId(vars.projectId);
      syncEffortCache(pid, vars.taskId, data.record);
      await maybeMirror(vars.taskId, vars);
    },
  });

  const upsertWorklog = useMutation({
    mutationFn: async (
      vars: {
        taskId: string;
        date: string;
        userId: string;
        actualDays: number;
        note: string;
        isBlocker: boolean;
        expectedEntryUpdatedAt?: string | null;
      } & MutationTargetOverride,
    ) => {
      const pid = resolveProjectId(vars.projectId);
      return pluginApi.put<{ record: TaskEffortDocument }>(
        `/projects/${pid}/tasks/${vars.taskId}/worklogs/${vars.date}/${encodeURIComponent(vars.userId)}`,
        {
          actualDays: vars.actualDays,
          note: vars.note,
          isBlocker: vars.isBlocker,
          expectedEntryUpdatedAt: vars.expectedEntryUpdatedAt,
        },
      );
    },
    onSuccess: async (data, vars) => {
      const pid = resolveProjectId(vars.projectId);
      syncEffortCache(pid, vars.taskId, data.record);
      await maybeMirror(vars.taskId, vars);
    },
  });

  const deleteWorklog = useMutation({
    mutationFn: async (
      vars: {
        taskId: string;
        date: string;
        userId: string;
        expectedEntryUpdatedAt?: string | null;
      } & MutationTargetOverride,
    ) => {
      const pid = resolveProjectId(vars.projectId);
      const q =
        vars.expectedEntryUpdatedAt !== undefined
          ? `?expectedEntryUpdatedAt=${encodeURIComponent(String(vars.expectedEntryUpdatedAt))}`
          : "";
      return pluginApi.delete<{ record: TaskEffortDocument | null }>(
        `/projects/${pid}/tasks/${vars.taskId}/worklogs/${vars.date}/${encodeURIComponent(vars.userId)}${q}`,
      );
    },
    onSuccess: async (data, vars) => {
      const pid = resolveProjectId(vars.projectId);
      syncEffortCache(pid, vars.taskId, data.record);
      await maybeMirror(vars.taskId, vars);
    },
  });

  const createSavedView = useMutation({
    mutationFn: (body: { name: string; config: SavedViewConfig }) =>
      pluginApi.post<{ view: SavedViewRecord }>(`/workspaces/${input.workspaceId}/views`, body),
    onSuccess: invalidateSavedViews,
  });

  const updateSavedView = useMutation({
    mutationFn: (vars: {
      viewId: string;
      name: string;
      config: SavedViewConfig;
      expectedUpdatedAt?: string | null;
    }) =>
      pluginApi.put<{ view: SavedViewRecord }>(
        `/workspaces/${input.workspaceId}/views/${vars.viewId}`,
        {
          name: vars.name,
          config: vars.config,
          expectedUpdatedAt: vars.expectedUpdatedAt,
        },
      ),
    onSuccess: invalidateSavedViews,
  });

  const deleteSavedView = useMutation({
    mutationFn: (viewId: string) =>
      pluginApi.delete<{ deleted: true }>(`/workspaces/${input.workspaceId}/views/${viewId}`),
    onSuccess: invalidateSavedViews,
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

  const invalidateQueries = () =>
    queryClient.invalidateQueries({ queryKey: agileKeys.savedQueries(input.workspaceId) });
  const invalidateVisualizations = () =>
    queryClient.invalidateQueries({ queryKey: agileKeys.visualizations(input.workspaceId) });
  const invalidateDashboards = () =>
    queryClient.invalidateQueries({ queryKey: agileKeys.dashboards(input.workspaceId) });

  const createQuery = useMutation({
    mutationFn: (body: {
      name: string;
      description?: string;
      visibility: ShareVisibility;
      sharedUserIds?: string[];
      config: SavedViewConfig;
      aql?: string;
    }) => pluginApi.post<{ query: SavedQueryRecord }>(`/workspaces/${input.workspaceId}/queries`, body),
    onSuccess: invalidateQueries,
  });

  const updateQuery = useMutation({
    mutationFn: (vars: {
      queryId: string;
      name: string;
      description?: string;
      visibility: ShareVisibility;
      sharedUserIds?: string[];
      config: SavedViewConfig;
      aql?: string;
    }) =>
      pluginApi.put<{ query: SavedQueryRecord }>(
        `/workspaces/${input.workspaceId}/queries/${vars.queryId}`,
        {
          name: vars.name,
          description: vars.description ?? "",
          visibility: vars.visibility,
          sharedUserIds: vars.sharedUserIds ?? [],
          config: vars.config,
          aql: vars.aql,
        },
      ),
    onSuccess: invalidateQueries,
  });

  const deleteQuery = useMutation({
    mutationFn: (queryId: string) =>
      pluginApi.delete<{ deleted: true; id: string }>(
        `/workspaces/${input.workspaceId}/queries/${queryId}`,
      ),
    onSuccess: invalidateQueries,
  });

  const createViz = useMutation({
    mutationFn: (body: {
      name: string;
      description?: string;
      queryId: string;
      vizType: VizType;
      options?: Partial<VizOptions>;
      visibility: ShareVisibility;
      sharedUserIds?: string[];
    }) =>
      pluginApi.post<{ visualization: VisualizationRecord }>(
        `/workspaces/${input.workspaceId}/visualizations`,
        body,
      ),
    onSuccess: invalidateVisualizations,
  });

  const updateViz = useMutation({
    mutationFn: (vars: {
      vizId: string;
      name: string;
      description?: string;
      queryId: string;
      vizType: VizType;
      options?: Partial<VizOptions>;
      visibility: ShareVisibility;
      sharedUserIds?: string[];
    }) =>
      pluginApi.put<{ visualization: VisualizationRecord }>(
        `/workspaces/${input.workspaceId}/visualizations/${vars.vizId}`,
        {
          name: vars.name,
          description: vars.description ?? "",
          queryId: vars.queryId,
          vizType: vars.vizType,
          options: vars.options ?? { showLegend: true, showValues: true, limit: 20 },
          visibility: vars.visibility,
          sharedUserIds: vars.sharedUserIds ?? [],
        },
      ),
    onSuccess: invalidateVisualizations,
  });

  const deleteViz = useMutation({
    mutationFn: (vizId: string) =>
      pluginApi.delete<{ deleted: true; id: string }>(
        `/workspaces/${input.workspaceId}/visualizations/${vizId}`,
      ),
    onSuccess: invalidateVisualizations,
  });

  const createDashboard = useMutation({
    mutationFn: (body: {
      name: string;
      description?: string;
      visibility: ShareVisibility;
      sharedUserIds?: string[];
      rows: DashboardRow[];
    }) =>
      pluginApi.post<{ dashboard: DashboardLayoutRecord }>(
        `/workspaces/${input.workspaceId}/dashboards`,
        body,
      ),
    onSuccess: invalidateDashboards,
  });

  const updateDashboard = useMutation({
    mutationFn: (vars: {
      dashId: string;
      name: string;
      description?: string;
      visibility: ShareVisibility;
      sharedUserIds?: string[];
      rows: DashboardRow[];
    }) =>
      pluginApi.put<{ dashboard: DashboardLayoutRecord }>(
        `/workspaces/${input.workspaceId}/dashboards/${vars.dashId}`,
        {
          name: vars.name,
          description: vars.description ?? "",
          visibility: vars.visibility,
          sharedUserIds: vars.sharedUserIds ?? [],
          rows: vars.rows,
        },
      ),
    onSuccess: invalidateDashboards,
  });

  const deleteDashboard = useMutation({
    mutationFn: (dashId: string) =>
      pluginApi.delete<{ deleted: true; id: string }>(
        `/workspaces/${input.workspaceId}/dashboards/${dashId}`,
      ),
    onSuccess: invalidateDashboards,
  });

  return {
    putEffort,
    putDaily,
    patchDaily,
    upsertWorklog,
    deleteWorklog,
    createSavedView,
    updateSavedView,
    deleteSavedView,
    createTimeoff,
    decideTimeoff,
    deleteTimeoff,
    createHoliday,
    deleteHoliday,
    updateApprovers,
    createQuery,
    updateQuery,
    deleteQuery,
    createViz,
    updateViz,
    deleteViz,
    createDashboard,
    updateDashboard,
    deleteDashboard,
  };
}
