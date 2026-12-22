import { Badge, Button, Input, Label, Skeleton } from "@kaneo/plugin-sdk/ui";
import {
  usePlugin,
  useProject,
  useT,
  useTask,
  useTasks,
  useToast,
  type TaskPanelProps,
} from "@kaneo/plugin-sdk/web";
import { useState } from "react";
import { todayLocal } from "../../shared/dates.js";
import {
  computeStoryRollups,
  computeTaskActualDays,
  normalizeTaskWorklogs,
} from "../../shared/rollup.js";
import { getEffectivePlanUpdatedAt, sanitizeAgileSettings } from "../../shared/schemas.js";
import {
  useAgileMutations,
  useProjectRelations,
  useProjectSummary,
  useWorkspaceCapabilities,
  useWorkspaceMembers,
} from "../hooks/use-agile-queries.js";
import { DailyUpdateModal } from "./daily-update-modal.js";

export function TaskEffortPanel({ workspaceId, projectId, taskId }: TaskPanelProps) {
  const t = useT();
  const toast = useToast();
  const plugin = usePlugin();
  const settings = sanitizeAgileSettings(plugin.settings);

  const taskQuery = useTask(taskId);
  const tasksQuery = useTasks(projectId);
  const projectQuery = useProject(projectId);
  const relationsQuery = useProjectRelations(projectId);
  const membersQuery = useWorkspaceMembers(workspaceId);
  const capsQuery = useWorkspaceCapabilities(workspaceId);
  const allTasks = tasksQuery.data ?? [];
  const summaryQuery = useProjectSummary(
    workspaceId,
    projectId,
    allTasks.map((item) => item.id),
  );

  const [modalOpen, setModalOpen] = useState(false);
  const [planDraft, setPlanDraft] = useState<string | null>(null);

  const isLoading =
    taskQuery.isLoading ||
    tasksQuery.isLoading ||
    projectQuery.isLoading ||
    relationsQuery.isLoading ||
    summaryQuery.isLoading;

  const project = projectQuery.data;
  const finalStatusSlugs = new Set(
    (project?.columns ?? []).filter((c) => c.isFinal).map((c) => c.slug),
  );
  const canUpdateTasks = Boolean(capsQuery.data?.updateTasks);
  const canUpdateProjects = Boolean(capsQuery.data?.updateProjects);
  const canManageSettings = Boolean(capsQuery.data?.manageSettings);

  const mutations = useAgileMutations({
    workspaceId,
    projectId,
    allTasks,
    finalStatusSlugs,
    mirrorCustomFields: settings.mirrorCustomFields,
    canUpdateProjects,
  });

  if (isLoading) {
    return (
      <div className="agile:space-y-2 agile:py-2">
        <Skeleton className="agile:h-6 agile:w-40" />
        <Skeleton className="agile:h-12 agile:w-full" />
      </div>
    );
  }

  if (taskQuery.error || summaryQuery.error || !taskQuery.data) {
    return (
      <div className="agile:flex agile:items-center agile:justify-between agile:rounded-md agile:border agile:border-border agile:p-3 agile:text-xs">
        <span>Failed to load effort data.</span>
        <Button type="button" size="xs" variant="outline" onClick={() => void summaryQuery.refetch()}>
          {t("common.retry")}
        </Button>
      </div>
    );
  }

  const task = taskQuery.data;
  const effortByTaskId = summaryQuery.data?.tasks ?? {};
  const effortDoc = effortByTaskId[taskId];
  const rollups = computeStoryRollups({
    allTasks,
    relations: relationsQuery.data ?? [],
    effortByTaskId,
    finalStatusSlugs,
    todayDate: todayLocal(),
  });
  const node = rollups.nodeByTaskId.get(taskId);
  const isParent = Boolean(node?.rollup.isParentRollup);
  const legacyDirectDays = Math.max(
    effortDoc?.planDays ?? 0,
    computeTaskActualDays(effortDoc),
  );

  const handleSavePlan = async () => {
    if (!canUpdateTasks || planDraft === null) return;
    const val = Math.min(365, Math.max(0, Number(planDraft) || 0));
    try {
      await mutations.putEffort.mutateAsync({
        taskId,
        planDays: val,
        expectedUpdatedAt: getEffectivePlanUpdatedAt(effortDoc),
      });
      setPlanDraft(null);
      toast.success(t("common.save"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update Plan (d)");
    }
  };

  const handleQuickLog = async (delta: number) => {
    if (!canUpdateTasks) return;
    try {
      await mutations.patchDaily.mutateAsync({
        taskId,
        date: todayLocal(),
        deltaActualDays: delta,
      });
      toast.success(delta > 0 ? t("tree.quickLog") : "-0.5d");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to quick-log");
    }
  };

  const members = membersQuery.data ?? [];
  const memberNameById = new Map(members.map((m) => [m.id, m.name]));
  const normalizedWorklogs = normalizeTaskWorklogs(effortDoc);
  const recentRows = Object.entries(normalizedWorklogs)
    .flatMap(([date, byUser]) =>
      Object.entries(byUser).map(([userId, entry]) => ({
        key: `${date}:${userId}`,
        date,
        userId,
        memberName: memberNameById.get(userId) ?? userId,
        entry,
      })),
    )
    .sort((a, b) => b.date.localeCompare(a.date) || a.memberName.localeCompare(b.memberName));

  const leafPlan = effortDoc?.planDays ?? 0;
  const leafActual = computeTaskActualDays(effortDoc);
  const leafBurnPct = leafPlan > 0 ? Math.round((leafActual / leafPlan) * 100) : 0;

  return (
    <div className="agile:space-y-3 agile:py-1 agile:text-sm">
      {isParent && node ? (
        <div className="agile:space-y-2">
          <div className="agile:flex agile:flex-wrap agile:items-center agile:justify-between agile:gap-2 agile:rounded-md agile:border agile:border-border agile:bg-muted/15 agile:p-3 agile:text-xs">
            <div className="agile:space-y-0.5">
              <div className="agile:font-medium">
                Auto Roll-up Effort ({node.rollup.totalCount} Subtasks)
              </div>
              <div className="agile:font-mono agile:tabular-nums agile:text-muted-foreground">
                {t("common.plan")}: <strong>{node.rollup.planDays.toFixed(2)}d</strong> ·{" "}
                {t("common.actual")}: <strong>{node.rollup.actualDays.toFixed(2)}d</strong>
                {node.rollup.planDays > 0 &&
                  ` (${Math.round((node.rollup.actualDays / node.rollup.planDays) * 100)}% burned)`}
              </div>
            </div>
            <div className="agile:flex agile:items-center agile:gap-1.5">
              <Badge variant="secondary">
                {node.rollup.completedCount}/{node.rollup.totalCount}
              </Badge>
              <Badge variant={settings.mirrorCustomFields ? "secondary" : "outline"} size="sm">
                Mirror: {settings.mirrorCustomFields ? "ON" : "OFF"}
              </Badge>
              {node.rollup.hasActiveBlocker && (
                <Badge variant="destructive">{t("common.blocker")}</Badge>
              )}
            </div>
          </div>
          {legacyDirectDays > 0 && (
            <p className="agile:rounded agile:border agile:border-border agile:bg-muted/30 agile:px-2.5 agile:py-1.5 agile:text-xs agile:text-muted-foreground">
              {t("tree.legacyEffortNotice", { days: legacyDirectDays.toFixed(2) })}
            </p>
          )}
        </div>
      ) : (
        <div className="agile:space-y-3">
          <div className="agile:flex agile:flex-wrap agile:items-center agile:justify-between agile:gap-2 agile:rounded-md agile:border agile:border-border agile:bg-muted/15 agile:px-3 agile:py-2 agile:text-xs">
            <div className="agile:font-mono agile:tabular-nums">
              {t("common.plan")}: <strong>{leafPlan.toFixed(1)}d</strong> · {t("common.actual")}:{" "}
              <strong>{leafActual.toFixed(1)}d</strong>
              {leafPlan > 0 && (
                <span className="agile:text-muted-foreground"> ({leafBurnPct}% burned)</span>
              )}
            </div>
            <Badge variant={settings.mirrorCustomFields ? "secondary" : "outline"} size="sm">
              Mirror: {settings.mirrorCustomFields ? "ON" : "OFF"}
            </Badge>
          </div>

          <div className="agile:flex agile:flex-wrap agile:items-end agile:gap-2">
            <div className="agile:w-28 agile:space-y-1">
              <Label htmlFor="agile-panel-plan">{t("common.plan")}</Label>
              <Input
                id="agile-panel-plan"
                type="number"
                min={0}
                max={365}
                step={0.25}
                disabled={!canUpdateTasks}
                value={planDraft ?? String(effortDoc?.planDays ?? 0)}
                onChange={(e) => setPlanDraft(e.target.value)}
              />
            </div>
            {canUpdateTasks && (
              <>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={planDraft === null || mutations.putEffort.isPending}
                  onClick={handleSavePlan}
                >
                  {t("common.save")}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={mutations.patchDaily.isPending || leafActual <= 0}
                  onClick={() => void handleQuickLog(-0.5)}
                >
                  -0.5d
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={mutations.patchDaily.isPending}
                  onClick={() => void handleQuickLog(0.5)}
                >
                  {t("tree.quickLog")}
                </Button>
                <Button type="button" size="sm" onClick={() => setModalOpen(true)}>
                  {t("tree.logToday")}
                </Button>
              </>
            )}
          </div>

          {recentRows.length > 0 && (
            <div className="agile:space-y-1.5" data-testid="panel-worklog-list">
              {recentRows.slice(0, 8).map(({ key, date, memberName, entry }) => (
                <div
                  key={key}
                  className={`agile:space-y-1 agile:rounded-md agile:border agile:px-3 agile:py-2 agile:text-xs ${
                    entry.isBlocker
                      ? "agile:border-destructive/40 agile:bg-destructive/10"
                      : "agile:border-border agile:bg-card"
                  }`}
                >
                  <div className="agile:flex agile:items-center agile:justify-between agile:gap-2">
                    <div className="agile:flex agile:items-center agile:gap-1.5">
                      <span className="agile:font-mono agile:font-medium agile:tabular-nums">
                        {date}
                      </span>
                      <Badge variant="outline" size="sm">
                        {memberName}
                      </Badge>
                    </div>
                    <div className="agile:flex agile:items-center agile:gap-1.5">
                      {entry.isBlocker && <Badge variant="destructive">{t("common.blocker")}</Badge>}
                      <span className="agile:font-mono agile:tabular-nums">
                        {entry.actualDays.toFixed(2)}d
                      </span>
                    </div>
                  </div>
                  {entry.note && <p className="agile:text-muted-foreground">{entry.note}</p>}
                </div>
              ))}
            </div>
          )}

          <DailyUpdateModal
            open={modalOpen}
            onClose={() => setModalOpen(false)}
            workspaceId={workspaceId}
            projectId={projectId}
            task={task}
            columns={project?.columns ?? []}
            effortDoc={effortDoc}
            allTasks={allTasks}
            canUpdateTasks={canUpdateTasks}
            canUpdateProjects={canUpdateProjects}
            mirrorCustomFields={settings.mirrorCustomFields}
            members={members}
            canManageSettings={canManageSettings}
          />
        </div>
      )}
    </div>
  );
}
