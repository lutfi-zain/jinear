import { Badge, Button, Skeleton } from "@kaneo/plugin-sdk/ui";
import {
  useCurrentUser,
  useKaneoApi,
  useNavigate,
  usePlugin,
  usePluginApi,
  usePreferences,
  useT,
  useToast,
  type PluginProjectColumn,
  type PluginTask,
  type WorkspacePageProps,
} from "@kaneo/plugin-sdk/web";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { computeDayEffectiveCapacity, distributePlanDaysOverSpan } from "../../shared/capacity.js";
import {
  addDaysUtc,
  eachDayUtc,
  normalizeTaskDates,
  startOfWeekUtc,
  todayLocal,
} from "../../shared/dates.js";
import {
  computeStoryRollups,
  computeTaskActualDays,
  isTaskLatestBlockerActive,
  roundCentiDays,
  type TaskRelationDTO,
} from "../../shared/rollup.js";
import { PLUGIN_ID, sanitizeAgileSettings, type TaskEffortDocument } from "../../shared/schemas.js";
import {
  fetchProjectSummaryWithBatch,
  useAgileMutations,
  useTimeoffData,
  useWorkspaceCapabilities,
  useWorkspaceMembers,
} from "../hooks/use-agile-queries.js";
import { TimeoffModal } from "./timeoff-modal.js";

const INITIAL_PROJECT_CAP = 25;
const PROJECT_BUNDLE_CONCURRENCY = 4;

type WorkspaceProjectListDTO = {
  id: string;
  workspaceId: string;
  slug: string;
  name: string;
  archivedAt: string | null;
  position: number;
};

type ProjectTasksPageDTO = {
  data: {
    id: string;
    workspaceId: string;
    columns?: Array<PluginProjectColumn & { tasks?: PluginTask[] }>;
    plannedTasks?: PluginTask[];
  };
  pagination?: {
    page: number;
    totalPages: number;
    relatedPage: number;
    relatedTotalPages: number;
  };
};

type HydratedProjectBundle = {
  project: WorkspaceProjectListDTO;
  tasks: PluginTask[];
  relations: TaskRelationDTO[];
  effortByTaskId: Record<string, TaskEffortDocument>;
  finalStatusSlugs: Set<string>;
};

async function fetchAllProjectTasks(
  kaneoApi: ReturnType<typeof useKaneoApi>,
  projectId: string,
): Promise<{ tasks: PluginTask[]; finalStatusSlugs: Set<string> }> {
  const seen = new Map<string, PluginTask>();
  const finalStatusSlugs = new Set<string>();
  let page = 1;
  let totalPages = 1;
  let relatedPage = 1;
  let relatedTotalPages = 1;

  while (page <= totalPages || relatedPage <= relatedTotalPages) {
    const res = await kaneoApi.get<ProjectTasksPageDTO>(
      `/task/tasks/${projectId}?page=${Math.min(page, totalPages)}&relatedPage=${Math.min(
        relatedPage,
        relatedTotalPages,
      )}&limit=100`,
    );
    for (const col of res.data?.columns ?? []) {
      if (col.isFinal) finalStatusSlugs.add(col.slug);
      for (const task of col.tasks ?? []) {
        seen.set(task.id, task);
      }
    }
    for (const task of res.data?.plannedTasks ?? []) {
      seen.set(task.id, task);
    }
    totalPages = res.pagination?.totalPages ?? 1;
    relatedTotalPages = res.pagination?.relatedTotalPages ?? 1;
    if (page >= totalPages && relatedPage >= relatedTotalPages) break;
    if (page < totalPages) page += 1;
    if (relatedPage < relatedTotalPages) relatedPage += 1;
  }

  return { tasks: [...seen.values()], finalStatusSlugs };
}

export function ScrumDashboardPage({ workspaceId }: WorkspacePageProps) {
  const t = useT();
  const toast = useToast();
  const navigate = useNavigate();
  const kaneoApi = useKaneoApi();
  const pluginApi = usePluginApi();
  const plugin = usePlugin();
  const prefs = usePreferences();
  const currentUser = useCurrentUser();
  const settings = sanitizeAgileSettings(plugin.settings);

  const localToday = todayLocal();
  const weekStart = startOfWeekUtc(localToday, prefs.weekStartsOn);
  const weekEnd = addDaysUtc(weekStart, 6);
  const weekDays = useMemo(() => eachDayUtc(weekStart, weekEnd), [weekStart, weekEnd]);

  const [projectLimit, setProjectLimit] = useState(INITIAL_PROJECT_CAP);
  const [timeoffOpen, setTimeoffOpen] = useState(false);

  // Strip ?notice=select-project once on mount
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("notice") === "select-project") {
      toast.info(t("commands.selectProjectFirst"));
      window.history.replaceState(null, "", window.location.pathname);
    }
  }, [toast, t]);

  const membersQuery = useWorkspaceMembers(workspaceId);
  const capsQuery = useWorkspaceCapabilities(workspaceId);
  const timeoffQuery = useTimeoffData(workspaceId, weekStart, weekEnd);

  const dashboardQuery = useQuery({
    queryKey: [PLUGIN_ID, "dashboard", workspaceId, projectLimit],
    queryFn: async () => {
      const projects = await kaneoApi.get<WorkspaceProjectListDTO[]>(
        `/project?workspaceId=${workspaceId}&includeArchived=false`,
      );
      const activeProjects = projects.filter((p) => !p.archivedAt);
      const targetProjects = activeProjects.slice(0, projectLimit);
      const bundles: HydratedProjectBundle[] = [];
      let failedCount = 0;

      for (let i = 0; i < targetProjects.length; i += PROJECT_BUNDLE_CONCURRENCY) {
        const chunk = targetProjects.slice(i, i + PROJECT_BUNDLE_CONCURRENCY);
        const settled = await Promise.allSettled(
          chunk.map(async (project): Promise<HydratedProjectBundle> => {
            const [{ tasks, finalStatusSlugs }, relations] = await Promise.all([
              fetchAllProjectTasks(kaneoApi, project.id),
              kaneoApi.get<TaskRelationDTO[]>(`/task-relation/project/${project.id}`),
            ]);
            const summary = await fetchProjectSummaryWithBatch(
              pluginApi,
              project.id,
              tasks.map((item) => item.id),
            );
            return {
              project,
              tasks,
              relations,
              effortByTaskId: summary.tasks,
              finalStatusSlugs,
            };
          }),
        );
        for (const item of settled) {
          if (item.status === "fulfilled") bundles.push(item.value);
          else failedCount += 1;
        }
      }

      return {
        totalActiveProjects: activeProjects.length,
        bundles,
        failedProjectCount: failedCount,
      };
    },
    enabled: Boolean(workspaceId),
  });

  const mutations = useAgileMutations({ workspaceId });
  const canUpdateTasks = Boolean(capsQuery.data?.updateTasks);
  const canManageSettings = Boolean(capsQuery.data?.manageSettings);

  const members = membersQuery.data ?? [];
  const nonViewerMembers = members.filter((m) => m.role !== "viewer");
  const leaves = timeoffQuery.data?.entries ?? [];
  const holidays = timeoffQuery.data?.holidays ?? [];
  const restrictLeaveApprovers = Boolean(timeoffQuery.data?.restrictLeaveApprovers);
  const approverUserIds = timeoffQuery.data?.approverUserIds ?? [];
  const isAuthorizedApprover =
    !restrictLeaveApprovers ||
    canManageSettings ||
    (currentUser !== null && approverUserIds.includes(currentUser.id));

  const metrics = useMemo(() => {
    const bundles = dashboardQuery.data?.bundles ?? [];
    const seenStoryLeaves = new Set<string>();
    const seenAllLeaves = new Set<string>();

    let storyCompleted = 0;
    let storyTotal = 0;
    let totalPlanDays = 0;
    let totalActualDays = 0;
    let unassignedLoad = 0;

    const memberWeeklyLoad = new Map<string, number>();
    const memberDailyLoad = new Map<string, Map<string, number>>();
    const activeBlockers: Array<{
      projectId: string;
      projectName: string;
      task: PluginTask;
      note: string;
      actualDays: number;
      planDays: number;
    }> = [];
    const storyHealth: Array<{
      projectId: string;
      story: PluginTask;
      completedCount: number;
      totalCount: number;
      planDays: number;
      actualDays: number;
    }> = [];
    const rebalanceLinks = new Map<string, string>();

    for (const bundle of bundles) {
      const rollups = computeStoryRollups({
        allTasks: bundle.tasks,
        relations: bundle.relations,
        effortByTaskId: bundle.effortByTaskId,
        finalStatusSlugs: bundle.finalStatusSlugs,
        todayDate: localToday,
      });

      for (const ps of rollups.parentStories) {
        storyHealth.push({
          projectId: bundle.project.id,
          story: ps.story,
          completedCount: ps.rollup.completedCount,
          totalCount: ps.rollup.totalCount,
          planDays: ps.rollup.planDays,
          actualDays: ps.rollup.actualDays,
        });
      }

      const taskMap = new Map(bundle.tasks.map((item) => [item.id, item]));

      for (const leafId of rollups.storyLeafTaskIds) {
        if (seenStoryLeaves.has(leafId)) continue;
        seenStoryLeaves.add(leafId);
        const task = taskMap.get(leafId);
        if (!task) continue;
        storyTotal += 1;
        if (bundle.finalStatusSlugs.has(task.status)) storyCompleted += 1;
      }

      for (const leafId of rollups.allLeafTaskIds) {
        if (seenAllLeaves.has(leafId)) continue;
        seenAllLeaves.add(leafId);
        const task = taskMap.get(leafId);
        if (!task) continue;
        const doc = bundle.effortByTaskId[leafId];
        const isFinal = bundle.finalStatusSlugs.has(task.status);
        totalPlanDays += doc?.planDays ?? 0;
        totalActualDays += computeTaskActualDays(doc);

        if (isTaskLatestBlockerActive(doc, isFinal, localToday)) {
          const latestEntry = Object.entries(doc?.dailyLogs ?? {})
            .filter(([d]) => d <= localToday)
            .sort(([a], [b]) => b.localeCompare(a))[0]?.[1];
          activeBlockers.push({
            projectId: bundle.project.id,
            projectName: bundle.project.name,
            task,
            note: latestEntry?.note ?? "",
            actualDays: computeTaskActualDays(doc),
            planDays: doc?.planDays ?? 0,
          });
        }

        const norm = normalizeTaskDates(task);
        if (norm && doc && doc.planDays > 0) {
          const dist = distributePlanDaysOverSpan({
            planDays: doc.planDays,
            startDate: norm.startDate,
            dueDate: norm.dueDate,
            assigneeId: task.assigneeId,
            workingDays: settings.workingDays,
            dailyCapacityDays: settings.dailyCapacityDays,
            leaves,
            holidays,
          });
          for (const d of weekDays) {
            const load = dist[d] ?? 0;
            if (load <= 0) continue;
            if (!task.assigneeId) {
              unassignedLoad += load;
              rebalanceLinks.set(
                bundle.project.id,
                `/dashboard/workspace/${workspaceId}/project/${bundle.project.id}/plugin/${plugin.id}/agile-timeline`,
              );
            } else {
              memberWeeklyLoad.set(
                task.assigneeId,
                roundCentiDays((memberWeeklyLoad.get(task.assigneeId) ?? 0) + load),
              );
              const byDay = memberDailyLoad.get(task.assigneeId) ?? new Map<string, number>();
              byDay.set(d, roundCentiDays((byDay.get(d) ?? 0) + load));
              memberDailyLoad.set(task.assigneeId, byDay);
            }
          }
        }
      }
    }

    const memberSummaries = nonViewerMembers.map((m) => {
      let weeklyCap = 0;
      let dailyOverloaded = false;
      const byDay = memberDailyLoad.get(m.id);
      for (const d of weekDays) {
        const cap = computeDayEffectiveCapacity({
          date: d,
          workingDays: settings.workingDays,
          dailyCapacityDays: settings.dailyCapacityDays,
          assigneeId: m.id,
          leaves,
          holidays,
        });
        weeklyCap += cap;
        if ((byDay?.get(d) ?? 0) > cap) dailyOverloaded = true;
      }
      weeklyCap = roundCentiDays(weeklyCap);
      const weeklyLoad = roundCentiDays(memberWeeklyLoad.get(m.id) ?? 0);
      const overloaded = weeklyLoad > weeklyCap || dailyOverloaded;
      return {
        member: m,
        weeklyCap,
        weeklyLoad,
        freeBuffer: roundCentiDays(Math.max(0, weeklyCap - weeklyLoad)),
        overloaded,
      };
    });

    const totalWeeklyCap = roundCentiDays(
      memberSummaries.reduce((acc, s) => acc + s.weeklyCap, 0),
    );
    const totalWeeklyAssigned = roundCentiDays(
      memberSummaries.reduce((acc, s) => acc + s.weeklyLoad, 0),
    );
    const overloadedMembers = memberSummaries.filter((s) => s.overloaded).length;
    const waitingLeaves = leaves.filter((l) => l.status === "waiting_approval");

    return {
      storyCompleted,
      storyTotal,
      totalPlanDays: roundCentiDays(totalPlanDays),
      totalActualDays: roundCentiDays(totalActualDays),
      totalWeeklyCap,
      totalWeeklyAssigned,
      unassignedLoad: roundCentiDays(unassignedLoad),
      overloadedMembers,
      waitingLeaves,
      activeBlockers,
      storyHealth,
      memberSummaries,
      rebalanceUrls: [...rebalanceLinks.values()],
      totalLeafTasks: seenAllLeaves.size,
    };
  }, [
    dashboardQuery.data,
    localToday,
    settings.workingDays,
    settings.dailyCapacityDays,
    leaves,
    holidays,
    weekDays,
    nonViewerMembers,
    workspaceId,
  ]);

  if (dashboardQuery.isLoading || timeoffQuery.isLoading || membersQuery.isLoading) {
    return (
      <div className="agile:space-y-4 agile:p-6" data-testid="dashboard-loading">
        <div className="agile:grid agile:grid-cols-1 agile:gap-3 md:agile:grid-cols-4">
          <Skeleton className="agile:h-24 agile:w-full" />
          <Skeleton className="agile:h-24 agile:w-full" />
          <Skeleton className="agile:h-24 agile:w-full" />
          <Skeleton className="agile:h-24 agile:w-full" />
        </div>
        <Skeleton className="agile:h-40 agile:w-full" />
      </div>
    );
  }

  if (dashboardQuery.error || timeoffQuery.error) {
    return (
      <div className="agile:flex agile:flex-col agile:items-center agile:gap-3 agile:p-10 agile:text-sm">
        <p>Failed to load Scrum & PM Dashboard.</p>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() =>
            void Promise.all([
              dashboardQuery.refetch(),
              timeoffQuery.refetch(),
              membersQuery.refetch(),
            ])
          }
        >
          {t("common.retry")}
        </Button>
      </div>
    );
  }

  const totalActiveProjects = dashboardQuery.data?.totalActiveProjects ?? 0;
  const hydratedCount = dashboardQuery.data?.bundles.length ?? 0;
  const failedProjectCount = dashboardQuery.data?.failedProjectCount ?? 0;
  const isCompleteScope = hydratedCount === totalActiveProjects && failedProjectCount === 0;

  if (
    (totalActiveProjects === 0 || metrics.totalLeafTasks === 0) &&
    leaves.length === 0
  ) {
    return (
      <div className="agile:flex agile:flex-col agile:items-center agile:gap-3 agile:p-10 agile:text-sm">
        <p className="agile:text-muted-foreground">No active Agile tasks or leave requests yet.</p>
        {canUpdateTasks && (
          <Button type="button" size="sm" variant="outline" onClick={() => setTimeoffOpen(true)}>
            {t("timeoff.add")}
          </Button>
        )}
        <TimeoffModal
          open={timeoffOpen}
          onClose={() => setTimeoffOpen(false)}
          workspaceId={workspaceId}
          members={members}
          existingLeaves={leaves}
          holidays={holidays}
          restrictLeaveApprovers={restrictLeaveApprovers}
          approverUserIds={approverUserIds}
          canManageSettings={canManageSettings}
          canUpdateTasks={canUpdateTasks}
        />
      </div>
    );
  }

  const attentionCount =
    metrics.overloadedMembers + metrics.waitingLeaves.length + metrics.activeBlockers.length;
  const completionPct =
    metrics.storyTotal > 0 ? Math.round((metrics.storyCompleted / metrics.storyTotal) * 100) : 0;
  const burnPct =
    metrics.totalPlanDays > 0
      ? Math.round((metrics.totalActualDays / metrics.totalPlanDays) * 100)
      : 0;

  return (
    <div className="agile:space-y-5 agile:p-6 agile:text-sm">
      <div className="agile:flex agile:flex-wrap agile:items-center agile:justify-between agile:gap-2">
        <div>
          <h1 className="agile:text-lg agile:font-semibold agile:leading-tight agile:tracking-tight agile:text-balance">
            {t("pages.dashboard.title")}
          </h1>
          <p className="agile:font-mono agile:text-xs agile:tabular-nums agile:text-muted-foreground">
            {settings.dailyCapacityDays.toFixed(1)}d/day baseline · {weekStart} → {weekEnd}
          </p>
        </div>
        <div className="agile:flex agile:items-center agile:gap-2">
          {!isCompleteScope && (
            <Badge variant="outline">{t("dashboard.partialScope")}</Badge>
          )}
          {hydratedCount < totalActiveProjects && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setProjectLimit((n) => n + INITIAL_PROJECT_CAP)}
            >
              {t("dashboard.loadRemaining")} ({totalActiveProjects - hydratedCount})
            </Button>
          )}
          {canUpdateTasks && (
            <Button type="button" size="sm" onClick={() => setTimeoffOpen(true)}>
              {t("timeoff.add")}
            </Button>
          )}
        </div>
      </div>

      {/* 4 KPI Cards */}
      <div className="agile:grid agile:grid-cols-1 agile:gap-3 agile:md:grid-cols-4">
        <div className="agile:rounded-md agile:border agile:border-border agile:bg-background agile:p-4">
          <div className="agile:text-xs agile:text-muted-foreground">
            {t("dashboard.storyCompletion")}
          </div>
          <div className="agile:mt-1 agile:font-mono agile:text-xl agile:font-semibold agile:tabular-nums">
            {metrics.storyCompleted}/{metrics.storyTotal}
          </div>
          <div className="agile:mt-1 agile:text-xs agile:text-muted-foreground">
            {completionPct}% completed across {metrics.storyHealth.length} stories
          </div>
        </div>
        <div className="agile:rounded-md agile:border agile:border-border agile:bg-background agile:p-4">
          <div className="agile:text-xs agile:text-muted-foreground">
            {t("dashboard.effortPlanActual")}
          </div>
          <div className="agile:mt-1 agile:font-mono agile:text-xl agile:font-semibold agile:tabular-nums">
            {metrics.totalPlanDays.toFixed(1)}d / {metrics.totalActualDays.toFixed(1)}d
          </div>
          <div className="agile:mt-1 agile:text-xs agile:text-muted-foreground">
            {burnPct}% burned
          </div>
        </div>
        <div className="agile:rounded-md agile:border agile:border-border agile:bg-background agile:p-4">
          <div className="agile:text-xs agile:text-muted-foreground">
            {t("dashboard.teamCapacity")}
          </div>
          <div className="agile:mt-1 agile:font-mono agile:text-xl agile:font-semibold agile:tabular-nums">
            {metrics.totalWeeklyAssigned.toFixed(1)}d / {metrics.totalWeeklyCap.toFixed(1)}d
          </div>
          {metrics.unassignedLoad > 0 && (
            <div className="agile:mt-1 agile:text-xs agile:tabular-nums agile:text-amber-500">
              {t("common.unassigned")}: {metrics.unassignedLoad.toFixed(1)}d
            </div>
          )}
        </div>
        <div className="agile:rounded-md agile:border agile:border-border agile:bg-background agile:p-4">
          <div className="agile:text-xs agile:text-muted-foreground">
            {t("dashboard.attentionNeeded")}
          </div>
          <div className="agile:mt-1 agile:font-mono agile:text-xl agile:font-semibold agile:tabular-nums">
            {attentionCount}
          </div>
          <div className="agile:mt-1 agile:text-xs agile:tabular-nums agile:text-amber-500">
            {metrics.overloadedMembers} Overload · {metrics.waitingLeaves.length} Leave ·{" "}
            {metrics.activeBlockers.length} Blocker
          </div>
        </div>
      </div>

      {/* 12-Col Asymmetric Body matching Doop 1C */}
      <div className="agile:grid agile:grid-cols-1 agile:gap-4 agile:lg:grid-cols-12">
        {/* Left 7 Cols: Resource Monitoring & Rebalancing */}
        <div className="agile:flex agile:flex-col agile:justify-between agile:space-y-4 agile:rounded-md agile:border agile:border-border agile:bg-background agile:p-4 agile:lg:col-span-7">
          <div className="agile:space-y-3">
            <div className="agile:flex agile:items-center agile:justify-between agile:gap-2">
              <h2 className="agile:font-semibold">{t("dashboard.teamCapacity")}</h2>
              <Badge variant="outline" size="sm">
                {settings.dailyCapacityDays.toFixed(1)}d / person / day
              </Badge>
            </div>
            <div className="agile:space-y-2.5">
              {metrics.memberSummaries.map((s) => {
                const ratio = s.weeklyCap > 0 ? Math.min(100, (s.weeklyLoad / s.weeklyCap) * 100) : 100;
                const barColor = s.overloaded
                  ? "agile:bg-rose-500"
                  : s.freeBuffer === 0 && s.weeklyCap > 0
                    ? "agile:bg-foreground"
                    : "agile:bg-emerald-500";
                const initials = s.member.name
                  .trim()
                  .split(/\s+/)
                  .map((p) => p[0] ?? "")
                  .join("")
                  .slice(0, 2)
                  .toUpperCase();
                return (
                  <div
                    key={s.member.id}
                    className="agile:space-y-2 agile:rounded-md agile:border agile:border-border/70 agile:p-3"
                  >
                    <div className="agile:flex agile:items-center agile:justify-between agile:gap-2">
                      <div className="agile:flex agile:items-center agile:gap-2">
                        <span className="agile:inline-flex agile:h-6 agile:w-6 agile:items-center agile:justify-center agile:rounded-full agile:border agile:border-border agile:bg-muted/40 agile:font-mono agile:text-[10px]">
                          {initials}
                        </span>
                        <span className="agile:font-medium">{s.member.name}</span>
                        {s.overloaded && <Badge variant="destructive">Over</Badge>}
                        {isCompleteScope && !s.overloaded && s.freeBuffer > 0 && (
                          <Badge variant="outline">
                            {t("dashboard.freeBuffer", { days: s.freeBuffer.toFixed(1) })}
                          </Badge>
                        )}
                      </div>
                      <span className="agile:font-mono agile:text-xs agile:tabular-nums">
                        {s.weeklyLoad.toFixed(1)}d / {s.weeklyCap.toFixed(1)}d
                      </span>
                    </div>
                    <div className="agile:h-1.5 agile:w-full agile:overflow-hidden agile:rounded-full agile:bg-muted">
                      <div
                        className={`agile:h-full agile:rounded-full ${barColor}`}
                        style={{ width: `${ratio}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {isCompleteScope && (metrics.overloadedMembers > 0 || metrics.unassignedLoad > 0) && (
            <div className="agile:rounded-md agile:border agile:border-amber-500/40 agile:bg-amber-500/10 agile:p-3 agile:text-xs">
              <div className="agile:font-semibold agile:text-amber-600 dark:agile:text-amber-400">
                Rebalance Suggestion
              </div>
              <p className="agile:mt-0.5 agile:text-muted-foreground">
                {t("dashboard.rebalanceHint")}
              </p>
            </div>
          )}
        </div>

        {/* Right 5 Cols: Active Blockers, Leave Queue, Story Health Roll-up */}
        <div className="agile:space-y-4 agile:lg:col-span-5">
          {/* Active Blockers */}
          <div className="agile:space-y-2.5 agile:rounded-md agile:border agile:border-border agile:bg-background agile:p-4">
            <div className="agile:flex agile:items-center agile:justify-between">
              <h2 className="agile:font-semibold">{t("dashboard.activeBlockers")}</h2>
              <Badge variant={metrics.activeBlockers.length > 0 ? "destructive" : "outline"}>
                {metrics.activeBlockers.length}
              </Badge>
            </div>
            {metrics.activeBlockers.length === 0 ? (
              <p className="agile:text-xs agile:text-muted-foreground">—</p>
            ) : (
              <div className="agile:space-y-2">
                {metrics.activeBlockers.map(({ projectId, projectName, task, note, actualDays, planDays }) => (
                  <button
                    key={task.id}
                    type="button"
                    onClick={() =>
                      navigate(
                        `/dashboard/workspace/${workspaceId}/project/${projectId}/plugin/${plugin.id}/agile-tree`,
                      )
                    }
                    className="agile:block agile:w-full agile:cursor-pointer agile:space-y-1 agile:rounded-md agile:border agile:border-rose-500/40 agile:bg-rose-500/10 agile:p-3 agile:text-left agile:text-xs agile:transition-colors hover:agile:bg-rose-500/15"
                  >
                    <div className="agile:flex agile:items-center justify-between agile:gap-2">
                      <span title={task.title} className="agile:truncate agile:font-semibold">
                        {task.title}
                      </span>
                      <Badge variant="destructive" size="sm">
                        {actualDays.toFixed(1)}/{planDays.toFixed(1)}d · {projectName}
                      </Badge>
                    </div>
                    {note && (
                      <p className="agile:line-clamp-2 agile:text-muted-foreground">{note}</p>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Leave Approval Queue */}
          <div className="agile:space-y-2.5 agile:rounded-md agile:border agile:border-border agile:bg-background agile:p-4">
            <div className="agile:flex agile:items-center agile:justify-between">
              <h2 className="agile:font-semibold">{t("dashboard.leaveQueue")}</h2>
              <Badge variant="outline">{metrics.waitingLeaves.length}</Badge>
            </div>
            {metrics.waitingLeaves.length === 0 ? (
              <p className="agile:text-xs agile:text-muted-foreground">—</p>
            ) : (
              <div className="agile:space-y-2">
                {metrics.waitingLeaves.map((leave) => (
                  <div
                    key={leave.id}
                    className="agile:flex agile:min-h-[44px] agile:items-center agile:justify-between agile:gap-2 agile:rounded agile:border agile:border-border/70 agile:px-3 agile:py-1.5 agile:text-xs"
                  >
                    <div>
                      <div className="agile:font-medium">{leave.memberName}</div>
                      <div className="agile:font-mono agile:tabular-nums agile:text-muted-foreground">
                        {leave.startDate} → {leave.endDate}
                      </div>
                    </div>
                    {canUpdateTasks && isAuthorizedApprover && (
                      <div className="agile:flex agile:items-center agile:gap-1.5">
                        <Button
                          type="button"
                          size="xs"
                          variant="outline"
                          disabled={mutations.decideTimeoff.isPending}
                          onClick={() =>
                            void mutations.decideTimeoff.mutateAsync({
                              leaveId: leave.id,
                              decision: "rejected",
                            })
                          }
                        >
                          {t("timeoff.reject")}
                        </Button>
                        <Button
                          type="button"
                          size="xs"
                          disabled={mutations.decideTimeoff.isPending}
                          onClick={() =>
                            void mutations.decideTimeoff.mutateAsync({
                              leaveId: leave.id,
                              decision: "approved",
                            })
                          }
                        >
                          {t("timeoff.approve")}
                        </Button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Story Health Roll-up */}
          {metrics.storyHealth.length > 0 && (
            <div className="agile:space-y-2.5 agile:rounded-md agile:border agile:border-border agile:bg-background agile:p-4">
              <div className="agile:flex agile:items-center agile:justify-between">
                <h2 className="agile:font-semibold">Story Health Roll-up</h2>
                <span className="agile:font-mono agile:text-[11px] agile:text-muted-foreground">
                  Plan / Actual
                </span>
              </div>
              <div className="agile:space-y-1.5">
                {metrics.storyHealth.slice(0, 6).map((sh) => (
                  <button
                    key={sh.story.id}
                    type="button"
                    onClick={() =>
                      navigate(
                        `/dashboard/workspace/${workspaceId}/project/${sh.projectId}/plugin/${plugin.id}/agile-tree`,
                      )
                    }
                    className="agile-hover-row agile:flex agile:w-full agile:cursor-pointer agile:items-center agile:justify-between agile:gap-2 agile:rounded agile:px-2 agile:py-1.5 agile:text-left agile:text-xs agile:transition-colors"
                  >
                    <span title={sh.story.title} className="agile:truncate agile:font-medium">
                      {sh.story.title}
                    </span>
                    <div className="agile:flex agile:shrink-0 agile:items-center agile:gap-3 agile:font-mono agile:text-xs agile:tabular-nums">
                      <span className="agile:text-muted-foreground">
                        {sh.completedCount}/{sh.totalCount}
                      </span>
                      <span>
                        {sh.planDays.toFixed(1)}d / {sh.actualDays.toFixed(1)}d
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      <TimeoffModal
        open={timeoffOpen}
        onClose={() => setTimeoffOpen(false)}
        workspaceId={workspaceId}
        members={members}
        existingLeaves={leaves}
        holidays={holidays}
        restrictLeaveApprovers={restrictLeaveApprovers}
        approverUserIds={approverUserIds}
        canManageSettings={canManageSettings}
        canUpdateTasks={canUpdateTasks}
      />
    </div>
  );
}
