import { Badge, Button, Skeleton } from "@kaneo/plugin-sdk/ui";
import {
  useCurrentUser,
  useNavigate,
  usePlugin,
  usePreferences,
  useT,
  useToast,
  type WorkspacePageProps,
} from "@kaneo/plugin-sdk/web";
import { useEffect, useMemo, useState } from "react";
import { resolveRelativeWindow } from "../../shared/aql.js";
import { computeDayEffectiveCapacity, distributePlanDaysOverSpan } from "../../shared/capacity.js";
import {
  addDaysUtc,
  eachDayUtc,
  isValidCalendarDate,
  normalizeTaskDates,
  startOfWeekUtc,
  todayLocal,
} from "../../shared/dates.js";
import { normalizeLabelName, type PivotTaskInput } from "../../shared/pivot.js";
import {
  computeStoryRollups,
  computeTaskActualDays,
  isTaskLatestBlockerActive,
  normalizeTaskWorklogs,
  roundCentiDays,
} from "../../shared/rollup.js";
import { sanitizeAgileSettings } from "../../shared/schemas.js";
import {
  INITIAL_WORKSPACE_PROJECT_BATCH,
  useAgileMutations,
  useDashboardLayouts,
  useSavedQueries,
  useTimeoffData,
  useVisualizations,
  useWorkspaceCapabilities,
  useWorkspaceLabels,
  useWorkspaceMembers,
  useWorkspaceProjectBundles,
} from "../hooks/use-agile-queries.js";
import {
  ElementorDashboardCanvas,
  type DashboardOperationalMetrics,
} from "./elementor-dashboard-canvas.js";
import { DateRangePicker } from "./date-picker.js";
import { QueriesLibraryTab } from "./queries-library-tab.js";
import { VisualizationsLibraryTab } from "./visualizations-library-tab.js";

type DashboardSubmenuTab = "layouts" | "queries" | "visualizations";
type DashboardDatePreset = "all" | "this_week" | "this_month" | "this_quarter" | "this_year" | "custom";

export function ScrumDashboardPage({ workspaceId }: WorkspacePageProps) {
  const t = useT();
  const toast = useToast();
  const navigate = useNavigate();
  const plugin = usePlugin();
  const prefs = usePreferences();
  const currentUser = useCurrentUser();
  const settings = sanitizeAgileSettings(plugin.settings);

  const localToday = todayLocal();
  const weekStart = startOfWeekUtc(localToday, prefs.weekStartsOn);
  const weekEnd = addDaysUtc(weekStart, 6);

  const [activeTab, setActiveTab] = useState<DashboardSubmenuTab>("layouts");
  const [projectLimit, setProjectLimit] = useState(INITIAL_WORKSPACE_PROJECT_BATCH);
  const [datePreset, setDatePreset] = useState<DashboardDatePreset>("all");
  const [customDateRange, setCustomDateRange] = useState<{ from: string; to: string }>({
    from: "",
    to: "",
  });

  const globalDateRange = useMemo(() => {
    if (datePreset === "this_week") {
      return { from: weekStart, to: weekEnd, label: "This week", isFiltered: true };
    }
    if (datePreset === "this_month" || datePreset === "this_quarter" || datePreset === "this_year") {
      const r = resolveRelativeWindow(datePreset, localToday);
      const label =
        datePreset === "this_month"
          ? "This month"
          : datePreset === "this_quarter"
            ? "This quarter"
            : "This year";
      return { from: r.from, to: r.to, label, isFiltered: true };
    }
    if (
      datePreset === "custom" &&
      isValidCalendarDate(customDateRange.from) &&
      isValidCalendarDate(customDateRange.to) &&
      customDateRange.from <= customDateRange.to
    ) {
      return {
        from: customDateRange.from,
        to: customDateRange.to,
        label: `${customDateRange.from} → ${customDateRange.to}`,
        isFiltered: true,
      };
    }
    return { from: null, to: null, label: "All time", isFiltered: false };
  }, [datePreset, customDateRange.from, customDateRange.to, weekStart, weekEnd, localToday]);

  const opsWindowFrom = globalDateRange.from ?? weekStart;
  const opsWindowTo = globalDateRange.to ?? weekEnd;
  const opsDays = useMemo(
    () => eachDayUtc(opsWindowFrom, opsWindowTo),
    [opsWindowFrom, opsWindowTo],
  );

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
  const labelsQuery = useWorkspaceLabels(workspaceId);
  const savedQueriesQuery = useSavedQueries(workspaceId);
  const visualizationsQuery = useVisualizations(workspaceId);
  const dashboardsQuery = useDashboardLayouts(workspaceId);
  const bundles = useWorkspaceProjectBundles(workspaceId, projectLimit);
  const operationalTimeoffQuery = useTimeoffData(workspaceId, opsWindowFrom, opsWindowTo);

  const mutations = useAgileMutations({ workspaceId });
  const canUpdateTasks = Boolean(capsQuery.data?.updateTasks);
  const canManageSettings = Boolean(capsQuery.data?.manageSettings);

  const members = membersQuery.data ?? [];
  const nonViewerMembers = useMemo(() => members.filter((m) => m.role !== "viewer"), [members]);
  const workspaceLabels = labelsQuery.data?.labels ?? [];
  const savedQueries = savedQueriesQuery.data?.queries ?? [];
  const visualizations = visualizationsQuery.data?.visualizations ?? [];
  const dashboards = dashboardsQuery.data?.dashboards ?? [];

  const operationalLeaves = operationalTimeoffQuery.data?.entries ?? [];
  const operationalHolidays = operationalTimeoffQuery.data?.holidays ?? [];
  const restrictLeaveApprovers = Boolean(operationalTimeoffQuery.data?.restrictLeaveApprovers);
  const approverUserIds = operationalTimeoffQuery.data?.approverUserIds ?? [];
  const isAuthorizedApprover =
    !restrictLeaveApprovers ||
    canManageSettings ||
    (currentUser !== null && approverUserIds.includes(currentUser.id));

  const labelChoices = useMemo(() => {
    const map = new Map<string, string>();
    for (const lbl of workspaceLabels) {
      const key = normalizeLabelName(lbl.name);
      if (!key) continue;
      if (!map.has(key) || lbl.taskId === null) {
        map.set(key, lbl.name.trim());
      }
    }
    return Array.from(map.entries())
      .map(([key, display]) => ({ key, display }))
      .sort((a, b) => a.display.localeCompare(b.display));
  }, [workspaceLabels]);

  const pivotProjects = useMemo(
    () =>
      bundles.loadedProjects.map((p) => ({
        id: p.id,
        slug: p.slug,
        name: p.name,
      })),
    [bundles.loadedProjects],
  );

  const pivotTasks = useMemo<PivotTaskInput[]>(() => {
    const list: PivotTaskInput[] = [];
    for (const b of bundles.bundles) {
      for (const task of b.tasks) {
        list.push({
          id: task.id,
          projectId: task.projectId,
          number: task.number,
          title: task.title,
          status: task.status,
          isFinalStatus: b.finalStatusSlugs.has(task.status),
          archivedAt: null,
          assigneeId: task.assigneeId,
          startDate: task.startDate,
          dueDate: task.dueDate,
        });
      }
    }
    return list;
  }, [bundles.bundles]);

  const metrics = useMemo<DashboardOperationalMetrics>(() => {
    const seenStoryLeaves = new Set<string>();
    const seenAllLeaves = new Set<string>();

    let storyCompleted = 0;
    let storyTotal = 0;
    let totalPlanDays = 0;
    let totalActualDays = 0;
    let totalRemainingDays = 0;
    let unassignedLoad = 0;

    const memberWeeklyLoad = new Map<string, number>();
    const memberDailyLoad = new Map<string, Map<string, number>>();
    const activeBlockers: DashboardOperationalMetrics["activeBlockers"] = [];
    const storyHealth: DashboardOperationalMetrics["storyHealth"] = [];

    for (const bundle of bundles.bundles) {
      const rollups = computeStoryRollups({
        allTasks: bundle.tasks,
        relations: bundle.relations,
        effortByTaskId: bundle.effortByTaskId,
        finalStatusSlugs: bundle.finalStatusSlugs,
        todayDate: localToday,
      });

      const filterFrom = globalDateRange.from;
      const filterTo = globalDateRange.to;
      const inRange = (d: string) =>
        (!filterFrom || d >= filterFrom) && (!filterTo || d <= filterTo);
      const taskOverlapsRange = (task: (typeof bundle.tasks)[number], normalized: ReturnType<typeof normalizeTaskWorklogs>) => {
        if (!globalDateRange.isFiltered) return true;
        const norm = normalizeTaskDates(task);
        if (norm && (!filterTo || norm.startDate <= filterTo) && (!filterFrom || norm.dueDate >= filterFrom)) {
          return true;
        }
        return Object.keys(normalized).some((d) => inRange(d));
      };

      const taskMap = new Map(bundle.tasks.map((item) => [item.id, item]));

      for (const ps of rollups.parentStories) {
        const childLeaves = ps.children
          .map((c) => c.story)
          .filter((child) => !bundle.relations.some((r) => r.sourceTaskId === child.id && r.relationType === "subtask"));
        const relevantChildren = globalDateRange.isFiltered
          ? childLeaves.filter((child) =>
              taskOverlapsRange(child, normalizeTaskWorklogs(bundle.effortByTaskId[child.id])),
            )
          : childLeaves;
        if (globalDateRange.isFiltered && relevantChildren.length === 0) continue;

        if (!globalDateRange.isFiltered) {
          storyHealth.push({
            projectId: bundle.project.id,
            story: ps.story,
            completedCount: ps.rollup.completedCount,
            totalCount: ps.rollup.totalCount,
            planDays: ps.rollup.planDays,
            actualDays: ps.rollup.actualDays,
          });
        } else {
          let pSum = 0;
          let aSum = 0;
          let doneSum = 0;
          for (const child of relevantChildren) {
            const cDoc = bundle.effortByTaskId[child.id];
            const cWl = normalizeTaskWorklogs(cDoc);
            if (bundle.finalStatusSlugs.has(child.status)) doneSum += 1;
            const cNorm = normalizeTaskDates(child);
            if (cNorm && cDoc && cDoc.planDays > 0) {
              const dist = distributePlanDaysOverSpan({
                planDays: cDoc.planDays,
                startDate: cNorm.startDate,
                dueDate: cNorm.dueDate,
                assigneeId: child.assigneeId,
                workingDays: settings.workingDays,
                dailyCapacityDays: settings.dailyCapacityDays,
                leaves: operationalLeaves,
                holidays: operationalHolidays,
              });
              for (const d of opsDays) pSum += dist[d] ?? 0;
            }
            for (const [d, byUser] of Object.entries(cWl)) {
              if (!inRange(d)) continue;
              for (const e of Object.values(byUser)) aSum += e.actualDays;
            }
          }
          storyHealth.push({
            projectId: bundle.project.id,
            story: ps.story,
            completedCount: doneSum,
            totalCount: relevantChildren.length,
            planDays: roundCentiDays(pSum),
            actualDays: roundCentiDays(aSum),
          });
        }
      }

      for (const leafId of rollups.storyLeafTaskIds) {
        if (seenStoryLeaves.has(leafId)) continue;
        const task = taskMap.get(leafId);
        if (!task) continue;
        if (
          globalDateRange.isFiltered &&
          !taskOverlapsRange(task, normalizeTaskWorklogs(bundle.effortByTaskId[leafId]))
        ) {
          continue;
        }
        seenStoryLeaves.add(leafId);
        storyTotal += 1;
        if (bundle.finalStatusSlugs.has(task.status)) storyCompleted += 1;
      }

      for (const leafId of rollups.allLeafTaskIds) {
        if (seenAllLeaves.has(leafId)) continue;
        const task = taskMap.get(leafId);
        if (!task) continue;
        const doc = bundle.effortByTaskId[leafId];
        const normalized = normalizeTaskWorklogs(doc);
        const overlaps = taskOverlapsRange(task, normalized);
        if (globalDateRange.isFiltered && !overlaps) continue;
        seenAllLeaves.add(leafId);

        const isFinal = bundle.finalStatusSlugs.has(task.status);
        const allTimeActual = computeTaskActualDays(doc);
        const allTimePlan = doc?.planDays ?? 0;

        let windowActual = allTimeActual;
        if (globalDateRange.isFiltered) {
          windowActual = 0;
          for (const [d, byUser] of Object.entries(normalized)) {
            if (!inRange(d)) continue;
            for (const e of Object.values(byUser)) windowActual += e.actualDays;
          }
          windowActual = roundCentiDays(windowActual);
        }

        let periodPlan = allTimePlan;
        const norm = normalizeTaskDates(task);
        if (norm && doc && doc.planDays > 0) {
          const dist = distributePlanDaysOverSpan({
            planDays: doc.planDays,
            startDate: norm.startDate,
            dueDate: norm.dueDate,
            assigneeId: task.assigneeId,
            workingDays: settings.workingDays,
            dailyCapacityDays: settings.dailyCapacityDays,
            leaves: operationalLeaves,
            holidays: operationalHolidays,
          });
          if (globalDateRange.isFiltered) {
            periodPlan = 0;
            for (const d of opsDays) periodPlan += dist[d] ?? 0;
            periodPlan = roundCentiDays(periodPlan);
          }
          for (const d of opsDays) {
            const load = dist[d] ?? 0;
            if (load <= 0) continue;
            if (!task.assigneeId) {
              unassignedLoad += load;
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
        } else if (globalDateRange.isFiltered) {
          periodPlan = 0;
        }

        totalPlanDays += periodPlan;
        totalActualDays += windowActual;
        if (!isFinal) {
          totalRemainingDays += Math.max(
            0,
            globalDateRange.isFiltered ? periodPlan - windowActual : allTimePlan - allTimeActual,
          );
        }

        if (isTaskLatestBlockerActive(doc, isFinal, localToday)) {
          const latestDate = Object.keys(normalized)
            .filter((d) => d <= localToday)
            .sort((a, b) => b.localeCompare(a))[0];
          if (latestDate && (!globalDateRange.isFiltered || inRange(latestDate))) {
            const blockerNotes = Object.values(normalized[latestDate] ?? {})
              .filter((e) => e.isBlocker && e.note.trim().length > 0)
              .map((e) => e.note.trim());
            activeBlockers.push({
              projectId: bundle.project.id,
              projectName: bundle.project.name,
              task,
              note: blockerNotes.join(" · "),
              actualDays: windowActual,
              planDays: periodPlan,
            });
          }
        }
      }
    }

    const memberSummaries = nonViewerMembers.map((m) => {
      let weeklyCap = 0;
      let dailyOverloaded = false;
      const byDay = memberDailyLoad.get(m.id);
      for (const d of opsDays) {
        const cap = computeDayEffectiveCapacity({
          date: d,
          workingDays: settings.workingDays,
          dailyCapacityDays: settings.dailyCapacityDays,
          assigneeId: m.id,
          leaves: operationalLeaves,
          holidays: operationalHolidays,
        });
        weeklyCap += cap;
        if ((byDay?.get(d) ?? 0) > cap) dailyOverloaded = true;
      }
      weeklyCap = roundCentiDays(weeklyCap);
      const weeklyLoad = roundCentiDays(memberWeeklyLoad.get(m.id) ?? 0);
      return {
        member: m,
        weeklyCap,
        weeklyLoad,
        freeBuffer: roundCentiDays(Math.max(0, weeklyCap - weeklyLoad)),
        overloaded: weeklyLoad > weeklyCap || dailyOverloaded,
      };
    });

    let totalWeeklyTimeoff = 0;
    for (const lv of operationalLeaves) {
      if (lv.status !== "approved") continue;
      for (const d of opsDays) {
        if (lv.startDate <= d && lv.endDate >= d) {
          totalWeeklyTimeoff += lv.kind === "half_day" ? 0.5 : 1;
        }
      }
    }

    return {
      storyCompleted,
      storyTotal,
      totalPlanDays: roundCentiDays(totalPlanDays),
      totalActualDays: roundCentiDays(totalActualDays),
      totalRemainingDays: roundCentiDays(totalRemainingDays),
      totalWeeklyCap: roundCentiDays(memberSummaries.reduce((acc, s) => acc + s.weeklyCap, 0)),
      totalWeeklyAssigned: roundCentiDays(
        memberSummaries.reduce((acc, s) => acc + s.weeklyLoad, 0),
      ),
      totalWeeklyTimeoff: roundCentiDays(totalWeeklyTimeoff),
      unassignedLoad: roundCentiDays(unassignedLoad),
      overloadedMembers: memberSummaries.filter((s) => s.overloaded).length,
      waitingLeaves: operationalLeaves.filter((l) => l.status === "waiting_approval"),
      activeBlockers,
      storyHealth,
      memberSummaries,
      totalLeafTasks: seenAllLeaves.size,
      periodLabel: globalDateRange.isFiltered
        ? globalDateRange.label
        : `This week (${weekStart} → ${weekEnd})`,
      isDateFiltered: globalDateRange.isFiltered,
    };
  }, [
    bundles.bundles,
    localToday,
    settings.workingDays,
    settings.dailyCapacityDays,
    operationalLeaves,
    operationalHolidays,
    opsDays,
    globalDateRange,
    weekStart,
    weekEnd,
    nonViewerMembers,
  ]);

  if (
    (bundles.isLoading && bundles.loadedProjects.length === 0) ||
    operationalTimeoffQuery.isLoading ||
    membersQuery.isLoading
  ) {
    return (
      <div className="agile:space-y-4 agile:px-4 agile:py-5 agile:sm:px-6" data-testid="dashboard-loading">
        <div className="agile:grid agile:grid-cols-1 agile:gap-3 agile:md:grid-cols-4">
          <Skeleton className="agile:h-24 agile:w-full" />
          <Skeleton className="agile:h-24 agile:w-full" />
          <Skeleton className="agile:h-24 agile:w-full" />
          <Skeleton className="agile:h-24 agile:w-full" />
        </div>
        <Skeleton className="agile:h-40 agile:w-full" />
      </div>
    );
  }

  if (bundles.error || operationalTimeoffQuery.error) {
    return (
      <div className="agile:flex agile:flex-col agile:items-center agile:gap-3 agile:p-10 agile:text-sm">
        <p>Failed to load Dashboard.</p>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() =>
            void Promise.all([
              bundles.refetch(),
              operationalTimeoffQuery.refetch(),
              membersQuery.refetch(),
            ])
          }
        >
          {t("common.retry")}
        </Button>
      </div>
    );
  }

  const weekStartSafe = (prefs.weekStartsOn as 0 | 1 | 2 | 3 | 4 | 5 | 6) ?? 1;

  return (
    <div
      className="agile:space-y-5 agile:px-4 agile:py-5 agile:text-sm agile:sm:px-6"
      data-testid="dashboard-studio-page"
    >
      {/* Header & Submenu Navigation */}
      <div className="agile:relative agile:z-30 agile:flex agile:flex-wrap agile:items-center agile:justify-between agile:gap-3 agile:border-b agile:border-border agile:pb-3.5">
        <div className="agile:flex agile:flex-wrap agile:items-baseline agile:gap-x-3 agile:gap-y-0.5">
          <h1 className="agile:text-xl agile:font-semibold agile:leading-7 agile:tracking-tight">
            {t("pages.dashboard.title")}
          </h1>
          <span className="agile:font-mono agile:text-xs agile:tabular-nums agile:text-muted-foreground">
            {globalDateRange.isFiltered
              ? `${globalDateRange.from} → ${globalDateRange.to}`
              : `${settings.dailyCapacityDays.toFixed(1)}d/day · All time`}
          </span>
          {bundles.partialScope && (
            <Badge variant="outline">{t("dashboard.partialScope")}</Badge>
          )}
        </div>

        <div className="agile:flex agile:flex-wrap agile:items-center agile:gap-2">
          {/* Global Date Filter (applies to every KPI, widget, query, and chart on Dashboards) */}
          {activeTab === "layouts" && (
            <div className="agile:flex agile:flex-wrap agile:items-center agile:gap-1.5">
              <div
                role="group"
                aria-label="Dashboard date range"
                data-testid="dashboard-date-presets"
                className="agile:inline-flex agile:items-center agile:gap-0.5 agile:rounded-md agile:border agile:border-border agile:bg-muted/40 agile:p-0.5"
              >
                {(
                  [
                    { id: "all", label: "All" },
                    { id: "this_week", label: "Week" },
                    { id: "this_month", label: "Month" },
                    { id: "this_quarter", label: "Quarter" },
                    { id: "this_year", label: "Year" },
                  ] as const
                ).map((preset) => {
                  const active = datePreset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      aria-pressed={active}
                      data-testid={`dash-date-${preset.id}`}
                      onClick={() => {
                        setDatePreset(preset.id);
                      }}
                      className={`agile:h-6 agile:cursor-pointer agile:rounded-sm agile:px-2 agile:text-xs agile:font-medium agile:transition-colors ${
                        active
                          ? "agile:bg-card agile:text-foreground"
                          : "agile:text-muted-foreground agile:hover:text-foreground"
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>

              <DateRangePicker
                from={customDateRange.from}
                to={customDateRange.to}
                placeholder="Custom"
                clearLabel="Reset"
                align="right"
                active={datePreset === "custom" && globalDateRange.isFiltered}
                testId="dash-date-custom-btn"
                popoverTestId="dash-date-popover"
                onChange={(next) => {
                  setCustomDateRange(next);
                  setDatePreset("custom");
                }}
                onClear={() => {
                  setCustomDateRange({ from: "", to: "" });
                  setDatePreset("all");
                }}
              />
            </div>
          )}

          {/* Submenu Tabs: Layouts | Queries | Visualizations */}
          <nav
            role="tablist"
            aria-label="Dashboard sections"
            className="agile:inline-flex agile:items-center agile:gap-0.5 agile:rounded-md agile:border agile:border-border agile:bg-muted/40 agile:p-0.5"
          >
            {(
              [
                { id: "layouts", label: "Dashboards", count: dashboards.length + 1 },
                { id: "queries", label: "Queries", count: savedQueries.length },
                { id: "visualizations", label: "Visualizations", count: visualizations.length },
              ] as const
            ).map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-testid={`submenu-${tab.id}`}
                  onClick={() => setActiveTab(tab.id)}
                  className={`agile:flex agile:h-6 agile:cursor-pointer agile:items-center agile:gap-1.5 agile:rounded-sm agile:px-2.5 agile:text-xs agile:font-medium agile:transition-colors ${
                    active
                      ? "agile:bg-card agile:text-foreground"
                      : "agile:text-muted-foreground agile:hover:text-foreground"
                  }`}
                >
                  <span>{tab.label}</span>
                  <span className="agile:font-mono agile:text-[10px] agile:tabular-nums agile:opacity-65">
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </nav>

          {bundles.hasMoreProjects && (
            <Button
              type="button"
              size="xs"
              variant="outline"
              onClick={() => setProjectLimit((n) => n + INITIAL_WORKSPACE_PROJECT_BATCH)}
            >
              {t("dashboard.loadRemaining")} (+{INITIAL_WORKSPACE_PROJECT_BATCH})
            </Button>
          )}
        </div>
      </div>

      {/* Submenu Body */}
      {activeTab === "layouts" && (
        <ElementorDashboardCanvas
          workspaceId={workspaceId}
          currentUserId={currentUser?.id ?? null}
          canShareWorkspace={canUpdateTasks}
          canUpdateTasks={canUpdateTasks}
          isAdmin={canManageSettings}
          isAuthorizedApprover={isAuthorizedApprover}
          decidePending={mutations.decideTimeoff.isPending}
          pluginId={plugin.id}
          dashboards={dashboards}
          savedQueries={savedQueries}
          visualizations={visualizations}
          projects={pivotProjects}
          pivotTasks={pivotTasks}
          relationsByProjectId={bundles.relationsByProjectId}
          effortByTaskId={bundles.effortByTaskId}
          workspaceLabels={workspaceLabels}
          members={members}
          settings={settings}
          localToday={localToday}
          weekStartsOn={weekStartSafe}
          workspaceComplete={bundles.workspaceComplete}
          metrics={metrics}
          globalDateRange={globalDateRange}
          onDecideLeave={(leaveId, decision) =>
            void mutations.decideTimeoff.mutateAsync({ leaveId, decision })
          }
          onNavigate={navigate}
          onGoToLibrary={(tab) => setActiveTab(tab)}
        />
      )}

      {activeTab === "queries" && (
        <QueriesLibraryTab
          workspaceId={workspaceId}
          currentUserId={currentUser?.id ?? null}
          canShareWorkspace={canUpdateTasks}
          isAdmin={canManageSettings}
          savedQueries={savedQueries}
          projects={pivotProjects}
          pivotTasks={pivotTasks}
          relationsByProjectId={bundles.relationsByProjectId}
          effortByTaskId={bundles.effortByTaskId}
          workspaceLabels={workspaceLabels}
          labelChoices={labelChoices}
          members={members}
          settings={settings}
          localToday={localToday}
          weekStartsOn={weekStartSafe}
        />
      )}

      {activeTab === "visualizations" && (
        <VisualizationsLibraryTab
          workspaceId={workspaceId}
          currentUserId={currentUser?.id ?? null}
          canShareWorkspace={canUpdateTasks}
          isAdmin={canManageSettings}
          savedQueries={savedQueries}
          visualizations={visualizations}
          projects={pivotProjects}
          pivotTasks={pivotTasks}
          relationsByProjectId={bundles.relationsByProjectId}
          effortByTaskId={bundles.effortByTaskId}
          workspaceLabels={workspaceLabels}
          members={members}
          settings={settings}
          localToday={localToday}
          weekStartsOn={weekStartSafe}
        />
      )}
    </div>
  );
}
