import { Badge, Button, Skeleton } from "@kaneo/plugin-sdk/ui";
import { useT, type WorkspacePageProps } from "@kaneo/plugin-sdk/web";
import { useMemo, useState } from "react";
import { todayLocal } from "../../shared/dates.js";
import {
  buildDirectTaskLabelsMap,
  normalizeLabelName,
  resolveTaskLabelsForSet,
} from "../../shared/pivot.js";
import { computeStoryRollups } from "../../shared/rollup.js";
import {
  INITIAL_WORKSPACE_PROJECT_BATCH,
  useWorkspaceCapabilities,
  useWorkspaceLabels,
  useWorkspaceMembers,
  useWorkspaceProjectBundles,
} from "../hooks/use-agile-queries.js";
import { HybridTimelineGrid } from "./agile-timeline-view.js";
import { MultiSelectDropdown } from "./multi-select-dropdown.js";

export function HybridTimelinePage({ workspaceId }: WorkspacePageProps) {
  const t = useT();
  const [projectLimit, setProjectLimit] = useState(INITIAL_WORKSPACE_PROJECT_BATCH);
  const [selectedProjectIds, setSelectedProjectIds] = useState<string[]>([]);
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);
  const [selectedLabelNames, setSelectedLabelNames] = useState<string[]>([]);

  const bundles = useWorkspaceProjectBundles(
    workspaceId,
    projectLimit,
    selectedProjectIds.length > 0 ? selectedProjectIds : undefined,
  );
  const labelsQuery = useWorkspaceLabels(workspaceId);
  const membersQuery = useWorkspaceMembers(workspaceId);
  const capsQuery = useWorkspaceCapabilities(workspaceId);

  const workspaceLabels = labelsQuery.data?.labels ?? [];
  const members = membersQuery.data ?? [];
  const nonViewerMembers = useMemo(() => members.filter((m) => m.role !== "viewer"), [members]);

  // Deduplicated normalized label choices
  const normalizedLabelChoices = useMemo(() => {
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

  const directLabelsByTaskId = useMemo(
    () => buildDirectTaskLabelsMap(workspaceLabels),
    [workspaceLabels],
  );
  const localToday = todayLocal();

  // Build parentsByChild per project for label inheritance filtering
  const parentsByChildAll = useMemo(() => {
    const combined = new Map<string, string[]>();
    for (const b of bundles.bundles) {
      const r = computeStoryRollups({
        allTasks: b.tasks,
        relations: b.relations,
        effortByTaskId: b.effortByTaskId,
        finalStatusSlugs: b.finalStatusSlugs,
        todayDate: localToday,
      });
      for (const [childId, parents] of r.parentsByChild.entries()) {
        combined.set(childId, parents);
      }
    }
    return combined;
  }, [bundles.bundles, localToday]);

  const isFiltered =
    selectedProjectIds.length > 0 ||
    selectedMemberIds.length > 0 ||
    selectedLabelNames.length > 0;

  const filteredTasks = useMemo(() => {
    const memberSet = new Set(selectedMemberIds);
    const labelSet = new Set(selectedLabelNames.map(normalizeLabelName));

    return bundles.tasks.filter((task) => {
      if (selectedProjectIds.length > 0 && !selectedProjectIds.includes(task.projectId)) {
        return false;
      }
      if (memberSet.size > 0) {
        const assignedMatch = Boolean(task.assigneeId && memberSet.has(task.assigneeId));
        const doc = bundles.effortByTaskId[task.id];
        const worklogMatch = Boolean(
          doc?.worklogs &&
            Object.values(doc.worklogs).some((byUser) =>
              Object.keys(byUser).some((uid) => memberSet.has(uid)),
            ),
        );
        if (!assignedMatch && !worklogMatch) return false;
      }
      if (labelSet.size > 0) {
        const resolved = resolveTaskLabelsForSet(
          task.id,
          labelSet,
          directLabelsByTaskId,
          parentsByChildAll,
          true,
        );
        if (resolved.length === 0) return false;
      }
      return true;
    });
  }, [
    bundles.tasks,
    bundles.effortByTaskId,
    selectedProjectIds,
    selectedMemberIds,
    selectedLabelNames,
    directLabelsByTaskId,
    parentsByChildAll,
  ]);

  if (bundles.isLoading && bundles.loadedProjects.length === 0) {
    return (
      <div
        className="agile:space-y-3 agile:px-4 agile:py-4 agile:sm:px-6"
        data-testid="timeline-worklog-loading"
      >
        <Skeleton className="agile:h-10 agile:w-full" />
        <Skeleton className="agile:h-64 agile:w-full" />
      </div>
    );
  }

  if (bundles.error) {
    return (
      <div className="agile:flex agile:flex-col agile:items-center agile:gap-2 agile:p-8 agile:text-sm">
        <p>Failed to load workspace projects for Timeline &amp; Worklog.</p>
        <Button type="button" size="sm" variant="outline" onClick={() => void bundles.refetch()}>
          {t("common.retry")}
        </Button>
      </div>
    );
  }

  return (
    <div
      className="agile:space-y-2.5 agile:px-4 agile:py-3.5 agile:text-sm agile:sm:px-6"
      data-testid="hybrid-timeline-page"
    >
      {/* Row 1: Compact Workspace Title + Reusable Multi-Select Filters */}
      <div className="agile:flex agile:flex-wrap agile:items-center agile:justify-between agile:gap-2">
        <div className="agile:flex agile:items-center agile:gap-2">
          <h1 className="agile:text-xl agile:font-semibold agile:leading-7 agile:tracking-tight">
            {t("pages.timelineWorklog.title")}
          </h1>
          {bundles.partialScope && (
            <Badge variant="outline" size="sm">
              {t("dashboard.partialScope")}
            </Badge>
          )}
        </div>

        <div className="agile:flex agile:flex-wrap agile:items-center agile:gap-1.5">
          <MultiSelectDropdown
            label="Projects"
            testId="filter-projects"
            align="right"
            options={bundles.allProjects.map((p) => ({
              value: p.id,
              label: p.name,
              meta: p.slug.toUpperCase(),
            }))}
            selected={selectedProjectIds}
            onChange={setSelectedProjectIds}
          />
          {nonViewerMembers.length > 0 && (
            <MultiSelectDropdown
              label="Members"
              testId="filter-members"
              align="right"
              options={nonViewerMembers.map((m) => ({
                value: m.id,
                label: m.name,
              }))}
              selected={selectedMemberIds}
              onChange={setSelectedMemberIds}
            />
          )}
          {normalizedLabelChoices.length > 0 && (
            <MultiSelectDropdown
              label="Tags"
              testId="filter-tags"
              align="right"
              options={normalizedLabelChoices.map((lbl) => ({
                value: lbl.key,
                label: lbl.display,
              }))}
              selected={selectedLabelNames}
              onChange={setSelectedLabelNames}
            />
          )}
          {isFiltered && (
            <Button
              type="button"
              size="xs"
              variant="ghost"
              onClick={() => {
                setSelectedProjectIds([]);
                setSelectedMemberIds([]);
                setSelectedLabelNames([]);
              }}
            >
              Clear
            </Button>
          )}
          {bundles.hasMoreProjects && (
            <Button
              type="button"
              size="xs"
              variant="outline"
              className="agile:min-h-[44px] agile:sm:min-h-[28px]"
              onClick={() => setProjectLimit((prev) => prev + INITIAL_WORKSPACE_PROJECT_BATCH)}
            >
              {t("dashboard.loadRemaining")} (+{INITIAL_WORKSPACE_PROJECT_BATCH})
            </Button>
          )}
        </div>
      </div>

      <HybridTimelineGrid
        scope="workspace"
        workspaceId={workspaceId}
        projects={bundles.loadedProjects}
        tasks={filteredTasks}
        allTasks={bundles.tasks}
        relationsByProjectId={bundles.relationsByProjectId}
        effortByTaskId={bundles.effortByTaskId}
        columnsByProjectId={bundles.columnsByProjectId}
        workspaceLabels={workspaceLabels}
        members={members}
        capabilities={capsQuery.data}
        truncated={bundles.anySummaryTruncated}
        workspaceComplete={bundles.workspaceComplete}
        isFiltered={isFiltered}
      />
    </div>
  );
}
