import { computeDayEffectiveCapacity, distributePlanDaysOverSpan } from "./capacity.js";
import {
  addDaysUtc,
  addMonthsUtc,
  eachDayUtc,
  enumerateMonthPrefixes,
  extractCalendarDate,
  spanDaysInclusive,
  startOfMonthUtc,
  startOfWeekUtc,
  todayUtc,
  type Weekday,
} from "./dates.js";
import {
  computeStoryRollups,
  normalizeTaskWorklogs,
  roundCentiDays,
  type TaskRelationDTO,
} from "./rollup.js";
import {
  DEFAULT_DAILY_CAPACITY_DAYS,
  DEFAULT_WORKING_DAYS,
  type HolidayRecord,
  type SavedViewConfig,
  type TaskEffortDocument,
  type TimeoffRecord,
} from "./schemas.js";

export type WorkspaceLabelDTO = {
  id: string;
  name: string;
  color: string;
  taskId: string | null;
  workspaceId: string;
};

export type PivotProjectInput = {
  id: string;
  slug: string;
  name: string;
};

export type PivotMemberInput = {
  id: string;
  name: string;
  role: string;
};

export type PivotTaskInput = {
  id: string;
  projectId: string;
  number: number | null;
  title: string;
  status: string;
  isFinalStatus: boolean;
  archivedAt?: string | null;
  assigneeId: string | null;
  startDate: string | null;
  dueDate: string | null;
};

export type PivotColumnKind =
  | "label"
  | "assignee"
  | "month"
  | "week"
  | "project"
  | "overdue"
  | "unscheduled"
  | "beyond_window"
  | "unlabeled";

export type PivotColumn = {
  key: string;
  label: string;
  kind: PivotColumnKind;
};

export type PivotCell = {
  logged: number;
  forecast: number;
  estimate: number;
  remaining: number;
};

export type PivotSummary = {
  windowLogged: number;
  allTimeLogged: number;
  estimate: number;
  remaining: number;
  overrun: number;
  completedUnderrun: number;
  timeOff?: number;
  baselineWorkingDays?: number;
  netCapacity?: number;
  accounted?: number;
  capacityDelta?: number;
};

export type PivotRow = {
  key: string;
  label: string;
  parentKey?: string;
  parentLabel?: string;
  projectSlug?: string;
  taskKey?: string;
  cells: Record<string, PivotCell>;
  summary: PivotSummary;
};

export type PivotResult = {
  mode: "pivot";
  columns: PivotColumn[];
  rows: PivotRow[];
  fullTotals: PivotSummary;
  warnings: string[];
};

export type FlatWorklogMemberSummary = {
  userId: string;
  memberName: string;
  loggedDays: number;
  timeOffDays: number;
  baselineWorkingDays: number;
  netCapacityDays: number;
};

export type FlatWorklogEntry = {
  kind: "worklog" | "timeoff";
  date: string;
  projectSlug: string;
  taskKey: string;
  title: string;
  labels: string[];
  userId: string;
  memberName: string;
  days: number;
  note: string;
  isBlocker: boolean;
};

export type FlatWorklogResult = {
  mode: "flat_worklog";
  memberSummaries: FlatWorklogMemberSummary[];
  entries: FlatWorklogEntry[];
  fullTotals: PivotSummary;
  warnings: string[];
};

export type BuiltInStarterView = {
  id: string;
  name: string;
  isStarter: true;
  config: SavedViewConfig;
};

export const BUILT_IN_STARTER_VIEWS: readonly BuiltInStarterView[] = [
  {
    id: "starter-capacity-by-label",
    name: "Capacity by Label",
    isStarter: true,
    config: {
      mode: "pivot",
      rows: "assignee",
      cols: "label",
      metrics: ["logged", "timeoff", "capacity_delta"],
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
    id: "starter-monthly-burn",
    name: "Monthly Burn & Forecast",
    isStarter: true,
    config: {
      mode: "pivot",
      rows: "project_task",
      cols: "month",
      metrics: ["logged", "estimate", "remaining", "unscheduled", "overdue"],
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
    id: "starter-weekly-plan-vs-actual",
    name: "Weekly Plan vs Actual",
    isStarter: true,
    config: {
      mode: "pivot",
      rows: "project_task",
      cols: "week",
      metrics: ["logged", "estimate", "remaining", "unscheduled", "overdue"],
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
    id: "starter-leave-capacity-delta",
    name: "Leave & Capacity Delta",
    isStarter: true,
    config: {
      mode: "pivot",
      rows: "assignee",
      cols: "month",
      metrics: ["logged", "timeoff", "capacity_delta"],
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
    id: "starter-monthly-timesheet",
    name: "Monthly Timesheet",
    isStarter: true,
    config: {
      mode: "flat_worklog",
      rows: "assignee",
      cols: "none",
      metrics: ["logged", "timeoff", "capacity_delta"],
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
    id: "starter-label-share",
    name: "Category Share",
    isStarter: true,
    config: {
      mode: "pivot",
      rows: "label",
      cols: "none",
      metrics: ["logged"],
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
      includeTimeOffRows: false,
    },
  },
  {
    id: "starter-initiative-by-category",
    name: "Initiatives by Category",
    isStarter: true,
    config: {
      mode: "pivot",
      rows: "story",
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
      includeTimeOffRows: false,
    },
  },
  {
    id: "starter-initiative-by-assignee",
    name: "Initiatives by Member",
    isStarter: true,
    config: {
      mode: "pivot",
      rows: "story",
      cols: "assignee",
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
      includeTimeOffRows: false,
    },
  },
  {
    id: "starter-project-by-category",
    name: "Projects by Category",
    isStarter: true,
    config: {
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
      includeTimeOffRows: false,
    },
  },
] as const;

export type ComputePivotInput = {
  config: SavedViewConfig;
  projects: PivotProjectInput[];
  tasks: PivotTaskInput[];
  relationsByProjectId?: Record<string, TaskRelationDTO[]>;
  effortByTaskId: Record<string, TaskEffortDocument>;
  workspaceLabels: WorkspaceLabelDTO[];
  members: PivotMemberInput[];
  leaves: TimeoffRecord[];
  holidays: HolidayRecord[];
  workingDays?: Weekday[];
  dailyCapacityDays?: number;
  today?: string;
  weekStartsOn?: 0 | 1 | 2 | 3 | 4 | 5 | 6;
  extraWarnings?: string[];
};

export function endOfMonthUtc(dateStr: string): string {
  return addDaysUtc(addMonthsUtc(dateStr, 1), -1);
}

export function normalizeLabelName(name: string): string {
  return name.trim().toLowerCase();
}

export function buildCanonicalLabelMap(workspaceLabels: WorkspaceLabelDTO[]): Map<string, string> {
  const canonical = new Map<string, string>();
  // First pass: workspace-level definitions (taskId === null)
  for (const label of workspaceLabels) {
    if (label.taskId !== null) continue;
    const trimmed = label.name.trim();
    if (!trimmed) continue;
    const norm = trimmed.toLowerCase();
    if (!canonical.has(norm)) {
      canonical.set(norm, trimmed);
    }
  }
  // Second pass: task-attached labels (lexicographically smallest raw casing)
  const taskFallback = new Map<string, string>();
  for (const label of workspaceLabels) {
    if (label.taskId === null) continue;
    const trimmed = label.name.trim();
    if (!trimmed) continue;
    const norm = trimmed.toLowerCase();
    if (canonical.has(norm)) continue;
    const prev = taskFallback.get(norm);
    if (prev === undefined || trimmed.localeCompare(prev) < 0) {
      taskFallback.set(norm, trimmed);
    }
  }
  for (const [norm, display] of taskFallback) {
    canonical.set(norm, display);
  }
  return canonical;
}

export function buildDirectTaskLabelsMap(
  workspaceLabels: WorkspaceLabelDTO[],
): Map<string, Set<string>> {
  const map = new Map<string, Set<string>>();
  for (const label of workspaceLabels) {
    if (!label.taskId) continue;
    const norm = normalizeLabelName(label.name);
    if (!norm) continue;
    let set = map.get(label.taskId);
    if (!set) {
      set = new Set();
      map.set(label.taskId, set);
    }
    set.add(norm);
  }
  return map;
}

/**
 * Resolves normalized labels for a task against an optional `targetSet`.
 * Checks direct labels matching `targetSet` first; if none match and
 * `inheritParentLabels` is true, traverses `parentsByChild` via BFS
 * (nearest ancestor first; deterministic multi-parent order) until an
 * ancestor carries a label in `targetSet`. Unrelated direct tags never block
 * inheriting a parent's target label.
 */
export function resolveTaskLabelsForSet(
  taskId: string,
  targetSet: Set<string> | null,
  directByTaskId: Map<string, Set<string>>,
  parentsByChild: Map<string, string[]>,
  inheritParentLabels: boolean,
): string[] {
  const matchLabels = (id: string): string[] => {
    const direct = directByTaskId.get(id);
    if (!direct || direct.size === 0) return [];
    if (!targetSet) return [...direct].sort();
    const matched: string[] = [];
    for (const norm of direct) {
      if (targetSet.has(norm)) matched.push(norm);
    }
    return matched.sort();
  };

  const ownMatches = matchLabels(taskId);
  if (ownMatches.length > 0 || !inheritParentLabels) {
    return ownMatches;
  }

  const visited = new Set<string>([taskId]);
  let frontier = [...(parentsByChild.get(taskId) ?? [])];
  while (frontier.length > 0) {
    const nextFrontier: string[] = [];
    for (const ancestorId of frontier) {
      if (visited.has(ancestorId)) continue;
      visited.add(ancestorId);
      const hits = matchLabels(ancestorId);
      if (hits.length > 0) return hits;
      for (const p of parentsByChild.get(ancestorId) ?? []) {
        if (!visited.has(p)) nextFrontier.push(p);
      }
    }
    frontier = nextFrontier;
  }
  return [];
}

function minDateStr(a: string, b: string): string {
  return a <= b ? a : b;
}

function maxDateStr(a: string, b: string): string {
  return a >= b ? a : b;
}

export type ResolvedTimeWindow = {
  from: string;
  to: string;
  windowTruncated: boolean;
  horizonEnd: string;
};

export function resolvePivotTimeWindow(
  config: SavedViewConfig,
  today: string,
  earliestWorklogDate: string | null,
  latestForecastDate: string | null,
): ResolvedTimeWindow {
  const horizonEnd = endOfMonthUtc(addMonthsUtc(today, 24));
  const maxDays = config.cols === "week" ? 364 : 731;
  const cappedForecast =
    latestForecastDate !== null ? minDateStr(latestForecastDate, horizonEnd) : null;

  const { from: filterFrom, to: filterTo } = config.filters;
  let windowFrom: string;
  let windowTo: string;
  let windowTruncated = false;

  if (filterFrom !== null && filterTo !== null) {
    windowFrom = filterFrom;
    const maxAllowedTo = addDaysUtc(filterFrom, maxDays);
    if (filterTo > maxAllowedTo) {
      windowTo = maxAllowedTo;
      windowTruncated = true;
    } else {
      windowTo = filterTo;
    }
  } else if (filterFrom !== null && filterTo === null) {
    windowFrom = filterFrom;
    const rawTo = maxDateStr(
      maxDateStr(cappedForecast ?? endOfMonthUtc(today), endOfMonthUtc(today)),
      endOfMonthUtc(filterFrom),
    );
    const maxAllowedTo = addDaysUtc(filterFrom, maxDays);
    if (rawTo > maxAllowedTo) {
      windowTo = maxAllowedTo;
      windowTruncated = true;
    } else {
      windowTo = rawTo;
    }
  } else {
    // filterFrom === null
    windowTo =
      filterTo ?? maxDateStr(cappedForecast ?? endOfMonthUtc(today), endOfMonthUtc(today));
    const startOfToMonth = startOfMonthUtc(windowTo);
    const lowerCandidate = minDateStr(
      minDateStr(earliestWorklogDate ?? startOfToMonth, startOfMonthUtc(today)),
      startOfToMonth,
    );
    const minAllowedFrom = addDaysUtc(windowTo, -maxDays);
    if (lowerCandidate < minAllowedFrom) {
      windowFrom = minAllowedFrom;
      if (earliestWorklogDate !== null && earliestWorklogDate < windowFrom) {
        windowTruncated = true;
      }
    } else {
      windowFrom = lowerCandidate;
    }
  }

  return { from: windowFrom, to: windowTo, windowTruncated, horizonEnd };
}

export function resolveEffectiveCapacityWindow(
  config: SavedViewConfig,
  today: string,
  timeWindow?: { from: string; to: string } | null,
): { from: string; to: string } {
  if (config.mode === "pivot" && (config.cols === "month" || config.cols === "week") && timeWindow) {
    return { from: timeWindow.from, to: timeWindow.to };
  }
  const { from, to } = config.filters;
  if (from === null && to === null) {
    return { from: startOfMonthUtc(today), to: endOfMonthUtc(today) };
  }
  if (from !== null && to === null) {
    const rawTo = maxDateStr(from, endOfMonthUtc(today));
    return { from, to: minDateStr(rawTo, addDaysUtc(from, 731)) };
  }
  if (from === null && to !== null) {
    return { from: startOfMonthUtc(to), to };
  }
  return { from: from!, to: to! };
}

export function resolveTimeoffQueryWindow(
  config: SavedViewConfig,
  today: string,
  timeWindow?: { from: string; to: string } | null,
): { from: string; to: string } | null {
  const needsCapacity =
    config.mode === "flat_worklog" ||
    (config.rows === "assignee" &&
      (config.metrics.includes("timeoff") || config.metrics.includes("capacity_delta")));
  const needsFutureForecast =
    config.mode === "pivot" &&
    (config.cols === "month" || config.cols === "week") &&
    Boolean(timeWindow && timeWindow.to >= today);

  if (!needsCapacity && !needsFutureForecast) return null;
  if (needsCapacity && needsFutureForecast) {
    const cap = resolveEffectiveCapacityWindow(config, today, timeWindow);
    return {
      from: minDateStr(cap.from, today),
      to: maxDateStr(cap.to, timeWindow!.to),
    };
  }
  if (needsCapacity) {
    return resolveEffectiveCapacityWindow(config, today, timeWindow);
  }
  return { from: today, to: timeWindow!.to };
}

function emptyCell(): PivotCell {
  return { logged: 0, forecast: 0, estimate: 0, remaining: 0 };
}

function emptySummary(): PivotSummary {
  return {
    windowLogged: 0,
    allTimeLogged: 0,
    estimate: 0,
    remaining: 0,
    overrun: 0,
    completedUnderrun: 0,
  };
}

function addToCell(target: PivotCell, patch: Partial<PivotCell>): void {
  if (patch.logged) target.logged = roundCentiDays(target.logged + patch.logged);
  if (patch.forecast) target.forecast = roundCentiDays(target.forecast + patch.forecast);
  if (patch.estimate) target.estimate = roundCentiDays(target.estimate + patch.estimate);
  if (patch.remaining) target.remaining = roundCentiDays(target.remaining + patch.remaining);
}

function buildPerProjectLeafData(input: {
  tasks: PivotTaskInput[];
  relationsByProjectId: Record<string, TaskRelationDTO[]>;
  effortByTaskId: Record<string, TaskEffortDocument>;
  today: string;
}): {
  leafTasks: PivotTaskInput[];
  parentsByChild: Map<string, string[]>;
} {
  const tasksByProject = new Map<string, PivotTaskInput[]>();
  for (const t of input.tasks) {
    if (t.archivedAt) continue;
    let list = tasksByProject.get(t.projectId);
    if (!list) {
      list = [];
      tasksByProject.set(t.projectId, list);
    }
    list.push(t);
  }

  const leafTasks: PivotTaskInput[] = [];
  const parentsByChild = new Map<string, string[]>();

  for (const [projectId, projTasks] of tasksByProject) {
    const relations = input.relationsByProjectId[projectId] ?? [];
    const finalStatusSlugs = new Set<string>();
    for (const t of projTasks) {
      if (t.isFinalStatus) finalStatusSlugs.add(t.status);
    }
    const rollup = computeStoryRollups({
      allTasks: projTasks,
      relations,
      effortByTaskId: input.effortByTaskId,
      finalStatusSlugs,
      todayDate: input.today,
    });
    for (const [childId, parents] of rollup.parentsByChild) {
      parentsByChild.set(childId, parents);
    }
    for (const t of projTasks) {
      if (rollup.allLeafTaskIds.has(t.id)) {
        leafTasks.push(t);
      }
    }
  }

  return { leafTasks, parentsByChild };
}

function normalizeStartDue(task: PivotTaskInput): { startDate: string; dueDate: string } | null {
  const start = extractCalendarDate(task.startDate);
  const due = extractCalendarDate(task.dueDate);
  if (!start && !due) return null;
  if (!start && due) return { startDate: due, dueDate: due };
  if (start && !due) return { startDate: start, dueDate: start };
  if (start! > due!) return { startDate: due!, dueDate: start! };
  return { startDate: start!, dueDate: due! };
}

function enumerateWeekStarts(
  from: string,
  to: string,
  weekStartsOn: 0 | 1 | 2 | 3 | 4 | 5 | 6,
): string[] {
  if (from > to) return [];
  const first = startOfWeekUtc(from, weekStartsOn);
  const last = startOfWeekUtc(to, weekStartsOn);
  const weeks: string[] = [];
  let cursor = first;
  while (cursor <= last) {
    weeks.push(cursor);
    cursor = addDaysUtc(cursor, 7);
  }
  return weeks;
}

function computeMemberCapacityInWindow(input: {
  memberId: string;
  from: string;
  to: string;
  workingDays: Weekday[];
  dailyCapacityDays: number;
  leaves: TimeoffRecord[];
  holidays: HolidayRecord[];
}): { baselineWorkingDays: number; approvedTimeOff: number; netCapacity: number } {
  const { memberId, from, to, workingDays, dailyCapacityDays, leaves, holidays } = input;
  const days = eachDayUtc(from, to);
  let baseline = 0;
  let net = 0;
  for (const date of days) {
    const baseCap = computeDayEffectiveCapacity({
      date,
      workingDays,
      dailyCapacityDays,
      assigneeId: memberId,
      leaves: [],
      holidays,
    });
    const effCap = computeDayEffectiveCapacity({
      date,
      workingDays,
      dailyCapacityDays,
      assigneeId: memberId,
      leaves,
      holidays,
    });
    baseline += baseCap;
    net += effCap;
  }
  const baselineWorkingDays = roundCentiDays(baseline);
  const netCapacity = roundCentiDays(net);
  const approvedTimeOff = roundCentiDays(Math.max(0, baselineWorkingDays - netCapacity));
  return { baselineWorkingDays, approvedTimeOff, netCapacity };
}

function formatTaskKey(slug: string, number: number | null, id: string): string {
  return number !== null ? `${slug}-${number}` : id;
}

export function computePivot(input: ComputePivotInput): PivotResult {
  const {
    config,
    projects,
    tasks,
    relationsByProjectId = {},
    effortByTaskId,
    workspaceLabels,
    members,
    leaves,
    holidays,
    workingDays = DEFAULT_WORKING_DAYS,
    dailyCapacityDays = DEFAULT_DAILY_CAPACITY_DAYS,
    today = todayUtc(),
    weekStartsOn = 1,
    extraWarnings = [],
  } = input;

  const warnings = [...extraWarnings];
  const projectById = new Map<string, PivotProjectInput>();
  for (const p of projects) projectById.set(p.id, p);

  const taskById = new Map<string, PivotTaskInput>();
  for (const t of tasks) taskById.set(t.id, t);

  const memberById = new Map<string, PivotMemberInput>();
  for (const m of members) memberById.set(m.id, m);

  const canonicalLabels = buildCanonicalLabelMap(workspaceLabels);
  const directByTaskId = buildDirectTaskLabelsMap(workspaceLabels);
  const { leafTasks, parentsByChild } = buildPerProjectLeafData({
    tasks,
    relationsByProjectId,
    effortByTaskId,
    today,
  });

  // 1. Task-level filters (projectIds, statusSlugs, filters.labelNames)
  const filterProjectSet =
    config.filters.projectIds.length > 0 ? new Set(config.filters.projectIds) : null;
  const filterStatusSet =
    config.filters.statusSlugs.length > 0 ? new Set(config.filters.statusSlugs) : null;
  const filterLabelSet =
    config.filters.labelNames.length > 0
      ? new Set(config.filters.labelNames.map(normalizeLabelName).filter(Boolean))
      : null;
  const filterAssigneeSet =
    config.filters.assigneeIds.length > 0 ? new Set(config.filters.assigneeIds) : null;

  const filteredTasks = leafTasks.filter((task) => {
    if (filterProjectSet && !filterProjectSet.has(task.projectId)) return false;
    if (filterStatusSet && !filterStatusSet.has(task.status)) return false;
    if (filterLabelSet && filterLabelSet.size > 0) {
      const matched = resolveTaskLabelsForSet(
        task.id,
        filterLabelSet,
        directByTaskId,
        parentsByChild,
        config.inheritParentLabels,
      );
      if (matched.length === 0) return false;
    }
    return true;
  });

  // 2. Scan worklog dates & forecast bounds for time columns
  let earliestWorklogDate: string | null = null;
  let latestForecastDate: string | null = null;
  const normalizedWorklogsByTask = new Map<
    string,
    Record<string, Record<string, { actualDays: number; note: string; isBlocker: boolean }>>
  >();

  for (const task of filteredTasks) {
    const doc = effortByTaskId[task.id];
    const worklogs = normalizeTaskWorklogs(doc);
    normalizedWorklogsByTask.set(task.id, worklogs);
    for (const date of Object.keys(worklogs)) {
      const byUser = worklogs[date]!;
      let hasRelevantUser = false;
      for (const uid of Object.keys(byUser)) {
        if (!filterAssigneeSet || filterAssigneeSet.has(uid)) {
          hasRelevantUser = true;
          break;
        }
      }
      if (hasRelevantUser && (earliestWorklogDate === null || date < earliestWorklogDate)) {
        earliestWorklogDate = date;
      }
    }
    const norm = normalizeStartDue(task);
    if (!task.isFinalStatus && norm && norm.dueDate >= today) {
      if (latestForecastDate === null || norm.dueDate > latestForecastDate) {
        latestForecastDate = norm.dueDate;
      }
    }
  }

  // 3. Resolve effective windows
  const isTimeCols = config.cols === "month" || config.cols === "week";
  const hasCapacityMetrics =
    config.rows === "assignee" &&
    (config.metrics.includes("timeoff") || config.metrics.includes("capacity_delta"));

  const timeWindow = isTimeCols
    ? resolvePivotTimeWindow(config, today, earliestWorklogDate, latestForecastDate)
    : null;
  if (timeWindow?.windowTruncated) {
    warnings.push("WINDOW_TRUNCATED");
  }

  const capWindow = hasCapacityMetrics
    ? resolveEffectiveCapacityWindow(config, today, timeWindow)
    : null;

  const loggedFrom: string | null = isTimeCols
    ? timeWindow!.from
    : hasCapacityMetrics
      ? capWindow!.from
      : config.filters.from;
  const loggedTo: string | null = isTimeCols
    ? timeWindow!.to
    : hasCapacityMetrics
      ? capWindow!.to
      : config.filters.to;

  // 4. Label axis setup (primary_first)
  const orderedLabelFilterNorms: string[] = [];
  const seenLabelFilter = new Set<string>();
  for (const raw of config.labelFilter.names) {
    const norm = normalizeLabelName(raw);
    if (norm && !seenLabelFilter.has(norm)) {
      seenLabelFilter.add(norm);
      orderedLabelFilterNorms.push(norm);
    }
  }

  const observedLabelNorms = new Set<string>();
  if (orderedLabelFilterNorms.length === 0) {
    for (const [norm] of canonicalLabels) {
      observedLabelNorms.add(norm);
    }
  }
  const activeLabelOrder =
    orderedLabelFilterNorms.length > 0
      ? orderedLabelFilterNorms
      : [...observedLabelNorms].sort((a, b) => a.localeCompare(b));
  const activeLabelSet = new Set(activeLabelOrder);

  let multiLabelAttributedCount = 0;
  const taskPrimaryLabelNorm = new Map<string, string | null>();
  if (config.cols === "label" || config.rows === "label") {
    for (const task of filteredTasks) {
      const matched = resolveTaskLabelsForSet(
        task.id,
        activeLabelSet.size > 0 ? activeLabelSet : null,
        directByTaskId,
        parentsByChild,
        config.inheritParentLabels,
      );
      if (matched.length === 0) {
        taskPrimaryLabelNorm.set(task.id, null);
      } else {
        const matchedSet = new Set(matched);
        const orderedHits = activeLabelOrder.filter((n) => matchedSet.has(n));
        if (orderedHits.length > 1) multiLabelAttributedCount += 1;
        taskPrimaryLabelNorm.set(task.id, orderedHits[0] ?? matched[0] ?? null);
      }
    }
    if (multiLabelAttributedCount > 0) {
      warnings.push(`MULTI_LABEL_ATTRIBUTED:${multiLabelAttributedCount}`);
    }
  }

  // 5. Build columns
  const columns: PivotColumn[] = [];
  const colKeySet = new Set<string>();
  const addColumn = (col: PivotColumn): void => {
    if (!colKeySet.has(col.key)) {
      colKeySet.add(col.key);
      columns.push(col);
    }
  };

  if (config.cols === "label") {
    for (const norm of activeLabelOrder) {
      addColumn({ key: norm, label: canonicalLabels.get(norm) ?? norm, kind: "label" });
    }
  } else if (config.cols === "assignee") {
    const memberList = [...members]
      .filter((m) => m.role !== "viewer")
      .filter((m) => !filterAssigneeSet || filterAssigneeSet.has(m.id))
      .sort((a, b) => a.name.localeCompare(b.name));
    for (const m of memberList) {
      addColumn({ key: m.id, label: m.name, kind: "assignee" });
    }
  } else if (config.cols === "month" && timeWindow) {
    for (const monthPrefix of enumerateMonthPrefixes(timeWindow.from, timeWindow.to)) {
      addColumn({ key: monthPrefix, label: monthPrefix, kind: "month" });
    }
  } else if (config.cols === "week" && timeWindow) {
    for (const weekStart of enumerateWeekStarts(timeWindow.from, timeWindow.to, weekStartsOn)) {
      addColumn({ key: weekStart, label: weekStart, kind: "week" });
    }
  } else if (config.cols === "project") {
    const projectList = [...projects]
      .filter((p) => !filterProjectSet || filterProjectSet.has(p.id))
      .sort((a, b) => a.name.localeCompare(b.name));
    for (const p of projectList) {
      addColumn({ key: p.id, label: p.slug || p.name, kind: "project" });
    }
  }

  // 6. Initialize rows map
  const rowMap = new Map<string, PivotRow>();
  const ensureRow = (
    key: string,
    label: string,
    extra?: { parentKey?: string; parentLabel?: string; projectSlug?: string; taskKey?: string },
  ): PivotRow => {
    let row = rowMap.get(key);
    if (!row) {
      row = {
        key,
        label,
        ...extra,
        cells: {},
        summary: emptySummary(),
      };
      rowMap.set(key, row);
    }
    return row;
  };

  const ensureRowCell = (row: PivotRow, colKey: string): PivotCell => {
    let cell = row.cells[colKey];
    if (!cell) {
      cell = emptyCell();
      row.cells[colKey] = cell;
    }
    return cell;
  };

  // Pre-seed active non-viewer workspace members on rows: "assignee"
  const activeMemberIds = new Set<string>();
  if (config.rows === "assignee") {
    for (const m of members) {
      if (m.role === "viewer") continue;
      if (filterAssigneeSet && !filterAssigneeSet.has(m.id)) continue;
      activeMemberIds.add(m.id);
      ensureRow(m.id, m.name);
    }
  }

  let hasUnlabeled = false;
  let hasUnassignedCol = false;
  let hasUnscheduled = false;
  let hasOverdue = false;
  let hasBeyondWindow = false;
  const fullTotals = emptySummary();

  const ensureAssigneeCol = (userId: string): string => {
    if (userId === "unassigned" || userId === "__unassigned__") {
      hasUnassignedCol = true;
      return "__unassigned__";
    }
    if (!colKeySet.has(userId)) {
      const member = memberById.get(userId);
      addColumn({
        key: userId,
        label: member?.name ?? `Former / Unknown (${userId})`,
        kind: "assignee",
      });
    }
    return userId;
  };

  const resolveRootInitiative = (task: PivotTaskInput): PivotTaskInput | null => {
    const visited = new Set<string>([task.id]);
    let currentId = task.id;
    let rootParent: PivotTaskInput | null = null;
    while (true) {
      const rawParents = parentsByChild.get(currentId);
      const parentIds = rawParents ? [...rawParents].sort() : [];
      const nextId = parentIds.find((pid) => !visited.has(pid) && taskById.has(pid));
      if (!nextId) break;
      visited.add(nextId);
      const parentTask = taskById.get(nextId)!;
      if (parentTask.projectId !== task.projectId) break;
      rootParent = parentTask;
      currentId = nextId;
    }
    return rootParent;
  };

  const resolveNonTimeColKey = (task: PivotTaskInput): string | null => {
    if (config.cols === "none") return null;
    if (config.cols === "project") {
      if (!colKeySet.has(task.projectId)) {
        const proj = projectById.get(task.projectId);
        addColumn({
          key: task.projectId,
          label: proj?.slug || proj?.name || task.projectId,
          kind: "project",
        });
      }
      return task.projectId;
    }
    if (config.cols === "label") {
      const primary = taskPrimaryLabelNorm.get(task.id) ?? null;
      if (!primary) {
        hasUnlabeled = true;
        return "__unlabeled__";
      }
      if (!colKeySet.has(primary)) {
        addColumn({ key: primary, label: canonicalLabels.get(primary) ?? primary, kind: "label" });
      }
      return primary;
    }
    return null;
  };

  const resolveTaskRow = (task: PivotTaskInput): PivotRow => {
    if (config.rows === "project") {
      const proj = projectById.get(task.projectId);
      return ensureRow(task.projectId, proj ? `${proj.slug} · ${proj.name}` : task.projectId, {
        projectSlug: proj?.slug,
      });
    }
    if (config.rows === "story") {
      const proj = projectById.get(task.projectId);
      const slug = proj?.slug ?? task.projectId;
      const initiative = resolveRootInitiative(task);
      if (initiative) {
        const taskKey = formatTaskKey(slug, initiative.number, initiative.id);
        return ensureRow(`${initiative.projectId}:${initiative.id}`, initiative.title, {
          parentKey: initiative.projectId,
          parentLabel: proj?.name ?? initiative.projectId,
          projectSlug: slug,
          taskKey,
        });
      }
      return ensureRow(`${task.projectId}:__standalone__`, "Direct / Standalone", {
        parentKey: task.projectId,
        parentLabel: proj?.name ?? task.projectId,
        projectSlug: slug,
      });
    }
    if (config.rows === "project_task") {
      const proj = projectById.get(task.projectId);
      const slug = proj?.slug ?? task.projectId;
      const taskKey = formatTaskKey(slug, task.number, task.id);
      return ensureRow(task.id, `${taskKey} ${task.title}`, {
        parentKey: task.projectId,
        parentLabel: proj?.name ?? task.projectId,
        projectSlug: slug,
        taskKey,
      });
    }
    if (config.rows === "label") {
      const primary = taskPrimaryLabelNorm.get(task.id) ?? null;
      if (!primary) return ensureRow("__unlabeled__", "Unlabeled");
      return ensureRow(primary, canonicalLabels.get(primary) ?? primary);
    }
    if (config.rows === "status") {
      return ensureRow(task.status, task.status);
    }
    // assignee fallback for task-attributed metrics
    const assigneeId = task.assigneeId ?? "unassigned";
    const member = memberById.get(assigneeId);
    const label =
      assigneeId === "unassigned"
        ? "Unassigned"
        : member?.name ?? `Former / Unknown (${assigneeId})`;
    return ensureRow(assigneeId, label);
  };

  const ensureAssigneeRow = (userId: string): PivotRow => {
    const member = memberById.get(userId);
    const label =
      userId === "unassigned" ? "Unassigned" : member?.name ?? `Former / Unknown (${userId})`;
    return ensureRow(userId, label);
  };

  const bucketKeyForDate = (date: string): string => {
    if (config.cols === "month") return date.slice(0, 7);
    return startOfWeekUtc(date, weekStartsOn);
  };

  // 7. Aggregate leaf tasks
  for (const task of filteredTasks) {
    const doc = effortByTaskId[task.id];
    const worklogs = normalizedWorklogsByTask.get(task.id) ?? {};
    const planDays = roundCentiDays(doc?.planDays ?? 0);

    // Compute all-time actual days for task (for Remaining/Overrun/CompletedUnderrun)
    let taskAllTimeActual = 0;
    for (const date of Object.keys(worklogs)) {
      const byUser = worklogs[date]!;
      for (const uid of Object.keys(byUser)) {
        taskAllTimeActual += byUser[uid]!.actualDays;
      }
    }
    taskAllTimeActual = roundCentiDays(taskAllTimeActual);

    const remaining = task.isFinalStatus
      ? 0
      : roundCentiDays(Math.max(0, planDays - taskAllTimeActual));
    const overrun = roundCentiDays(Math.max(0, taskAllTimeActual - planDays));
    const completedUnderrun = task.isFinalStatus
      ? roundCentiDays(Math.max(0, planDays - taskAllTimeActual))
      : 0;

    const assigneeMatchesTaskFilter =
      !filterAssigneeSet ||
      (task.assigneeId !== null && filterAssigneeSet.has(task.assigneeId));

    const nonTimeColKey = resolveNonTimeColKey(task);

    // 7a. Attribute worklogs (per userId on rows: "assignee", or task row otherwise)
    for (const date of Object.keys(worklogs)) {
      const inWindow =
        (loggedFrom === null || date >= loggedFrom) && (loggedTo === null || date <= loggedTo);
      const byUser = worklogs[date]!;
      for (const uid of Object.keys(byUser)) {
        if (filterAssigneeSet && !filterAssigneeSet.has(uid)) continue;
        const days = roundCentiDays(byUser[uid]!.actualDays);
        if (days === 0) continue;

        const targetRow =
          config.rows === "assignee" ? ensureAssigneeRow(uid) : resolveTaskRow(task);

        targetRow.summary.allTimeLogged = roundCentiDays(targetRow.summary.allTimeLogged + days);
        fullTotals.allTimeLogged = roundCentiDays(fullTotals.allTimeLogged + days);

        if (inWindow) {
          targetRow.summary.windowLogged = roundCentiDays(targetRow.summary.windowLogged + days);
          fullTotals.windowLogged = roundCentiDays(fullTotals.windowLogged + days);
          if (isTimeCols) {
            const bk = bucketKeyForDate(date);
            if (colKeySet.has(bk)) {
              addToCell(ensureRowCell(targetRow, bk), { logged: days });
            }
          } else if (config.cols === "assignee") {
            addToCell(ensureRowCell(targetRow, ensureAssigneeCol(uid)), { logged: days });
          } else if (nonTimeColKey !== null) {
            addToCell(ensureRowCell(targetRow, nonTimeColKey), { logged: days });
          }
        }
      }
    }

    // 7b. Attribute estimate / remaining / overrun / completedUnderrun
    if (assigneeMatchesTaskFilter) {
      const hasTaskEffort =
        planDays > 0 || remaining > 0 || overrun > 0 || completedUnderrun > 0;
      const shouldIncludeRow =
        config.rows !== "assignee" || task.assigneeId !== null || hasTaskEffort;

      if (shouldIncludeRow) {
        const taskRow =
          config.rows === "assignee"
            ? ensureAssigneeRow(task.assigneeId ?? "unassigned")
            : resolveTaskRow(task);

        taskRow.summary.estimate = roundCentiDays(taskRow.summary.estimate + planDays);
        taskRow.summary.remaining = roundCentiDays(taskRow.summary.remaining + remaining);
        taskRow.summary.overrun = roundCentiDays(taskRow.summary.overrun + overrun);
        taskRow.summary.completedUnderrun = roundCentiDays(
          taskRow.summary.completedUnderrun + completedUnderrun,
        );

        fullTotals.estimate = roundCentiDays(fullTotals.estimate + planDays);
        fullTotals.remaining = roundCentiDays(fullTotals.remaining + remaining);
        fullTotals.overrun = roundCentiDays(fullTotals.overrun + overrun);
        fullTotals.completedUnderrun = roundCentiDays(
          fullTotals.completedUnderrun + completedUnderrun,
        );

        if (!isTimeCols && config.cols === "assignee") {
          addToCell(ensureRowCell(taskRow, ensureAssigneeCol(task.assigneeId ?? "__unassigned__")), {
            estimate: planDays,
            remaining,
          });
        } else if (!isTimeCols && nonTimeColKey !== null) {
          addToCell(ensureRowCell(taskRow, nonTimeColKey), {
            estimate: planDays,
            remaining,
          });
        }

        if (isTimeCols && timeWindow && remaining > 0) {
          const norm = normalizeStartDue(task);
          if (!norm) {
            hasUnscheduled = true;
            addToCell(ensureRowCell(taskRow, "__unscheduled__"), { remaining });
          } else if (norm.dueDate < today) {
            hasOverdue = true;
            addToCell(ensureRowCell(taskRow, "__overdue__"), { remaining });
          } else if (norm.startDate > timeWindow.horizonEnd) {
            hasBeyondWindow = true;
            addToCell(ensureRowCell(taskRow, "__beyond_window__"), { remaining });
          } else {
            const spanStart = maxDateStr(today, norm.startDate);
            let inHorizonRemaining = remaining;
            let beyondHorizonRemaining = 0;
            let distEnd = norm.dueDate;

            if (norm.dueDate > timeWindow.horizonEnd) {
              const totalCalDays = spanDaysInclusive(spanStart, norm.dueDate);
              const inHorizonCalDays = spanDaysInclusive(spanStart, timeWindow.horizonEnd);
              inHorizonRemaining = roundCentiDays(
                (remaining * inHorizonCalDays) / Math.max(1, totalCalDays),
              );
              beyondHorizonRemaining = roundCentiDays(remaining - inHorizonRemaining);
              distEnd = timeWindow.horizonEnd;
            }

            const dist = distributePlanDaysOverSpan({
              planDays: inHorizonRemaining,
              startDate: spanStart,
              dueDate: distEnd,
              assigneeId: task.assigneeId,
              workingDays,
              dailyCapacityDays,
              leaves,
              holidays,
            });

            let outsideWindowDays = beyondHorizonRemaining;
            for (const [day, val] of Object.entries(dist)) {
              if (day < timeWindow.from || day > timeWindow.to) {
                outsideWindowDays = roundCentiDays(outsideWindowDays + val);
              } else {
                const bk = bucketKeyForDate(day);
                if (colKeySet.has(bk)) {
                  addToCell(ensureRowCell(taskRow, bk), { forecast: val });
                } else {
                  outsideWindowDays = roundCentiDays(outsideWindowDays + val);
                }
              }
            }

            if (outsideWindowDays > 0) {
              hasBeyondWindow = true;
              addToCell(ensureRowCell(taskRow, "__beyond_window__"), {
                remaining: outsideWindowDays,
              });
            }
          }
        }
      }
    }
  }

  // 8. Append trailing special columns
  if (config.cols === "label" && hasUnlabeled) {
    addColumn({ key: "__unlabeled__", label: "Unlabeled", kind: "unlabeled" });
  }
  if (config.cols === "assignee" && hasUnassignedCol) {
    addColumn({ key: "__unassigned__", label: "Unassigned", kind: "assignee" });
  }
  if (isTimeCols) {
    if (config.metrics.includes("overdue") || hasOverdue) {
      addColumn({ key: "__overdue__", label: "Overdue", kind: "overdue" });
    }
    if (config.metrics.includes("unscheduled") || hasUnscheduled) {
      addColumn({ key: "__unscheduled__", label: "Unscheduled", kind: "unscheduled" });
    }
    if (hasBeyondWindow) {
      addColumn({ key: "__beyond_window__", label: "Beyond Window", kind: "beyond_window" });
    }
  }

  // 9. Capacity reconciliation on rows === "assignee"
  if (hasCapacityMetrics && capWindow) {
    let totalBaseline = 0;
    let totalTimeOff = 0;
    let totalNet = 0;

    for (const row of rowMap.values()) {
      const isBaselineMember = activeMemberIds.has(row.key);
      if (isBaselineMember) {
        const cap = computeMemberCapacityInWindow({
          memberId: row.key,
          from: capWindow.from,
          to: capWindow.to,
          workingDays,
          dailyCapacityDays,
          leaves,
          holidays,
        });
        const accounted = roundCentiDays(row.summary.windowLogged + cap.approvedTimeOff);
        const delta = roundCentiDays(accounted - cap.baselineWorkingDays);
        row.summary.baselineWorkingDays = cap.baselineWorkingDays;
        row.summary.timeOff = cap.approvedTimeOff;
        row.summary.netCapacity = cap.netCapacity;
        row.summary.accounted = accounted;
        row.summary.capacityDelta = delta;

        totalBaseline += cap.baselineWorkingDays;
        totalTimeOff += cap.approvedTimeOff;
        totalNet += cap.netCapacity;
      } else {
        // Viewer with activity, departed user, or unassigned -> baseline 0
        row.summary.baselineWorkingDays = 0;
        row.summary.timeOff = 0;
        row.summary.netCapacity = 0;
        row.summary.accounted = row.summary.windowLogged;
        row.summary.capacityDelta = row.summary.windowLogged;
      }
    }

    fullTotals.baselineWorkingDays = roundCentiDays(totalBaseline);
    fullTotals.timeOff = roundCentiDays(totalTimeOff);
    fullTotals.netCapacity = roundCentiDays(totalNet);
    fullTotals.accounted = roundCentiDays(fullTotals.windowLogged + fullTotals.timeOff);
    fullTotals.capacityDelta = roundCentiDays(fullTotals.accounted - fullTotals.baselineWorkingDays);
  }

  const rows = [...rowMap.values()].sort((a, b) => {
    if (config.rows === "story") {
      const parentCmp = (a.parentLabel ?? "").localeCompare(b.parentLabel ?? "");
      if (parentCmp !== 0) return parentCmp;
    }
    if (b.summary.windowLogged !== a.summary.windowLogged) {
      return b.summary.windowLogged - a.summary.windowLogged;
    }
    return a.label.localeCompare(b.label);
  });

  return {
    mode: "pivot",
    columns,
    rows,
    fullTotals,
    warnings,
  };
}

export function computeFlatWorklogs(input: ComputePivotInput): FlatWorklogResult {
  const {
    config,
    projects,
    tasks,
    relationsByProjectId = {},
    effortByTaskId,
    workspaceLabels,
    members,
    leaves,
    holidays,
    workingDays = DEFAULT_WORKING_DAYS,
    dailyCapacityDays = DEFAULT_DAILY_CAPACITY_DAYS,
    today = todayUtc(),
    extraWarnings = [],
  } = input;

  const warnings = [...extraWarnings];
  const projectById = new Map<string, PivotProjectInput>();
  for (const p of projects) projectById.set(p.id, p);

  const taskById = new Map<string, PivotTaskInput>();
  for (const t of tasks) taskById.set(t.id, t);

  const memberById = new Map<string, PivotMemberInput>();
  for (const m of members) memberById.set(m.id, m);

  const canonicalLabels = buildCanonicalLabelMap(workspaceLabels);
  const directByTaskId = buildDirectTaskLabelsMap(workspaceLabels);
  const { leafTasks, parentsByChild } = buildPerProjectLeafData({
    tasks,
    relationsByProjectId,
    effortByTaskId,
    today,
  });

  const filterProjectSet =
    config.filters.projectIds.length > 0 ? new Set(config.filters.projectIds) : null;
  const filterStatusSet =
    config.filters.statusSlugs.length > 0 ? new Set(config.filters.statusSlugs) : null;
  const filterLabelSet =
    config.filters.labelNames.length > 0
      ? new Set(config.filters.labelNames.map(normalizeLabelName).filter(Boolean))
      : null;
  const filterAssigneeSet =
    config.filters.assigneeIds.length > 0 ? new Set(config.filters.assigneeIds) : null;

  const capWindow = resolveEffectiveCapacityWindow(config, today, null);
  const entries: FlatWorklogEntry[] = [];
  const loggedByUser = new Map<string, number>();

  const filteredTasks = leafTasks.filter((task) => {
    if (filterProjectSet && !filterProjectSet.has(task.projectId)) return false;
    if (filterStatusSet && !filterStatusSet.has(task.status)) return false;
    if (filterLabelSet && filterLabelSet.size > 0) {
      const matched = resolveTaskLabelsForSet(
        task.id,
        filterLabelSet,
        directByTaskId,
        parentsByChild,
        config.inheritParentLabels,
      );
      if (matched.length === 0) return false;
    }
    return true;
  });

  for (const task of filteredTasks) {
    const doc = effortByTaskId[task.id];
    const worklogs = normalizeTaskWorklogs(doc);
    const proj = projectById.get(task.projectId);
    const slug = proj?.slug ?? task.projectId;
    const taskKey = formatTaskKey(slug, task.number, task.id);
    const resolvedLabelNorms = resolveTaskLabelsForSet(
      task.id,
      null,
      directByTaskId,
      parentsByChild,
      config.inheritParentLabels,
    );
    const labels = resolvedLabelNorms.map((n) => canonicalLabels.get(n) ?? n);

    for (const date of Object.keys(worklogs)) {
      if (date < capWindow.from || date > capWindow.to) continue;
      const byUser = worklogs[date]!;
      for (const uid of Object.keys(byUser)) {
        if (filterAssigneeSet && !filterAssigneeSet.has(uid)) continue;
        const entry = byUser[uid]!;
        const days = roundCentiDays(entry.actualDays);
        if (days === 0 && !entry.note && !entry.isBlocker) continue;
        const member = memberById.get(uid);
        const memberName =
          uid === "unassigned" ? "Unassigned" : member?.name ?? `Former / Unknown (${uid})`;

        entries.push({
          kind: "worklog",
          date,
          projectSlug: slug,
          taskKey,
          title: task.title,
          labels,
          userId: uid,
          memberName,
          days,
          note: entry.note,
          isBlocker: entry.isBlocker,
        });
        loggedByUser.set(uid, roundCentiDays((loggedByUser.get(uid) ?? 0) + days));
      }
    }
  }

  // Member summaries & per-working-day non-stacking time-off expansion
  const memberSummaries: FlatWorklogMemberSummary[] = [];
  const summaryUserIds = new Set<string>();
  const activeMemberIds = new Set<string>();

  for (const m of members) {
    if (m.role === "viewer") continue;
    if (filterAssigneeSet && !filterAssigneeSet.has(m.id)) continue;
    activeMemberIds.add(m.id);
    summaryUserIds.add(m.id);
  }
  for (const uid of loggedByUser.keys()) {
    summaryUserIds.add(uid);
  }

  const allWindowDays = eachDayUtc(capWindow.from, capWindow.to);
  let totalLogged = 0;
  let totalBaseline = 0;
  let totalTimeOff = 0;
  let totalNet = 0;

  for (const uid of [...summaryUserIds].sort((a, b) => {
    const nameA = memberById.get(a)?.name ?? a;
    const nameB = memberById.get(b)?.name ?? b;
    return nameA.localeCompare(nameB);
  })) {
    const member = memberById.get(uid);
    const memberName =
      uid === "unassigned" ? "Unassigned" : member?.name ?? `Former / Unknown (${uid})`;
    const loggedDays = roundCentiDays(loggedByUser.get(uid) ?? 0);

    let baselineWorkingDays = 0;
    let timeOffDays = 0;
    let netCapacityDays = 0;

    if (activeMemberIds.has(uid)) {
      for (const date of allWindowDays) {
        const baseCap = computeDayEffectiveCapacity({
          date,
          workingDays,
          dailyCapacityDays,
          assigneeId: uid,
          leaves: [],
          holidays,
        });
        const effCap = computeDayEffectiveCapacity({
          date,
          workingDays,
          dailyCapacityDays,
          assigneeId: uid,
          leaves,
          holidays,
        });
        baselineWorkingDays += baseCap;
        netCapacityDays += effCap;
        const deduction = roundCentiDays(Math.max(0, baseCap - effCap));
        if (deduction > 0) {
          timeOffDays += deduction;
          if (config.includeTimeOffRows) {
            const matchingLeave = leaves.find(
              (l) =>
                l.status === "approved" &&
                l.userId === uid &&
                date >= l.startDate &&
                date <= l.endDate,
            );
            entries.push({
              kind: "timeoff",
              date,
              projectSlug: "",
              taskKey: "TIMEOFF",
              title: matchingLeave?.kind === "half_day" ? "Time-Off (Half Day)" : "Time-Off (Full Day)",
              labels: [],
              userId: uid,
              memberName,
              days: deduction,
              note: matchingLeave?.note ?? "",
              isBlocker: false,
            });
          }
        }
      }
      baselineWorkingDays = roundCentiDays(baselineWorkingDays);
      timeOffDays = roundCentiDays(timeOffDays);
      netCapacityDays = roundCentiDays(netCapacityDays);
    }

    memberSummaries.push({
      userId: uid,
      memberName,
      loggedDays,
      timeOffDays,
      baselineWorkingDays,
      netCapacityDays,
    });

    totalLogged += loggedDays;
    totalBaseline += baselineWorkingDays;
    totalTimeOff += timeOffDays;
    totalNet += netCapacityDays;
  }

  entries.sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    if (a.taskKey !== b.taskKey) return a.taskKey.localeCompare(b.taskKey);
    return a.userId.localeCompare(b.userId);
  });

  const roundedLogged = roundCentiDays(totalLogged);
  const roundedBaseline = roundCentiDays(totalBaseline);
  const roundedTimeOff = roundCentiDays(totalTimeOff);
  const roundedNet = roundCentiDays(totalNet);
  const accounted = roundCentiDays(roundedLogged + roundedTimeOff);

  return {
    mode: "flat_worklog",
    memberSummaries,
    entries,
    fullTotals: {
      windowLogged: roundedLogged,
      allTimeLogged: roundedLogged,
      estimate: 0,
      remaining: 0,
      overrun: 0,
      completedUnderrun: 0,
      baselineWorkingDays: roundedBaseline,
      timeOff: roundedTimeOff,
      netCapacity: roundedNet,
      accounted,
      capacityDelta: roundCentiDays(accounted - roundedBaseline),
    },
    warnings,
  };
}

const FORMULA_INJECTION_RE = /^[\s\t\r\n]*[=+\-@]/;

function csvEscapeCell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") {
    return Number.isFinite(value) ? String(value) : "";
  }
  if (typeof value === "boolean") {
    return value ? "true" : "false";
  }
  const safe = FORMULA_INJECTION_RE.test(value) ? `'${value}` : value;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function serializePivotCsv(result: PivotResult | FlatWorklogResult): string {
  const lines: string[] = [];

  if (result.mode === "flat_worklog") {
    lines.push(
      ["Kind", "Date", "Project", "Task", "Title", "Labels", "Member", "Days", "Blocker", "Note"]
        .map(csvEscapeCell)
        .join(","),
    );
    for (const entry of result.entries) {
      lines.push(
        [
          entry.kind,
          entry.date,
          entry.projectSlug,
          entry.taskKey,
          entry.title,
          entry.labels.join("; "),
          entry.memberName,
          entry.days,
          entry.isBlocker,
          entry.note,
        ]
          .map(csvEscapeCell)
          .join(","),
      );
    }
    return lines.join("\r\n");
  }

  const hasCapacity = result.fullTotals.baselineWorkingDays !== undefined;
  const header: string[] = ["Row"];
  for (const col of result.columns) {
    header.push(col.label);
  }
  header.push("Logged (Window)", "Logged (All-Time)", "Estimate", "Remaining");
  if (hasCapacity) {
    header.push("Time-Off", "Baseline Cap", "Net Cap", "Accounted", "Delta");
  }
  lines.push(header.map(csvEscapeCell).join(","));

  for (const row of result.rows) {
    const cells: Array<string | number> = [row.label];
    for (const col of result.columns) {
      const cell = row.cells[col.key];
      if (!cell) {
        cells.push(0);
      } else if (
        col.kind === "overdue" ||
        col.kind === "unscheduled" ||
        col.kind === "beyond_window"
      ) {
        cells.push(cell.remaining);
      } else if (col.kind === "month" || col.kind === "week") {
        cells.push(roundCentiDays(cell.logged + cell.forecast));
      } else {
        cells.push(cell.logged);
      }
    }
    cells.push(
      row.summary.windowLogged,
      row.summary.allTimeLogged,
      row.summary.estimate,
      row.summary.remaining,
    );
    if (hasCapacity) {
      cells.push(
        row.summary.timeOff ?? 0,
        row.summary.baselineWorkingDays ?? 0,
        row.summary.netCapacity ?? 0,
        row.summary.accounted ?? 0,
        row.summary.capacityDelta ?? 0,
      );
    }
    lines.push(cells.map(csvEscapeCell).join(","));
  }

  return lines.join("\r\n");
}
