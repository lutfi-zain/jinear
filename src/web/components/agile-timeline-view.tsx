import { Badge, Button, Skeleton } from "@kaneo/plugin-sdk/ui";
import {
  useOpenTask,
  usePlugin,
  usePreferences,
  useProject,
  useProjectView,
  useT,
  useToast,
  useUpdateTask,
  type PluginTask,
  type ProjectViewProps,
} from "@kaneo/plugin-sdk/web";
import { useMemo, useRef, useState } from "react";
import { computeDayEffectiveCapacity, distributePlanDaysOverSpan } from "../../shared/capacity.js";
import {
  addDaysUtc,
  addMonthsUtc,
  diffDaysUtc,
  eachDayUtc,
  normalizeTaskDates,
  startOfMonthUtc,
  startOfWeekUtc,
  todayLocal,
} from "../../shared/dates.js";
import { computeStoryRollups, roundCentiDays } from "../../shared/rollup.js";
import { sanitizeAgileSettings, type HolidayRecord, type TimeoffRecord } from "../../shared/schemas.js";
import {
  computeInitialPlanDaysForUnscheduledDrop,
  hasBlockingLeaveOrHoliday,
  skipLeaveDates,
  snapWeekendDropToWorkingDay,
} from "../../shared/timeline-math.js";
import {
  useAgileMutations,
  useProjectRelations,
  useProjectSummary,
  useTimeoffData,
  useWorkspaceCapabilities,
  useWorkspaceMembers,
} from "../hooks/use-agile-queries.js";
import { DailyUpdateModal } from "./daily-update-modal.js";
import { TimeoffModal } from "./timeoff-modal.js";

type ZoomScale = "day" | "week" | "month";
type GroupMode = "story" | "assignee";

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

export function AgileTimelineView({ workspaceId, projectId }: ProjectViewProps) {
  const t = useT();
  const toast = useToast();
  const openTask = useOpenTask();
  const updateTask = useUpdateTask();
  const plugin = usePlugin();
  const prefs = usePreferences();
  const settings = sanitizeAgileSettings(plugin.settings);
  const localToday = todayLocal();

  const { tasks, allTasks, isLoading: viewLoading, error: viewError } = useProjectView();
  const projectQuery = useProject(projectId);
  const relationsQuery = useProjectRelations(projectId);
  const membersQuery = useWorkspaceMembers(workspaceId);
  const capsQuery = useWorkspaceCapabilities(workspaceId);
  const summaryQuery = useProjectSummary(
    workspaceId,
    projectId,
    allTasks.map((item) => item.id),
  );

  const [scale, setScale] = useState<ZoomScale>("day");
  const [groupMode, setGroupMode] = useState<GroupMode>("story");
  const [anchorDate, setAnchorDate] = useState<string>(() => addDaysUtc(localToday, -3));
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
  const [dailyModal, setDailyModal] = useState<{ task: PluginTask; date: string } | null>(null);
  const [timeoffModal, setTimeoffModal] = useState<{
    open: boolean;
    record?: TimeoffRecord | null;
    defaultUserId?: string;
    defaultDate?: string;
  }>({ open: false });

  // Compute visible date buckets
  const buckets = useMemo<Bucket[]>(() => {
    if (scale === "day") {
      const days = eachDayUtc(anchorDate, addDaysUtc(anchorDate, 13));
      return days.map((d) => ({
        key: d,
        startDate: d,
        endDate: d,
        label: d.slice(8),
        subLabel: d === localToday ? `${weekdayShort(d)} · Today` : weekdayShort(d),
        isTodayBucket: d === localToday,
      }));
    }
    if (scale === "week") {
      const start = startOfWeekUtc(anchorDate, prefs.weekStartsOn);
      return Array.from({ length: 8 }, (_, idx) => {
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
    const start = startOfMonthUtc(anchorDate);
    return Array.from({ length: 6 }, (_, idx) => {
      const s = addMonthsUtc(start, idx);
      const nextMonth = addMonthsUtc(s, 1);
      const e = addDaysUtc(nextMonth, -1);
      return {
        key: s,
        startDate: s,
        endDate: e,
        label: s.slice(0, 7),
        subLabel: "Month",
        isTodayBucket: s <= localToday && localToday <= e,
      };
    });
  }, [scale, anchorDate, prefs.weekStartsOn, localToday]);

  const windowFrom = buckets[0]?.startDate ?? localToday;
  const windowTo = buckets[buckets.length - 1]?.endDate ?? localToday;
  const timeoffQuery = useTimeoffData(workspaceId, windowFrom, windowTo);

  const project = projectQuery.data;
  const finalStatusSlugs = useMemo(
    () => new Set((project?.columns ?? []).filter((c) => c.isFinal).map((c) => c.slug)),
    [project?.columns],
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

  const effortByTaskId = summaryQuery.data?.tasks ?? {};
  const leaves = timeoffQuery.data?.entries ?? [];
  const holidays = timeoffQuery.data?.holidays ?? [];
  const members = membersQuery.data ?? [];
  const nonViewerMembers = useMemo(() => members.filter((m) => m.role !== "viewer"), [members]);

  const rollups = useMemo(
    () =>
      computeStoryRollups({
        allTasks,
        relations: relationsQuery.data ?? [],
        effortByTaskId,
        finalStatusSlugs,
        todayDate: localToday,
      }),
    [allTasks, relationsQuery.data, effortByTaskId, finalStatusSlugs, localToday],
  );

  // Per-member dynamic workload forecast aligned with timeline buckets (computed over full allTasks)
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

    for (const leafId of rollups.allLeafTaskIds) {
      const task = allTasks.find((item) => item.id === leafId);
      if (!task) continue;
      const norm = normalizeTaskDates(task);
      const doc = effortByTaskId[leafId];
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
    rollups.allLeafTaskIds,
    allTasks,
    effortByTaskId,
    settings.workingDays,
    settings.dailyCapacityDays,
    leaves,
    holidays,
    nonViewerMembers,
    t,
  ]);

  if (
    viewLoading ||
    projectQuery.isLoading ||
    relationsQuery.isLoading ||
    summaryQuery.isLoading ||
    timeoffQuery.isLoading
  ) {
    return (
      <div className="agile:space-y-2 agile:p-4" data-testid="timeline-loading">
        <Skeleton className="agile:h-10 agile:w-full" />
        <Skeleton className="agile:h-40 agile:w-full" />
      </div>
    );
  }

  if (viewError || projectQuery.error || relationsQuery.error || summaryQuery.error || timeoffQuery.error) {
    return (
      <div className="agile:flex agile:flex-col agile:items-center agile:gap-2 agile:p-8 agile:text-sm">
        <p>Failed to load Agile Timeline.</p>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() =>
            void Promise.all([
              relationsQuery.refetch(),
              summaryQuery.refetch(),
              timeoffQuery.refetch(),
            ])
          }
        >
          {t("common.retry")}
        </Button>
      </div>
    );
  }

  const unscheduledTasks = allTasks.filter(
    (item) =>
      !normalizeTaskDates(item) &&
      !rollups.nodeByTaskId.get(item.id)?.rollup.isParentRollup,
  );
  const scheduledAllCount = allTasks.length - unscheduledTasks.length;
  const visibleIds = new Set(tasks.map((item) => item.id));
  const visibleScheduledTasks = tasks.filter((item) => Boolean(normalizeTaskDates(item)));
  const visibleParentStories = rollups.parentStories.filter(
    (storyNode) =>
      visibleIds.has(storyNode.story.id) || storyNode.children.some((c) => visibleIds.has(c.story.id)),
  );
  const isEmpty = visibleScheduledTasks.length === 0 && visibleParentStories.length === 0;

  const toggleGroup = (key: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const switchScale = (next: ZoomScale) => {
    setScale(next);
    if (next === "day") setAnchorDate(addDaysUtc(localToday, -3));
    else if (next === "week") setAnchorDate(startOfWeekUtc(localToday, prefs.weekStartsOn));
    else setAnchorDate(startOfMonthUtc(localToday));
  };

  const pan = (dir: -1 | 1) => {
    if (scale === "day") setAnchorDate((d) => addDaysUtc(d, dir * 7));
    else if (scale === "week") setAnchorDate((d) => addDaysUtc(d, dir * 28));
    else setAnchorDate((d) => addMonthsUtc(d, dir * 3));
  };

  const commitScheduleChange = async (
    task: PluginTask,
    startDate: string,
    dueDate: string,
    isUnscheduledZeroPlan: boolean,
  ) => {
    try {
      await updateTask(task.id, { startDate, dueDate });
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
              expectedUpdatedAt: existingDoc?.updatedAt ?? null,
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

  const renderLeafRow = (task: PluginTask, indented: boolean) => {
    const norm = normalizeTaskDates(task);
    const bounds = norm ? computeSpanBounds(norm.startDate, norm.dueDate, buckets) : null;
    const doc = effortByTaskId[task.id];
    const nodeRollup = rollups.nodeByTaskId.get(task.id)?.rollup;
    const planDays = doc?.planDays ?? 0;
    const actualDays = nodeRollup?.actualDays ?? 0;
    const isDone = finalStatusSlugs.has(task.status);
    const hasBlocker = Boolean(nodeRollup?.hasActiveBlocker);

    let barStyleClass =
      "agile:border-border agile:bg-card/95 agile:text-foreground hover:agile:border-foreground/40";
    if (isDone) {
      barStyleClass =
        "agile:border-emerald-500/40 agile:bg-emerald-500/15 agile:text-emerald-700 dark:agile:text-emerald-300";
    } else if (hasBlocker) {
      barStyleClass =
        "agile:border-amber-500/50 agile:bg-amber-500/15 agile:text-amber-700 dark:agile:text-amber-300";
    } else if (!task.assigneeId) {
      barStyleClass =
        "agile:border-rose-500/40 agile:bg-rose-500/10 agile:text-rose-700 dark:agile:text-rose-300";
    }

    const barLabel =
      actualDays > 0
        ? `${getInitials(task.assigneeName)} · ${actualDays.toFixed(1)}/${planDays.toFixed(1)}d`
        : `${getInitials(task.assigneeName)} · ${planDays.toFixed(1)}d`;

    return (
      <div
        key={task.id}
        className="agile:grid agile:min-h-[44px] agile:grid-cols-[280px_1fr] agile:border-b agile:border-border/60 agile:text-xs"
      >
        {/* Left Label Cell */}
        <div
          className={`agile:flex agile:items-center agile:justify-between agile:gap-2 agile:px-3 agile:py-1.5 ${
            indented ? "agile:pl-7" : ""
          }`}
        >
          <div className="agile:flex agile:min-w-0 agile:items-center agile:gap-1.5">
            <span className="agile:shrink-0 agile:text-[10px] agile:text-muted-foreground">
              {isDone ? "✓" : hasBlocker ? "!" : "○"}
            </span>
            {task.number != null && (
              <span className="agile:shrink-0 agile:font-mono agile:text-[10px] agile:text-muted-foreground">
                #{task.number}
              </span>
            )}
            <button
              type="button"
              title={task.title}
              className="agile:cursor-pointer agile:truncate agile:text-left agile:font-medium hover:agile:underline"
              onClick={() => openTask(task.id)}
            >
              {task.title}
            </button>
          </div>
          <div className="agile:flex agile:shrink-0 agile:items-center agile:gap-1.5">
            <span className="agile:inline-flex agile:h-5 agile:w-5 agile:items-center agile:justify-center agile:rounded-full agile:border agile:border-border agile:bg-muted/40 agile:font-mono agile:text-[9px]">
              {getInitials(task.assigneeName)}
            </span>
            <span className="agile:font-mono agile:text-[10px] agile:tabular-nums agile:text-muted-foreground">
              {actualDays > 0 ? `${actualDays.toFixed(1)}/` : ""}
              {planDays.toFixed(1)}d
            </span>
          </div>
        </div>

        {/* Right Timeline Track */}
        <div className="agile:relative" data-timeline-track="true">
          {/* Background interactive day cells */}
          <div
            style={{ gridTemplateColumns: `repeat(${buckets.length}, minmax(0, 1fr))` }}
            className="agile:grid agile:h-full"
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
              return (
                <button
                  key={b.key}
                  type="button"
                  disabled={!canUpdateTasks}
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
                    if (!canUpdateTasks) return;
                    if (approvedFull) {
                      setTimeoffModal({ open: true, record: approvedFull });
                    } else if (approvedHalf && !isOverlapping) {
                      setTimeoffModal({ open: true, record: approvedHalf });
                    } else if (waitingLeave && !isOverlapping) {
                      setTimeoffModal({ open: true, record: waitingLeave });
                    } else {
                      setDailyModal({ task, date: b.startDate });
                    }
                  }}
                  className={`agile-hover-cell agile:group/cell agile:flex agile:min-h-[44px] agile:w-full agile:cursor-pointer agile:items-center agile:justify-center agile:border-l agile:border-border/60 agile:px-0.5 agile:transition-colors disabled:agile:cursor-default ${
                    b.isTodayBucket ? "agile:bg-blue-500/5" : ""
                  } ${
                    isInGhostSpan
                      ? "agile:bg-blue-500/15 agile:ring-1 agile:ring-inset agile:ring-blue-500/50"
                      : ""
                  } ${approvedFull ? "agile-hatch-leave" : ""}`}
                >
                  {!isOverlapping && approvedFull ? (
                    <span className="agile:font-mono agile:text-[9px] agile:text-muted-foreground">
                      {t("timeoff.leaveBadge")}
                    </span>
                  ) : !isOverlapping && approvedHalf ? (
                    <span className="agile:font-mono agile:text-[9px] agile:text-muted-foreground">
                      {t("timeoff.halfBadge")}
                    </span>
                  ) : !isOverlapping && waitingLeave ? (
                    <span className="agile:rounded agile:border agile:border-dashed agile:border-amber-500/60 agile:px-1 agile:font-mono agile:text-[9px] agile:text-amber-500">
                      {t("timeoff.waitBadge")}
                    </span>
                  ) : !isOverlapping && canUpdateTasks && !dragTaskId ? (
                    <span className="agile:pointer-events-none agile:font-mono agile:text-xs agile:text-muted-foreground agile:opacity-0 agile:transition-opacity group-hover/cell:agile:opacity-70">
                      +
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          {/* Continuous Horizontal Gantt Bar Overlay */}
          {bounds && (
            <div
              className="agile:pointer-events-none agile:absolute agile:inset-y-0 agile:flex agile:items-center agile:px-1"
              style={{
                left: `${(bounds.firstIdx / buckets.length) * 100}%`,
                width: `${((bounds.lastIdx - bounds.firstIdx + 1) / buckets.length) * 100}%`,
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
                className={`agile-press agile-hover-bar agile:flex agile:h-7 agile:w-full agile:cursor-grab agile:items-center agile:justify-between agile:gap-1 agile:rounded agile:border agile:px-1 agile:font-mono agile:text-[10px] agile:tabular-nums active:agile:cursor-grabbing ${
                  dragTaskId === task.id || resizeState?.task.id === task.id
                    ? "agile:pointer-events-none agile:opacity-35"
                    : "agile:pointer-events-auto"
                } ${barStyleClass}`}
              >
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
                    className="agile:flex agile:h-full agile:min-w-[18px] agile:cursor-ew-resize agile:items-center agile:justify-center agile:rounded-sm agile:text-muted-foreground agile:transition-colors hover:agile:bg-foreground/10 hover:agile:text-foreground"
                  >
                    ‹
                  </button>
                ) : (
                  <span />
                )}
                <span title={barLabel} className="agile:truncate">
                  {barLabel}
                </span>
                <div className="agile:flex agile:shrink-0 agile:items-center agile:gap-1">
                  {hasBlocker && (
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
                      className="agile:flex agile:h-full agile:min-w-[18px] agile:cursor-ew-resize agile:items-center agile:justify-center agile:rounded-sm agile:text-muted-foreground agile:transition-colors hover:agile:bg-foreground/10 hover:agile:text-foreground"
                    >
                      ›
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Drag or Resize Ghost Preview Bar matching exact span & shape */}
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
                  className="agile:pointer-events-none agile:absolute agile:inset-y-0 agile:flex agile:items-center agile:px-1"
                  style={{
                    left: `${(ghostBounds.firstIdx / buckets.length) * 100}%`,
                    width: `${((ghostBounds.lastIdx - ghostBounds.firstIdx + 1) / buckets.length) * 100}%`,
                  }}
                >
                  <div className="agile:flex agile:h-7 agile:w-full agile:items-center agile:justify-between agile:rounded agile:border agile:border-dashed agile:border-blue-500/80 agile:bg-blue-500/20 agile:px-2 agile:font-mono agile:text-[10px] agile:tabular-nums agile:text-blue-400">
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

  // Group rows by Story or Assignee
  const renderGroupedRows = () => {
    if (groupMode === "story") {
      const parentIds = new Set(visibleParentStories.map((s) => s.story.id));
      const childIds = new Set(
        visibleParentStories.flatMap((s) => s.children.map((c) => c.story.id)),
      );
      const unparented = visibleScheduledTasks.filter(
        (item) => !parentIds.has(item.id) && !childIds.has(item.id),
      );

      return (
        <>
          {visibleParentStories.map((storyNode) => {
            const { story, rollup, children } = storyNode;
            const collapsed = Boolean(collapsedGroups[story.id]);
            const scheduledChildren = children
              .map((c) => c.story)
              .filter((c) => visibleIds.has(c.id) && Boolean(normalizeTaskDates(c)));
            const minStart = rollup.spanStartDate;
            const maxDue = rollup.spanDueDate;
            const bounds =
              minStart && maxDue ? computeSpanBounds(minStart, maxDue, buckets) : null;

            return (
              <div key={story.id}>
                {/* Parent Story Bracket Row */}
                <div className="agile:grid agile:min-h-[44px] agile:grid-cols-[280px_1fr] agile:border-b agile:border-border/70 agile:bg-muted/15 agile:text-xs">
                  <div className="agile:flex agile:items-center agile:justify-between agile:gap-2 agile:px-3 agile:py-1.5">
                    <div className="agile:flex agile:min-w-0 agile:items-center agile:gap-1.5">
                      <button
                        type="button"
                        aria-label={collapsed ? "Expand" : "Collapse"}
                        aria-expanded={!collapsed}
                        onClick={() => toggleGroup(story.id)}
                        className="agile:shrink-0 agile:px-1 agile:text-muted-foreground hover:agile:text-foreground"
                      >
                        {collapsed ? "▸" : "▾"}
                      </button>
                      <button
                        type="button"
                        title={story.title}
                        className="agile:truncate agile:text-left agile:font-semibold hover:agile:underline"
                        onClick={() => openTask(story.id)}
                      >
                        {story.title}
                      </button>
                      <span className="agile:shrink-0 agile:text-[10px] agile:text-muted-foreground">
                        ({children.length})
                      </span>
                    </div>
                    <span className="agile:shrink-0 agile:font-mono agile:text-[10px] agile:tabular-nums agile:text-muted-foreground">
                      {rollup.planDays.toFixed(1)}/{rollup.actualDays.toFixed(1)}d
                    </span>
                  </div>

                  {/* Read-only Dashed Roll-up Bracket Track */}
                  <div className="agile:relative">
                    <div
                      style={{ gridTemplateColumns: `repeat(${buckets.length}, minmax(0, 1fr))` }}
                      className="agile:grid agile:h-full"
                    >
                      {buckets.map((b) => (
                        <div
                          key={b.key}
                          className={`agile:min-h-[44px] agile:border-l agile:border-border/60 ${
                            b.isTodayBucket ? "agile:bg-blue-500/5" : ""
                          }`}
                        />
                      ))}
                    </div>
                    {bounds && minStart && maxDue && (
                      <div
                        className="agile:pointer-events-none agile:absolute agile:inset-y-0 agile:flex agile:items-center agile:px-1"
                        style={{
                          left: `${(bounds.firstIdx / buckets.length) * 100}%`,
                          width: `${((bounds.lastIdx - bounds.firstIdx + 1) / buckets.length) * 100}%`,
                        }}
                      >
                        <div className="agile:flex agile:h-6 agile:w-full agile:items-center agile:justify-between agile:rounded agile:border agile:border-dashed agile:border-border agile:bg-muted/30 agile:px-2 agile:font-mono agile:text-[10px] agile:text-muted-foreground">
                          <span className="agile:truncate">
                            Roll-up {minStart.slice(5)} – {maxDue.slice(5)}
                          </span>
                          <span className="agile:shrink-0">
                            {rollup.completedCount}/{rollup.totalCount}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {!collapsed && scheduledChildren.map((child) => renderLeafRow(child, true))}
              </div>
            );
          })}
          {unparented.map((task) => renderLeafRow(task, false))}
        </>
      );
    }

    // Group by Assignee
    const tasksByAssignee = new Map<string, PluginTask[]>();
    for (const task of visibleScheduledTasks) {
      if (rollups.nodeByTaskId.get(task.id)?.rollup.isParentRollup) continue;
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
      .filter((lane) => lane.tasks.length > 0 || leaves.some((l) => l.userId === lane.id));

    const unassignedTasks = tasksByAssignee.get("__unassigned__") ?? [];
    if (unassignedTasks.length > 0) {
      lanes.push({ id: "__unassigned__", name: t("common.unassigned"), tasks: unassignedTasks });
    }

    return lanes.map((lane) => {
      const collapsed = Boolean(collapsedGroups[lane.id]);
      const lanePlan = lane.tasks.reduce(
        (acc, item) => acc + (effortByTaskId[item.id]?.planDays ?? 0),
        0,
      );
      const isUnassigned = lane.id === "__unassigned__";
      return (
        <div key={lane.id}>
          <div className="agile:grid agile:min-h-[44px] agile:grid-cols-[280px_1fr] agile:border-b agile:border-border/70 agile:bg-muted/15 agile:text-xs">
            <div className="agile:flex agile:items-center agile:justify-between agile:gap-2 agile:px-3 agile:py-1.5">
              <div className="agile:flex agile:min-w-0 agile:items-center agile:gap-1.5">
                <button
                  type="button"
                  aria-label={collapsed ? "Expand" : "Collapse"}
                  aria-expanded={!collapsed}
                  onClick={() => toggleGroup(lane.id)}
                  className="agile:shrink-0 agile:px-1 agile:text-muted-foreground hover:agile:text-foreground"
                >
                  {collapsed ? "▸" : "▾"}
                </button>
                <span className="agile:inline-flex agile:h-5 agile:w-5 agile:shrink-0 agile:items-center agile:justify-center agile:rounded-full agile:border agile:border-border agile:bg-muted/40 agile:font-mono agile:text-[9px]">
                  {isUnassigned ? "?" : getInitials(lane.name)}
                </span>
                <span title={lane.name} className="agile:truncate agile:font-semibold">
                  {lane.name}
                </span>
              </div>
              <span className="agile:shrink-0 agile:font-mono agile:text-[10px] agile:tabular-nums agile:text-muted-foreground">
                {lanePlan.toFixed(1)}d
              </span>
            </div>
            <div
              style={{ gridTemplateColumns: `repeat(${buckets.length}, minmax(0, 1fr))` }}
              className="agile:grid"
            >
              {buckets.map((b) => {
                const { approvedFull, approvedHalf, waitingLeave } = isUnassigned
                  ? { approvedFull: undefined, approvedHalf: undefined, waitingLeave: undefined }
                  : getCellLeaveState(lane.id, b.startDate, b.endDate, leaves, holidays);
                return (
                  <div
                    key={b.key}
                    className={`agile:flex agile:min-h-[44px] agile:items-center agile:justify-center agile:border-l agile:border-border/60 ${
                      b.isTodayBucket ? "agile:bg-blue-500/5" : ""
                    } ${approvedFull ? "agile-hatch-leave" : ""}`}
                  >
                    {approvedFull ? (
                      <button
                        type="button"
                        onClick={() => setTimeoffModal({ open: true, record: approvedFull })}
                        className="agile:font-mono agile:text-[9px]"
                      >
                        {t("timeoff.leaveBadge")}
                      </button>
                    ) : approvedHalf ? (
                      <button
                        type="button"
                        onClick={() => setTimeoffModal({ open: true, record: approvedHalf })}
                        className="agile:font-mono agile:text-[9px]"
                      >
                        {t("timeoff.halfBadge")}
                      </button>
                    ) : waitingLeave ? (
                      <button
                        type="button"
                        onClick={() => setTimeoffModal({ open: true, record: waitingLeave })}
                        className="agile:rounded agile:border agile:border-dashed agile:border-amber-500/60 agile:px-1 agile:font-mono agile:text-[9px] agile:text-amber-500"
                      >
                        {t("timeoff.waitBadge")}
                      </button>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>
          {!collapsed && lane.tasks.map((task) => renderLeafRow(task, true))}
        </div>
      );
    });
  };

  const overloadedMembers = memberForecasts.filter((m) => m.overloaded);

  return (
    <div className="agile:space-y-3 agile:p-3 agile:text-sm">
      {/* Toolbar */}
      <div className="agile:flex agile:flex-wrap agile:items-center agile:justify-between agile:gap-2">
        <div className="agile:flex agile:flex-wrap agile:items-center agile:gap-1.5">
          {(["day", "week", "month"] as const).map((s) => (
            <Button
              key={s}
              type="button"
              size="xs"
              variant={scale === s ? "default" : "outline"}
              onClick={() => switchScale(s)}
            >
              {t(`timeline.${s}`)}
            </Button>
          ))}
          <Button type="button" size="xs" variant="outline" onClick={() => pan(-1)}>
            {t("timeline.prev")}
          </Button>
          <Button
            type="button"
            size="xs"
            variant="outline"
            disabled={isEmpty}
            onClick={() => switchScale(scale)}
          >
            {t("timeline.jumpToday")}
          </Button>
          <Button type="button" size="xs" variant="outline" onClick={() => pan(1)}>
            {t("timeline.next")}
          </Button>
          {dragTaskId && (
            <span className="agile:ml-2 agile:font-mono agile:text-[11px] agile:text-blue-400">
              Dragging task — drop onto a date column
            </span>
          )}
        </div>

        <div className="agile:flex agile:flex-wrap agile:items-center agile:gap-1.5">
          <Button
            type="button"
            size="xs"
            variant={groupMode === "story" ? "default" : "outline"}
            onClick={() => setGroupMode("story")}
          >
            {t("timeline.groupStory")}
          </Button>
          <Button
            type="button"
            size="xs"
            variant={groupMode === "assignee" ? "default" : "outline"}
            onClick={() => setGroupMode("assignee")}
          >
            {t("timeline.groupAssignee")}
          </Button>
          <Button
            type="button"
            size="xs"
            variant={unscheduledOpen ? "default" : "outline"}
            onClick={() => setUnscheduledOpen((v) => !v)}
          >
            {t("timeline.unscheduled")} ({unscheduledTasks.length})
          </Button>
          {canUpdateTasks && (
            <Button
              type="button"
              size="xs"
              variant="outline"
              onClick={() => setTimeoffModal({ open: true, defaultDate: localToday })}
            >
              {t("timeoff.add")}
            </Button>
          )}
        </div>
      </div>

      {/* Truncation or Leave Conflict Banner */}
      {(summaryQuery.data?.truncated ||
        timeoffQuery.data?.timeoffTruncated ||
        timeoffQuery.data?.holidayTruncated) && (
        <div className="agile:rounded agile:border agile:border-border agile:bg-muted/30 agile:px-3 agile:py-1.5 agile:text-xs">
          {t("common.truncatedBanner")}
        </div>
      )}

      {conflict && (
        <div
          role="alert"
          className="agile:flex agile:flex-wrap agile:items-center agile:justify-between agile:gap-2 agile:rounded-md agile:border agile:border-amber-500/50 agile:bg-amber-500/10 agile:px-3 agile:py-2 agile:text-xs"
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

      {/* Main Content: Optional Unscheduled Left Tray + Timeline Grid */}
      <div className="agile:flex agile:flex-col agile:gap-3 agile:lg:flex-row">
        {unscheduledOpen && (
          <aside className="agile:shrink-0 agile:space-y-2 agile:rounded-md agile:border agile:border-border agile:bg-muted/15 agile:p-3 agile:lg:w-[260px]">
            <div className="agile:flex agile:items-center agile:justify-between agile:text-xs agile:font-semibold">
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
                    className="agile:cursor-grab agile:space-y-1.5 agile:rounded agile:border agile:border-border agile:bg-background agile:p-2 agile:text-xs active:agile:cursor-grabbing"
                  >
                    <div className="agile:flex agile:items-center agile:justify-between agile:font-mono agile:text-[10px] agile:text-muted-foreground">
                      <span>{ut.number != null ? `#${ut.number}` : "Task"}</span>
                      <span>Unset · {plan.toFixed(1)}d</span>
                    </div>
                    <button
                      type="button"
                      title={ut.title}
                      className="agile:block agile:w-full agile:truncate agile:text-left agile:font-medium hover:agile:underline"
                      onClick={() => openTask(ut.id)}
                    >
                      {ut.title}
                    </button>
                    {canUpdateTasks && (
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        className="agile:min-h-[32px] agile:w-full"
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
          {isEmpty ? (
            <div className="agile:flex agile:flex-col agile:items-center agile:gap-2 agile:rounded-md agile:border agile:border-border agile:p-10 agile:text-center">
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
            <div className="agile:overflow-x-auto agile:rounded-md agile:border agile:border-border agile:bg-background">
              <div className="agile:min-w-[820px]">
                {/* Header Row */}
                <div className="agile:grid agile:grid-cols-[280px_1fr] agile:border-b agile:border-border agile:bg-muted/20 agile:text-xs">
                  <div className="agile:flex agile:items-center agile:justify-between agile:px-3 agile:py-2 agile:font-medium">
                    <span>
                      {groupMode === "story"
                        ? t("timeline.groupStory")
                        : t("timeline.groupAssignee")}
                    </span>
                    <span className="agile:font-mono agile:text-[10px] agile:tabular-nums agile:text-muted-foreground">
                      Plan / Act
                    </span>
                  </div>
                  <div
                    style={{ gridTemplateColumns: `repeat(${buckets.length}, minmax(0, 1fr))` }}
                    className="agile:grid"
                  >
                    {buckets.map((b) => (
                      <div
                        key={b.key}
                        className={`agile:border-l agile:border-border/60 agile:px-1 agile:py-1.5 agile:text-center ${
                          b.isTodayBucket
                            ? "agile:bg-blue-500/10 agile:text-blue-600 dark:agile:text-blue-400"
                            : ""
                        }`}
                      >
                        {b.subLabel && (
                          <div className="agile:text-[10px] agile:opacity-80">{b.subLabel}</div>
                        )}
                        <div className="agile:font-mono agile:text-[11px] agile:font-semibold agile:tabular-nums">
                          {b.label}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Grouped Timeline Rows */}
                {renderGroupedRows()}

                {/* Bottom Dynamic Workload Forecast Matrix */}
                <div className="agile:border-t agile:border-border agile:bg-muted/20">
                  <div className="agile:flex agile:flex-wrap agile:items-center agile:justify-between agile:gap-2 agile:border-b agile:border-border/60 agile:px-3 agile:py-2 agile:text-xs">
                    <span className="agile:font-semibold">
                      {t("timeline.forecast")} · {settings.dailyCapacityDays.toFixed(1)}d/day
                    </span>
                    {overloadedMembers.length > 0 && (
                      <Badge variant="destructive" size="sm">
                        {overloadedMembers.length} overloaded
                      </Badge>
                    )}
                  </div>

                  {memberForecasts.map((member) => (
                    <div
                      key={member.id}
                      className="agile:grid agile:min-h-[40px] agile:grid-cols-[280px_1fr] agile:border-b agile:border-border/50 agile:text-xs last:agile:border-b-0"
                    >
                      <div className="agile:flex agile:items-center agile:justify-between agile:gap-2 agile:px-3 agile:py-1.5">
                        <div className="agile:flex agile:min-w-0 agile:items-center agile:gap-1.5">
                          <span className="agile:inline-flex agile:h-5 agile:w-5 agile:shrink-0 agile:items-center agile:justify-center agile:rounded-full agile:border agile:border-border agile:bg-muted/40 agile:font-mono agile:text-[9px]">
                            {member.isUnassigned ? "?" : getInitials(member.name)}
                          </span>
                          <span title={member.name} className="agile:truncate agile:font-medium">
                            {member.name}
                          </span>
                        </div>
                        <Badge variant={member.overloaded ? "destructive" : "outline"} size="sm">
                          {member.isUnassigned
                            ? `${member.totalLoad.toFixed(1)}d`
                            : `${member.totalLoad.toFixed(1)} / ${member.totalCap.toFixed(1)}d`}
                        </Badge>
                      </div>

                      <div
                        style={{ gridTemplateColumns: `repeat(${buckets.length}, minmax(0, 1fr))` }}
                        className="agile:grid"
                      >
                        {member.cells.map((cell) => {
                          const cellOver = !member.isUnassigned && cell.load > cell.cap;
                          return (
                            <button
                              key={cell.key}
                              type="button"
                              disabled={!canUpdateTasks || member.isUnassigned}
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
                              className={`agile-hover-cell agile:flex agile:min-h-[40px] agile:cursor-pointer agile:items-center agile:justify-center agile:border-l agile:border-border/60 agile:px-1 agile:font-mono agile:text-[10px] agile:tabular-nums agile:transition-colors disabled:agile:cursor-default ${
                                cell.isTodayBucket ? "agile:bg-blue-500/5" : ""
                              } ${cell.approvedFull ? "agile-hatch-leave" : ""} ${
                                cellOver
                                  ? "agile:bg-rose-500/15 agile:font-semibold agile:text-rose-500"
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
                  ))}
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
          projectId={projectId}
          task={dailyModal.task}
          columns={project?.columns ?? []}
          initialDate={dailyModal.date}
          effortDoc={effortByTaskId[dailyModal.task.id]}
          allTasks={allTasks}
          canUpdateTasks={canUpdateTasks}
          canUpdateProjects={canUpdateProjects}
          mirrorCustomFields={settings.mirrorCustomFields}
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
