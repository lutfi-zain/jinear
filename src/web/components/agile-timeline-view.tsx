import { Badge, Button, Skeleton } from "@kaneo/plugin-sdk/ui";
import {
  useCurrentUser,
  useOpenTask,
  usePlugin,
  usePreferences,
  useProject,
  useProjectView,
  useT,
  useToast,
  useUpdateTask,
  type PluginProjectColumn,
  type PluginTask,
  type ProjectViewProps,
} from "@kaneo/plugin-sdk/web";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { computeDayEffectiveCapacity, distributePlanDaysOverSpan } from "../../shared/capacity.js";
import {
  addDaysUtc,
  addMonthsUtc,
  diffDaysUtc,
  eachDayUtc,
  isValidCalendarDate,
  normalizeTaskDates,
  startOfMonthUtc,
  startOfWeekUtc,
  todayLocal,
} from "../../shared/dates.js";
import type { WorkspaceLabelDTO } from "../../shared/pivot.js";
import {
  computeStoryRollups,
  normalizeTaskWorklogs,
  roundCentiDays,
  type RollupComputationResult,
  type TaskRelationDTO,
} from "../../shared/rollup.js";
import {
  getEffectivePlanUpdatedAt,
  sanitizeAgileSettings,
  type HolidayRecord,
  type TaskEffortDocument,
  type TimeoffRecord,
} from "../../shared/schemas.js";
import {
  computeInitialPlanDaysForUnscheduledDrop,
  hasBlockingLeaveOrHoliday,
  skipLeaveDates,
  snapWeekendDropToWorkingDay,
} from "../../shared/timeline-math.js";
import {
  patchTaskInBundleCache,
  useAgileMutations,
  useProjectRelations,
  useProjectSummary,
  useTimeoffData,
  useWorkspaceCapabilities,
  useWorkspaceLabels,
  useWorkspaceMembers,
  type WorkspaceCapabilitiesDTO,
  type WorkspaceMemberDTO,
  type WorkspaceProjectDTO,
} from "../hooks/use-agile-queries.js";
import {
  allowedGroupLevelsForScope,
  loadTimelineLayout,
  saveTimelineLayout,
  TIMELINE_COLUMN_OPTIONS,
  type TimelineColumnKey,
  type TimelineGroupLevel,
  type TimelineLayoutConfig,
  type TimelineScope,
} from "./columns-popover.js";
import { AssigneePopover } from "./assignee-popover.js";
import { DailyUpdateModal } from "./daily-update-modal.js";
import { DateRangePicker } from "./date-picker.js";
import { MultiSelectDropdown } from "./multi-select-dropdown.js";
import { TimeoffModal } from "./timeoff-modal.js";

type ZoomScale = "day" | "week" | "month";

type Bucket = {
  key: string;
  startDate: string;
  endDate: string;
  label: string;
  subLabel?: string;
  isTodayBucket: boolean;
};

type PendingConflict = {
  task: PluginTask;
  direction: "move" | "resize-start" | "resize-end";
  candidateStart: string;
  candidateEnd: string;
  isUnscheduledZeroPlan: boolean;
};

export type HybridTimelineGridProps = {
  scope: TimelineScope;
  workspaceId: string;
  projects: WorkspaceProjectDTO[];
  tasks: PluginTask[];
  allTasks: PluginTask[];
  relationsByProjectId: Record<string, TaskRelationDTO[]>;
  effortByTaskId: Record<string, TaskEffortDocument>;
  columnsByProjectId: Record<string, PluginProjectColumn[]>;
  workspaceLabels: WorkspaceLabelDTO[];
  members: WorkspaceMemberDTO[];
  capabilities?: WorkspaceCapabilitiesDTO;
  truncated?: boolean;
  workspaceComplete?: boolean;
  isFiltered?: boolean;
};

const WEEKDAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

function weekdayShort(isoDate: string): string {
  const parts = isoDate.split("-").map(Number);
  const y = parts[0] ?? 2026;
  const m = parts[1] ?? 1;
  const d = parts[2] ?? 1;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return WEEKDAY_SHORT[dt.getUTCDay()] ?? "";
}

function getInitials(name: string | null | undefined): string {
  if (!name) return "?";
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0] ?? "";
  const last = parts[parts.length - 1] ?? "";
  if (parts.length <= 1) return first.slice(0, 2).toUpperCase() || "?";
  return `${first[0] ?? ""}${last[0] ?? ""}`.toUpperCase();
}

function hideNativeDragImage(dataTransfer: DataTransfer) {
  if (typeof document === "undefined") return;
  const img = document.createElement("canvas");
  img.width = 1;
  img.height = 1;
  dataTransfer.setDragImage(img, 0, 0);
}

function computeSpanBounds(
  startDate: string,
  dueDate: string,
  buckets: Bucket[],
): { firstIdx: number; lastIdx: number } | null {
  let firstIdx = -1;
  let lastIdx = -1;
  for (let i = 0; i < buckets.length; i++) {
    const b = buckets[i];
    if (b && startDate <= b.endDate && dueDate >= b.startDate) {
      if (firstIdx === -1) firstIdx = i;
      lastIdx = i;
    }
  }
  if (firstIdx === -1 || lastIdx === -1) return null;
  return { firstIdx, lastIdx };
}

function getCellLeaveState(
  userId: string | null | undefined,
  bucketStart: string,
  bucketEnd: string,
  leaves: TimeoffRecord[],
  holidays: HolidayRecord[],
): {
  approvedFull: TimeoffRecord | undefined;
  approvedHalf: TimeoffRecord | undefined;
  waitingLeave: TimeoffRecord | undefined;
  holiday: HolidayRecord | undefined;
} {
  const holiday = holidays.find((h) => h.startDate <= bucketEnd && h.endDate >= bucketStart);
  const overlapping = userId
    ? leaves.filter(
        (l) => l.userId === userId && l.startDate <= bucketEnd && l.endDate >= bucketStart,
      )
    : [];
  return {
    approvedFull: overlapping.find((l) => l.status === "approved" && l.kind === "full_day"),
    approvedHalf: overlapping.find((l) => l.status === "approved" && l.kind === "half_day"),
    waitingLeave: overlapping.find((l) => l.status === "waiting_approval"),
    holiday,
  };
}

function formatNumericDay(val: number): string {
  return Number.isInteger(val) ? val.toFixed(0) : val.toFixed(1);
}

function hasAnyWorklogInWindow(
  doc: TaskEffortDocument | undefined,
  windowFrom: string,
  windowTo: string,
): boolean {
  if (!doc) return false;
  const normalized = normalizeTaskWorklogs(doc);
  for (const [date, byUser] of Object.entries(normalized)) {
    if (date < windowFrom || date > windowTo) continue;
    for (const entry of Object.values(byUser)) {
      if (entry.actualDays > 0 || entry.note.trim().length > 0 || entry.isBlocker) {
        return true;
      }
    }
  }
  return false;
}

export function HybridTimelineGrid({
  scope,
  workspaceId,
  projects,
  tasks,
  allTasks,
  relationsByProjectId,
  effortByTaskId,
  columnsByProjectId,
  workspaceLabels,
  members,
  capabilities,
  truncated = false,
  workspaceComplete = false,
  isFiltered = false,
}: HybridTimelineGridProps) {
  const t = useT();
  const toast = useToast();
  const openTask = useOpenTask();
  const updateTask = useUpdateTask();
  const queryClient = useQueryClient();
  const plugin = usePlugin();
  const prefs = usePreferences();
  const currentUser = useCurrentUser();
  const settings = sanitizeAgileSettings(plugin.settings);
  const localToday = todayLocal();

  const [scale, setScale] = useState<ZoomScale>("day");
  const [layout, setLayout] = useState<TimelineLayoutConfig>(() => loadTimelineLayout(scope));
  const [rangeOffset, setRangeOffset] = useState<{ before: number; after: number }>({
    before: 14,
    after: 28,
  });
  const [customRange, setCustomRange] = useState<{ from: string; to: string }>({
    from: "",
    to: "",
  });
  const scrollRef = useRef<HTMLDivElement>(null);
  const capacityScrollRef = useRef<HTMLDivElement>(null);
  const savedScrollLeftRef = useRef<number>(0);
  const todayColRef = useRef<HTMLDivElement>(null);
  const pendingPrependWidthRef = useRef<number | null>(null);
  const autoScrolledScaleRef = useRef<string | null>(null);
  const [expandedCapacityMembers, setExpandedCapacityMembers] = useState<Record<string, boolean>>(
    {},
  );
  const [unscheduledOpen, setUnscheduledOpen] = useState(false);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [dragTaskId, setDragTaskId] = useState<string | null>(null);
  const [dragFromUnscheduled, setDragFromUnscheduled] = useState(false);
  const [dragOverTarget, setDragOverTarget] = useState<{
    rowId: string;
    bucketKey: string;
  } | null>(null);
  const [resizeState, setResizeState] = useState<{
    task: PluginTask;
    edge: "start" | "end";
    origStart: string;
    origEnd: string;
    candidateStart: string;
    candidateEnd: string;
  } | null>(null);
  const resizingRef = useRef(false);
  const resizeMovedRef = useRef(false);
  const dragEndedAtRef = useRef<number>(0);
  const [conflict, setConflict] = useState<PendingConflict | null>(null);
  const [dailyModal, setDailyModal] = useState<{
    task: PluginTask;
    date: string;
    compactMode: boolean;
    targetUserId?: string;
    readOnly?: boolean;
  } | null>(null);
  const [timeoffModal, setTimeoffModal] = useState<{
    open: boolean;
    record?: TimeoffRecord | null;
    defaultUserId?: string;
    defaultDate?: string;
  }>({ open: false });

  const hasCustomRange =
    isValidCalendarDate(customRange.from) &&
    isValidCalendarDate(customRange.to) &&
    customRange.from <= customRange.to;

  // Compute visible date buckets (custom range OR infinite horizontal scroll window)
  const buckets = useMemo<Bucket[]>(() => {
    if (hasCustomRange) {
      const clampedTo =
        diffDaysUtc(customRange.from, customRange.to) > 365
          ? addDaysUtc(customRange.from, 365)
          : customRange.to;
      if (scale === "day") {
        return eachDayUtc(customRange.from, clampedTo).map((d) => ({
          key: d,
          startDate: d,
          endDate: d,
          label: d.slice(8),
          subLabel: d === localToday ? "Today" : weekdayShort(d),
          isTodayBucket: d === localToday,
        }));
      }
      if (scale === "week") {
        const start = startOfWeekUtc(customRange.from, prefs.weekStartsOn);
        const list: Bucket[] = [];
        let cursor = start;
        while (cursor <= clampedTo && list.length < 53) {
          const end = addDaysUtc(cursor, 6);
          list.push({
            key: cursor,
            startDate: cursor,
            endDate: end,
            label: cursor.slice(5),
            subLabel: "Week",
            isTodayBucket: cursor <= localToday && localToday <= end,
          });
          cursor = addDaysUtc(cursor, 7);
        }
        return list;
      }
      const start = startOfMonthUtc(customRange.from);
      const list: Bucket[] = [];
      let cursor = start;
      while (cursor <= clampedTo && list.length < 24) {
        const end = addDaysUtc(addMonthsUtc(cursor, 1), -1);
        list.push({
          key: cursor,
          startDate: cursor,
          endDate: end,
          label: cursor.slice(0, 7),
          subLabel: "Month",
          isTodayBucket: cursor <= localToday && localToday <= end,
        });
        cursor = addMonthsUtc(cursor, 1);
      }
      return list;
    }

    if (scale === "day") {
      const from = addDaysUtc(localToday, -rangeOffset.before);
      const to = addDaysUtc(localToday, rangeOffset.after);
      return eachDayUtc(from, to).map((d) => ({
        key: d,
        startDate: d,
        endDate: d,
        label: d.slice(8),
        subLabel: d === localToday ? "Today" : weekdayShort(d),
        isTodayBucket: d === localToday,
      }));
    }
    if (scale === "week") {
      const todayWeekStart = startOfWeekUtc(localToday, prefs.weekStartsOn);
      const totalWeeks = rangeOffset.before + rangeOffset.after + 1;
      const start = addDaysUtc(todayWeekStart, -rangeOffset.before * 7);
      return Array.from({ length: totalWeeks }, (_, idx) => {
        const s = addDaysUtc(start, idx * 7);
        const e = addDaysUtc(s, 6);
        return {
          key: s,
          startDate: s,
          endDate: e,
          label: s.slice(5),
          subLabel: "Week",
          isTodayBucket: s <= localToday && localToday <= e,
        };
      });
    }
    const todayMonthStart = startOfMonthUtc(localToday);
    const totalMonths = rangeOffset.before + rangeOffset.after + 1;
    const start = addMonthsUtc(todayMonthStart, -rangeOffset.before);
    return Array.from({ length: totalMonths }, (_, idx) => {
      const s = addMonthsUtc(start, idx);
      const e = addDaysUtc(addMonthsUtc(s, 1), -1);
      return {
        key: s,
        startDate: s,
        endDate: e,
        label: s.slice(0, 7),
        subLabel: "Month",
        isTodayBucket: s <= localToday && localToday <= e,
      };
    });
  }, [scale, rangeOffset, customRange.from, customRange.to, hasCustomRange, prefs.weekStartsOn, localToday]);

  const colWidthPx = scale === "day" ? 56 : scale === "week" ? 96 : 116;
  const trackWidthPx = buckets.length * colWidthPx;

  const windowFrom = buckets[0]?.startDate ?? localToday;
  const windowTo = buckets[buckets.length - 1]?.endDate ?? localToday;
  const timeoffQuery = useTimeoffData(workspaceId, windowFrom, windowTo);

  const canUpdateTasks = Boolean(capabilities?.updateTasks);
  const canUpdateProjects = Boolean(capabilities?.updateProjects);
  const canManageSettings = Boolean(capabilities?.manageSettings);

  const projectSlugById = useMemo(() => {
    const map: Record<string, string> = {};
    for (const p of projects) map[p.id] = p.slug;
    return map;
  }, [projects]);

  const tasksByProjectId = useMemo(() => {
    const map: Record<string, PluginTask[]> = {};
    for (const task of allTasks) {
      const list = map[task.projectId] ?? [];
      list.push(task);
      map[task.projectId] = list;
    }
    return map;
  }, [allTasks]);

  const finalStatusSlugsByProjectId = useMemo(() => {
    const map: Record<string, Set<string>> = {};
    for (const [pid, cols] of Object.entries(columnsByProjectId)) {
      map[pid] = new Set(cols.filter((c) => c.isFinal).map((c) => c.slug));
    }
    return map;
  }, [columnsByProjectId]);

  const statusNameByProjectAndSlug = useMemo(() => {
    const map = new Map<string, string>();
    for (const [pid, cols] of Object.entries(columnsByProjectId)) {
      for (const col of cols) {
        map.set(`${pid}:${col.slug}`, col.name);
      }
    }
    return map;
  }, [columnsByProjectId]);

  // Run computeStoryRollups PER PROJECT using each project's own final status slugs
  const rollupsByProjectId = useMemo(() => {
    const map = new Map<string, RollupComputationResult<PluginTask>>();
    const projectIds = new Set<string>([
      ...projects.map((p) => p.id),
      ...Object.keys(tasksByProjectId),
    ]);
    for (const pid of projectIds) {
      const pTasks = tasksByProjectId[pid] ?? [];
      const pRels = relationsByProjectId[pid] ?? [];
      const pFinals = finalStatusSlugsByProjectId[pid] ?? new Set<string>();
      map.set(
        pid,
        computeStoryRollups({
          allTasks: pTasks,
          relations: pRels,
          effortByTaskId,
          finalStatusSlugs: pFinals,
          todayDate: localToday,
        }),
      );
    }
    return map;
  }, [
    projects,
    tasksByProjectId,
    relationsByProjectId,
    effortByTaskId,
    finalStatusSlugsByProjectId,
    localToday,
  ]);

  const allLeafTaskIdSet = useMemo(() => {
    const set = new Set<string>();
    for (const r of rollupsByProjectId.values()) {
      for (const id of r.allLeafTaskIds) set.add(id);
    }
    return set;
  }, [rollupsByProjectId]);

  const getNodeRollup = (task: PluginTask) =>
    rollupsByProjectId.get(task.projectId)?.nodeByTaskId.get(task.id)?.rollup;

  const isParentRollupTask = (task: PluginTask) => Boolean(getNodeRollup(task)?.isParentRollup);

  const isTaskDone = (task: PluginTask) =>
    Boolean(finalStatusSlugsByProjectId[task.projectId]?.has(task.status));

  const labelsByTaskId = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const lbl of workspaceLabels) {
      if (!lbl.taskId) continue;
      const list = map.get(lbl.taskId) ?? [];
      list.push(lbl.name);
      map.set(lbl.taskId, list);
    }
    return map;
  }, [workspaceLabels]);

  const defaultProjectId = projects[0]?.id ?? allTasks[0]?.projectId ?? "";
  const defaultProjectTasks = tasksByProjectId[defaultProjectId] ?? allTasks;
  const defaultFinalSlugs = finalStatusSlugsByProjectId[defaultProjectId] ?? new Set<string>();

  const mutations = useAgileMutations({
    workspaceId,
    projectId: defaultProjectId,
    allTasks: defaultProjectTasks,
    finalStatusSlugs: defaultFinalSlugs,
    mirrorCustomFields: settings.mirrorCustomFields,
    canUpdateProjects,
  });

  const leaves = timeoffQuery.data?.entries ?? [];
  const holidays = timeoffQuery.data?.holidays ?? [];
  const nonViewerMembers = useMemo(() => members.filter((m) => m.role !== "viewer"), [members]);

  // Per-member dynamic workload forecast aligned with timeline buckets
  const memberForecasts = useMemo(() => {
    const loadByMemberDay = new Map<string, Map<string, number>>();
    const ensureMap = (key: string) => {
      let m = loadByMemberDay.get(key);
      if (!m) {
        m = new Map<string, number>();
        loadByMemberDay.set(key, m);
      }
      return m;
    };

    for (const task of allTasks) {
      if (!allLeafTaskIdSet.has(task.id)) continue;
      const norm = normalizeTaskDates(task);
      const doc = effortByTaskId[task.id];
      if (!norm || !doc || doc.planDays <= 0) continue;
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
      const memberKey = task.assigneeId ?? "__unassigned__";
      const map = ensureMap(memberKey);
      for (const [d, val] of Object.entries(dist)) {
        map.set(d, roundCentiDays((map.get(d) ?? 0) + val));
      }
    }

    const buildRow = (id: string, name: string, isUnassigned: boolean) => {
      const dayMap = loadByMemberDay.get(id) ?? new Map<string, number>();
      let totalLoad = 0;
      let totalCap = 0;
      const cells = buckets.map((bucket) => {
        const days = eachDayUtc(bucket.startDate, bucket.endDate);
        let load = 0;
        let cap = 0;
        for (const d of days) {
          load += dayMap.get(d) ?? 0;
          if (!isUnassigned) {
            cap += computeDayEffectiveCapacity({
              date: d,
              workingDays: settings.workingDays,
              dailyCapacityDays: settings.dailyCapacityDays,
              assigneeId: id,
              leaves,
              holidays,
            });
          }
        }
        load = roundCentiDays(load);
        cap = roundCentiDays(cap);
        totalLoad = roundCentiDays(totalLoad + load);
        totalCap = roundCentiDays(totalCap + cap);
        const leaveState = isUnassigned
          ? { approvedFull: undefined, approvedHalf: undefined, waitingLeave: undefined, holiday: undefined }
          : getCellLeaveState(id, bucket.startDate, bucket.endDate, leaves, holidays);
        return {
          key: bucket.key,
          startDate: bucket.startDate,
          load,
          cap,
          isTodayBucket: bucket.isTodayBucket,
          ...leaveState,
        };
      });
      return {
        id,
        name,
        isUnassigned,
        totalLoad,
        totalCap,
        overloaded: !isUnassigned && totalLoad > totalCap,
        cells,
      };
    };

    const rows = nonViewerMembers.map((m) => buildRow(m.id, m.name, false));
    const unassignedRow = buildRow("__unassigned__", t("common.unassigned"), true);
    if (unassignedRow.totalLoad > 0) {
      rows.push(unassignedRow);
    }
    return rows;
  }, [
    buckets,
    allLeafTaskIdSet,
    allTasks,
    effortByTaskId,
    settings.workingDays,
    settings.dailyCapacityDays,
    leaves,
    holidays,
    nonViewerMembers,
    t,
  ]);

  // Preserve scroll position when prepending earlier buckets during infinite horizontal scroll
  useLayoutEffect(() => {
    const prevWidth = pendingPrependWidthRef.current;
    if (prevWidth === null) return;
    pendingPrependWidthRef.current = null;
    const activeEl = layout.viewMode === "capacity" ? capacityScrollRef.current : scrollRef.current;
    if (activeEl) {
      activeEl.scrollLeft += activeEl.scrollWidth - prevWidth;
      savedScrollLeftRef.current = activeEl.scrollLeft;
    }
  }, [buckets.length, layout.viewMode]);

  // Preserve horizontal scroll position when switching between Timeline and Capacity views
  useLayoutEffect(() => {
    const activeEl = layout.viewMode === "capacity" ? capacityScrollRef.current : scrollRef.current;
    if (activeEl && savedScrollLeftRef.current > 0) {
      activeEl.scrollLeft = savedScrollLeftRef.current;
    }
  }, [layout.viewMode]);

  // Center/reveal Today column once on initial load or scale change
  useEffect(() => {
    if (timeoffQuery.isLoading || hasCustomRange || buckets.length === 0) return;
    if (autoScrolledScaleRef.current === scale) return;
    const activeEl = layout.viewMode === "capacity" ? capacityScrollRef.current : scrollRef.current;
    const todayIdx = buckets.findIndex((b) => b.isTodayBucket);
    if (!activeEl || todayIdx < 0) return;
    autoScrolledScaleRef.current = scale;
    const targetLeft = Math.max(0, todayIdx * colWidthPx - Math.max(colWidthPx * 2, 100));
    activeEl.scrollLeft = targetLeft;
    savedScrollLeftRef.current = targetLeft;
  }, [timeoffQuery.isLoading, hasCustomRange, buckets, scale, colWidthPx, layout.viewMode]);

  if (timeoffQuery.isLoading) {
    return (
      <div className="agile:space-y-2 agile:p-4" data-testid="timeline-loading">
        <Skeleton className="agile:h-10 agile:w-full" />
        <Skeleton className="agile:h-40 agile:w-full" />
      </div>
    );
  }

  if (timeoffQuery.error) {
    return (
      <div className="agile:flex agile:flex-col agile:items-center agile:gap-2 agile:p-8 agile:text-sm">
        <p>Failed to load Agile Timeline.</p>
        <Button type="button" size="sm" variant="outline" onClick={() => void timeoffQuery.refetch()}>
          {t("common.retry")}
        </Button>
      </div>
    );
  }

  const unscheduledTasks = allTasks.filter(
    (item) => !normalizeTaskDates(item) && !isParentRollupTask(item),
  );
  const scheduledAllCount = allTasks.length - unscheduledTasks.length;
  const visibleIds = new Set(tasks.map((item) => item.id));
  const isTaskVisibleInGrid = (item: PluginTask) =>
    Boolean(normalizeTaskDates(item)) ||
    hasAnyWorklogInWindow(effortByTaskId[item.id], windowFrom, windowTo);

  const visibleScheduledTasks = tasks.filter(isTaskVisibleInGrid);
  const allParentStories = Array.from(rollupsByProjectId.values()).flatMap((r) => r.parentStories);
  const visibleParentStories = allParentStories.filter(
    (storyNode) =>
      visibleIds.has(storyNode.story.id) || storyNode.children.some((c) => visibleIds.has(c.story.id)),
  );
  const isEmpty = visibleScheduledTasks.length === 0 && visibleParentStories.length === 0;

  const toggleGroup = (key: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const activeCols = layout.columns;
  const leftWidthPx = Math.min(580, 220 + activeCols.length * 70);
  const showCrossProjectClaims = scope === "workspace" && workspaceComplete && !isFiltered;
  const capacityLeftWidthPx = showCrossProjectClaims ? 360 : 284;

  const scrollToToday = () => {
    if (hasCustomRange && !buckets.some((b) => b.isTodayBucket)) {
      setCustomRange({ from: "", to: "" });
      autoScrolledScaleRef.current = null;
      return;
    }
    const activeEl = layout.viewMode === "capacity" ? capacityScrollRef.current : scrollRef.current;
    const todayIdx = buckets.findIndex((b) => b.isTodayBucket);
    if (!activeEl || todayIdx < 0) return;
    const targetLeft = Math.max(0, todayIdx * colWidthPx - Math.max(colWidthPx * 2, 100));
    savedScrollLeftRef.current = targetLeft;
    if (typeof activeEl.scrollTo === "function") {
      activeEl.scrollTo({ left: targetLeft, behavior: "smooth" });
    } else {
      activeEl.scrollLeft = targetLeft;
    }
  };

  const handleInfiniteScroll = (el: HTMLDivElement | null) => {
    if (!el) return;
    savedScrollLeftRef.current = el.scrollLeft;
    if (hasCustomRange || el.clientWidth <= 0) return;

    const maxBefore = scale === "day" ? 180 : scale === "week" ? 36 : 12;
    const maxAfter = scale === "day" ? 180 : scale === "week" ? 36 : 12;
    const chunk = scale === "day" ? 14 : scale === "week" ? 6 : 4;

    if (el.scrollLeft < 180 && pendingPrependWidthRef.current === null && rangeOffset.before < maxBefore) {
      pendingPrependWidthRef.current = el.scrollWidth;
      setRangeOffset((prev) => ({
        ...prev,
        before: Math.min(maxBefore, prev.before + chunk),
      }));
    } else if (
      el.scrollWidth - el.scrollLeft - el.clientWidth < 180 &&
      rangeOffset.after < maxAfter
    ) {
      setRangeOffset((prev) => ({
        ...prev,
        after: Math.min(maxAfter, prev.after + chunk),
      }));
    }
  };

  const handleCapacityScroll = () => handleInfiniteScroll(capacityScrollRef.current);
  const handleTimelineScroll = () => handleInfiniteScroll(scrollRef.current);

  const handleAssignTask = async (task: PluginTask, nextAssigneeId: string | null) => {
    const nextMember = nextAssigneeId ? members.find((m) => m.id === nextAssigneeId) : undefined;
    try {
      await updateTask(task.id, { assigneeId: nextAssigneeId });
      patchTaskInBundleCache(queryClient, workspaceId, task.projectId, task.id, {
        assigneeId: nextAssigneeId,
        assigneeName: nextMember?.name ?? null,
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update assignee");
    }
  };

  const switchScale = (next: ZoomScale) => {
    setScale(next);
    autoScrolledScaleRef.current = null;
    if (next === "day") setRangeOffset({ before: 14, after: 28 });
    else if (next === "week") setRangeOffset({ before: 6, after: 12 });
    else setRangeOffset({ before: 3, after: 8 });
  };

  const updateLayout = (partial: Partial<TimelineLayoutConfig>) => {
    setLayout((prev) => {
      const next: TimelineLayoutConfig = { ...prev, ...partial };
      saveTimelineLayout(scope, next);
      return next;
    });
  };

  const commitScheduleChange = async (
    task: PluginTask,
    startDate: string,
    dueDate: string,
    isUnscheduledZeroPlan: boolean,
  ) => {
    try {
      await updateTask(task.id, { startDate, dueDate });
      patchTaskInBundleCache(queryClient, workspaceId, task.projectId, task.id, {
        startDate,
        dueDate,
      });
      if (isUnscheduledZeroPlan) {
        const initialPlan = computeInitialPlanDaysForUnscheduledDrop({
          startDate,
          dueDate,
          assigneeId: task.assigneeId,
          workingDays: settings.workingDays,
          dailyCapacityDays: settings.dailyCapacityDays,
          leaves,
          holidays,
        });
        if (initialPlan > 0) {
          try {
            const existingDoc = effortByTaskId[task.id];
            await mutations.putEffort.mutateAsync({
              taskId: task.id,
              planDays: initialPlan,
              expectedUpdatedAt: getEffectivePlanUpdatedAt(existingDoc),
              projectId: task.projectId,
              allTasks: tasksByProjectId[task.projectId] ?? allTasks,
              finalStatusSlugs: finalStatusSlugsByProjectId[task.projectId] ?? new Set<string>(),
            });
          } catch (err) {
            toast.error(
              err instanceof Error
                ? `Scheduled bar saved (Plan = 0.0d): ${err.message}`
                : "Scheduled bar saved, but failed to initialize Plan (d)",
            );
          }
        }
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update task schedule");
    }
  };

  const applyCandidateSchedule = async (
    task: PluginTask,
    direction: "move" | "resize-start" | "resize-end",
    rawStart: string,
    rawEnd: string,
    fromUnscheduled: boolean,
  ) => {
    if (!canUpdateTasks) return;
    let startDate = rawStart;
    let dueDate = rawEnd < rawStart ? rawStart : rawEnd;

    if (fromUnscheduled && startDate === dueDate) {
      startDate = snapWeekendDropToWorkingDay({
        date: startDate,
        workingDays: settings.workingDays,
        assigneeId: task.assigneeId,
        leaves,
        holidays,
      });
      dueDate = startDate;
    }

    const existingPlan = effortByTaskId[task.id]?.planDays ?? 0;
    const isUnscheduledZeroPlan = fromUnscheduled && existingPlan === 0;

    if (
      hasBlockingLeaveOrHoliday({
        startDate,
        endDate: dueDate,
        assigneeId: task.assigneeId,
        leaves,
        holidays,
      })
    ) {
      setConflict({
        task,
        direction,
        candidateStart: startDate,
        candidateEnd: dueDate,
        isUnscheduledZeroPlan,
      });
      return;
    }

    await commitScheduleChange(task, startDate, dueDate, isUnscheduledZeroPlan);
  };

  const handleResolveConflict = async (mode: "skip" | "keep") => {
    if (!conflict) return;
    const current = conflict;
    setConflict(null);
    if (mode === "keep") {
      await commitScheduleChange(
        current.task,
        current.candidateStart,
        current.candidateEnd,
        current.isUnscheduledZeroPlan,
      );
      return;
    }
    const skipped = skipLeaveDates({
      direction: current.direction,
      candidateStart: current.candidateStart,
      candidateEnd: current.candidateEnd,
      workingDays: settings.workingDays,
      assigneeId: current.task.assigneeId,
      leaves,
      holidays,
    });
    if (skipped.exhausted) {
      toast.info(t("timeline.skipExhausted"));
    }
    await commitScheduleChange(
      current.task,
      skipped.startDate,
      skipped.dueDate,
      current.isUnscheduledZeroPlan,
    );
  };

  const draggedTask = dragTaskId ? allTasks.find((item) => item.id === dragTaskId) ?? null : null;
  const hoveredBucket = dragOverTarget
    ? buckets.find((b) => b.key === dragOverTarget.bucketKey) ?? null
    : null;
  const activePreviewTask = resizeState?.task ?? draggedTask;
  const activePreviewRowId = resizeState?.task.id ?? dragOverTarget?.rowId ?? null;
  const ghostSpan = (() => {
    if (resizeState) {
      return {
        startDate: resizeState.candidateStart,
        endDate: resizeState.candidateEnd,
      };
    }
    if (!draggedTask || !hoveredBucket) return null;
    const draggedNorm = normalizeTaskDates(draggedTask);
    if (draggedNorm) {
      const len = diffDaysUtc(draggedNorm.startDate, draggedNorm.dueDate);
      return {
        startDate: hoveredBucket.startDate,
        endDate: addDaysUtc(hoveredBucket.startDate, len),
      };
    }
    const plan = effortByTaskId[draggedTask.id]?.planDays ?? 0;
    const extraDays = plan > 1 ? Math.min(13, Math.ceil(plan) - 1) : 0;
    return {
      startDate: hoveredBucket.startDate,
      endDate: addDaysUtc(hoveredBucket.startDate, extraDays),
    };
  })();

  const startEdgeResize = (
    e: React.PointerEvent<HTMLButtonElement>,
    task: PluginTask,
    edge: "start" | "end",
    origStart: string,
    origEnd: string,
  ) => {
    if (!canUpdateTasks || e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    const track = e.currentTarget.closest('[data-timeline-track="true"]');
    if (!track) return;
    const rect = track.getBoundingClientRect();
    if (rect.width <= 0 || buckets.length === 0) return;

    resizingRef.current = true;
    resizeMovedRef.current = false;
    const startX = e.clientX;
    let latestStart = origStart;
    let latestEnd = origEnd;

    setResizeState({
      task,
      edge,
      origStart,
      origEnd,
      candidateStart: origStart,
      candidateEnd: origEnd,
    });

    const onMove = (ev: PointerEvent) => {
      if (Math.abs(ev.clientX - startX) >= 4) {
        resizeMovedRef.current = true;
      }
      const ratio = Math.max(0, Math.min(0.9999, (ev.clientX - rect.left) / rect.width));
      const idx = Math.floor(ratio * buckets.length);
      const bucket = buckets[idx];
      if (!bucket) return;
      if (edge === "start") {
        latestStart = bucket.startDate <= origEnd ? bucket.startDate : origEnd;
        latestEnd = origEnd;
      } else {
        latestStart = origStart;
        latestEnd = bucket.endDate >= origStart ? bucket.endDate : origStart;
      }
      setResizeState({
        task,
        edge,
        origStart,
        origEnd,
        candidateStart: latestStart,
        candidateEnd: latestEnd,
      });
    };

    const cleanup = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      setResizeState(null);
      setTimeout(() => {
        resizingRef.current = false;
      }, 0);
    };

    const onUp = () => {
      const didMove = resizeMovedRef.current;
      cleanup();
      if (didMove && (latestStart !== origStart || latestEnd !== origEnd)) {
        dragEndedAtRef.current = Date.now();
        void applyCandidateSchedule(
          task,
          edge === "start" ? "resize-start" : "resize-end",
          latestStart,
          latestEnd,
          false,
        );
      }
    };

    const onCancel = () => {
      cleanup();
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
  };

  const COL_HEADER_LABELS: Record<TimelineColumnKey, { label: string; width: string; align: string }> = {
    status: { label: "Status", width: "agile:w-[68px]", align: "agile:text-left" },
    assignee: { label: "PIC", width: "agile:w-6", align: "agile:text-center" },
    labels: { label: "Tag", width: "agile:w-[76px]", align: "agile:text-left" },
    log_est: { label: "Log / Est", width: "agile:w-[62px]", align: "agile:text-right" },
    remaining: { label: "Rem", width: "agile:w-[44px]", align: "agile:text-right" },
    dates: { label: "Dates", width: "agile:w-[76px]", align: "agile:text-right" },
  };

  const renderMetaHeaders = () => (
    <div className="agile:flex agile:shrink-0 agile:items-center agile:gap-1.5">
      {activeCols.map((col) => {
        const meta = COL_HEADER_LABELS[col];
        return (
          <span
            key={col}
            className={`${meta.width} ${meta.align} agile:truncate agile:font-mono agile:text-[10px] agile:font-medium agile:text-muted-foreground`}
          >
            {meta.label}
          </span>
        );
      })}
    </div>
  );

  const renderMetaColumns = (task: PluginTask, planDays: number, actualDays: number) => {
    const isDone = isTaskDone(task);
    const remainingDays = isDone ? 0 : roundCentiDays(Math.max(0, planDays - actualDays));
    const norm = normalizeTaskDates(task);
    const taskLabels = labelsByTaskId.get(task.id) ?? [];
    const statusLabel =
      statusNameByProjectAndSlug.get(`${task.projectId}:${task.status}`) ?? task.status;

    return (
      <div className="agile:flex agile:shrink-0 agile:items-center agile:gap-1.5">
        {activeCols.map((col: TimelineColumnKey) => {
          if (col === "status") {
            return (
              <span
                key={col}
                data-col="status"
                className="agile:w-[68px] agile:truncate agile:rounded agile:border agile:border-border/70 agile:px-1 agile:text-[10px] agile:text-muted-foreground"
              >
                {statusLabel}
              </span>
            );
          }
          if (col === "assignee") {
            return (
              <AssigneePopover
                key={col}
                assigneeId={task.assigneeId}
                assigneeName={task.assigneeName}
                members={members}
                taskTitle={task.title}
                canAssign={canUpdateTasks}
                onAssign={(nextId) => void handleAssignTask(task, nextId)}
              />
            );
          }
          if (col === "labels") {
            return (
              <span
                key={col}
                data-col="labels"
                title={taskLabels.join(", ")}
                className="agile:w-[76px] agile:truncate agile:rounded agile:bg-muted/50 agile:px-1 agile:text-[10px] agile:text-muted-foreground"
              >
                {taskLabels[0] ?? "—"}
              </span>
            );
          }
          if (col === "log_est") {
            return (
              <span
                key={col}
                data-col="log_est"
                title={`Logged ${actualDays.toFixed(1)}d / Plan ${planDays.toFixed(1)}d`}
                className="agile:w-[62px] agile:text-right agile:font-mono agile:text-[10px] agile:tabular-nums agile:text-muted-foreground"
              >
                {actualDays.toFixed(1)}/{planDays.toFixed(1)}d
              </span>
            );
          }
          if (col === "remaining") {
            return (
              <span
                key={col}
                data-col="remaining"
                title={`Remaining ${remainingDays.toFixed(1)}d`}
                className="agile:w-[44px] agile:text-right agile:font-mono agile:text-[10px] agile:tabular-nums agile:text-muted-foreground"
              >
                {remainingDays.toFixed(1)}d
              </span>
            );
          }
          return (
            <span
              key={col}
              data-col="dates"
              title={norm ? `${norm.startDate} → ${norm.dueDate}` : "Unscheduled"}
              className="agile:w-[76px] agile:text-right agile:font-mono agile:text-[10px] agile:tabular-nums agile:text-muted-foreground"
            >
              {norm ? `${norm.startDate.slice(5)}–${norm.dueDate.slice(5)}` : "Unset"}
            </span>
          );
        })}
      </div>
    );
  };

  const renderLeafRow = (task: PluginTask, indentLevel: number) => {
    const norm = normalizeTaskDates(task);
    const bounds = norm ? computeSpanBounds(norm.startDate, norm.dueDate, buckets) : null;
    const doc = effortByTaskId[task.id];
    const normalizedWorklogs = normalizeTaskWorklogs(doc);
    const nodeRollup = getNodeRollup(task);
    const planDays = doc?.planDays ?? 0;
    const actualDays = nodeRollup?.actualDays ?? 0;
    const isDone = isTaskDone(task);
    const hasBlocker = Boolean(nodeRollup?.hasActiveBlocker);
    const projectSlug = projectSlugById[task.projectId];

    let barStyleClass =
      "agile:border-border agile:bg-card/95 agile:text-foreground agile:hover:border-foreground/40";
    if (isDone) {
      barStyleClass =
        "agile:border-success/40 agile:bg-success/15 agile:text-success-foreground";
    } else if (hasBlocker) {
      barStyleClass =
        "agile:border-warning/50 agile:bg-warning/15 agile:text-warning-foreground";
    } else if (!task.assigneeId) {
      barStyleClass =
        "agile:border-destructive/40 agile:bg-destructive/10 agile:text-destructive-foreground";
    }

    const barLabel =
      actualDays > 0
        ? `${getInitials(task.assigneeName)} · ${actualDays.toFixed(1)}/${planDays.toFixed(1)}d`
        : `${getInitials(task.assigneeName)} · ${planDays.toFixed(1)}d`;

    const padLeftPx = 12 + indentLevel * 18;

    return (
      <div
        key={task.id}
        style={{ gridTemplateColumns: `${leftWidthPx}px ${trackWidthPx}px` }}
        className={`agile:grid agile:border-b agile:border-border/60 agile:text-xs ${
          scale === "day" ? "agile:min-h-[54px]" : "agile:min-h-[48px]"
        }`}
      >
        {/* Sticky Left Label & Metadata Cell */}
        <div
          style={{ paddingLeft: `${padLeftPx}px` }}
          className="agile:sticky agile:left-0 agile:z-20 agile:flex agile:items-center agile:justify-between agile:gap-2 agile:border-r agile:border-border agile:bg-card agile:py-1.5 agile:pr-3"
        >
          <div className="agile:flex agile:min-w-0 agile:items-center agile:gap-1.5">
            <span className="agile:shrink-0 agile:text-[10px] agile:text-muted-foreground">
              {isDone ? "✓" : hasBlocker ? "!" : "○"}
            </span>
            {task.number != null && (
              <span className="agile:shrink-0 agile:font-mono agile:text-[10px] agile:text-muted-foreground">
                {scope === "workspace" && projectSlug
                  ? `${projectSlug.toUpperCase()}-${task.number}`
                  : `#${task.number}`}
              </span>
            )}
            <button
              type="button"
              title={task.title}
              className="agile:cursor-pointer agile:truncate agile:text-left agile:font-medium agile:hover:underline"
              onClick={() => openTask(task.id)}
            >
              {task.title}
            </button>
          </div>
          {renderMetaColumns(task, planDays, actualDays)}
        </div>

        {/* Right Timeline Track (isolated stacking context so draggable bars never paint above frozen left columns) */}
        <div className="agile:relative agile:z-0 agile:overflow-hidden" data-timeline-track="true">
          {/* Day Zoom: unified full-height Gantt bar (interactive top strip + clickable daily worklog slots inside) */}
          {scale === "day" && bounds && (
            <>
              <div
                data-testid={`day-span-backdrop-${task.id}`}
                className="agile:pointer-events-none agile:absolute agile:inset-y-[3px] agile:z-0 agile:px-0.5"
                style={{
                  left: `${(bounds.firstIdx / buckets.length) * 100}%`,
                  width: `${((bounds.lastIdx - bounds.firstIdx + 1) / buckets.length) * 100}%`,
                }}
              >
                <div
                  className={`agile:relative agile:h-full agile:w-full agile:overflow-hidden agile:rounded-md agile:border ${
                    isDone
                      ? "agile:border-success/35 agile:bg-success/8"
                      : hasBlocker
                        ? "agile:border-warning/40 agile:bg-warning/8"
                        : !task.assigneeId
                          ? "agile:border-destructive/35 agile:bg-destructive/8"
                          : "agile:border-border agile:bg-muted/20"
                  }`}
                >
                  {planDays > 0 && (
                    <div
                      aria-hidden="true"
                      className={`agile:absolute agile:inset-x-0 agile:bottom-0 agile:h-[2px] ${
                        isDone
                          ? "agile:bg-success/70"
                          : hasBlocker
                            ? "agile:bg-warning/70"
                            : "agile:bg-foreground/25"
                      }`}
                      style={{
                        width: `${Math.min(100, Math.round((actualDays / planDays) * 100))}%`,
                      }}
                    />
                  )}
                </div>
              </div>
              <div
                data-testid={`day-schedule-bar-${task.id}`}
                className="agile:pointer-events-none agile:absolute agile:inset-x-0 agile:top-[3px] agile:z-20 agile:flex agile:items-center agile:px-0.5"
                style={{
                  left: `${(bounds.firstIdx / buckets.length) * 100}%`,
                  width: `${((bounds.lastIdx - bounds.firstIdx + 1) / buckets.length) * 100}%`,
                }}
              >
                <div
                  draggable={canUpdateTasks && !resizeState}
                  title={`${task.title} · ${actualDays.toFixed(1)}/${planDays.toFixed(1)}d · ${norm?.startDate ?? ""} → ${norm?.dueDate ?? ""} (Drag to reschedule, click to open)`}
                  onDragStart={(e) => {
                    if (resizingRef.current) {
                      e.preventDefault();
                      return;
                    }
                    e.dataTransfer.effectAllowed = "move";
                    e.dataTransfer.setData("text/plain", task.id);
                    hideNativeDragImage(e.dataTransfer);
                    setDragTaskId(task.id);
                    setDragFromUnscheduled(false);
                  }}
                  onDragEnd={() => {
                    setDragTaskId(null);
                    setDragFromUnscheduled(false);
                    setDragOverTarget(null);
                    dragEndedAtRef.current = Date.now();
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (Date.now() - dragEndedAtRef.current < 300) return;
                    openTask(task.id);
                  }}
                  className={`agile:pointer-events-auto agile:flex agile:h-[22px] agile:w-full agile:cursor-grab agile:items-center agile:justify-between agile:rounded-t-[5px] agile:border agile:px-0.5 agile:font-mono agile:text-[10px] agile:leading-none agile:tabular-nums agile:active:cursor-grabbing ${barStyleClass} ${
                    dragTaskId === task.id || resizeState?.task.id === task.id
                      ? "agile:opacity-40"
                      : "agile:opacity-100"
                  }`}
                >
                  {canUpdateTasks ? (
                    <button
                      type="button"
                      draggable={false}
                      aria-label={`Resize start ${task.title}`}
                      onMouseDown={(e) => e.stopPropagation()}
                      onPointerDown={(e) =>
                        norm && startEdgeResize(e, task, "start", norm.startDate, norm.dueDate)
                      }
                      onClick={(e) => {
                        e.stopPropagation();
                        if (resizeMovedRef.current) {
                          resizeMovedRef.current = false;
                          return;
                        }
                        if (norm) {
                          void applyCandidateSchedule(
                            task,
                            "resize-start",
                            addDaysUtc(norm.startDate, -1),
                            norm.dueDate,
                            false,
                          );
                        }
                      }}
                      className="agile:flex agile:h-full agile:w-4 agile:cursor-ew-resize agile:items-center agile:justify-center agile:rounded-tl-[4px] agile:transition-colors agile:hover:bg-foreground/15"
                    >
                      ‹
                    </button>
                  ) : (
                    <span />
                  )}
                  <span className="agile:truncate agile:px-1 agile:font-medium">
                    {actualDays.toFixed(1)}/{planDays.toFixed(1)}d
                  </span>
                  {canUpdateTasks ? (
                    <button
                      type="button"
                      draggable={false}
                      aria-label={`Resize end ${task.title}`}
                      onMouseDown={(e) => e.stopPropagation()}
                      onPointerDown={(e) =>
                        norm && startEdgeResize(e, task, "end", norm.startDate, norm.dueDate)
                      }
                      onClick={(e) => {
                        e.stopPropagation();
                        if (resizeMovedRef.current) {
                          resizeMovedRef.current = false;
                          return;
                        }
                        if (norm) {
                          void applyCandidateSchedule(
                            task,
                            "resize-end",
                            norm.startDate,
                            addDaysUtc(norm.dueDate, 1),
                            false,
                          );
                        }
                      }}
                      className="agile:flex agile:h-full agile:w-4 agile:cursor-ew-resize agile:items-center agile:justify-center agile:rounded-tr-[4px] agile:transition-colors agile:hover:bg-foreground/15"
                    >
                      ›
                    </button>
                  ) : (
                    <span />
                  )}
                </div>
              </div>
            </>
          )}

          {/* Interactive Day / Bucket Cells */}
          <div
            style={{ gridTemplateColumns: `repeat(${buckets.length}, minmax(0, 1fr))` }}
            className="agile:relative agile:z-10 agile:grid agile:h-full"
          >
            {buckets.map((b) => {
              const { approvedFull, approvedHalf, waitingLeave } = getCellLeaveState(
                task.assigneeId,
                b.startDate,
                b.endDate,
                leaves,
                holidays,
              );
              const isOverlapping =
                norm !== null && norm.startDate <= b.endDate && norm.dueDate >= b.startDate;
              const canDropHere =
                Boolean(dragTaskId) && (dragFromUnscheduled || dragTaskId === task.id);
              const isInGhostSpan =
                (canDropHere || resizeState?.task.id === task.id) &&
                activePreviewRowId === task.id &&
                ghostSpan !== null &&
                ghostSpan.startDate <= b.endDate &&
                ghostSpan.endDate >= b.startDate;

              // Day-zoom worklog summary for this cell
              const dayEntries = scale === "day" ? normalizedWorklogs[b.startDate] : undefined;
              const dayValues = dayEntries ? Object.values(dayEntries) : [];
              const daySum = roundCentiDays(
                dayValues.reduce((acc, entry) => acc + entry.actualDays, 0),
              );
              const contributorCount = dayValues.filter(
                (entry) => entry.actualDays > 0 || entry.note.trim().length > 0 || entry.isBlocker,
              ).length;
              const hasNoteOrBlocker = dayValues.some(
                (entry) => entry.note.trim().length > 0 || entry.isBlocker,
              );
              const cellHasBlocker = dayValues.some((entry) => entry.isBlocker);

              return (
                <button
                  key={b.key}
                  type="button"
                  disabled={!canUpdateTasks && scale !== "day"}
                  aria-label={`${task.title} · ${b.startDate}`}
                  onDragOver={(e) => {
                    if (!canUpdateTasks || !canDropHere) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = "move";
                    if (
                      dragOverTarget?.rowId !== task.id ||
                      dragOverTarget?.bucketKey !== b.key
                    ) {
                      setDragOverTarget({ rowId: task.id, bucketKey: b.key });
                    }
                  }}
                  onDragLeave={() => {
                    if (
                      dragOverTarget?.rowId === task.id &&
                      dragOverTarget?.bucketKey === b.key
                    ) {
                      setDragOverTarget(null);
                    }
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragOverTarget(null);
                    if (!canUpdateTasks || !dragTaskId || !canDropHere) return;
                    const dragged = allTasks.find((item) => item.id === dragTaskId);
                    setDragTaskId(null);
                    setDragFromUnscheduled(false);
                    dragEndedAtRef.current = Date.now();
                    if (!dragged) return;
                    const draggedNorm = normalizeTaskDates(dragged);
                    if (!draggedNorm) {
                      const plan = effortByTaskId[dragged.id]?.planDays ?? 0;
                      const extraDays = plan > 1 ? Math.min(13, Math.ceil(plan) - 1) : 0;
                      void applyCandidateSchedule(
                        dragged,
                        "move",
                        b.startDate,
                        addDaysUtc(b.startDate, extraDays),
                        true,
                      );
                    } else {
                      const spanLen = diffDaysUtc(draggedNorm.startDate, draggedNorm.dueDate);
                      void applyCandidateSchedule(
                        dragged,
                        "move",
                        b.startDate,
                        addDaysUtc(b.startDate, spanLen),
                        false,
                      );
                    }
                  }}
                  onClick={() => {
                    if (scale === "day") {
                      if (approvedFull && daySum === 0 && !hasNoteOrBlocker && canUpdateTasks) {
                        setTimeoffModal({ open: true, record: approvedFull });
                        return;
                      }
                      setDailyModal({
                        task,
                        date: b.startDate,
                        compactMode: true,
                        readOnly: !canUpdateTasks,
                      });
                      return;
                    }
                    if (!canUpdateTasks) return;
                    if (approvedFull) {
                      setTimeoffModal({ open: true, record: approvedFull });
                    } else if (approvedHalf && !isOverlapping) {
                      setTimeoffModal({ open: true, record: approvedHalf });
                    } else if (waitingLeave && !isOverlapping) {
                      setTimeoffModal({ open: true, record: waitingLeave });
                    } else {
                      setDailyModal({
                        task,
                        date: b.startDate,
                        compactMode: false,
                        readOnly: false,
                      });
                    }
                  }}
                  className={`agile-hover-cell agile:group/cell agile:relative agile:flex agile:min-h-[44px] agile:min-w-[44px] agile:w-full agile:cursor-pointer agile:items-center agile:justify-center agile:border-l agile:border-border/60 agile:px-0.5 agile:font-mono agile:text-[11px] agile:tabular-nums agile:transition-colors agile:disabled:cursor-default ${
                    scale === "day" && bounds ? "agile:min-h-[54px] agile:pt-[22px]" : "agile:min-h-[48px]"
                  } ${
                    b.isTodayBucket ? "agile:bg-info/6" : ""
                  } ${
                    isInGhostSpan
                      ? "agile:bg-info/15 agile:ring-1 agile:ring-inset agile:ring-info/50"
                      : ""
                  } ${approvedFull ? "agile-hatch-leave" : ""}`}
                >
                  {scale === "day" ? (
                    <>
                    {daySum > 0 ? (
                        <span
                          title={`${formatNumericDay(daySum)}d logged${contributorCount > 1 ? ` by ${contributorCount} contributors` : ""} on ${b.startDate}. Click to edit.`}
                          className="agile:font-medium agile:text-foreground"
                        >
                          {contributorCount > 1
                            ? `${formatNumericDay(daySum)}d (${contributorCount})`
                            : `${formatNumericDay(daySum)}d`}
                        </span>
                      ) : approvedFull ? (
                        <span className="agile:text-[10px] agile:text-muted-foreground">
                          {t("timeoff.leaveBadge")}
                        </span>
                      ) : approvedHalf ? (
                        <span className="agile:text-[10px] agile:text-muted-foreground">
                          {t("timeoff.halfBadge")}
                        </span>
                      ) : waitingLeave ? (
                        <span className="agile:rounded agile:border agile:border-dashed agile:border-warning/60 agile:px-1 agile:text-[10px] agile:text-warning-foreground">
                          {t("timeoff.waitBadge")}
                        </span>
                      ) : canUpdateTasks && !dragTaskId ? (
                        <span className="agile:pointer-events-none agile:text-xs agile:text-muted-foreground agile:opacity-0 agile:transition-opacity agile:group-hover/cell:opacity-70">
                          +
                        </span>
                      ) : null}
                      {hasNoteOrBlocker && (
                        <span
                          aria-hidden="true"
                          className={`agile:absolute agile:right-1.5 agile:h-1.5 agile:w-1.5 agile:rounded-full ${
                            isOverlapping ? "agile:top-[28px]" : "agile:top-1.5"
                          } ${
                            cellHasBlocker ? "agile:bg-warning" : "agile:bg-foreground/70"
                          }`}
                        />
                      )}
                    </>
                  ) : !isOverlapping && approvedFull ? (
                    <span className="agile:font-mono agile:text-[10px] agile:text-muted-foreground">
                      {t("timeoff.leaveBadge")}
                    </span>
                  ) : !isOverlapping && approvedHalf ? (
                    <span className="agile:font-mono agile:text-[10px] agile:text-muted-foreground">
                      {t("timeoff.halfBadge")}
                    </span>
                  ) : !isOverlapping && waitingLeave ? (
                    <span className="agile:rounded agile:border agile:border-dashed agile:border-warning/60 agile:px-1 agile:font-mono agile:text-[10px] agile:text-warning-foreground">
                      {t("timeoff.waitBadge")}
                    </span>
                  ) : !isOverlapping && canUpdateTasks && !dragTaskId ? (
                    <span className="agile:pointer-events-none agile:font-mono agile:text-xs agile:text-muted-foreground agile:opacity-0 agile:transition-opacity agile:group-hover/cell:opacity-70">
                      +
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          {/* Week/Month Zoom: Full-Height Interactive Horizontal Gantt Bar Overlay */}
          {scale !== "day" && bounds && (() => {
            const spanCols = bounds.lastIdx - bounds.firstIdx + 1;
            const isNarrowBar = spanCols === 1;
            const compactBarLabel =
              actualDays > 0
                ? `${actualDays.toFixed(1)}/${planDays.toFixed(1)}d`
                : `${planDays.toFixed(1)}d`;
            return (
            <div
              data-testid={`gantt-bar-${task.id}`}
              className="agile:pointer-events-none agile:absolute agile:inset-y-0 agile:z-20 agile:flex agile:items-stretch agile:px-0.5 agile:py-[3px]"
              style={{
                left: `${(bounds.firstIdx / buckets.length) * 100}%`,
                width: `${(spanCols / buckets.length) * 100}%`,
              }}
            >
              <div
                draggable={canUpdateTasks && !resizeState}
                onDragStart={(e) => {
                  if (resizingRef.current) {
                    e.preventDefault();
                    return;
                  }
                  e.dataTransfer.effectAllowed = "move";
                  e.dataTransfer.setData("text/plain", task.id);
                  hideNativeDragImage(e.dataTransfer);
                  setDragTaskId(task.id);
                  setDragFromUnscheduled(false);
                }}
                onDragEnd={() => {
                  setDragTaskId(null);
                  setDragFromUnscheduled(false);
                  setDragOverTarget(null);
                  dragEndedAtRef.current = Date.now();
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  if (Date.now() - dragEndedAtRef.current < 300) return;
                  openTask(task.id);
                }}
                className={`agile-press agile-hover-bar agile:group/bar agile:relative agile:flex agile:h-full agile:min-h-[40px] agile:w-full agile:cursor-grab agile:items-center agile:justify-between agile:gap-0.5 agile:overflow-hidden agile:rounded-md agile:border agile:px-0.5 agile:font-mono agile:text-[10px] agile:tabular-nums agile:active:cursor-grabbing agile:sm:text-[11px] ${
                  dragTaskId === task.id || resizeState?.task.id === task.id
                    ? "agile:pointer-events-none agile:opacity-35"
                    : "agile:pointer-events-auto"
                } ${barStyleClass}`}
              >
                {planDays > 0 && (
                  <div
                    aria-hidden="true"
                    className={`agile:pointer-events-none agile:absolute agile:inset-x-0 agile:bottom-0 agile:h-[2.5px] ${
                      isDone
                        ? "agile:bg-success/80"
                        : hasBlocker
                          ? "agile:bg-warning/80"
                          : "agile:bg-foreground/30"
                    }`}
                    style={{
                      width: `${Math.min(100, Math.round((actualDays / planDays) * 100))}%`,
                    }}
                  />
                )}
                {canUpdateTasks ? (
                  <button
                    type="button"
                    draggable={false}
                    aria-label="Resize start"
                    onMouseDown={(e) => e.stopPropagation()}
                    onPointerDown={(e) =>
                      norm && startEdgeResize(e, task, "start", norm.startDate, norm.dueDate)
                    }
                    onClick={(e) => {
                      e.stopPropagation();
                      if (resizeMovedRef.current) {
                        resizeMovedRef.current = false;
                        return;
                      }
                      if (norm) {
                        void applyCandidateSchedule(
                          task,
                          "resize-start",
                          addDaysUtc(norm.startDate, -1),
                          norm.dueDate,
                          false,
                        );
                      }
                    }}
                    className={`agile:flex agile:h-full agile:shrink-0 agile:cursor-ew-resize agile:items-center agile:justify-center agile:rounded-sm agile:text-muted-foreground agile:transition-colors agile:hover:bg-foreground/10 agile:hover:text-foreground ${
                      isNarrowBar ? "agile:w-3" : "agile:w-5"
                    }`}
                  >
                    ‹
                  </button>
                ) : (
                  <span />
                )}
                <span
                  title={`${task.title} · Logged ${actualDays.toFixed(1)}d / Plan ${planDays.toFixed(1)}d (${norm?.startDate ?? ""} → ${norm?.dueDate ?? ""}) · Drag to reschedule, click to open`}
                  className="agile:min-w-0 agile:truncate agile:px-0.5 agile:font-medium"
                >
                  {isNarrowBar ? compactBarLabel : barLabel}
                </span>
                <div className="agile:flex agile:shrink-0 agile:items-center agile:gap-0.5">
                  {canUpdateTasks && !isNarrowBar && (
                    <button
                      type="button"
                      draggable={false}
                      title={`Log work for ${task.title}`}
                      aria-label={`Log work ${task.title}`}
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        setDailyModal({
                          task,
                          date:
                            norm && localToday >= norm.startDate && localToday <= norm.dueDate
                              ? localToday
                              : norm?.startDate ?? localToday,
                          compactMode: false,
                          readOnly: false,
                        });
                      }}
                      className="agile:h-5 agile:cursor-pointer agile:rounded-sm agile:border agile:border-border/70 agile:bg-background/85 agile:px-1.5 agile:text-[10px] agile:font-medium agile:text-muted-foreground agile:hover:border-foreground/50 agile:hover:text-foreground"
                    >
                      + Log
                    </button>
                  )}
                  {hasBlocker && !isNarrowBar && (
                    <Badge variant="destructive" size="sm">
                      ! {t("common.blocker")}
                    </Badge>
                  )}
                  {canUpdateTasks && (
                    <button
                      type="button"
                      draggable={false}
                      aria-label="Resize end"
                      onMouseDown={(e) => e.stopPropagation()}
                      onPointerDown={(e) =>
                        norm && startEdgeResize(e, task, "end", norm.startDate, norm.dueDate)
                      }
                      onClick={(e) => {
                        e.stopPropagation();
                        if (resizeMovedRef.current) {
                          resizeMovedRef.current = false;
                          return;
                        }
                        if (norm) {
                          void applyCandidateSchedule(
                            task,
                            "resize-end",
                            norm.startDate,
                            addDaysUtc(norm.dueDate, 1),
                            false,
                          );
                        }
                      }}
                      className={`agile:flex agile:h-full agile:shrink-0 agile:cursor-ew-resize agile:items-center agile:justify-center agile:rounded-sm agile:text-muted-foreground agile:transition-colors agile:hover:bg-foreground/10 agile:hover:text-foreground ${
                        isNarrowBar ? "agile:w-3" : "agile:w-5"
                      }`}
                    >
                      ›
                    </button>
                  )}
                </div>
              </div>
            </div>
            );
          })()}

          {/* Drag or Resize Ghost Preview Bar */}
          {activePreviewTask &&
            activePreviewRowId === task.id &&
            ghostSpan &&
            (resizeState?.task.id === task.id || dragFromUnscheduled || dragTaskId === task.id) &&
            (() => {
              const ghostBounds = computeSpanBounds(
                ghostSpan.startDate,
                ghostSpan.endDate,
                buckets,
              );
              if (!ghostBounds) return null;
              const ghostDoc = effortByTaskId[activePreviewTask.id];
              const ghostPlan = ghostDoc?.planDays ?? 0;
              return (
                <div
                  className="agile:pointer-events-none agile:absolute agile:inset-y-0 agile:z-30 agile:flex agile:items-stretch agile:px-0.5 agile:py-[3px]"
                  style={{
                    left: `${(ghostBounds.firstIdx / buckets.length) * 100}%`,
                    width: `${((ghostBounds.lastIdx - ghostBounds.firstIdx + 1) / buckets.length) * 100}%`,
                  }}
                >
                  <div className="agile:flex agile:h-full agile:min-h-[38px] agile:w-full agile:items-center agile:justify-between agile:rounded-md agile:border agile:border-dashed agile:border-info/70 agile:bg-info/15 agile:px-2 agile:font-mono agile:text-[11px] agile:tabular-nums agile:text-info-foreground">
                    <span className="agile:truncate">
                      {getInitials(activePreviewTask.assigneeName)} · {ghostPlan.toFixed(1)}d
                    </span>
                    <span className="agile:shrink-0">
                      {ghostSpan.startDate.slice(5)}–{ghostSpan.endDate.slice(5)}
                    </span>
                  </div>
                </div>
              );
            })()}
        </div>
      </div>
    );
  };

  const renderStoryGroup = (
    storyNode: (typeof visibleParentStories)[number],
    indentLevel: number,
    nextLevelIdx: number,
    childPool: PluginTask[],
  ) => {
    const { story, rollup, children } = storyNode;
    const key = `story:${story.id}:${indentLevel}`;
    const collapsed = Boolean(collapsedGroups[key]);
    const minStart = rollup.spanStartDate;
    const maxDue = rollup.spanDueDate;
    const bounds = minStart && maxDue ? computeSpanBounds(minStart, maxDue, buckets) : null;
    const padLeftPx = 12 + indentLevel * 18;

    return (
      <div key={key}>
        <div
          style={{ gridTemplateColumns: `${leftWidthPx}px ${trackWidthPx}px` }}
          className="agile:grid agile:min-h-[44px] agile:border-b agile:border-border/70 agile:bg-muted/15 agile:text-xs"
        >
          <div
            style={{ paddingLeft: `${padLeftPx}px` }}
            className="agile:sticky agile:left-0 agile:z-20 agile:flex agile:items-center agile:justify-between agile:gap-2 agile:border-r agile:border-border agile:bg-card agile:py-1.5 agile:pr-3"
          >
            <div className="agile:flex agile:min-w-0 agile:items-center agile:gap-1.5">
              <button
                type="button"
                aria-label={collapsed ? "Expand" : "Collapse"}
                aria-expanded={!collapsed}
                title={collapsed ? "Expand subtasks" : "Collapse subtasks"}
                onClick={() => toggleGroup(key)}
                className="agile:inline-flex agile:h-6 agile:w-6 agile:shrink-0 agile:cursor-pointer agile:items-center agile:justify-center agile:rounded agile:text-muted-foreground agile:transition-colors agile:hover:bg-muted/70 agile:hover:text-foreground agile:focus-visible:outline-none agile:focus-visible:ring-1 agile:focus-visible:ring-ring"
              >
                {collapsed ? "▸" : "▾"}
              </button>
              <button
                type="button"
                title={story.title}
                className="agile:cursor-pointer agile:truncate agile:text-left agile:font-medium agile:hover:underline"
                onClick={() => openTask(story.id)}
              >
                {story.title}
              </button>
              <span className="agile:shrink-0 agile:text-[10px] agile:text-muted-foreground">
                ({childPool.length || children.length})
              </span>
            </div>
            <span className="agile:shrink-0 agile:font-mono agile:text-[10px] agile:tabular-nums agile:text-muted-foreground">
              {rollup.actualDays.toFixed(1)}/{rollup.planDays.toFixed(1)}d
            </span>
          </div>

          <div className="agile:relative agile:z-0 agile:overflow-hidden">
            <div
              style={{ gridTemplateColumns: `repeat(${buckets.length}, minmax(0, 1fr))` }}
              className="agile:grid agile:h-full"
            >
              {buckets.map((b) => (
                <div
                  key={b.key}
                  className={`agile:min-h-[44px] agile:border-l agile:border-border/60 ${
                    b.isTodayBucket ? "agile:bg-info/6" : ""
                  }`}
                />
              ))}
            </div>
            {bounds && minStart && maxDue && (
              <div
                className="agile:pointer-events-none agile:absolute agile:inset-y-0 agile:flex agile:items-stretch agile:px-0.5 agile:py-[4px]"
                style={{
                  left: `${(bounds.firstIdx / buckets.length) * 100}%`,
                  width: `${((bounds.lastIdx - bounds.firstIdx + 1) / buckets.length) * 100}%`,
                }}
              >
                <div className="agile:relative agile:flex agile:h-full agile:min-h-[34px] agile:w-full agile:items-center agile:justify-between agile:overflow-hidden agile:rounded-md agile:border agile:border-border agile:bg-muted/35 agile:px-2.5 agile:font-mono agile:text-[11px] agile:text-muted-foreground">
                  <div
                    aria-hidden="true"
                    className="agile:pointer-events-none agile:absolute agile:inset-x-0 agile:bottom-0 agile:h-[2.5px] agile:bg-foreground/30"
                    style={{
                      width: `${
                        rollup.totalCount > 0
                          ? Math.round((rollup.completedCount / rollup.totalCount) * 100)
                          : 0
                      }%`,
                    }}
                  />
                  <span className="agile:truncate">
                    Roll-up {minStart.slice(5)} – {maxDue.slice(5)}
                  </span>
                  <span className="agile:shrink-0 agile:tabular-nums">
                    {rollup.completedCount}/{rollup.totalCount}
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>

        {!collapsed && renderGroupLevel(nextLevelIdx, childPool, indentLevel + 1, `${key}/`)}
      </div>
    );
  };

  // Dynamic recursive group renderer driven directly by layout.groupBy (ordered multi-select checklist)
  const renderGroupLevel = (
    levelIdx: number,
    pool: PluginTask[],
    indentLevel: number,
    keyPrefix: string,
  ): React.ReactNode => {
    const level = layout.groupBy[levelIdx];
    if (!level) {
      return pool
        .filter((task) => !isParentRollupTask(task))
        .map((task) => renderLeafRow(task, indentLevel));
    }

    if (level === "project") {
      return projects.map((proj) => {
        const projTasks = pool.filter((item) => item.projectId === proj.id);
        if (projTasks.length === 0) return null;
        const projKey = `${keyPrefix}proj:${proj.id}`;
        const collapsed = Boolean(collapsedGroups[projKey]);
        const leafOnly = projTasks.filter((item) => !isParentRollupTask(item));
        const projPlan = roundCentiDays(
          leafOnly.reduce((acc, item) => acc + (effortByTaskId[item.id]?.planDays ?? 0), 0),
        );
        const projActual = roundCentiDays(
          leafOnly.reduce((acc, item) => acc + (getNodeRollup(item)?.actualDays ?? 0), 0),
        );
        const padLeftPx = 12 + indentLevel * 18;

        return (
          <div key={projKey}>
            <div
              style={{ gridTemplateColumns: `${leftWidthPx}px ${trackWidthPx}px` }}
              className="agile:grid agile:min-h-[44px] agile:border-b agile:border-border/70 agile:bg-muted/25 agile:text-xs"
            >
              <div
                style={{ paddingLeft: `${padLeftPx}px` }}
                className="agile:sticky agile:left-0 agile:z-20 agile:flex agile:items-center agile:justify-between agile:gap-2 agile:border-r agile:border-border agile:bg-card agile:py-1.5 agile:pr-3"
              >
                <div className="agile:flex agile:min-w-0 agile:items-center agile:gap-1.5">
                  <button
                    type="button"
                    aria-label={collapsed ? "Expand project" : "Collapse project"}
                    aria-expanded={!collapsed}
                    title={collapsed ? "Expand project" : "Collapse project"}
                    onClick={() => toggleGroup(projKey)}
                    className="agile:inline-flex agile:h-6 agile:w-6 agile:shrink-0 agile:cursor-pointer agile:items-center agile:justify-center agile:rounded agile:text-muted-foreground agile:transition-colors agile:hover:bg-muted/70 agile:hover:text-foreground agile:focus-visible:outline-none agile:focus-visible:ring-1 agile:focus-visible:ring-ring"
                  >
                    {collapsed ? "▸" : "▾"}
                  </button>
                  <Badge variant="outline" size="sm">
                    {proj.slug.toUpperCase()}
                  </Badge>
                  <span className="agile:truncate agile:font-medium">{proj.name}</span>
                </div>
                <span className="agile:shrink-0 agile:font-mono agile:text-[10px] agile:tabular-nums agile:text-muted-foreground">
                  {projActual.toFixed(1)}/{projPlan.toFixed(1)}d
                </span>
              </div>
              <div
                style={{ gridTemplateColumns: `repeat(${buckets.length}, minmax(0, 1fr))` }}
                className="agile:relative agile:z-0 agile:grid agile:overflow-hidden"
              >
                {buckets.map((b) => (
                  <div
                    key={b.key}
                    className={`agile:min-h-[44px] agile:border-l agile:border-border/60 ${
                      b.isTodayBucket ? "agile:bg-info/6" : ""
                    }`}
                  />
                ))}
              </div>
            </div>
            {!collapsed && renderGroupLevel(levelIdx + 1, projTasks, indentLevel + 1, `${projKey}/`)}
          </div>
        );
      });
    }

    if (level === "story") {
      const poolIds = new Set(pool.map((item) => item.id));
      const matchedStories = visibleParentStories.filter(
        (sn) => poolIds.has(sn.story.id) || sn.children.some((c) => poolIds.has(c.story.id)),
      );
      const claimedIds = new Set<string>();
      for (const sn of matchedStories) {
        claimedIds.add(sn.story.id);
        for (const c of sn.children) claimedIds.add(c.story.id);
      }
      const unparented = pool.filter((item) => !claimedIds.has(item.id));
      return (
        <>
          {matchedStories.map((sn) => {
            const childPool = sn.children
              .map((c) => c.story)
              .filter((child) => poolIds.has(child.id));
            return renderStoryGroup(sn, indentLevel, levelIdx + 1, childPool);
          })}
          {unparented.length > 0 &&
            renderGroupLevel(levelIdx + 1, unparented, indentLevel, `${keyPrefix}u/`)}
        </>
      );
    }

    // level === "assignee"
    const tasksByAssignee = new Map<string, PluginTask[]>();
    for (const task of pool) {
      if (isParentRollupTask(task)) continue;
      const key = task.assigneeId ?? "__unassigned__";
      const list = tasksByAssignee.get(key) ?? [];
      list.push(task);
      tasksByAssignee.set(key, list);
    }

    const lanes: { id: string; name: string; tasks: PluginTask[] }[] = nonViewerMembers
      .map((m) => ({
        id: m.id,
        name: m.name,
        tasks: tasksByAssignee.get(m.id) ?? [],
      }))
      .filter((lane) => lane.tasks.length > 0 || (levelIdx === 0 && leaves.some((l) => l.userId === lane.id)));

    const unassignedTasks = tasksByAssignee.get("__unassigned__") ?? [];
    if (unassignedTasks.length > 0) {
      lanes.push({ id: "__unassigned__", name: t("common.unassigned"), tasks: unassignedTasks });
    }

    return lanes.map((lane) => {
      const laneKey = `${keyPrefix}asg:${lane.id}`;
      const collapsed = Boolean(collapsedGroups[laneKey]);
      const lanePlan = roundCentiDays(
        lane.tasks.reduce((acc, item) => acc + (effortByTaskId[item.id]?.planDays ?? 0), 0),
      );
      const isUnassigned = lane.id === "__unassigned__";
      const padLeftPx = 12 + indentLevel * 18;
      return (
        <div key={laneKey}>
          <div
            style={{ gridTemplateColumns: `${leftWidthPx}px ${trackWidthPx}px` }}
            className="agile:grid agile:min-h-[44px] agile:border-b agile:border-border/70 agile:bg-muted/15 agile:text-xs"
          >
            <div
              style={{ paddingLeft: `${padLeftPx}px` }}
              className="agile:sticky agile:left-0 agile:z-20 agile:flex agile:items-center agile:justify-between agile:gap-2 agile:border-r agile:border-border agile:bg-card agile:py-1.5 agile:pr-3"
            >
              <div className="agile:flex agile:min-w-0 agile:items-center agile:gap-1.5">
                <button
                  type="button"
                  aria-label={collapsed ? "Expand" : "Collapse"}
                  aria-expanded={!collapsed}
                  title={collapsed ? `Expand tasks for ${lane.name}` : `Collapse tasks for ${lane.name}`}
                  onClick={() => toggleGroup(laneKey)}
                  className="agile:inline-flex agile:h-6 agile:w-6 agile:shrink-0 agile:cursor-pointer agile:items-center agile:justify-center agile:rounded agile:text-muted-foreground agile:transition-colors agile:hover:bg-muted/70 agile:hover:text-foreground agile:focus-visible:outline-none agile:focus-visible:ring-1 agile:focus-visible:ring-ring"
                >
                  {collapsed ? "▸" : "▾"}
                </button>
                <span className="agile:inline-flex agile:h-5 agile:w-5 agile:shrink-0 agile:items-center agile:justify-center agile:rounded-full agile:border agile:border-border agile:bg-muted/40 agile:font-mono agile:text-[9px]">
                  {isUnassigned ? "?" : getInitials(lane.name)}
                </span>
                <span title={lane.name} className="agile:truncate agile:font-medium">
                  {lane.name}
                </span>
              </div>
              <span className="agile:shrink-0 agile:font-mono agile:text-[10px] agile:tabular-nums agile:text-muted-foreground">
                {lanePlan.toFixed(1)}d
              </span>
            </div>
            <div
              style={{ gridTemplateColumns: `repeat(${buckets.length}, minmax(0, 1fr))` }}
              className="agile:relative agile:z-0 agile:grid agile:overflow-hidden"
            >
              {buckets.map((b) => {
                const { approvedFull, approvedHalf, waitingLeave } = isUnassigned
                  ? { approvedFull: undefined, approvedHalf: undefined, waitingLeave: undefined }
                  : getCellLeaveState(lane.id, b.startDate, b.endDate, leaves, holidays);
                return (
                  <div
                    key={b.key}
                    className={`agile:flex agile:min-h-[44px] agile:items-center agile:justify-center agile:border-l agile:border-border/60 ${
                      b.isTodayBucket ? "agile:bg-info/6" : ""
                    } ${approvedFull ? "agile-hatch-leave" : ""}`}
                  >
                    {approvedFull ? (
                      <button
                        type="button"
                        onClick={() => setTimeoffModal({ open: true, record: approvedFull })}
                        className="agile:cursor-pointer agile:font-mono agile:text-[10px]"
                      >
                        {t("timeoff.leaveBadge")}
                      </button>
                    ) : approvedHalf ? (
                      <button
                        type="button"
                        onClick={() => setTimeoffModal({ open: true, record: approvedHalf })}
                        className="agile:cursor-pointer agile:font-mono agile:text-[10px]"
                      >
                        {t("timeoff.halfBadge")}
                      </button>
                    ) : waitingLeave ? (
                      <button
                        type="button"
                        onClick={() => setTimeoffModal({ open: true, record: waitingLeave })}
                        className="agile:cursor-pointer agile:rounded agile:border agile:border-dashed agile:border-warning/60 agile:px-1 agile:font-mono agile:text-[10px] agile:text-warning-foreground"
                      >
                        {t("timeoff.waitBadge")}
                      </button>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>
          {!collapsed && renderGroupLevel(levelIdx + 1, lane.tasks, indentLevel + 1, `${laneKey}/`)}
        </div>
      );
    });
  };

  const overloadedMembers = memberForecasts.filter((m) => m.overloaded);
  const allLeafTasks = allTasks.filter((item) => allLeafTaskIdSet.has(item.id));
  const groupLevelOptions: { value: TimelineGroupLevel; label: string }[] =
    allowedGroupLevelsForScope(scope).map((lvl) => ({
      value: lvl,
      label: lvl === "project" ? "Project" : lvl === "story" ? "Story" : "Assignee",
    }));
  const groupSummaryLabel =
    layout.groupBy.length === 0
      ? "Flat"
      : layout.groupBy
          .map((g) => (g === "project" ? "Project" : g === "story" ? "Story" : "Assignee"))
          .join(" › ");

  return (
    <div
      className={
        scope === "project"
          ? "agile:space-y-2.5 agile:px-4 agile:py-3 agile:text-sm agile:sm:px-6"
          : "agile:space-y-2.5 agile:text-sm"
      }
    >
      {/* Single Compact Timeline Toolbar */}
      <div className="agile:relative agile:z-30 agile:flex agile:flex-wrap agile:items-center agile:justify-between agile:gap-2 agile:rounded-md agile:border agile:border-border agile:bg-card agile:px-2.5 agile:py-1.5">
        <div className="agile:flex agile:flex-wrap agile:items-center agile:gap-1.5">
          <div
            role="group"
            aria-label="Zoom scale"
            className="agile:inline-flex agile:items-center agile:gap-0.5 agile:rounded-md agile:border agile:border-border agile:bg-muted/40 agile:p-0.5"
          >
            {(["day", "week", "month"] as const).map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={scale === s}
                onClick={() => switchScale(s)}
                className={`agile:h-6 agile:min-w-[44px] agile:cursor-pointer agile:rounded-sm agile:px-2 agile:text-xs agile:font-medium agile:transition-colors agile:sm:min-w-0 ${
                  scale === s
                    ? "agile:bg-card agile:text-foreground"
                    : "agile:text-muted-foreground agile:hover:text-foreground"
                }`}
              >
                {t(`timeline.${s}`)}
              </button>
            ))}
          </div>

          <Button
            type="button"
            size="xs"
            variant="outline"
            data-testid="timeline-today-btn"
            className="agile:min-h-[44px] agile:sm:min-h-[28px]"
            onClick={scrollToToday}
          >
            {t("timeline.jumpToday")}
          </Button>

          <DateRangePicker
            from={customRange.from}
            to={customRange.to}
            placeholder={t("timeline.dateRange")}
            clearLabel="Clear (Auto Scroll)"
            testId="timeline-range-btn"
            popoverTestId="timeline-range-popover"
            onChange={(next) => setCustomRange(next)}
            onClear={() => {
              setCustomRange({ from: "", to: "" });
              autoScrolledScaleRef.current = null;
            }}
          />

          {dragTaskId && (
            <span className="agile:ml-1 agile:font-mono agile:text-[11px] agile:text-info-foreground">
              Drop onto a date column.
            </span>
          )}
        </div>

        <div className="agile:flex agile:flex-wrap agile:items-center agile:gap-1.5">
          {/* Separated top-level mode switch: Timeline vs Capacity (no cramped stacking) */}
          <div
            role="group"
            aria-label="View mode"
            className="agile:inline-flex agile:items-center agile:gap-0.5 agile:rounded-md agile:border agile:border-border agile:bg-muted/40 agile:p-0.5"
          >
            <button
              type="button"
              aria-pressed={layout.viewMode === "timeline"}
              data-testid="timeline-view-timeline"
              onClick={() => updateLayout({ viewMode: "timeline" })}
              className={`agile:h-6 agile:min-w-[44px] agile:cursor-pointer agile:rounded-sm agile:px-2.5 agile:text-xs agile:font-medium agile:transition-colors agile:sm:min-w-0 ${
                layout.viewMode === "timeline"
                  ? "agile:bg-card agile:text-foreground"
                  : "agile:text-muted-foreground agile:hover:text-foreground"
              }`}
            >
              Timeline
            </button>
            <button
              type="button"
              aria-pressed={layout.viewMode === "capacity"}
              data-testid="timeline-view-capacity"
              onClick={() => updateLayout({ viewMode: "capacity" })}
              className={`agile:h-6 agile:min-w-[44px] agile:cursor-pointer agile:rounded-sm agile:px-2.5 agile:text-xs agile:font-medium agile:transition-colors agile:sm:min-w-0 ${
                layout.viewMode === "capacity"
                  ? "agile:bg-card agile:text-foreground"
                  : "agile:text-muted-foreground agile:hover:text-foreground"
              }`}
            >
              {t("timeline.capacity")}
            </button>
          </div>

          {layout.viewMode === "timeline" && (
            <>
              <MultiSelectDropdown
                label={t("timeline.group")}
                testId="timeline-group-select"
                align="right"
                showOrderBadge={true}
                preserveOptionOrder={false}
                emptyHint="Flat list"
                resetLabel="Flat"
                options={groupLevelOptions}
                selected={layout.groupBy}
                onChange={(next) => updateLayout({ groupBy: next })}
              />
              <MultiSelectDropdown
                label={t("timeline.columns")}
                testId="timeline-columns-select"
                align="right"
                options={TIMELINE_COLUMN_OPTIONS}
                selected={layout.columns}
                onChange={(next) => updateLayout({ columns: next })}
              />
              <Button
                type="button"
                size="xs"
                variant={unscheduledOpen ? "secondary" : "outline"}
                className="agile:min-h-[44px] agile:sm:min-h-[28px]"
                onClick={() => setUnscheduledOpen((v) => !v)}
              >
                {t("timeline.unscheduled")} ({unscheduledTasks.length})
              </Button>
            </>
          )}
          {canUpdateTasks && (
            <Button
              type="button"
              size="xs"
              variant="outline"
              className="agile:min-h-[44px] agile:sm:min-h-[28px]"
              onClick={() => setTimeoffModal({ open: true, defaultDate: localToday })}
            >
              {t("timeoff.add")}
            </Button>
          )}
        </div>
      </div>

      {/* Truncation or Leave Conflict Banner */}
      {(truncated ||
        timeoffQuery.data?.timeoffTruncated ||
        timeoffQuery.data?.holidayTruncated) && (
        <div className="agile:rounded agile:border agile:border-border agile:bg-muted/30 agile:px-3 agile:py-1.5 agile:text-xs">
          {t("common.truncatedBanner")}
        </div>
      )}

      {conflict && (
        <div
          role="alert"
          className="agile:flex agile:flex-wrap agile:items-center agile:justify-between agile:gap-2 agile:rounded-md agile:border agile:border-warning/50 agile:bg-warning/10 agile:px-3 agile:py-2 agile:text-xs"
        >
          <span>
            {t("timeline.leaveConflictTitle")}: <strong>{conflict.task.title}</strong> (
            {conflict.candidateStart} → {conflict.candidateEnd})
          </span>
          <div className="agile:flex agile:items-center agile:gap-2">
            <Button type="button" size="xs" onClick={() => void handleResolveConflict("skip")}>
              {t("timeline.skipLeaveDays")}
            </Button>
            <Button
              type="button"
              size="xs"
              variant="outline"
              onClick={() => void handleResolveConflict("keep")}
            >
              {t("timeline.keepAnyway")}
            </Button>
            <Button type="button" size="xs" variant="ghost" onClick={() => setConflict(null)}>
              {t("common.cancel")}
            </Button>
          </div>
        </div>
      )}

      {/* Unified Timeline Grid (with optional inline toggleable Capacity section) */}
      <div className="agile:flex agile:flex-col agile:gap-3 agile:lg:flex-row">
        {unscheduledOpen && (
          <aside className="agile:shrink-0 agile:space-y-2 agile:rounded-md agile:border agile:border-border agile:bg-card agile:p-3 agile:lg:w-[260px]">
            <div className="agile:flex agile:items-center agile:justify-between agile:text-xs agile:font-medium">
              <span>{t("timeline.unscheduled")}</span>
              <Badge variant="outline" size="sm">
                {unscheduledTasks.length}
              </Badge>
            </div>
            <p className="agile:text-[11px] agile:text-muted-foreground">
              {t("timeline.noScheduledHint")}
            </p>
            <div className="agile:max-h-[480px] agile:space-y-1.5 agile:overflow-y-auto">
              {unscheduledTasks.map((ut) => {
                const plan = effortByTaskId[ut.id]?.planDays ?? 0;
                return (
                  <div
                    key={ut.id}
                    draggable={canUpdateTasks}
                    onDragStart={(e) => {
                      e.dataTransfer.effectAllowed = "move";
                      e.dataTransfer.setData("text/plain", ut.id);
                      hideNativeDragImage(e.dataTransfer);
                      setDragTaskId(ut.id);
                      setDragFromUnscheduled(true);
                    }}
                    onDragEnd={() => {
                      setDragTaskId(null);
                      setDragFromUnscheduled(false);
                      setDragOverTarget(null);
                    }}
                    className="agile:cursor-grab agile:space-y-1.5 agile:rounded-md agile:border agile:border-border agile:bg-background agile:p-2 agile:text-xs agile:active:cursor-grabbing"
                  >
                    <div className="agile:flex agile:items-center agile:justify-between agile:font-mono agile:text-[10px] agile:text-muted-foreground">
                      <span>{ut.number != null ? `#${ut.number}` : "Task"}</span>
                      <span>Unset · {plan.toFixed(1)}d</span>
                    </div>
                    <button
                      type="button"
                      title={ut.title}
                      className="agile:block agile:w-full agile:cursor-pointer agile:truncate agile:text-left agile:font-medium agile:hover:underline"
                      onClick={() => openTask(ut.id)}
                    >
                      {ut.title}
                    </button>
                    {canUpdateTasks && (
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        className="agile:min-h-[44px] agile:sm:min-h-[28px] agile:w-full"
                        onClick={() =>
                          void applyCandidateSchedule(ut, "move", localToday, localToday, true)
                        }
                      >
                        {t("timeline.scheduleToday")}
                      </Button>
                    )}
                  </div>
                );
              })}
            </div>
          </aside>
        )}

        <div className="agile:min-w-0 agile:flex-1">
          {layout.viewMode === "timeline" ? (
            isEmpty ? (
              <div className="agile:flex agile:flex-col agile:items-center agile:gap-2 agile:rounded-md agile:border agile:border-border agile:bg-card agile:p-10 agile:text-center">
                <p className="agile:font-medium agile:text-balance">{t("timeline.noScheduled")}</p>
                <p className="agile:max-w-prose agile:text-xs agile:text-pretty agile:text-muted-foreground">
                  {scheduledAllCount === 0 ? t("timeline.noScheduledHint") : t("timeline.filteredEmpty")}
                </p>
                {scheduledAllCount === 0 && unscheduledTasks.length > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setUnscheduledOpen(true)}
                  >
                    {t("timeline.openUnscheduled")}
                  </Button>
                )}
              </div>
            ) : (
              <div
                className={`agile:relative agile:z-0 agile:flex agile:flex-col agile:overflow-hidden agile:rounded-md agile:border agile:border-border agile:bg-card ${
                  scope === "project"
                    ? "agile:max-h-[calc(100dvh-176px)]"
                    : "agile:max-h-[calc(100dvh-168px)]"
                }`}
              >
                <div
                  ref={scrollRef}
                  onScroll={handleTimelineScroll}
                  data-testid="timeline-scroll-container"
                  className="agile:relative agile:z-0 agile:min-h-0 agile:flex-1 agile:overflow-auto"
                >
                  <div style={{ width: `${leftWidthPx + trackWidthPx}px`, minWidth: "100%" }}>
                    {/* Sticky Date Header Row */}
                    <div
                      style={{ gridTemplateColumns: `${leftWidthPx}px ${trackWidthPx}px` }}
                      className="agile:sticky agile:top-0 agile:z-30 agile:grid agile:border-b agile:border-border agile:bg-card agile:text-xs"
                    >
                      <div className="agile:sticky agile:left-0 agile:z-20 agile:flex agile:items-center agile:justify-between agile:gap-2 agile:border-r agile:border-border agile:bg-card agile:py-2 agile:pl-3 agile:pr-3 agile:font-medium">
                        <span className="agile:truncate">{groupSummaryLabel}</span>
                        {renderMetaHeaders()}
                      </div>
                      <div
                        style={{ gridTemplateColumns: `repeat(${buckets.length}, minmax(0, 1fr))` }}
                        className="agile:relative agile:z-0 agile:grid agile:bg-card"
                      >
                        {buckets.map((b) => (
                          <div
                            key={b.key}
                            ref={b.isTodayBucket ? todayColRef : undefined}
                            className={`agile:border-l agile:border-border/60 agile:px-1 agile:py-1.5 agile:text-center ${
                              b.isTodayBucket
                                ? "agile:bg-info/10 agile:text-info-foreground"
                                : ""
                            }`}
                          >
                            {b.subLabel && (
                              <div className="agile:text-[10px] agile:opacity-80">{b.subLabel}</div>
                            )}
                            <div className="agile:font-mono agile:text-[11px] agile:font-medium agile:tabular-nums">
                              {b.label}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Dynamic Grouped Timeline Rows */}
                    {renderGroupLevel(0, visibleScheduledTasks, 0, "")}
                  </div>
                </div>
              </div>
            )
          ) : (
            /* Dedicated Full-Height Capacity & Forecast Matrix (separated from Timeline rows) */
            <div
              className={`agile:relative agile:z-0 agile:flex agile:flex-col agile:overflow-hidden agile:rounded-md agile:border agile:border-border agile:bg-card ${
                scope === "project"
                  ? "agile:max-h-[calc(100dvh-176px)]"
                  : "agile:max-h-[calc(100dvh-168px)]"
              }`}
            >
              <div
                ref={capacityScrollRef}
                onScroll={handleCapacityScroll}
                data-testid="inline-capacity-panel"
                className="agile:relative agile:z-0 agile:min-h-0 agile:flex-1 agile:overflow-auto"
              >
                <div style={{ width: `${capacityLeftWidthPx + trackWidthPx}px`, minWidth: "100%" }}>
                  {/* Sticky Header Row matching Timeline Date Grid */}
                  <div
                    style={{ gridTemplateColumns: `${capacityLeftWidthPx}px ${trackWidthPx}px` }}
                    className="agile:sticky agile:top-0 agile:z-30 agile:grid agile:border-b agile:border-border agile:bg-card agile:text-xs"
                  >
                    <div className="agile:sticky agile:left-0 agile:z-20 agile:flex agile:items-center agile:justify-between agile:gap-2 agile:border-r agile:border-border agile:bg-card agile:px-3 agile:py-2">
                      <div className="agile:flex agile:min-w-0 agile:items-center agile:gap-2">
                        <span className="agile:font-medium">Member</span>
                        <span className="agile:font-mono agile:text-[10px] agile:text-muted-foreground">
                          {settings.dailyCapacityDays.toFixed(1)}d/day
                        </span>
                        {scope === "project" && (
                          <span className="agile:truncate agile:text-[10px] agile:text-muted-foreground">
                            · Project scope only
                          </span>
                        )}
                      </div>
                      <div className="agile:flex agile:shrink-0 agile:items-center agile:gap-2 agile:font-mono agile:text-[10px] agile:font-medium agile:text-muted-foreground">
                        <span className="agile:w-[86px] agile:text-right">Load / Cap</span>
                        {showCrossProjectClaims && (
                          <span className="agile:w-[68px] agile:text-right">Free</span>
                        )}
                      </div>
                    </div>
                    <div
                      style={{ gridTemplateColumns: `repeat(${buckets.length}, minmax(0, 1fr))` }}
                      className="agile:relative agile:z-0 agile:grid agile:bg-card"
                    >
                      {buckets.map((b) => (
                        <div
                          key={b.key}
                          className={`agile:border-l agile:border-border/60 agile:px-1 agile:py-1.5 agile:text-center ${
                            b.isTodayBucket
                              ? "agile:bg-info/10 agile:text-info-foreground"
                              : ""
                          }`}
                        >
                          {b.subLabel && (
                            <div className="agile:text-[10px] agile:opacity-80">{b.subLabel}</div>
                          )}
                          <div className="agile:font-mono agile:text-[11px] agile:font-medium agile:tabular-nums">
                            {b.label}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {memberForecasts.map((member) => {
                    const expanded = Boolean(expandedCapacityMembers[member.id]);
                    const canEditMember =
                      canUpdateTasks && (member.id === currentUser?.id || canManageSettings);
                    const memberFree =
                      showCrossProjectClaims && !member.isUnassigned
                        ? roundCentiDays(Math.max(0, member.totalCap - member.totalLoad))
                        : 0;
                    const memberTasks =
                      expanded && !member.isUnassigned
                        ? allLeafTasks.filter((task) => {
                            if (task.assigneeId === member.id) return true;
                            const wl = normalizeTaskWorklogs(effortByTaskId[task.id]);
                            return buckets.some((b) =>
                              eachDayUtc(b.startDate, b.endDate).some((d) =>
                                Boolean(wl[d]?.[member.id]),
                              ),
                            );
                          })
                        : [];

                    return (
                      <div
                        key={member.id}
                        className="agile:border-b agile:border-border/50 last:agile:border-b-0"
                      >
                        <div
                          style={{ gridTemplateColumns: `${capacityLeftWidthPx}px ${trackWidthPx}px` }}
                          className="agile:grid agile:min-h-[48px] agile:text-xs"
                        >
                          <div className="agile:sticky agile:left-0 agile:z-20 agile:flex agile:items-center agile:justify-between agile:gap-2 agile:border-r agile:border-border agile:bg-card agile:px-3 agile:py-2">
                            <div className="agile:flex agile:min-w-0 agile:items-center agile:gap-2">
                              {!member.isUnassigned ? (
                                <button
                                  type="button"
                                  aria-label={`Toggle tasks for ${member.name}`}
                                  aria-expanded={expanded}
                                  onClick={() =>
                                    setExpandedCapacityMembers((prev) => ({
                                      ...prev,
                                      [member.id]: !prev[member.id],
                                    }))
                                  }
                                  className="agile:inline-flex agile:h-6 agile:w-6 agile:shrink-0 agile:cursor-pointer agile:items-center agile:justify-center agile:rounded agile:text-muted-foreground agile:hover:bg-muted/70 agile:hover:text-foreground"
                                >
                                  {expanded ? "▾" : "▸"}
                                </button>
                              ) : (
                                <span className="agile:w-6 agile:shrink-0" />
                              )}
                              <span className="agile:inline-flex agile:h-5 agile:w-5 agile:shrink-0 agile:items-center agile:justify-center agile:rounded-full agile:border agile:border-border agile:bg-muted/40 agile:font-mono agile:text-[9px]">
                                {member.isUnassigned ? "?" : getInitials(member.name)}
                              </span>
                              <span title={member.name} className="agile:truncate agile:font-medium">
                                {member.name}
                              </span>
                            </div>

                            <div className="agile:flex agile:shrink-0 agile:items-center agile:gap-2 agile:font-mono agile:text-[11px] agile:tabular-nums">
                              <span
                                className={`agile:w-[86px] agile:text-right ${
                                  showCrossProjectClaims && member.overloaded
                                    ? "agile:font-medium agile:text-destructive-foreground"
                                    : "agile:text-foreground"
                                }`}
                              >
                                {member.isUnassigned
                                  ? `${member.totalLoad.toFixed(1)}d`
                                  : `${member.totalLoad.toFixed(1)} / ${member.totalCap.toFixed(1)}d`}
                              </span>
                              {showCrossProjectClaims && (
                                <span className="agile:w-[68px] agile:text-right agile:text-muted-foreground">
                                  {member.isUnassigned
                                    ? "—"
                                    : memberFree > 0
                                      ? t("dashboard.freeBuffer", { days: memberFree.toFixed(1) })
                                      : "0.0d"}
                                </span>
                              )}
                            </div>
                          </div>

                          <div
                            style={{ gridTemplateColumns: `repeat(${buckets.length}, minmax(0, 1fr))` }}
                            className="agile:relative agile:z-0 agile:grid agile:overflow-hidden"
                          >
                            {member.cells.map((cell) => {
                              const cellOver =
                                showCrossProjectClaims &&
                                !member.isUnassigned &&
                                cell.load > cell.cap;
                              return (
                                <button
                                  key={cell.key}
                                  type="button"
                                  disabled={!canUpdateTasks || member.isUnassigned}
                                  title={
                                    member.isUnassigned
                                      ? `Unassigned load: ${cell.load.toFixed(1)}d`
                                      : `${member.name} · ${cell.startDate}: ${cell.load.toFixed(1)}d assigned / ${cell.cap.toFixed(1)}d capacity${cellOver ? ` (+${(cell.load - cell.cap).toFixed(1)}d over)` : ""}.`
                                  }
                                  aria-label={`${member.name} · ${cell.startDate}`}
                                  onClick={() =>
                                    !member.isUnassigned &&
                                    setTimeoffModal({
                                      open: true,
                                      defaultUserId: member.id,
                                      defaultDate: cell.startDate,
                                      record: cell.approvedFull ?? cell.approvedHalf ?? cell.waitingLeave,
                                    })
                                  }
                                  className={`agile-hover-cell agile:flex agile:min-h-[48px] agile:min-w-[44px] agile:cursor-pointer agile:items-center agile:justify-center agile:border-l agile:border-border/60 agile:px-1 agile:font-mono agile:text-[11px] agile:tabular-nums agile:transition-colors agile:disabled:cursor-default ${
                                    cell.isTodayBucket ? "agile:bg-info/6" : ""
                                  } ${cell.approvedFull ? "agile-hatch-leave" : ""} ${
                                    cellOver
                                      ? "agile:bg-destructive/15 agile:font-medium agile:text-destructive-foreground"
                                      : cell.load > 0
                                        ? "agile:text-foreground"
                                        : "agile:text-muted-foreground"
                                  }`}
                                >
                                  {cell.approvedFull
                                    ? t("timeoff.leaveBadge")
                                    : cell.waitingLeave
                                      ? `${t("timeoff.waitBadge")}?`
                                      : scale === "day"
                                        ? `${cell.load.toFixed(1)}d`
                                        : cellOver
                                          ? `${cell.load.toFixed(1)}/${cell.cap.toFixed(1)}d`
                                          : `${cell.load.toFixed(1)}d`}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {/* Expanded Member Task Breakdown */}
                        {expanded &&
                          (memberTasks.length === 0 ? (
                            <div
                              style={{ gridTemplateColumns: `${capacityLeftWidthPx}px ${trackWidthPx}px` }}
                              className="agile:grid agile:border-t agile:border-border/40 agile:text-xs agile:text-muted-foreground"
                            >
                              <div className="agile:sticky agile:left-0 agile:z-20 agile:border-r agile:border-border agile:bg-card agile:px-10 agile:py-2">
                                No assigned or logged tasks in range.
                              </div>
                              <div />
                            </div>
                          ) : (
                            memberTasks.map((mt) => {
                              const slug = projectSlugById[mt.projectId];
                              const wl = normalizeTaskWorklogs(effortByTaskId[mt.id]);
                              const norm = normalizeTaskDates(mt);
                              const doc = effortByTaskId[mt.id];
                              const plannedDist =
                                norm && doc && doc.planDays > 0
                                  ? distributePlanDaysOverSpan({
                                      planDays: doc.planDays,
                                      startDate: norm.startDate,
                                      dueDate: norm.dueDate,
                                      assigneeId: mt.assigneeId,
                                      workingDays: settings.workingDays,
                                      dailyCapacityDays: settings.dailyCapacityDays,
                                      leaves,
                                      holidays,
                                    })
                                  : {};
                              return (
                                <div
                                  key={`${member.id}:${mt.id}`}
                                  style={{ gridTemplateColumns: `${capacityLeftWidthPx}px ${trackWidthPx}px` }}
                                  className="agile:grid agile:min-h-[40px] agile:border-t agile:border-border/40 agile:text-xs"
                                >
                                  <div className="agile:sticky agile:left-0 agile:z-20 agile:flex agile:items-center agile:gap-1.5 agile:border-r agile:border-border agile:bg-card agile:py-1.5 agile:pl-10 agile:pr-3">
                                    {slug && mt.number != null && (
                                      <span className="agile:shrink-0 agile:font-mono agile:text-[10px] agile:text-muted-foreground">
                                        {slug.toUpperCase()}-{mt.number}
                                      </span>
                                    )}
                                    <button
                                      type="button"
                                      title={mt.title}
                                      onClick={() => openTask(mt.id)}
                                      className="agile:cursor-pointer agile:truncate agile:text-left agile:hover:underline"
                                    >
                                      {mt.title}
                                    </button>
                                  </div>
                                  <div
                                    style={{ gridTemplateColumns: `repeat(${buckets.length}, minmax(0, 1fr))` }}
                                    className="agile:relative agile:z-0 agile:grid agile:overflow-hidden"
                                  >
                                    {buckets.map((bucket) => {
                                      const days = eachDayUtc(bucket.startDate, bucket.endDate);
                                      let loggedSum = 0;
                                      let plannedSum = 0;
                                      for (const d of days) {
                                        loggedSum += wl[d]?.[member.id]?.actualDays ?? 0;
                                        if (mt.assigneeId === member.id) {
                                          plannedSum += plannedDist[d] ?? 0;
                                        }
                                      }
                                      const isPast = bucket.endDate <= localToday;
                                      const val = roundCentiDays(isPast ? loggedSum : plannedSum);
                                      return (
                                        <button
                                          key={bucket.key}
                                          type="button"
                                          aria-label={`${member.name} · ${mt.title} · ${bucket.startDate}`}
                                          onClick={() =>
                                            setDailyModal({
                                              task: mt,
                                              date: bucket.startDate,
                                              compactMode: true,
                                              targetUserId: member.id,
                                              readOnly: !canEditMember,
                                            })
                                          }
                                          className={`agile-hover-cell agile:flex agile:min-h-[40px] agile:min-w-[44px] agile:cursor-pointer agile:items-center agile:justify-center agile:border-l agile:border-border/60 agile:px-1 agile:font-mono agile:text-[11px] agile:tabular-nums ${
                                            bucket.isTodayBucket ? "agile:bg-info/6" : ""
                                          } ${
                                            val > 0
                                              ? isPast
                                                ? "agile:font-medium agile:text-foreground"
                                                : "agile:text-muted-foreground agile:italic"
                                              : "agile:text-muted-foreground/45"
                                          }`}
                                        >
                                          {val > 0 ? val.toFixed(1) : "·"}
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                              );
                            })
                          ))}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {dailyModal && (
        <DailyUpdateModal
          open={Boolean(dailyModal)}
          onClose={() => setDailyModal(null)}
          workspaceId={workspaceId}
          projectId={dailyModal.task.projectId}
          task={dailyModal.task}
          columns={columnsByProjectId[dailyModal.task.projectId] ?? []}
          initialDate={dailyModal.date}
          effortDoc={effortByTaskId[dailyModal.task.id]}
          allTasks={tasksByProjectId[dailyModal.task.projectId] ?? allTasks}
          canUpdateTasks={canUpdateTasks}
          canUpdateProjects={canUpdateProjects}
          mirrorCustomFields={settings.mirrorCustomFields}
          compactMode={dailyModal.compactMode}
          targetUserId={dailyModal.targetUserId}
          members={members}
          canManageSettings={canManageSettings}
          readOnly={dailyModal.readOnly}
        />
      )}

      <TimeoffModal
        open={timeoffModal.open}
        onClose={() => setTimeoffModal({ open: false })}
        workspaceId={workspaceId}
        members={members}
        existingLeaves={leaves}
        holidays={holidays}
        restrictLeaveApprovers={Boolean(timeoffQuery.data?.restrictLeaveApprovers)}
        approverUserIds={timeoffQuery.data?.approverUserIds ?? []}
        canManageSettings={canManageSettings}
        canUpdateTasks={canUpdateTasks}
        existingRecord={timeoffModal.record}
        defaultUserId={timeoffModal.defaultUserId}
        defaultDate={timeoffModal.defaultDate}
      />
    </div>
  );
}

/**
 * Thin project-scoped wrapper calling `useProjectView()` and delegating to pure-props `HybridTimelineGrid`.
 */
export function AgileTimelineView({ workspaceId, projectId }: ProjectViewProps) {
  const t = useT();
  const { tasks, allTasks, isLoading: viewLoading, error: viewError } = useProjectView();
  const projectQuery = useProject(projectId);
  const relationsQuery = useProjectRelations(projectId);
  const membersQuery = useWorkspaceMembers(workspaceId);
  const capsQuery = useWorkspaceCapabilities(workspaceId);
  const labelsQuery = useWorkspaceLabels(workspaceId);
  const summaryQuery = useProjectSummary(
    workspaceId,
    projectId,
    allTasks.map((item) => item.id),
  );

  if (
    viewLoading ||
    projectQuery.isLoading ||
    relationsQuery.isLoading ||
    summaryQuery.isLoading
  ) {
    return (
      <div className="agile:space-y-2 agile:p-4" data-testid="timeline-loading">
        <Skeleton className="agile:h-10 agile:w-full" />
        <Skeleton className="agile:h-40 agile:w-full" />
      </div>
    );
  }

  if (viewError || projectQuery.error || relationsQuery.error || summaryQuery.error) {
    return (
      <div className="agile:flex agile:flex-col agile:items-center agile:gap-2 agile:p-8 agile:text-sm">
        <p>Failed to load Agile Timeline.</p>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => void Promise.all([relationsQuery.refetch(), summaryQuery.refetch()])}
        >
          {t("common.retry")}
        </Button>
      </div>
    );
  }

  const project = projectQuery.data;
  const projects: WorkspaceProjectDTO[] = project
    ? [{ id: project.id, name: project.name, slug: project.slug }]
    : [{ id: projectId, name: projectId, slug: projectId }];

  return (
    <HybridTimelineGrid
      scope="project"
      workspaceId={workspaceId}
      projects={projects}
      tasks={tasks}
      allTasks={allTasks}
      relationsByProjectId={{ [projectId]: relationsQuery.data ?? [] }}
      effortByTaskId={summaryQuery.data?.tasks ?? {}}
      columnsByProjectId={{ [projectId]: project?.columns ?? [] }}
      workspaceLabels={labelsQuery.data?.labels ?? []}
      members={membersQuery.data ?? []}
      capabilities={capsQuery.data}
      truncated={Boolean(summaryQuery.data?.truncated)}
      workspaceComplete={false}
      isFiltered={tasks.length !== allTasks.length}
    />
  );
}
