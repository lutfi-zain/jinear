import { Badge, Button, Skeleton } from "@kaneo/plugin-sdk/ui";
import {
  useNavigate,
  useOpenTask,
  usePlugin,
  useProject,
  useProjectView,
  useT,
  useToast,
  type PluginTask,
  type ProjectViewProps,
} from "@kaneo/plugin-sdk/web";
import { useState } from "react";
import { normalizeTaskDates, todayLocal } from "../../shared/dates.js";
import { computeStoryRollups, type StoryNode } from "../../shared/rollup.js";
import { sanitizeAgileSettings } from "../../shared/schemas.js";
import {
  useAgileMutations,
  useProjectRelations,
  useProjectSummary,
  useWorkspaceCapabilities,
} from "../hooks/use-agile-queries.js";
import { DailyUpdateModal } from "./daily-update-modal.js";

function nodeMatchesFilter(node: StoryNode, visibleIds: Set<string>): boolean {
  if (visibleIds.has(node.story.id)) return true;
  return node.children.some((c) => nodeMatchesFilter(c, visibleIds));
}

function getInitials(name: string | null | undefined): string {
  if (!name) return "?";
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0] ?? "";
  const last = parts[parts.length - 1] ?? "";
  if (parts.length <= 1) return first.slice(0, 2).toUpperCase() || "?";
  return `${first[0] ?? ""}${last[0] ?? ""}`.toUpperCase();
}

function formatShortSpan(start: string | null | undefined, due: string | null | undefined): string {
  if (!start && !due) return "—";
  if (start && due) {
    return start === due ? start.slice(5) : `${start.slice(5)} – ${due.slice(5)}`;
  }
  return (start ?? due ?? "").slice(5);
}

export function ProjectTreeView({ workspaceId, projectId }: ProjectViewProps) {
  const t = useT();
  const toast = useToast();
  const navigate = useNavigate();
  const openTask = useOpenTask();
  const plugin = usePlugin();
  const settings = sanitizeAgileSettings(plugin.settings);

  const { tasks, allTasks, isLoading: viewLoading, error: viewError } = useProjectView();
  const projectQuery = useProject(projectId);
  const relationsQuery = useProjectRelations(projectId);
  const capsQuery = useWorkspaceCapabilities(workspaceId);
  const summaryQuery = useProjectSummary(
    workspaceId,
    projectId,
    allTasks.map((item) => item.id),
  );

  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [modalTask, setModalTask] = useState<PluginTask | null>(null);

  const project = projectQuery.data;
  const finalStatusSlugs = new Set(
    (project?.columns ?? []).filter((c) => c.isFinal).map((c) => c.slug),
  );
  const statusNameBySlug = new Map(
    (project?.columns ?? []).map((c) => [c.slug, c.name]),
  );
  const canUpdateTasks = Boolean(capsQuery.data?.updateTasks);
  const canUpdateProjects = Boolean(capsQuery.data?.updateProjects);

  const mutations = useAgileMutations({
    workspaceId,
    projectId,
    allTasks,
    finalStatusSlugs,
    mirrorCustomFields: settings.mirrorCustomFields,
    canUpdateProjects,
  });

  if (viewLoading || projectQuery.isLoading || relationsQuery.isLoading || summaryQuery.isLoading) {
    return (
      <div className="agile:space-y-2 agile:p-4" data-testid="tree-loading">
        <Skeleton className="agile:h-11 agile:w-full" />
        <Skeleton className="agile:h-11 agile:w-full" />
        <Skeleton className="agile:h-11 agile:w-full" />
      </div>
    );
  }

  if (viewError || projectQuery.error || relationsQuery.error || summaryQuery.error) {
    return (
      <div className="agile:flex agile:flex-col agile:items-center agile:gap-2 agile:p-8 agile:text-sm">
        <p>Failed to load Agile Tree.</p>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() =>
            void Promise.all([
              relationsQuery.refetch(),
              summaryQuery.refetch(),
            ])
          }
        >
          {t("common.retry")}
        </Button>
      </div>
    );
  }

  if (allTasks.length === 0) {
    return (
      <div className="agile:flex agile:flex-col agile:items-center agile:gap-3 agile:p-10 agile:text-center agile:text-sm">
        <p className="agile:text-muted-foreground">{t("tree.empty")}</p>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => navigate(`/dashboard/workspace/${workspaceId}/project/${projectId}/board`)}
        >
          {t("tree.openBoard")}
        </Button>
      </div>
    );
  }

  const effortByTaskId = summaryQuery.data?.tasks ?? {};
  const rollups = computeStoryRollups({
    allTasks,
    relations: relationsQuery.data ?? [],
    effortByTaskId,
    finalStatusSlugs,
    todayDate: todayLocal(),
  });

  const visibleIds = new Set(tasks.map((item) => item.id));
  const visibleRoots = rollups.roots.filter((r) => nodeMatchesFilter(r, visibleIds));

  if (visibleRoots.length === 0) {
    return (
      <div className="agile:p-10 agile:text-center agile:text-sm agile:text-muted-foreground">
        {t("tree.filteredEmpty")}
      </div>
    );
  }

  const handleQuickLog = async (taskId: string) => {
    if (!canUpdateTasks) return;
    try {
      await mutations.patchDaily.mutateAsync({
        taskId,
        date: todayLocal(),
        deltaActualDays: 0.5,
      });
      toast.success(t("tree.quickLog"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Quick log failed");
    }
  };

  const expandAll = () => setCollapsed({});
  const collapseAll = () => {
    const next: Record<string, boolean> = {};
    for (const r of visibleRoots) {
      if (r.rollup.isParentRollup) next[r.story.id] = true;
    }
    setCollapsed(next);
  };

  const renderNode = (node: StoryNode, depth: number) => {
    const isParent = node.rollup.isParentRollup;
    const isCollapsed = Boolean(collapsed[node.story.id]);
    const visibleChildren = node.children.filter((c) => nodeMatchesFilter(c, visibleIds));
    const isDone = finalStatusSlugs.has(node.story.status);
    const norm = normalizeTaskDates(node.story);

    const scheduleText = isParent
      ? formatShortSpan(node.rollup.spanStartDate, node.rollup.spanDueDate)
      : formatShortSpan(norm?.startDate, norm?.dueDate);

    const memberSet = new Set(
      node.children.map((c) => c.story.assigneeName).filter((n): n is string => Boolean(n)),
    );
    const statusLabel = statusNameBySlug.get(node.story.status) ?? node.story.status;

    return (
      <div key={node.story.id} className="agile:border-b agile:border-border/60 last:agile:border-b-0">
        <div
          className={`agile-hover-row agile:grid agile:min-h-[46px] agile:grid-cols-[minmax(260px,1fr)_120px_160px_130px_220px] agile:items-center agile:gap-2 agile:px-3 agile:text-xs agile:transition-colors ${
            isParent ? "agile:bg-muted/15" : ""
          }`}
        >
          {/* Hierarchy Column */}
          <div
            style={{ paddingLeft: `${depth * 20}px` }}
            className="agile:flex agile:min-w-0 agile:items-center agile:gap-1.5 agile:py-1.5"
          >
            {isParent ? (
              <button
                type="button"
                aria-label={isCollapsed ? "Expand" : "Collapse"}
                aria-expanded={!isCollapsed}
                className="agile:flex agile:h-6 agile:w-6 agile:shrink-0 agile:cursor-pointer agile:items-center agile:justify-center agile:rounded agile:text-xs agile:text-muted-foreground agile:transition-colors agile:hover:bg-muted agile:hover:text-foreground"
                onClick={() =>
                  setCollapsed((prev) => ({ ...prev, [node.story.id]: !prev[node.story.id] }))
                }
              >
                {isCollapsed ? "▸" : "▾"}
              </button>
            ) : (
              <span className="agile:w-6 agile:shrink-0" />
            )}

            <span className="agile:shrink-0 agile:text-[11px] agile:text-muted-foreground">
              {isDone ? "✓" : node.rollup.hasActiveBlocker ? "!" : "○"}
            </span>

            {node.story.number != null && (
              <span className="agile:shrink-0 agile:font-mono agile:text-[11px] agile:text-muted-foreground">
                #{node.story.number}
              </span>
            )}

            <button
              type="button"
              title={node.story.title}
              className={`agile:cursor-pointer agile:truncate agile:text-left agile:hover:underline ${
                isParent ? "agile:font-semibold" : "agile:font-medium"
              }`}
              onClick={() => openTask(node.story.id)}
            >
              {node.story.title}
            </button>

            {isParent && (
              <Badge variant="outline" size="sm">
                Roll-up
              </Badge>
            )}
            {node.rollup.hasActiveBlocker && (
              <Badge variant="destructive" size="sm">
                {t("common.blocker")}
              </Badge>
            )}
          </div>

          {/* Progress Column */}
          <div>
            {isParent ? (
              <Badge variant="secondary" size="sm">
                {node.rollup.completedCount}/{node.rollup.totalCount}
              </Badge>
            ) : (
              <Badge variant={isDone ? "secondary" : "outline"} size="sm">
                {statusLabel}
              </Badge>
            )}
          </div>

          {/* Assignee Column */}
          <div className="agile:flex agile:min-w-0 agile:items-center agile:gap-1.5">
            {isParent ? (
              <span className="agile:truncate agile:text-muted-foreground">
                {memberSet.size > 0 ? `${memberSet.size} members` : t("common.unassigned")}
              </span>
            ) : (
              <>
                <span className="agile:inline-flex agile:h-5 agile:w-5 agile:shrink-0 agile:items-center agile:justify-center agile:rounded-full agile:border agile:border-border agile:bg-muted/40 agile:font-mono agile:text-[9px]">
                  {getInitials(node.story.assigneeName)}
                </span>
                <span
                  title={node.story.assigneeName ?? t("common.unassigned")}
                  className={`agile:truncate ${
                    node.story.assigneeName ? "" : "agile:text-warning-foreground"
                  }`}
                >
                  {node.story.assigneeName ?? t("common.unassigned")}
                </span>
              </>
            )}
          </div>

          {/* Schedule Column */}
          <div className="agile:font-mono agile:text-xs agile:tabular-nums agile:text-muted-foreground">
            {scheduleText}
          </div>

          {/* Plan / Actual & Actions Column */}
          <div className="agile:flex agile:items-center agile:justify-end agile:gap-1.5 agile:font-mono agile:text-xs agile:tabular-nums">
            <span>
              {node.rollup.planDays.toFixed(1)}d / {node.rollup.actualDays.toFixed(1)}d
            </span>
            {!isParent && canUpdateTasks && (
              <>
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  className="agile:min-h-[28px]"
                  onClick={() => void handleQuickLog(node.story.id)}
                >
                  {t("tree.quickLog")}
                </Button>
                <Button
                  type="button"
                  size="xs"
                  variant="ghost"
                  className="agile:min-h-[28px]"
                  onClick={() => setModalTask(node.story)}
                >
                  {t("tree.logToday")}
                </Button>
              </>
            )}
          </div>
        </div>
        {isParent && !isCollapsed && visibleChildren.map((c) => renderNode(c, depth + 1))}
      </div>
    );
  };

  return (
    <div className="agile:space-y-3 agile:px-4 agile:py-4 agile:sm:px-6">
      {/* Sub-toolbar */}
      <div className="agile:flex agile:flex-wrap agile:items-center agile:justify-between agile:gap-2 agile:rounded-md agile:border agile:border-border agile:bg-card agile:px-3 agile:py-2">
        <div className="agile:flex agile:items-center agile:gap-1.5">
          <Button type="button" size="xs" variant="outline" onClick={expandAll}>
            Expand all
          </Button>
          <Button type="button" size="xs" variant="outline" onClick={collapseAll}>
            Collapse all
          </Button>
        </div>
        <div className="agile:flex agile:items-center agile:gap-1.5">
          <Badge variant="outline" size="sm">
            Man-days: ON
          </Badge>
          {settings.mirrorCustomFields && (
            <Badge variant="secondary" size="sm">
              Mirror: ON
            </Badge>
          )}
        </div>
      </div>

      {summaryQuery.data?.truncated && (
        <div className="agile:rounded agile:border agile:border-border agile:bg-muted/30 agile:px-3 agile:py-1.5 agile:text-xs">
          {t("common.truncatedBanner")}
        </div>
      )}

      <div className="agile:overflow-x-auto agile:rounded-md agile:border agile:border-border agile:bg-card">
        <div className="agile:min-w-[890px]">
          <div className="agile:grid agile:grid-cols-[minmax(260px,1fr)_120px_160px_130px_220px] agile:gap-2 agile:border-b agile:border-border agile:bg-muted/20 agile:px-3 agile:py-2 agile:text-xs agile:font-medium agile:text-muted-foreground">
            <span>Story / Sub-task Hierarchy</span>
            <span>Progress</span>
            <span>Assignee</span>
            <span>Schedule</span>
            <span className="agile:text-right">Plan / Actual (d)</span>
          </div>
          {visibleRoots.map((r) => renderNode(r, 0))}
        </div>
      </div>

      {modalTask && (
        <DailyUpdateModal
          open={Boolean(modalTask)}
          onClose={() => setModalTask(null)}
          workspaceId={workspaceId}
          projectId={projectId}
          task={modalTask}
          columns={project?.columns ?? []}
          effortDoc={effortByTaskId[modalTask.id]}
          allTasks={allTasks}
          canUpdateTasks={canUpdateTasks}
          canUpdateProjects={canUpdateProjects}
          mirrorCustomFields={settings.mirrorCustomFields}
        />
      )}
    </div>
  );
}
