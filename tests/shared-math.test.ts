import type { PluginTask } from "@kaneo/plugin-sdk/web";
import { describe, expect, it } from "vitest";
import {
  computeDayEffectiveCapacity,
  distributePlanDaysOverSpan,
} from "../src/shared/capacity";
import {
  enumerateMonthPrefixes,
  isValidCalendarDate,
  normalizeTaskDates,
  todayLocal,
} from "../src/shared/dates";
import { computeStoryRollups, getAncestorClosure } from "../src/shared/rollup";
import {
  createTimeoffBodySchema,
  putApproversBodySchema,
  sanitizeAgileSettings,
  timeoffQuerySchema,
} from "../src/shared/schemas";
import {
  computeInitialPlanDaysForUnscheduledDrop,
  hasBlockingLeaveOrHoliday,
  skipLeaveDates,
  snapWeekendDropToWorkingDay,
} from "../src/shared/timeline-math";

function makeTask(overrides: Partial<PluginTask> & { id: string }): PluginTask {
  return {
    projectId: "proj-1",
    number: null,
    title: overrides.id,
    description: null,
    status: "todo",
    priority: "medium",
    assigneeId: null,
    assigneeName: null,
    startDate: null,
    dueDate: null,
    ...overrides,
  };
}

describe("shared dates & schemas", () => {
  it("validates strict calendar dates and normalizes inverted/partial task spans", () => {
    expect(isValidCalendarDate("2026-02-28")).toBe(true);
    expect(isValidCalendarDate("2026-02-30")).toBe(false);
    expect(isValidCalendarDate("2026-04-31")).toBe(false);

    expect(normalizeTaskDates({ startDate: null, dueDate: "2026-12-23" })).toEqual({
      startDate: "2026-12-23",
      dueDate: "2026-12-23",
    });
    expect(normalizeTaskDates({ startDate: "2026-12-25", dueDate: "2026-12-21" })).toEqual({
      startDate: "2026-12-25",
      dueDate: "2026-12-25",
    });
    expect(enumerateMonthPrefixes("2025-11-15", "2026-02-03")).toEqual([
      "2025-11",
      "2025-12",
      "2026-01",
      "2026-02",
    ]);
    expect(todayLocal(new Date(2026, 11, 19, 2, 0, 0))).toBe("2026-12-19");
  });

  it("enforces Zod bounds on timeoff, approvers, and settings", () => {
    expect(
      createTimeoffBodySchema.safeParse({
        kind: "full_day",
        userId: "u_1",
        memberName: "Rama S.",
        startDate: "2026-12-22",
        endDate: "2026-12-21",
        note: "",
      }).success,
    ).toBe(false);

    expect(
      timeoffQuerySchema.safeParse({ from: "2026-12-01" }).success,
    ).toBe(false);

    const parsedApprovers = putApproversBodySchema.parse({
      restrictLeaveApprovers: true,
      approverUserIds: ["u_1", "u_2", "u_1"],
    });
    expect(parsedApprovers.approverUserIds).toEqual(["u_1", "u_2"]);

    expect(sanitizeAgileSettings({ workingDays: [], dailyCapacityDays: 10 })).toEqual({
      workingDays: ["mon", "tue", "wed", "thu", "fri"],
      dailyCapacityDays: 3,
      mirrorCustomFields: false,
    });
  });
});

describe("shared Story DAG roll-up", () => {
  it("computes bottom-up roll-ups, deduplicates diamond paths, and breaks cycles deterministically", () => {
    const story = makeTask({ id: "s1", number: 1, status: "in-progress" });
    const childA = makeTask({
      id: "t1",
      number: 2,
      status: "done",
      startDate: "2026-12-22",
      dueDate: "2026-12-23",
    });
    const childB = makeTask({
      id: "t2",
      number: 3,
      status: "todo",
      startDate: "2026-12-24",
      dueDate: "2026-12-26",
    });
    const standalone = makeTask({ id: "t3", number: 4, status: "todo" });

    const result = computeStoryRollups({
      allTasks: [story, childA, childB, standalone],
      relations: [
        { id: "r1", sourceTaskId: "s1", targetTaskId: "t1", relationType: "subtask" },
        { id: "r2", sourceTaskId: "s1", targetTaskId: "t2", relationType: "subtask" },
        // Cycle back from t2 -> s1 (should be severed because s1 has lower number 1)
        { id: "r3", sourceTaskId: "t2", targetTaskId: "s1", relationType: "subtask" },
      ],
      effortByTaskId: {
        s1: { planDays: 99, dailyLogs: {}, updatedAt: "2026-12-20T00:00:00Z", updatedBy: "u1" },
        t1: {
          planDays: 2,
          dailyLogs: {
            "2026-12-22": {
              actualDays: 1.5,
              note: "done",
              isBlocker: true, // final column -> ignored for activeBlocker
              updatedAt: "2026-12-22T00:00:00Z",
              updatedBy: "u1",
            },
          },
          updatedAt: "2026-12-22T00:00:00Z",
          updatedBy: "u1",
        },
        t2: {
          planDays: 3,
          dailyLogs: {
            "2026-12-23": {
              actualDays: 1,
              note: "waiting api",
              isBlocker: true,
              updatedAt: "2026-12-23T00:00:00Z",
              updatedBy: "u2",
            },
          },
          updatedAt: "2026-12-23T00:00:00Z",
          updatedBy: "u2",
        },
      },
      finalStatusSlugs: new Set(["done"]),
      todayDate: "2026-12-23",
    });

    const s1Node = result.nodeByTaskId.get("s1")!;
    expect(s1Node.rollup).toEqual({
      planDays: 5, // ignores s1's own legacy 99d
      actualDays: 2.5,
      completedCount: 1,
      totalCount: 2,
      spanStartDate: "2026-12-22",
      spanDueDate: "2026-12-26",
      hasActiveBlocker: true,
      isParentRollup: true,
    });
    expect(result.standaloneTasks.map((n) => n.story.id)).toEqual(["t3"]);
    expect(
      getAncestorClosure(
        "t1",
        [{ id: "r1", sourceTaskId: "s1", targetTaskId: "t1", relationType: "subtask" }],
        new Set(["s1", "t1"]),
      ),
    ).toEqual(["s1"]);
  });
});

describe("shared capacity, remainder-safe spread & timeline leave-skip math", () => {
  const workingDays = ["mon", "tue", "wed", "thu", "fri"] as const;
  const leaves = [
    {
      id: "2026-12_l1",
      kind: "full_day" as const,
      status: "approved" as const,
      userId: "u1",
      memberName: "Rama S.",
      startDate: "2026-12-23",
      endDate: "2026-12-23",
      note: "",
      createdBy: "u1",
      createdAt: "2026-12-20T00:00:00Z",
      decidedBy: "u2",
      decidedAt: "2026-12-20T01:00:00Z",
    },
    {
      id: "2026-12_l2",
      kind: "half_day" as const,
      status: "approved" as const,
      userId: "u1",
      memberName: "Rama S.",
      startDate: "2026-12-23",
      endDate: "2026-12-24",
      note: "",
      createdBy: "u1",
      createdAt: "2026-12-20T00:00:00Z",
      decidedBy: "u2",
      decidedAt: "2026-12-20T01:00:00Z",
    },
    {
      id: "2026-12_l3",
      kind: "full_day" as const,
      status: "waiting_approval" as const,
      userId: "u1",
      memberName: "Rama S.",
      startDate: "2026-12-22",
      endDate: "2026-12-22",
      note: "",
      createdBy: "u1",
      createdAt: "2026-12-20T00:00:00Z",
      decidedBy: null,
      decidedAt: null,
    },
  ];
  const holidays = [
    {
      id: "h1",
      startDate: "2026-12-25",
      endDate: "2026-12-25",
      note: "Holiday",
      createdBy: "admin",
      createdAt: "2026-12-01T00:00:00Z",
    },
  ];

  it("computes non-stacking effectiveCap and ignores waiting_approval leaves", () => {
    expect(
      computeDayEffectiveCapacity({
        date: "2026-12-22", // waiting_approval only -> 1.0d
        workingDays: [...workingDays],
        dailyCapacityDays: 1,
        assigneeId: "u1",
        leaves,
        holidays,
      }),
    ).toBe(1);

    expect(
      computeDayEffectiveCapacity({
        date: "2026-12-23", // overlapping full_day + half_day -> max(1, 0.5) => 0
        workingDays: [...workingDays],
        dailyCapacityDays: 1,
        assigneeId: "u1",
        leaves,
        holidays,
      }),
    ).toBe(0);

    expect(
      computeDayEffectiveCapacity({
        date: "2026-12-24", // half_day => 0.5d
        workingDays: [...workingDays],
        dailyCapacityDays: 1,
        assigneeId: "u1",
        leaves,
        holidays,
      }),
    ).toBe(0.5);

    expect(
      computeDayEffectiveCapacity({
        date: "2026-12-25", // holiday => 0
        workingDays: [...workingDays],
        dailyCapacityDays: 1,
        assigneeId: "u1",
        leaves,
        holidays,
      }),
    ).toBe(0);
  });

  it("distributes scalar planDays proportionally with centi-day exact sum", () => {
    // 2026-12-22 (1.0d), 2026-12-23 (full leave - excluded), 2026-12-24 (0.5d)
    const dist = distributePlanDaysOverSpan({
      planDays: 2,
      startDate: "2026-12-22",
      dueDate: "2026-12-24",
      assigneeId: "u1",
      workingDays: [...workingDays],
      dailyCapacityDays: 1,
      leaves,
      holidays,
    });
    expect(dist).toEqual({
      "2026-12-22": 1.34,
      "2026-12-24": 0.66,
    });
  });

  it("snaps weekend drops and skips approved full_day leaves & holidays on move/resize", () => {
    expect(
      snapWeekendDropToWorkingDay({
        date: "2026-12-26", // Saturday
        workingDays: [...workingDays],
        assigneeId: "u1",
        leaves,
        holidays,
      }),
    ).toBe("2026-12-28");

    expect(
      hasBlockingLeaveOrHoliday({
        startDate: "2026-12-24",
        endDate: "2026-12-24",
        assigneeId: "u1",
        leaves,
        holidays,
      }),
    ).toBe(false); // half_day never blocks

    expect(
      skipLeaveDates({
        direction: "move",
        candidateStart: "2026-12-23",
        candidateEnd: "2026-12-23",
        workingDays: [...workingDays],
        assigneeId: "u1",
        leaves,
        holidays,
      }),
    ).toEqual({ startDate: "2026-12-24", dueDate: "2026-12-24", exhausted: false });

    expect(
      computeInitialPlanDaysForUnscheduledDrop({
        startDate: "2026-12-22",
        dueDate: "2026-12-24",
        assigneeId: "u1",
        workingDays: [...workingDays],
        dailyCapacityDays: 1,
        leaves,
        holidays,
      }),
    ).toBe(1.5);
  });
});
