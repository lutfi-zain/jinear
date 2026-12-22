import { BUILT_IN_STARTER_VIEWS } from "./pivot.js";
import {
  savedViewConfigSchema,
  type SavedViewConfig,
} from "./schemas.js";

export type DashboardBlockType =
  | "pivot"
  | "kpi"
  | "capacity"
  | "blockers"
  | "leave_queue"
  | "story_health";

export type DashboardBlockWidth = "quarter" | "half" | "full";
export type DashboardChartType = "table" | "bar";

export type KpiMetricKey =
  | "story_completion"
  | "effort_burn"
  | "team_capacity"
  | "attention_needed"
  | "total_logged"
  | "total_plan"
  | "total_remaining"
  | "total_timeoff";

export const KPI_METRIC_OPTIONS: readonly {
  key: KpiMetricKey;
  label: string;
  description: string;
}[] = [
  { key: "story_completion", label: "Story Completion", description: "Completed vs total story subtasks" },
  { key: "effort_burn", label: "Effort Plan vs Actual", description: "Total estimated vs logged MD across tasks" },
  { key: "team_capacity", label: "Effective Team Capacity", description: "Assigned load vs available capacity this week" },
  { key: "attention_needed", label: "Attention Needed", description: "Overloaded members, pending leave, and blockers" },
  { key: "total_logged", label: "Total Logged (MD)", description: "Sum of all logged worklog days" },
  { key: "total_plan", label: "Total Plan (MD)", description: "Sum of all planned effort days" },
  { key: "total_remaining", label: "Total Remaining (MD)", description: "Sum of remaining days on open tasks" },
  { key: "total_timeoff", label: "Total Time-Off (MD)", description: "Approved leave days in current week" },
] as const;

export type DashboardBlock = {
  id: string;
  type: DashboardBlockType;
  title: string;
  width: DashboardBlockWidth;
  chartType?: DashboardChartType;
  pivotConfig?: SavedViewConfig;
  kpiMetric?: KpiMetricKey;
  sourcePresetId?: string;
};

export type DashboardBlockTemplate = {
  templateId: string;
  category: "query" | "kpi" | "operational";
  type: DashboardBlockType;
  title: string;
  description: string;
  width: DashboardBlockWidth;
  chartType?: DashboardChartType;
  pivotConfig?: SavedViewConfig;
  kpiMetric?: KpiMetricKey;
  sourcePresetId?: string;
};

export const DASHBOARD_BLOCKS_STORAGE_PREFIX = "agile:dashboard-blocks:v1:";
export const MAX_DASHBOARD_BLOCKS = 24;

export function clonePivotConfig(config: SavedViewConfig): SavedViewConfig {
  return {
    ...config,
    metrics: [...config.metrics],
    filters: {
      ...config.filters,
      projectIds: [...config.filters.projectIds],
      assigneeIds: [...config.filters.assigneeIds],
      statusSlugs: [...config.filters.statusSlugs],
      labelNames: [...config.filters.labelNames],
    },
    labelFilter: {
      names: [...config.labelFilter.names],
    },
  };
}

export function coerceValidPivotConfig(next: SavedViewConfig): SavedViewConfig {
  if (next.mode === "flat_worklog") {
    return {
      ...next,
      rows: "assignee",
      cols: "none",
      metrics: ["logged", "timeoff", "capacity_delta"],
    };
  }
  let rows = next.rows;
  let cols = next.cols;
  if ((rows as string) === (cols as string)) {
    cols = rows === "label" ? "month" : "label";
  }
  if (rows === "project_task" && cols === "project") {
    cols = "month";
  }
  const metrics = next.metrics.filter((m) => {
    if ((m === "timeoff" || m === "capacity_delta") && rows !== "assignee") return false;
    if ((m === "unscheduled" || m === "overdue") && cols !== "month" && cols !== "week") {
      return false;
    }
    return true;
  });
  if (metrics.length === 0) metrics.push("logged");
  if (rows === "assignee" && !metrics.includes("timeoff")) {
    metrics.push("timeoff", "capacity_delta");
  }
  if ((cols === "month" || cols === "week") && !metrics.includes("remaining")) {
    metrics.push("estimate", "remaining", "unscheduled", "overdue");
  }
  return {
    ...next,
    rows,
    cols,
    metrics: [...new Set(metrics)] as SavedViewConfig["metrics"],
  };
}

export function generateBlockId(prefix = "blk"): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

const STARTER_DESCRIPTIONS: Record<string, string> = {
  "starter-capacity-by-label": "Assignee × Label (Excel Sheet 1: MD logged, time-off, capacity delta)",
  "starter-weekly-plan-vs-actual": "Project / Task × Week (Excel Sheet 2: weekly burn & remaining)",
  "starter-leave-capacity-delta": "Assignee × Month (logged vs approved leave vs net capacity delta)",
  "starter-monthly-burn": "Project / Task × Month (monthly actuals, forecast & overdue)",
  "starter-monthly-timesheet": "Flat chronological worklog & time-off ledger with member totals",
  "starter-label-share": "Total logged effort share by standard work category",
  "starter-initiative-by-category": "Initiative / Story × Category (meeting pivot matrix: MD plan vs actual)",
  "starter-initiative-by-assignee": "Initiative / Story × Member (who is spending MD on each initiative)",
  "starter-project-by-category": "Project × Category (high-level portfolio allocation across 6 categories)",
};

export const DASHBOARD_BLOCK_TEMPLATES: readonly DashboardBlockTemplate[] = [
  ...BUILT_IN_STARTER_VIEWS.map((sv) => ({
    templateId: `query:${sv.id}`,
    category: "query" as const,
    type: "pivot" as const,
    title: sv.name,
    description: STARTER_DESCRIPTIONS[sv.id] ?? "Seeded pivot query block",
    width: "full" as const,
    chartType: "table" as const,
    pivotConfig: clonePivotConfig(sv.config),
    sourcePresetId: sv.id,
  })),
  {
    templateId: "query:custom",
    category: "query",
    type: "pivot",
    title: "Custom Pivot Query",
    description: "Start from a blank Project × Label query and customize any axis or filter",
    width: "half",
    chartType: "bar",
    pivotConfig: {
      mode: "pivot",
      rows: "project",
      cols: "label",
      metrics: ["logged", "estimate", "remaining"],
      filters: {
        projectIds: [],
        assigneeIds: [],
        statusSlugs: [],
        labelNames: [],
        from: null,
        to: null,
      },
      inheritParentLabels: true,
      labelFilter: { names: [] },
      includeTimeOffRows: true,
    },
  },
  {
    templateId: "kpi:metric",
    category: "kpi",
    type: "kpi",
    title: "KPI Metric Card",
    description: "Single headline metric card (Story Completion, Burn, Capacity, Blockers, or Totals)",
    width: "quarter",
    kpiMetric: "total_logged",
  },
  {
    templateId: "op:capacity",
    category: "operational",
    type: "capacity",
    title: "Effective Team Capacity",
    description: "Weekly member load bars with overload warning and free buffer badges",
    width: "half",
  },
  {
    templateId: "op:blockers",
    category: "operational",
    type: "blockers",
    title: "Active Blockers",
    description: "Tasks currently flagged as blockers with standup notes",
    width: "half",
  },
  {
    templateId: "op:leave_queue",
    category: "operational",
    type: "leave_queue",
    title: "Leave Approval Queue",
    description: "Pending time-off requests with one-click approve / reject",
    width: "half",
  },
  {
    templateId: "op:story_health",
    category: "operational",
    type: "story_health",
    title: "Story Health Roll-up",
    description: "Parent Story completion progress with rolled-up Plan / Actual days",
    width: "half",
  },
];

export function createBlockFromTemplate(template: DashboardBlockTemplate): DashboardBlock {
  return {
    id: generateBlockId(template.type),
    type: template.type,
    title: template.title,
    width: template.width,
    ...(template.type === "pivot"
      ? {
          chartType: template.chartType ?? "table",
          pivotConfig: clonePivotConfig(
            template.pivotConfig ?? BUILT_IN_STARTER_VIEWS[0]!.config,
          ),
          ...(template.sourcePresetId ? { sourcePresetId: template.sourcePresetId } : {}),
        }
      : {}),
    ...(template.type === "kpi"
      ? {
          kpiMetric: template.kpiMetric ?? "total_logged",
        }
      : {}),
  };
}

export function createDefaultDashboardBlocks(): DashboardBlock[] {
  const sheet1 = BUILT_IN_STARTER_VIEWS.find((v) => v.id === "starter-capacity-by-label")!;
  const sheet2 = BUILT_IN_STARTER_VIEWS.find((v) => v.id === "starter-weekly-plan-vs-actual")!;

  return [
    {
      id: "default_kpi_story",
      type: "kpi",
      title: "Story Completion",
      width: "quarter",
      kpiMetric: "story_completion",
    },
    {
      id: "default_kpi_effort",
      type: "kpi",
      title: "Effort Plan vs Actual",
      width: "quarter",
      kpiMetric: "effort_burn",
    },
    {
      id: "default_kpi_capacity",
      type: "kpi",
      title: "Effective Team Capacity",
      width: "quarter",
      kpiMetric: "team_capacity",
    },
    {
      id: "default_kpi_attention",
      type: "kpi",
      title: "Attention Needed",
      width: "quarter",
      kpiMetric: "attention_needed",
    },
    {
      id: "default_pivot_sheet1",
      type: "pivot",
      title: sheet1.name,
      width: "full",
      chartType: "table",
      pivotConfig: clonePivotConfig(sheet1.config),
      sourcePresetId: sheet1.id,
    },
    {
      id: "default_pivot_sheet2",
      type: "pivot",
      title: sheet2.name,
      width: "full",
      chartType: "table",
      pivotConfig: clonePivotConfig(sheet2.config),
      sourcePresetId: sheet2.id,
    },
    {
      id: "default_capacity",
      type: "capacity",
      title: "Effective Team Capacity",
      width: "half",
    },
    {
      id: "default_blockers",
      type: "blockers",
      title: "Active Blockers",
      width: "half",
    },
    {
      id: "default_leave_queue",
      type: "leave_queue",
      title: "Leave Approval Queue",
      width: "half",
    },
    {
      id: "default_story_health",
      type: "story_health",
      title: "Story Health Roll-up",
      width: "half",
    },
  ];
}

export function getDashboardBlocksStorageKey(workspaceId: string): string {
  return `${DASHBOARD_BLOCKS_STORAGE_PREFIX}${workspaceId}`;
}

const VALID_TYPES = new Set<DashboardBlockType>([
  "pivot",
  "kpi",
  "capacity",
  "blockers",
  "leave_queue",
  "story_health",
]);
const VALID_WIDTHS = new Set<DashboardBlockWidth>(["quarter", "half", "full"]);
const VALID_KPI_KEYS = new Set<KpiMetricKey>(KPI_METRIC_OPTIONS.map((o) => o.key));

export function loadDashboardBlocks(workspaceId: string): DashboardBlock[] {
  try {
    if (typeof window === "undefined" || !window.localStorage) {
      return createDefaultDashboardBlocks();
    }
    const raw = window.localStorage.getItem(getDashboardBlocksStorageKey(workspaceId));
    if (!raw) return createDefaultDashboardBlocks();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return createDefaultDashboardBlocks();

    const valid: DashboardBlock[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== "object") continue;
      const obj = item as Partial<DashboardBlock>;
      if (typeof obj.id !== "string" || !obj.id.trim()) continue;
      if (!obj.type || !VALID_TYPES.has(obj.type)) continue;
      const width: DashboardBlockWidth =
        obj.width && VALID_WIDTHS.has(obj.width) ? obj.width : "full";
      const title = typeof obj.title === "string" && obj.title.trim() ? obj.title.trim() : obj.type;

      if (obj.type === "pivot") {
        const cfgCheck = savedViewConfigSchema.safeParse(obj.pivotConfig);
        if (!cfgCheck.success) continue;
        valid.push({
          id: obj.id,
          type: "pivot",
          title,
          width,
          chartType: obj.chartType === "bar" ? "bar" : "table",
          pivotConfig: coerceValidPivotConfig(cfgCheck.data),
          ...(typeof obj.sourcePresetId === "string" ? { sourcePresetId: obj.sourcePresetId } : {}),
        });
      } else if (obj.type === "kpi") {
        valid.push({
          id: obj.id,
          type: "kpi",
          title,
          width,
          kpiMetric:
            obj.kpiMetric && VALID_KPI_KEYS.has(obj.kpiMetric) ? obj.kpiMetric : "total_logged",
        });
      } else {
        valid.push({
          id: obj.id,
          type: obj.type,
          title,
          width,
        });
      }
      if (valid.length >= MAX_DASHBOARD_BLOCKS) break;
    }

    return valid.length > 0 ? valid : createDefaultDashboardBlocks();
  } catch {
    return createDefaultDashboardBlocks();
  }
}

export function saveDashboardBlocks(workspaceId: string, blocks: DashboardBlock[]): boolean {
  try {
    if (typeof window === "undefined" || !window.localStorage) return false;
    window.localStorage.setItem(
      getDashboardBlocksStorageKey(workspaceId),
      JSON.stringify(blocks.slice(0, MAX_DASHBOARD_BLOCKS)),
    );
    return true;
  } catch {
    return false;
  }
}

export function resetDashboardBlocks(workspaceId: string): DashboardBlock[] {
  const defaults = createDefaultDashboardBlocks();
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.removeItem(getDashboardBlocksStorageKey(workspaceId));
    }
  } catch {
    // ignore storage failures
  }
  return defaults;
}
