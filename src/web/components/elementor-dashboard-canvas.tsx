import { Badge, Button, Input } from "@kaneo/plugin-sdk/ui";
import { useToast, type PluginTask } from "@kaneo/plugin-sdk/web";
import { useMemo, useState } from "react";
import { generateBlockId, KPI_METRIC_OPTIONS } from "../../shared/dashboard-blocks.js";
import {
  BUILT_IN_STARTER_VIEWS,
  computeFlatWorklogs,
  computePivot,
  type PivotProjectInput,
  type PivotTaskInput,
  type WorkspaceLabelDTO,
} from "../../shared/pivot.js";
import type { TaskRelationDTO } from "../../shared/rollup.js";
import type {
  AgileSettings,
  DashboardLayoutRecord,
  DashboardRow,
  DashboardSlotItem,
  SavedQueryRecord,
  ShareVisibility,
  TaskEffortDocument,
  TimeoffRecord,
  VisualizationRecord,
  VizType,
} from "../../shared/schemas.js";
import {
  useAgileMutations,
  useTimeoffData,
  type WorkspaceMemberDTO,
} from "../hooks/use-agile-queries.js";
import { ModalDialog } from "./modal-dialog.js";
import { OptionPopover } from "./option-popover.js";
import { SharePicker, ShareVisibilityBadge } from "./share-picker.js";
import { exportPivotCsvFile } from "./pivot-table.js";
import { VizRenderer } from "./viz-renderer.js";
import { VIZ_TYPE_CATALOG } from "./visualizations-library-tab.js";

export type DashboardOperationalMetrics = {
  storyCompleted: number;
  storyTotal: number;
  totalPlanDays: number;
  totalActualDays: number;
  totalRemainingDays: number;
  totalWeeklyCap: number;
  totalWeeklyAssigned: number;
  totalWeeklyTimeoff: number;
  unassignedLoad: number;
  overloadedMembers: number;
  waitingLeaves: TimeoffRecord[];
  activeBlockers: Array<{
    projectId: string;
    projectName: string;
    task: PluginTask;
    note: string;
    actualDays: number;
    planDays: number;
  }>;
  storyHealth: Array<{
    projectId: string;
    story: PluginTask;
    completedCount: number;
    totalCount: number;
    planDays: number;
    actualDays: number;
  }>;
  memberSummaries: Array<{
    member: WorkspaceMemberDTO;
    weeklyCap: number;
    weeklyLoad: number;
    freeBuffer: number;
    overloaded: boolean;
  }>;
  totalLeafTasks: number;
  periodLabel?: string;
  isDateFiltered?: boolean;
};

const ROW_LAYOUT_PRESETS: readonly { label: string; spans: number[] }[] = [
  { label: "1 Col (100%)", spans: [12] },
  { label: "2 Cols (50 / 50)", spans: [6, 6] },
  { label: "3 Cols (33 / 33 / 33)", spans: [4, 4, 4] },
  { label: "4 Cols (25 / 25 / 25 / 25)", spans: [3, 3, 3, 3] },
  { label: "Sidebar Left (33 / 67)", spans: [4, 8] },
  { label: "Sidebar Right (67 / 33)", spans: [8, 4] },
] as const;

const COL_SPAN_CLASS: Record<number, string> = {
  1: "agile:lg:col-span-1",
  2: "agile:lg:col-span-2",
  3: "agile:lg:col-span-3",
  4: "agile:lg:col-span-4",
  5: "agile:lg:col-span-5",
  6: "agile:lg:col-span-6",
  7: "agile:lg:col-span-7",
  8: "agile:lg:col-span-8",
  9: "agile:lg:col-span-9",
  10: "agile:lg:col-span-10",
  11: "agile:lg:col-span-11",
  12: "agile:lg:col-span-12",
};

export function createDefaultElementorRows(): DashboardRow[] {
  return [
    {
      id: "row_kpi",
      columns: [
        { id: "col_k1", span: 3, items: [{ kind: "kpi", metricKey: "story_completion" }] },
        { id: "col_k2", span: 3, items: [{ kind: "kpi", metricKey: "effort_burn" }] },
        { id: "col_k3", span: 3, items: [{ kind: "kpi", metricKey: "team_capacity" }] },
        { id: "col_k4", span: 3, items: [{ kind: "kpi", metricKey: "attention_needed" }] },
      ],
    },
    {
      id: "row_initiatives_cat",
      columns: [
        {
          id: "col_init_cat",
          span: 12,
          items: [
            {
              kind: "query",
              queryId: "starter-initiative-by-category",
              vizType: "table",
              titleOverride: "Initiatives by Work Category",
            },
          ],
        },
      ],
    },
    {
      id: "row_category_charts",
      columns: [
        {
          id: "col_init_donut",
          span: 5,
          items: [
            {
              kind: "query",
              queryId: "starter-label-share",
              vizType: "donut",
              titleOverride: "Category Share",
            },
          ],
        },
        {
          id: "col_cat_bar",
          span: 7,
          items: [
            {
              kind: "query",
              queryId: "starter-label-share",
              vizType: "bar",
              titleOverride: "Effort by Category",
            },
          ],
        },
      ],
    },
    {
      id: "row_initiatives_member",
      columns: [
        {
          id: "col_init_mem",
          span: 12,
          items: [
            {
              kind: "query",
              queryId: "starter-initiative-by-assignee",
              vizType: "table",
              titleOverride: "Initiatives by Member",
            },
          ],
        },
      ],
    },
    {
      id: "row_sheet1",
      columns: [
        {
          id: "col_s1_full",
          span: 12,
          items: [
            {
              kind: "query",
              queryId: "starter-capacity-by-label",
              vizType: "table",
              titleOverride: "Resource Capacity by Category",
            },
          ],
        },
      ],
    },
    {
      id: "row_sheet2",
      columns: [
        {
          id: "col_s2",
          span: 12,
          items: [{ kind: "query", queryId: "starter-weekly-plan-vs-actual", vizType: "table" }],
        },
      ],
    },
    {
      id: "row_ops",
      title: "Operations",
      columns: [
        {
          id: "col_op1",
          span: 6,
          items: [
            { kind: "op", opType: "capacity" },
            { kind: "op", opType: "story_health" },
          ],
        },
        {
          id: "col_op2",
          span: 6,
          items: [
            { kind: "op", opType: "blockers" },
            { kind: "op", opType: "leave_queue" },
          ],
        },
      ],
    },
  ];
}

function createBlankDashboardRows(): DashboardRow[] {
  return [
    {
      id: generateBlockId("row"),
      title: "Section 1",
      columns: [
        { id: generateBlockId("col"), span: 6, items: [] },
        { id: generateBlockId("col"), span: 6, items: [] },
      ],
    },
  ];
}

function QueryItemRenderer({
  queryId,
  vizType,
  titleOverride,
  editMode,
  onRemove,
  options,
  savedQueries,
  workspaceId,
  projects,
  pivotTasks,
  relationsByProjectId,
  effortByTaskId,
  workspaceLabels,
  members,
  settings,
  localToday,
  weekStartsOn,
  globalDateRange,
}: {
  queryId: string;
  vizType: VizType;
  titleOverride?: string;
  editMode: boolean;
  onRemove: () => void;
  options?: { accentColor?: string; showLegend?: boolean; showValues?: boolean; limit?: number };
  savedQueries: SavedQueryRecord[];
  workspaceId: string;
  projects: PivotProjectInput[];
  pivotTasks: PivotTaskInput[];
  relationsByProjectId: Record<string, TaskRelationDTO[]>;
  effortByTaskId: Record<string, TaskEffortDocument>;
  workspaceLabels: WorkspaceLabelDTO[];
  members: WorkspaceMemberDTO[];
  settings: AgileSettings;
  localToday: string;
  weekStartsOn: 0 | 1 | 2 | 3 | 4 | 5 | 6;
  globalDateRange?: { from: string | null; to: string | null; isFiltered: boolean };
}) {
  const starter = BUILT_IN_STARTER_VIEWS.find((s) => s.id === queryId);
  const saved = savedQueries.find((q) => q.id === queryId);
  const resolved = saved ?? starter;
  const baseConfig = resolved?.config ?? BUILT_IN_STARTER_VIEWS[0]!.config;
  const config = useMemo(() => {
    if (!globalDateRange?.isFiltered) return baseConfig;
    return {
      ...baseConfig,
      filters: {
        ...baseConfig.filters,
        from: globalDateRange.from,
        to: globalDateRange.to,
      },
    };
  }, [baseConfig, globalDateRange?.isFiltered, globalDateRange?.from, globalDateRange?.to]);
  const title = titleOverride || resolved?.name || "Query";
  const isTable = vizType === "table" || vizType === "flat";
  const supportsExport = Boolean(resolved) && (isTable || vizType === "stacked_bar");

  const timeoffQuery = useTimeoffData(
    workspaceId,
    config.filters.from ?? localToday,
    config.filters.to ?? localToday,
  );

  const result = useMemo(() => {
    const input = {
      config,
      projects,
      tasks: pivotTasks,
      relationsByProjectId,
      effortByTaskId,
      workspaceLabels,
      members: members.map((m) => ({ id: m.id, name: m.name, role: m.role })),
      leaves: timeoffQuery.data?.entries ?? [],
      holidays: timeoffQuery.data?.holidays ?? [],
      workingDays: settings.workingDays,
      dailyCapacityDays: settings.dailyCapacityDays,
      today: localToday,
      weekStartsOn,
    };
    return config.mode === "flat_worklog"
      ? computeFlatWorklogs(input)
      : computePivot(input);
  }, [
    config,
    projects,
    pivotTasks,
    relationsByProjectId,
    effortByTaskId,
    workspaceLabels,
    members,
    timeoffQuery.data,
    settings.workingDays,
    settings.dailyCapacityDays,
    localToday,
    weekStartsOn,
  ]);

  return (
    <>
      <div
        className={`agile:flex agile:items-center agile:justify-between agile:gap-2 ${
          isTable ? "agile:px-4 agile:py-3" : "agile:mb-3"
        }`}
      >
        <div className="agile:flex agile:min-w-0 agile:items-center agile:gap-1.5">
          {editMode && (
            <span aria-hidden="true" className="agile:select-none agile:text-muted-foreground">
              ⋮⋮
            </span>
          )}
          <h3 className="agile:truncate agile:text-sm agile:font-medium">{title}</h3>
        </div>
        <div className="agile:flex agile:shrink-0 agile:items-center agile:gap-1">
          {supportsExport && (
            <Button
              type="button"
              size="xs"
              variant="outline"
              onClick={() => exportPivotCsvFile(result, title)}
            >
              Export CSV
            </Button>
          )}
          {editMode && (
            <Button type="button" size="xs" variant="ghost" onClick={onRemove}>
              ×
            </Button>
          )}
        </div>
      </div>
      {!resolved ? (
        <p className={`agile:text-xs agile:text-muted-foreground ${isTable ? "agile:px-4 agile:pb-4" : ""}`}>
          Referenced query ({queryId}) is missing or not shared with you.
        </p>
      ) : (
        <div className={isTable ? "" : ""}>
          <VizRenderer
            vizType={vizType}
            result={result}
            config={config}
            title={title}
            options={options}
            hideExport={true}
            embedded={isTable}
          />
        </div>
      )}
    </>
  );
}

export type ElementorDashboardCanvasProps = {
  workspaceId: string;
  currentUserId: string | null;
  canShareWorkspace: boolean;
  canUpdateTasks: boolean;
  isAdmin: boolean;
  isAuthorizedApprover: boolean;
  decidePending: boolean;
  pluginId: string;
  dashboards: DashboardLayoutRecord[];
  savedQueries: SavedQueryRecord[];
  visualizations: VisualizationRecord[];
  projects: PivotProjectInput[];
  pivotTasks: PivotTaskInput[];
  relationsByProjectId: Record<string, TaskRelationDTO[]>;
  effortByTaskId: Record<string, TaskEffortDocument>;
  workspaceLabels: WorkspaceLabelDTO[];
  members: WorkspaceMemberDTO[];
  settings: AgileSettings;
  localToday: string;
  weekStartsOn: 0 | 1 | 2 | 3 | 4 | 5 | 6;
  workspaceComplete: boolean;
  metrics: DashboardOperationalMetrics;
  globalDateRange?: { from: string | null; to: string | null; isFiltered: boolean };
  onDecideLeave: (leaveId: string, decision: "approved" | "rejected") => void;
  onNavigate: (path: string) => void;
  onGoToLibrary: (tab: "queries" | "visualizations") => void;
};

type DragPayload = {
  fromRowIdx: number;
  fromColIdx: number;
  fromItemIdx: number;
};

export function ElementorDashboardCanvas({
  workspaceId,
  currentUserId,
  canShareWorkspace,
  canUpdateTasks,
  isAdmin,
  isAuthorizedApprover,
  decidePending,
  pluginId,
  dashboards,
  savedQueries,
  visualizations,
  projects,
  pivotTasks,
  relationsByProjectId,
  effortByTaskId,
  workspaceLabels,
  members,
  settings,
  localToday,
  weekStartsOn,
  workspaceComplete,
  metrics,
  globalDateRange,
  onDecideLeave,
  onNavigate,
  onGoToLibrary,
}: ElementorDashboardCanvasProps) {
  const toast = useToast();
  const mutations = useAgileMutations({ workspaceId });

  const [activeDashId, setActiveDashId] = useState<string>("default");
  const [dashName, setDashName] = useState<string>("Initiatives Overview");
  const [visibility, setVisibility] = useState<ShareVisibility>("personal");
  const [sharedUserIds, setSharedUserIds] = useState<string[]>([]);
  const [rows, setRows] = useState<DashboardRow[]>(() => createDefaultElementorRows());
  const [editMode, setEditMode] = useState(false);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [slotPickerTarget, setSlotPickerTarget] = useState<{
    rowIdx: number;
    colIdx: number;
  } | null>(null);
  const [dragItem, setDragItem] = useState<DragPayload | null>(null);
  const [dropTarget, setDropTarget] = useState<{ rowIdx: number; colIdx: number } | null>(null);

  const selectDashboard = (id: string) => {
    setActiveDashId(id);
    if (id === "default") {
      setDashName("Initiatives Overview");
      setVisibility("personal");
      setSharedUserIds([]);
      setRows(createDefaultElementorRows());
      setEditMode(false);
      return;
    }
    const found = dashboards.find((d) => d.id === id);
    if (!found) return;
    setDashName(found.name);
    setVisibility(found.visibility);
    setSharedUserIds(found.sharedUserIds);
    setRows(found.rows);
    setEditMode(false);
  };

  const handleNewDashboard = () => {
    setActiveDashId("new");
    setDashName("New Dashboard");
    setVisibility("personal");
    setSharedUserIds([]);
    setRows(createBlankDashboardRows());
    setEditMode(true);
  };

  const canSaveActive = useMemo(() => {
    if (activeDashId === "default" || activeDashId === "new") return true;
    const rec = dashboards.find((d) => d.id === activeDashId);
    if (!rec) return false;
    return isAdmin || rec.ownerUserId === currentUserId;
  }, [activeDashId, dashboards, isAdmin, currentUserId]);

  const handleSaveDashboard = async (asNew = false) => {
    const trimmed = dashName.trim() || "Untitled Dashboard";
    try {
      if (asNew || activeDashId === "default" || activeDashId === "new") {
        const res = await mutations.createDashboard.mutateAsync({
          name:
            asNew && activeDashId !== "default" && activeDashId !== "new"
              ? `${trimmed} (Copy)`
              : trimmed,
          visibility,
          sharedUserIds,
          rows,
        });
        setActiveDashId(res.dashboard.id);
        setDashName(res.dashboard.name);
        setEditMode(false);
        toast.success("Dashboard saved");
      } else {
        await mutations.updateDashboard.mutateAsync({
          dashId: activeDashId,
          name: trimmed,
          visibility,
          sharedUserIds,
          rows,
        });
        toast.success("Dashboard updated");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save dashboard");
    }
  };

  const handleDeleteDashboard = async () => {
    if (activeDashId === "default" || activeDashId === "new") return;
    try {
      await mutations.deleteDashboard.mutateAsync(activeDashId);
      selectDashboard("default");
      toast.success("Dashboard deleted");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete dashboard");
    }
  };

  const addRow = (spans: number[]) => {
    setRows((prev) => [
      ...prev,
      {
        id: generateBlockId("row"),
        title: `Section ${prev.length + 1}`,
        columns: spans.map((span) => ({
          id: generateBlockId("col"),
          span,
          items: [],
        })),
      },
    ]);
  };

  const changeRowPreset = (rowIdx: number, spans: number[]) => {
    setRows((prev) =>
      prev.map((row, rIdx) => {
        if (rIdx !== rowIdx) return row;
        const allItems = row.columns.flatMap((c) => c.items);
        const nextCols = spans.map((span, idx) => ({
          id: row.columns[idx]?.id ?? generateBlockId("col"),
          span,
          items: [] as DashboardSlotItem[],
        }));
        allItems.forEach((item, i) => {
          const targetCol = nextCols[i % nextCols.length]!;
          targetCol.items.push(item);
        });
        return { ...row, columns: nextCols };
      }),
    );
  };

  const moveRow = (rowIdx: number, delta: -1 | 1) => {
    const target = rowIdx + delta;
    if (target < 0 || target >= rows.length) return;
    setRows((prev) => {
      const next = [...prev];
      const [moved] = next.splice(rowIdx, 1);
      if (!moved) return prev;
      next.splice(target, 0, moved);
      return next;
    });
  };

  const removeRow = (rowIdx: number) => {
    setRows((prev) => prev.filter((_, idx) => idx !== rowIdx));
  };

  const addItemToSlot = (rowIdx: number, colIdx: number, item: DashboardSlotItem) => {
    setRows((prev) =>
      prev.map((row, rIdx) => {
        if (rIdx !== rowIdx) return row;
        return {
          ...row,
          columns: row.columns.map((col, cIdx) =>
            cIdx === colIdx ? { ...col, items: [...col.items, item] } : col,
          ),
        };
      }),
    );
    setSlotPickerTarget(null);
  };

  const removeItemFromSlot = (rowIdx: number, colIdx: number, itemIdx: number) => {
    setRows((prev) =>
      prev.map((row, rIdx) => {
        if (rIdx !== rowIdx) return row;
        return {
          ...row,
          columns: row.columns.map((col, cIdx) =>
            cIdx === colIdx
              ? { ...col, items: col.items.filter((_, i) => i !== itemIdx) }
              : col,
          ),
        };
      }),
    );
  };

  const moveDraggedItem = (toRowIdx: number, toColIdx: number) => {
    if (!dragItem) return;
    if (dragItem.fromRowIdx === toRowIdx && dragItem.fromColIdx === toColIdx) {
      setDragItem(null);
      setDropTarget(null);
      return;
    }
    setRows((prev) => {
      const next = prev.map((r) => ({
        ...r,
        columns: r.columns.map((c) => ({ ...c, items: [...c.items] })),
      }));
      const sourceItems = next[dragItem.fromRowIdx]?.columns[dragItem.fromColIdx]?.items;
      const targetItems = next[toRowIdx]?.columns[toColIdx]?.items;
      if (!sourceItems || !targetItems) return prev;
      const [moved] = sourceItems.splice(dragItem.fromItemIdx, 1);
      if (!moved) return prev;
      targetItems.push(moved);
      return next;
    });
    setDragItem(null);
    setDropTarget(null);
  };

  const renderSlotItem = (item: DashboardSlotItem, onRemove: () => void) => {
    if (item.kind === "viz") {
      const viz = visualizations.find((v) => v.id === item.vizId);
      if (!viz) {
        return {
          selfHeader: false,
          title: item.titleOverride ?? "Missing Visualization",
          badge: "Viz",
          body: (
            <p className="agile:text-xs agile:text-muted-foreground">
              Visualization not found or not shared with you.
            </p>
          ),
        };
      }
      const title = item.titleOverride || viz.name;
      return {
        selfHeader: true,
        flushTable: viz.vizType === "table" || viz.vizType === "flat",
        title,
        body: (
          <QueryItemRenderer
            queryId={viz.queryId}
            vizType={viz.vizType}
            titleOverride={title}
            editMode={editMode}
            onRemove={onRemove}
            options={viz.options}
            savedQueries={savedQueries}
            workspaceId={workspaceId}
            projects={projects}
            pivotTasks={pivotTasks}
            relationsByProjectId={relationsByProjectId}
            effortByTaskId={effortByTaskId}
            workspaceLabels={workspaceLabels}
            members={members}
            settings={settings}
            localToday={localToday}
            weekStartsOn={weekStartsOn}
            globalDateRange={globalDateRange}
          />
        ),
      };
    }

    if (item.kind === "query") {
      const label =
        item.titleOverride ||
        savedQueries.find((q) => q.id === item.queryId)?.name ||
        BUILT_IN_STARTER_VIEWS.find((s) => s.id === item.queryId)?.name ||
        "Query";
      return {
        selfHeader: true,
        flushTable: item.vizType === "table" || item.vizType === "flat",
        title: label,
        body: (
          <QueryItemRenderer
            queryId={item.queryId}
            vizType={item.vizType}
            titleOverride={label}
            editMode={editMode}
            onRemove={onRemove}
            savedQueries={savedQueries}
            workspaceId={workspaceId}
            projects={projects}
            pivotTasks={pivotTasks}
            relationsByProjectId={relationsByProjectId}
            effortByTaskId={effortByTaskId}
            workspaceLabels={workspaceLabels}
            members={members}
            settings={settings}
            localToday={localToday}
            weekStartsOn={weekStartsOn}
            globalDateRange={globalDateRange}
          />
        ),
      };
    }

    if (item.kind === "kpi") {
      const opt = KPI_METRIC_OPTIONS.find((o) => o.key === item.metricKey);
      const completionPct =
        metrics.storyTotal > 0 ? Math.round((metrics.storyCompleted / metrics.storyTotal) * 100) : 0;
      const burnPct =
        metrics.totalPlanDays > 0
          ? Math.round((metrics.totalActualDays / metrics.totalPlanDays) * 100)
          : 0;
      const attentionCount =
        metrics.overloadedMembers + metrics.waitingLeaves.length + metrics.activeBlockers.length;
      let val = "";
      let sub = "";
      let titleText = item.titleOverride || opt?.label || "KPI";
      switch (item.metricKey) {
        case "story_completion":
          val = `${metrics.storyCompleted}/${metrics.storyTotal}`;
          sub = `${completionPct}% completed`;
          break;
        case "effort_burn":
          titleText = item.titleOverride || "Effort (Plan / Actual)";
          val = `${metrics.totalPlanDays.toFixed(1)}d / ${metrics.totalActualDays.toFixed(1)}d`;
          sub = `${burnPct}% burned`;
          break;
        case "team_capacity":
          titleText = item.titleOverride || "Team Capacity";
          val = `${metrics.totalWeeklyAssigned.toFixed(1)}d / ${metrics.totalWeeklyCap.toFixed(1)}d`;
          sub = metrics.periodLabel ?? `${settings.dailyCapacityDays.toFixed(1)}d/day baseline`;
          break;
        case "attention_needed":
          val = String(attentionCount);
          sub = `${metrics.overloadedMembers} over · ${metrics.waitingLeaves.length} leave · ${metrics.activeBlockers.length} blocker`;
          break;
        case "total_logged":
          val = `${metrics.totalActualDays.toFixed(1)}d`;
          sub = metrics.isDateFiltered ? "Logged in range" : "Total logged MD";
          break;
        case "total_plan":
          val = `${metrics.totalPlanDays.toFixed(1)}d`;
          sub = metrics.isDateFiltered ? "Planned in range" : "Total planned MD";
          break;
        case "total_remaining":
          val = `${metrics.totalRemainingDays.toFixed(1)}d`;
          sub = "Open remaining MD";
          break;
        case "total_timeoff":
          val = `${metrics.totalWeeklyTimeoff.toFixed(1)}d`;
          sub = metrics.periodLabel ?? "Approved leave";
          break;
      }
      return {
        title: titleText,
        body: (
          <div>
            <div className="agile:font-mono agile:text-2xl agile:font-semibold agile:tracking-tight agile:tabular-nums">
              {val}
            </div>
            <div className="agile:mt-0.5 agile:text-xs agile:text-muted-foreground">{sub}</div>
          </div>
        ),
      };
    }

    // Operational widgets
    if (item.opType === "capacity") {
      return {
        title: item.titleOverride || "Team Capacity",
        body: (
          <div className="agile:space-y-2.5">
            {metrics.memberSummaries.map((s) => {
              const ratio = s.weeklyCap > 0 ? Math.min(100, (s.weeklyLoad / s.weeklyCap) * 100) : 100;
              return (
                <div key={s.member.id} className="agile:space-y-1 agile:text-xs">
                  <div className="agile:flex agile:items-center agile:justify-between">
                    <span className="agile:font-medium">{s.member.name}</span>
                    <span className="agile:font-mono agile:text-[11px] agile:tabular-nums agile:text-muted-foreground">
                      {s.weeklyLoad.toFixed(1)} / {s.weeklyCap.toFixed(1)}d
                    </span>
                  </div>
                  <div className="agile:h-1.5 agile:w-full agile:overflow-hidden agile:rounded-full agile:bg-muted">
                    <div
                      className={`agile:h-full ${s.overloaded ? "agile:bg-destructive" : "agile:bg-foreground/70"}`}
                      style={{ width: `${ratio}%` }}
                    />
                  </div>
                </div>
              );
            })}
            {workspaceComplete && metrics.overloadedMembers > 0 && (
              <p className="agile:pt-0.5 agile:text-[11px] agile:text-warning-foreground">
                {metrics.overloadedMembers} overloaded {metrics.overloadedMembers === 1 ? "member" : "members"} in {metrics.periodLabel ?? "current window"}.
              </p>
            )}
          </div>
        ),
      };
    }

    if (item.opType === "blockers") {
      return {
        title: item.titleOverride || "Active Blockers",
        badge: metrics.activeBlockers.length > 0 ? String(metrics.activeBlockers.length) : undefined,
        body:
          metrics.activeBlockers.length === 0 ? (
            <p className="agile:text-xs agile:text-muted-foreground">No active blockers.</p>
          ) : (
            <div className="agile:space-y-1.5">
              {metrics.activeBlockers.map(({ projectId, projectName, task, note }) => (
                <button
                  key={task.id}
                  type="button"
                  onClick={() =>
                    onNavigate(
                      `/dashboard/workspace/${workspaceId}/project/${projectId}/plugin/${pluginId}/agile-tree`,
                    )
                  }
                  className="agile:block agile:w-full agile:cursor-pointer agile:rounded-md agile:border agile:border-border agile:bg-background agile:p-2.5 agile:text-left agile:text-xs agile:transition-colors agile:hover:border-destructive/40"
                >
                  <div className="agile:flex agile:items-center agile:justify-between agile:gap-2">
                    <span className="agile:truncate agile:font-medium">{task.title}</span>
                    <Badge variant="destructive" size="sm">
                      {projectName}
                    </Badge>
                  </div>
                  {note && (
                    <p className="agile:mt-0.5 agile:line-clamp-2 agile:text-muted-foreground">
                      {note}
                    </p>
                  )}
                </button>
              ))}
            </div>
          ),
      };
    }

    if (item.opType === "leave_queue") {
      return {
        title: item.titleOverride || "Leave Queue",
        badge: metrics.waitingLeaves.length > 0 ? String(metrics.waitingLeaves.length) : undefined,
        body:
          metrics.waitingLeaves.length === 0 ? (
            <p className="agile:text-xs agile:text-muted-foreground">No pending leave requests.</p>
          ) : (
            <div className="agile:space-y-1.5">
              {metrics.waitingLeaves.map((leave) => (
                <div
                  key={leave.id}
                  className="agile:flex agile:items-center agile:justify-between agile:gap-2 agile:rounded agile:border agile:border-border/70 agile:px-2.5 agile:py-1.5 agile:text-xs"
                >
                  <div>
                    <div className="agile:font-medium">{leave.memberName}</div>
                    <div className="agile:font-mono agile:text-[10px] agile:text-muted-foreground">
                      {leave.startDate} → {leave.endDate}
                    </div>
                  </div>
                  {canUpdateTasks && isAuthorizedApprover && (
                    <div className="agile:flex agile:items-center agile:gap-1">
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        disabled={decidePending}
                        onClick={() => onDecideLeave(leave.id, "rejected")}
                      >
                        Reject
                      </Button>
                      <Button
                        type="button"
                        size="xs"
                        disabled={decidePending}
                        onClick={() => onDecideLeave(leave.id, "approved")}
                      >
                        Approve
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          ),
      };
    }

    return {
      title: item.titleOverride || "Story Health",
      body:
        metrics.storyHealth.length === 0 ? (
          <p className="agile:text-xs agile:text-muted-foreground">No parent stories in range.</p>
        ) : (
          <div className="agile:space-y-1.5">
            {metrics.storyHealth.slice(0, 8).map((sh) => (
              <div
                key={sh.story.id}
                className="agile:flex agile:items-center agile:justify-between agile:gap-2 agile:text-xs"
              >
                <span className="agile:truncate agile:font-medium">{sh.story.title}</span>
                <span className="agile:shrink-0 agile:font-mono agile:text-[11px] agile:tabular-nums agile:text-muted-foreground">
                  {sh.completedCount}/{sh.totalCount} · {sh.planDays.toFixed(1)}/{sh.actualDays.toFixed(1)}d
                </span>
              </div>
            ))}
          </div>
        ),
    };
  };

  return (
    <div className="agile:space-y-4" data-testid="elementor-dashboard-canvas">
      {/* Multi-Dashboard Switcher & Elementor Controls */}
      <div className="agile:flex agile:flex-wrap agile:items-center agile:justify-between agile:gap-2 agile:rounded-md agile:border agile:border-border agile:bg-card agile:px-3 agile:py-2">
        <div className="agile:flex agile:flex-wrap agile:items-center agile:gap-2">
          <OptionPopover
            ariaLabel="Select Dashboard Layout"
            value={activeDashId}
            size="xs"
            menuWidth={240}
            searchable={dashboards.length >= 4}
            searchPlaceholder="Find dashboard..."
            options={[
              { value: "default", label: "Initiatives Overview", hint: "Default" },
              ...(activeDashId === "new"
                ? [
                    {
                      value: "new",
                      label: dashName.trim() || "New Dashboard",
                      hint: "Unsaved",
                    },
                  ]
                : []),
              ...dashboards.map((d) => ({
                value: d.id,
                label: d.name,
                hint: d.visibility,
              })),
            ]}
            onChange={(val) => selectDashboard(val)}
            className="agile:min-w-[210px]"
          />

          <Button
            type="button"
            size="xs"
            variant="outline"
            data-testid="new-dashboard-btn"
            onClick={handleNewDashboard}
          >
            + New Dashboard
          </Button>

          {editMode && (
            <Input
              aria-label="Dashboard Name"
              type="text"
              maxLength={80}
              value={dashName}
              onChange={(e) => setDashName(e.target.value)}
              className="agile:h-7 agile:w-48 agile:text-xs"
            />
          )}

          {activeDashId !== "default" && (
            <ShareVisibilityBadge visibility={visibility} sharedUserIds={sharedUserIds} />
          )}
        </div>

        <div className="agile:flex agile:flex-wrap agile:items-center agile:gap-1.5">
          {activeDashId === "new" && (
            <Button
              type="button"
              size="xs"
              variant="ghost"
              onClick={() => selectDashboard("default")}
            >
              Cancel
            </Button>
          )}
          <Button
            type="button"
            size="xs"
            variant={editMode ? "default" : "outline"}
            onClick={() => setEditMode((v) => !v)}
          >
            {editMode ? "Done Editing" : "Edit Layout"}
          </Button>
          <Button
            type="button"
            size="xs"
            variant="outline"
            onClick={() => setShareModalOpen(true)}
          >
            Share
          </Button>
          <Button
            type="button"
            size="xs"
            disabled={
              !canSaveActive ||
              mutations.createDashboard.isPending ||
              mutations.updateDashboard.isPending
            }
            onClick={() => void handleSaveDashboard(false)}
          >
            {activeDashId === "new"
              ? "Create Layout"
              : activeDashId === "default"
                ? "Save As Layout"
                : "Save Layout"}
          </Button>
          {activeDashId !== "default" && activeDashId !== "new" && canSaveActive && (
            <Button
              type="button"
              size="xs"
              variant="outline"
              onClick={() => void handleSaveDashboard(true)}
            >
              Save Copy
            </Button>
          )}
          {activeDashId !== "default" && activeDashId !== "new" && canSaveActive && (
            <Button
              type="button"
              size="xs"
              variant="destructive-outline"
              onClick={() => void handleDeleteDashboard()}
            >
              Delete
            </Button>
          )}
        </div>
      </div>

      {/* Elementor-Style Rows & Columns */}
      <div className="agile:space-y-4">
        {rows.map((row, rowIdx) => (
          <section
            key={row.id}
            data-testid={`dashboard-row-${row.id}`}
            className={`agile:space-y-2.5 agile:rounded-md ${
              editMode ? "agile:border agile:border-dashed agile:border-foreground/30 agile:bg-muted/10 agile:p-3" : ""
            }`}
          >
            {(editMode || row.title) && (
              <div className="agile:flex agile:flex-wrap agile:items-center agile:justify-between agile:gap-2">
                {editMode ? (
                  <Input
                    aria-label="Row title"
                    type="text"
                    value={row.title ?? ""}
                    placeholder="Section heading"
                    onChange={(e) =>
                      setRows((prev) =>
                        prev.map((r, i) =>
                          i === rowIdx ? { ...r, title: e.target.value } : r,
                        ),
                      )
                    }
                    className="agile:h-7 agile:w-56 agile:text-xs agile:font-semibold"
                  />
                ) : (
                  <h2 className="agile:text-xs agile:font-medium agile:text-muted-foreground">
                    {row.title}
                  </h2>
                )}

                {editMode && (
                  <div className="agile:flex agile:flex-wrap agile:items-center agile:gap-1">
                    {ROW_LAYOUT_PRESETS.map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => changeRowPreset(rowIdx, preset.spans)}
                        className="agile:cursor-pointer agile:rounded agile:border agile:border-border agile:bg-background agile:px-1.5 agile:py-0.5 agile:font-mono agile:text-[10px] agile:hover:bg-muted"
                      >
                        {preset.spans.join(":")}
                      </button>
                    ))}
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      disabled={rowIdx === 0}
                      onClick={() => moveRow(rowIdx, -1)}
                    >
                      ↑
                    </Button>
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      disabled={rowIdx === rows.length - 1}
                      onClick={() => moveRow(rowIdx, 1)}
                    >
                      ↓
                    </Button>
                    <Button
                      type="button"
                      size="xs"
                      variant="ghost"
                      onClick={() => removeRow(rowIdx)}
                    >
                      Remove Row
                    </Button>
                  </div>
                )}
              </div>
            )}

            <div className="agile:grid agile:grid-cols-1 agile:gap-3 agile:lg:grid-cols-12">
              {row.columns.map((col, colIdx) => {
                const isDropOver =
                  dropTarget?.rowIdx === rowIdx && dropTarget?.colIdx === colIdx;
                return (
                  <div
                    key={col.id}
                    onDragOver={(e) => {
                      if (!dragItem) return;
                      e.preventDefault();
                      setDropTarget({ rowIdx, colIdx });
                    }}
                    onDragLeave={() => {
                      if (isDropOver) setDropTarget(null);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      moveDraggedItem(rowIdx, colIdx);
                    }}
                    className={`agile:flex agile:flex-col agile:gap-3 agile:rounded-md ${
                      COL_SPAN_CLASS[col.span] ?? "agile:lg:col-span-12"
                    } ${
                          editMode
                            ? `agile:min-h-[100px] agile:border agile:border-dashed agile:p-2 ${
                                isDropOver
                                  ? "agile:border-info agile:bg-info/10"
                                  : "agile:border-border/80"
                              }`
                            : ""
                    }`}
                  >
                    {col.items.map((item, itemIdx) => {
                      const onRemove = () => removeItemFromSlot(rowIdx, colIdx, itemIdx);
                      const rendered = renderSlotItem(item, onRemove);
                      return (
                        <article
                          key={`${col.id}:${itemIdx}`}
                          draggable={editMode}
                          onDragStart={() =>
                            setDragItem({ fromRowIdx: rowIdx, fromColIdx: colIdx, fromItemIdx: itemIdx })
                          }
                          onDragEnd={() => {
                            setDragItem(null);
                            setDropTarget(null);
                          }}
                          className={`agile:rounded-md agile:border agile:border-border agile:bg-card ${
                            rendered.flushTable ? "agile:overflow-hidden" : "agile:p-4"
                          } ${editMode ? "agile:cursor-grab agile:active:cursor-grabbing" : ""}`}
                        >
                          {!rendered.selfHeader && (
                            <div className="agile:mb-2 agile:flex agile:items-center agile:justify-between agile:gap-2">
                              <div className="agile:flex agile:min-w-0 agile:items-center agile:gap-1.5">
                                {editMode && (
                                  <span
                                    aria-hidden="true"
                                    className="agile:select-none agile:text-muted-foreground"
                                  >
                                    ⋮⋮
                                  </span>
                                )}
                                <h3 className="agile:truncate agile:text-xs agile:font-medium agile:text-muted-foreground">
                                  {rendered.title}
                                </h3>
                                {rendered.badge && (
                                  <Badge variant="outline" size="sm">
                                    {rendered.badge}
                                  </Badge>
                                )}
                              </div>
                              {editMode && (
                                <Button
                                  type="button"
                                  size="xs"
                                  variant="ghost"
                                  onClick={onRemove}
                                >
                                  ×
                                </Button>
                              )}
                            </div>
                          )}
                          {rendered.body}
                        </article>
                      );
                    })}

                    {editMode && (
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        className="agile:w-full agile:border-dashed"
                        onClick={() => setSlotPickerTarget({ rowIdx, colIdx })}
                      >
                        + Add Card
                      </Button>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        ))}

        {/* Elementor Add Row Bar */}
        {editMode && (
          <div className="agile:flex agile:flex-wrap agile:items-center agile:justify-center agile:gap-2 agile:rounded-md agile:border agile:border-dashed agile:border-border agile:bg-muted/10 agile:p-4 agile:text-xs">
            <span className="agile:font-medium agile:text-muted-foreground">+ Add Row:</span>
            {ROW_LAYOUT_PRESETS.map((preset) => (
              <Button
                key={preset.label}
                type="button"
                size="xs"
                variant="outline"
                onClick={() => addRow(preset.spans)}
              >
                {preset.label}
              </Button>
            ))}
          </div>
        )}
      </div>

      {/* Share Modal */}
      <ModalDialog
        open={shareModalOpen}
        onClose={() => setShareModalOpen(false)}
        title="Share Dashboard Layout"
        size="md"
      >
        <div className="agile:space-y-4">
          <SharePicker
            visibility={visibility}
            sharedUserIds={sharedUserIds}
            members={members}
            canShareWorkspace={canShareWorkspace}
            onChange={({ visibility: v, sharedUserIds: ids }) => {
              setVisibility(v);
              setSharedUserIds(ids);
            }}
          />
          <div className="agile:flex agile:justify-end agile:gap-2">
            <Button
              type="button"
              size="sm"
              onClick={() => {
                setShareModalOpen(false);
                void handleSaveDashboard(false);
              }}
            >
              Save &amp; Apply Sharing
            </Button>
          </div>
        </div>
      </ModalDialog>

      {/* Slot Card Picker Modal */}
      <ModalDialog
        open={Boolean(slotPickerTarget)}
        onClose={() => setSlotPickerTarget(null)}
        title="Add Card to Column"
        size="2xl"
        dataTestId="slot-picker-modal"
      >
        {slotPickerTarget ? (
          <div className="agile:space-y-4">

            {/* Library Visualizations */}
            <div className="agile:space-y-1.5">
              <div className="agile:flex agile:items-center agile:justify-between agile:text-xs agile:font-semibold agile:text-muted-foreground">
                <span>Saved Visualizations ({visualizations.length})</span>
                <button
                  type="button"
                  onClick={() => {
                    setSlotPickerTarget(null);
                    onGoToLibrary("visualizations");
                  }}
                  className="agile:cursor-pointer agile:underline"
                >
                  Open Visualizations Library
                </button>
              </div>
              {visualizations.length === 0 ? (
                <p className="agile:text-xs agile:text-muted-foreground">
                  No saved visualizations yet. You can add a Query or KPI directly below.
                </p>
              ) : (
                <div className="agile:grid agile:grid-cols-1 agile:gap-1.5 agile:sm:grid-cols-2">
                  {visualizations.map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() =>
                        addItemToSlot(slotPickerTarget.rowIdx, slotPickerTarget.colIdx, {
                          kind: "viz",
                          vizId: v.id,
                        })
                      }
                      className="agile:flex agile:cursor-pointer agile:items-center agile:justify-between agile:rounded agile:border agile:border-border agile:p-2.5 agile:text-left agile:text-xs agile:hover:bg-muted/40"
                    >
                      <span className="agile:font-medium">{v.name}</span>
                      <Badge variant="outline" size="sm">
                        {v.vizType}
                      </Badge>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Quick Queries */}
            <div className="agile:space-y-1.5">
              <div className="agile:flex agile:items-center agile:justify-between agile:text-xs agile:font-semibold agile:text-muted-foreground">
                <span>Queries (Quick Visualization)</span>
                <button
                  type="button"
                  onClick={() => {
                    setSlotPickerTarget(null);
                    onGoToLibrary("queries");
                  }}
                  className="agile:cursor-pointer agile:underline"
                >
                  Open Queries Library
                </button>
              </div>
              <div className="agile:space-y-1.5">
                {[...BUILT_IN_STARTER_VIEWS, ...savedQueries].map((q) => (
                  <div
                    key={q.id}
                    className="agile:flex agile:flex-wrap agile:items-center agile:justify-between agile:gap-2 agile:rounded agile:border agile:border-border/70 agile:p-2 agile:text-xs"
                  >
                    <span className="agile:font-medium">{q.name}</span>
                    <div className="agile:flex agile:flex-wrap agile:items-center agile:gap-1">
                      {VIZ_TYPE_CATALOG.filter((vt) =>
                        ["table", "bar", "column", "donut", "progress", "kpi"].includes(vt.type),
                      ).map((vt) => (
                        <Button
                          key={vt.type}
                          type="button"
                          size="xs"
                          variant="outline"
                          onClick={() =>
                            addItemToSlot(slotPickerTarget.rowIdx, slotPickerTarget.colIdx, {
                              kind: "query",
                              queryId: q.id,
                              vizType: vt.type,
                            })
                          }
                        >
                          {vt.label.split(" ")[0]}
                        </Button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* KPIs & Operational Widgets */}
            <div className="agile:grid agile:grid-cols-1 agile:gap-3 agile:sm:grid-cols-2">
              <div className="agile:space-y-1.5">
                <div className="agile:text-xs agile:font-semibold agile:text-muted-foreground">
                  KPI Cards
                </div>
                {KPI_METRIC_OPTIONS.map((k) => (
                  <button
                    key={k.key}
                    type="button"
                    onClick={() =>
                      addItemToSlot(slotPickerTarget.rowIdx, slotPickerTarget.colIdx, {
                        kind: "kpi",
                        metricKey: k.key,
                      })
                    }
                    className="agile:block agile:w-full agile:cursor-pointer agile:rounded agile:border agile:border-border/70 agile:px-2.5 agile:py-1.5 agile:text-left agile:text-xs agile:hover:bg-muted/40"
                  >
                    {k.label}
                  </button>
                ))}
              </div>
              <div className="agile:space-y-1.5">
                <div className="agile:text-xs agile:font-semibold agile:text-muted-foreground">
                  Operational Widgets
                </div>
                {(
                  [
                    { type: "capacity", label: "Effective Team Capacity" },
                    { type: "blockers", label: "Active Blockers" },
                    { type: "leave_queue", label: "Leave Approval Queue" },
                    { type: "story_health", label: "Story Health Roll-up" },
                  ] as const
                ).map((op) => (
                  <button
                    key={op.type}
                    type="button"
                    onClick={() =>
                      addItemToSlot(slotPickerTarget.rowIdx, slotPickerTarget.colIdx, {
                        kind: "op",
                        opType: op.type,
                      })
                    }
                    className="agile:block agile:w-full agile:cursor-pointer agile:rounded agile:border agile:border-border/70 agile:px-2.5 agile:py-1.5 agile:text-left agile:text-xs agile:hover:bg-muted/40"
                  >
                    {op.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : null}
      </ModalDialog>
    </div>
  );
}
