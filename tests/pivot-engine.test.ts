import { describe, expect, it } from "vitest";
import {
  BUILT_IN_STARTER_VIEWS,
  computeFlatWorklogs,
  computePivot,
  resolvePivotTimeWindow,
  resolveTimeoffQueryWindow,
  serializePivotCsv,
  type PivotMemberInput,
  type PivotProjectInput,
  type PivotTaskInput,
  type WorkspaceLabelDTO,
} from "../src/shared/pivot";
import type { HolidayRecord, SavedViewConfig, TaskEffortDocument, TimeoffRecord } from "../src/shared/schemas";

const PROJECTS: PivotProjectInput[] = [
  { id: "proj-prc", slug: "PRC", name: "Pricing Governance" },
  { id: "proj-med", slug: "MED", name: "Medical Portal" },
];

const MEMBERS: PivotMemberInput[] = [
  { id: "user-rs", name: "Rama S.", role: "admin" },
  { id: "user-dk", name: "Dimas K.", role: "member" },
  { id: "user-vw", name: "Viewer V.", role: "viewer" },
];

function makeEffort(
  planDays: number,
  worklogs: TaskEffortDocument["worklogs"],
): TaskEffortDocument {
  return {
    planDays,
    planUpdatedAt: "2026-12-01T00:00:00Z",
    dailyLogs: {},
    worklogs,
    updatedAt: "2026-12-21T00:00:00Z",
    updatedBy: "user-rs",
  };
}

describe("pivot engine: label normalization, parent inheritance, and primary_first", () => {
  it("normalizes workspace labels by name, inherits parent labels across orthogonal tags, and avoids double-counting via primary_first", () => {
    const tasks: PivotTaskInput[] = [
      {
        id: "t-story",
        projectId: "proj-prc",
        number: 1,
        title: "Pricing Engine Story",
        status: "in-progress",
        isFinalStatus: false,
        assigneeId: "user-rs",
        startDate: "2026-12-01",
        dueDate: "2026-12-24",
      },
      {
        id: "t-sub1",
        projectId: "proj-prc",
        number: 2,
        title: "Subtask carrying orthogonal tag only",
        status: "in-progress",
        isFinalStatus: false,
        assigneeId: "user-rs",
        startDate: "2026-12-01",
        dueDate: "2026-12-22",
      },
      {
        id: "t-multi",
        projectId: "proj-med",
        number: 3,
        title: "Multi-label task",
        status: "in-progress",
        isFinalStatus: false,
        assigneeId: "user-dk",
        startDate: "2026-12-10",
        dueDate: "2026-12-24",
      },
      {
        id: "t-unmatched",
        projectId: "proj-med",
        number: 4,
        title: "Only Q1 tag",
        status: "in-progress",
        isFinalStatus: false,
        assigneeId: "user-rs",
        startDate: "2026-12-10",
        dueDate: "2026-12-24",
      },
    ];

    const workspaceLabels: WorkspaceLabelDTO[] = [
      { id: "l-ws-1", name: "product-dev", color: "#111", taskId: null, workspaceId: "ws-lab" },
      { id: "l-ws-2", name: "security", color: "#222", taskId: null, workspaceId: "ws-lab" },
      // Parent story carries product-dev (different casing)
      { id: "l-att-1", name: "Product-Dev", color: "#111", taskId: "t-story", workspaceId: "ws-lab" },
      // Subtask carries orthogonal tag Q1 2027 (should still inherit parent product-dev!)
      { id: "l-att-2", name: "Q1 2027", color: "#333", taskId: "t-sub1", workspaceId: "ws-lab" },
      // Multi-label task carries both security and product-dev -> primary_first picks product-dev
      { id: "l-att-3", name: "security", color: "#222", taskId: "t-multi", workspaceId: "ws-lab" },
      { id: "l-att-4", name: "product-dev", color: "#111", taskId: "t-multi", workspaceId: "ws-lab" },
      // Unmatched task carries only Q1 2027 -> Unlabeled
      { id: "l-att-5", name: "Q1 2027", color: "#333", taskId: "t-unmatched", workspaceId: "ws-lab" },
    ];

    const effortByTaskId: Record<string, TaskEffortDocument> = {
      "t-story": makeEffort(99, {}), // parent legacy ignored
      "t-sub1": makeEffort(3, {
        "2026-12-15": {
          "user-rs": {
            actualDays: 1.5,
            note: "Subtask work",
            isBlocker: false,
            updatedAt: "2026-12-15T00:00:00Z",
            updatedBy: "user-rs",
          },
          "user-dk": {
            actualDays: 0.5,
            note: "Review",
            isBlocker: false,
            updatedAt: "2026-12-15T01:00:00Z",
            updatedBy: "user-dk",
          },
        },
      }),
      "t-multi": makeEffort(4, {
        "2026-12-16": {
          "user-dk": {
            actualDays: 2.0,
            note: "Both labels",
            isBlocker: false,
            updatedAt: "2026-12-16T00:00:00Z",
            updatedBy: "user-dk",
          },
        },
      }),
      "t-unmatched": makeEffort(2, {
        "2026-12-17": {
          "user-rs": {
            actualDays: 1.0,
            note: "Unlabeled work",
            isBlocker: false,
            updatedAt: "2026-12-17T00:00:00Z",
            updatedBy: "user-rs",
          },
        },
      }),
    };

    const config: SavedViewConfig = {
      mode: "pivot",
      rows: "assignee",
      cols: "label",
      metrics: ["logged", "timeoff", "capacity_delta"],
      filters: {
        projectIds: [],
        assigneeIds: [],
        statusSlugs: [],
        labelNames: [],
        from: "2026-12-01",
        to: "2026-12-31",
      },
      inheritParentLabels: true,
      labelFilter: { names: ["product-dev", "security"] },
      includeTimeOffRows: true,
    };

    const leaves: TimeoffRecord[] = [
      {
        id: "2026-12_lv1",
        kind: "full_day",
        status: "approved",
        userId: "user-rs",
        memberName: "Rama S.",
        startDate: "2026-12-18",
        endDate: "2026-12-18",
        note: "Annual leave",
        createdBy: "user-rs",
        createdAt: "2026-12-01T00:00:00Z",
        decidedBy: "user-rs",
        decidedAt: "2026-12-01T00:00:00Z",
      },
    ];
    const holidays: HolidayRecord[] = [
      {
        id: "hol-1",
        startDate: "2026-12-25",
        endDate: "2026-12-25",
        note: "Holiday",
        createdBy: "user-rs",
        createdAt: "2026-12-01T00:00:00Z",
      },
    ];

    const res = computePivot({
      config,
      projects: PROJECTS,
      tasks,
      relationsByProjectId: {
        "proj-prc": [
          { id: "rel-1", sourceTaskId: "t-story", targetTaskId: "t-sub1", relationType: "subtask" },
        ],
      },
      effortByTaskId,
      workspaceLabels,
      members: MEMBERS,
      leaves,
      holidays,
      dailyCapacityDays: 2.0, // custom dailyCapacityDays check
      today: "2026-12-21",
    });

    // Viewer excluded because zero activity
    expect(res.rows.map((r) => r.key).sort()).toEqual(["user-dk", "user-rs"]);
    // Columns: product-dev, security, Unlabeled (no Q1 2027!)
    expect(res.columns.map((c) => c.label)).toEqual(["product-dev", "security", "Unlabeled"]);
    expect(res.warnings).toContain("MULTI_LABEL_ATTRIBUTED:1");

    const ramaRow = res.rows.find((r) => r.key === "user-rs")!;
    const dimasRow = res.rows.find((r) => r.key === "user-dk")!;
    // Rama logged 1.5d on t-sub1 (inherited product-dev) + 1.0d on t-unmatched (Unlabeled) = 2.5d
    expect(ramaRow.cells["product-dev"]?.logged).toBe(1.5);
    expect(ramaRow.cells["__unlabeled__"]?.logged).toBe(1.0);
    expect(ramaRow.summary.windowLogged).toBe(2.5);
    // Dimas logged 0.5d on t-sub1 + 2.0d on t-multi (primary_first -> product-dev, 0 on security)
    expect(dimasRow.cells["product-dev"]?.logged).toBe(2.5);
    expect(dimasRow.cells["security"]?.logged ?? 0).toBe(0);
    expect(dimasRow.summary.windowLogged).toBe(2.5);

    // Dec 2026 has 23 weekdays - 1 holiday (Dec 25) = 22 working days * 2.0 dailyCap = 44.0 baseline
    expect(ramaRow.summary.baselineWorkingDays).toBe(44);
    expect(ramaRow.summary.timeOff).toBe(2); // 1 full_day * 2.0 dailyCap
    expect(ramaRow.summary.netCapacity).toBe(42);
    expect(ramaRow.summary.accounted).toBe(4.5); // 2.5 logged + 2.0 timeOff
    expect(ramaRow.summary.capacityDelta).toBe(-39.5); // 4.5 - 44 === 2.5 - 42

    // Verify filters.labelNames also inherits parent label through orthogonal tag on t-sub1
    const filtered = computePivot({
      config: {
        ...config,
        cols: "project",
        rows: "project_task",
        metrics: ["logged", "estimate", "remaining"],
        filters: { ...config.filters, labelNames: ["product-dev"] },
      },
      projects: PROJECTS,
      tasks,
      relationsByProjectId: {
        "proj-prc": [
          { id: "rel-1", sourceTaskId: "t-story", targetTaskId: "t-sub1", relationType: "subtask" },
        ],
      },
      effortByTaskId,
      workspaceLabels,
      members: MEMBERS,
      leaves: [],
      holidays: [],
      today: "2026-12-21",
    });
    expect(filtered.rows.map((r) => r.key).sort()).toEqual(["t-multi", "t-sub1"]);
  });
});

describe("pivot engine: time columns, reconciliation, horizon, and departed users", () => {
  it("handles startDate-only, inverted dates, dueDate===today, Overdue, Unscheduled, Beyond Window, straddling horizon, Done underrun, and windowLogged vs allTimeLogged", () => {
    const tasks: PivotTaskInput[] = [
      // Done under-budget task: plan 5, actual 3 (1 in Jul pre-window, 2 in Nov) -> remaining 0, underrun 2
      {
        id: "t-done",
        projectId: "proj-prc",
        number: 1,
        title: "Done under-budget",
        status: "done",
        isFinalStatus: true,
        assigneeId: "user-rs",
        startDate: "2026-11-01",
        dueDate: "2026-11-10",
      },
      // Overdue open task (dueDate < today): plan 3, actual 1 -> 2d Overdue
      {
        id: "t-overdue",
        projectId: "proj-prc",
        number: 2,
        title: "Overdue task",
        status: "in-progress",
        isFinalStatus: false,
        assigneeId: "user-rs",
        startDate: "2026-12-01",
        dueDate: "2026-12-10",
      },
      // Unscheduled open task: plan 2, actual 0 -> 2d Unscheduled
      {
        id: "t-unsched",
        projectId: "proj-prc",
        number: 3,
        title: "Unscheduled task",
        status: "todo",
        isFinalStatus: false,
        assigneeId: "user-dk",
        startDate: null,
        dueDate: null,
      },
      // startDate-only task on today (2026-12-21): normalizes to [2026-12-21, 2026-12-21] -> 1.5d forecast in 2026-12
      {
        id: "t-today",
        projectId: "proj-prc",
        number: 4,
        title: "Due today",
        status: "in-progress",
        isFinalStatus: false,
        assigneeId: "user-rs",
        startDate: "2026-12-21",
        dueDate: null,
      },
      // Inverted start/due task spanning past windowTo (2027-02-28) -> rolls post-Feb into Beyond Window
      {
        id: "t-inverted",
        projectId: "proj-prc",
        number: 5,
        title: "Inverted post-window",
        status: "in-progress",
        isFinalStatus: false,
        assigneeId: "user-dk",
        startDate: "2027-04-30",
        dueDate: "2027-02-01",
      },
      // Far-future task starting after 24m horizon -> 100% Beyond Window
      {
        id: "t-far",
        projectId: "proj-prc",
        number: 6,
        title: "Far future",
        status: "todo",
        isFinalStatus: false,
        assigneeId: "user-dk",
        startDate: "2030-01-01",
        dueDate: "2030-02-01",
      },
      // Archived task -> ignored completely
      {
        id: "t-archived",
        projectId: "proj-prc",
        number: 7,
        title: "Archived",
        status: "todo",
        isFinalStatus: false,
        archivedAt: "2026-12-01T00:00:00Z",
        assigneeId: "user-rs",
        startDate: null,
        dueDate: null,
      },
    ];

    const effortByTaskId: Record<string, TaskEffortDocument> = {
      "t-done": makeEffort(5, {
        "2026-07-15": {
          "user-rs": { actualDays: 1, note: "Pre-window", isBlocker: false, updatedAt: "2026-07-15T00:00:00Z", updatedBy: "user-rs" },
        },
        "2026-11-05": {
          "user-rs": { actualDays: 2, note: "In-window", isBlocker: false, updatedAt: "2026-11-05T00:00:00Z", updatedBy: "user-rs" },
        },
      }),
      "t-overdue": makeEffort(3, {
        "2026-12-02": {
          "user-rs": { actualDays: 1, note: "", isBlocker: false, updatedAt: "2026-12-02T00:00:00Z", updatedBy: "user-rs" },
        },
      }),
      "t-unsched": makeEffort(2, {}),
      "t-today": makeEffort(1.5, {}),
      "t-inverted": makeEffort(6, {}),
      "t-far": makeEffort(4, {}),
      "t-archived": makeEffort(10, {}),
    };

    const res = computePivot({
      config: {
        ...BUILT_IN_STARTER_VIEWS[1]!.config,
        filters: {
          projectIds: [],
          assigneeIds: [],
          statusSlugs: [],
          labelNames: [],
          from: "2026-08-01",
          to: "2027-02-28",
        },
      },
      projects: PROJECTS,
      tasks,
      effortByTaskId,
      workspaceLabels: [],
      members: MEMBERS,
      leaves: [],
      holidays: [],
      today: "2026-12-21",
    });

    // Archived excluded
    expect(res.rows.find((r) => r.key === "t-archived")).toBeUndefined();

    // Every leaf row reconciles: estimate + overrun - completedUnderrun === allTimeLogged + remaining
    for (const row of res.rows) {
      const lhs = Math.round((row.summary.estimate + row.summary.overrun - row.summary.completedUnderrun) * 100);
      const rhs = Math.round((row.summary.allTimeLogged + row.summary.remaining) * 100);
      expect(lhs).toBe(rhs);
    }

    const doneRow = res.rows.find((r) => r.key === "t-done")!;
    expect(doneRow.summary.windowLogged).toBe(2);
    expect(doneRow.summary.allTimeLogged).toBe(3);
    expect(doneRow.summary.remaining).toBe(0);
    expect(doneRow.summary.completedUnderrun).toBe(2);

    const overdueRow = res.rows.find((r) => r.key === "t-overdue")!;
    expect(overdueRow.cells["__overdue__"]?.remaining).toBe(2);

    const unschedRow = res.rows.find((r) => r.key === "t-unsched")!;
    expect(unschedRow.cells["__unscheduled__"]?.remaining).toBe(2);

    const todayRow = res.rows.find((r) => r.key === "t-today")!;
    expect(todayRow.cells["2026-12"]?.forecast).toBe(1.5);

    const invertedRow = res.rows.find((r) => r.key === "t-inverted")!;
    expect((invertedRow.cells["2027-02"]?.forecast ?? 0) > 0).toBe(true);
    expect((invertedRow.cells["__beyond_window__"]?.remaining ?? 0) > 0).toBe(true);

    const farRow = res.rows.find((r) => r.key === "t-far")!;
    expect(farRow.cells["__beyond_window__"]?.remaining).toBe(4);
  });

  it("includes departed/unknown users with 0 baseline and handles one-sided time window bounds safely", () => {
    const tasks: PivotTaskInput[] = [
      {
        id: "t1",
        projectId: "proj-prc",
        number: 1,
        title: "Historical work",
        status: "in-progress",
        isFinalStatus: false,
        assigneeId: "user-departed",
        startDate: "2026-12-01",
        dueDate: "2026-12-20",
      },
    ];
    const effortByTaskId = {
      t1: makeEffort(2, {
        "2026-12-10": {
          "user-departed": {
            actualDays: 1,
            note: "Departed user",
            isBlocker: false,
            updatedAt: "2026-12-10T00:00:00Z",
            updatedBy: "user-departed",
          },
        },
      }),
    };

    const res = computePivot({
      config: BUILT_IN_STARTER_VIEWS[0]!.config,
      projects: PROJECTS,
      tasks,
      effortByTaskId,
      workspaceLabels: [],
      members: MEMBERS,
      leaves: [],
      holidays: [],
      today: "2026-12-21",
    });

    const departed = res.rows.find((r) => r.key === "user-departed")!;
    expect(departed.label).toBe("Former / Unknown (user-departed)");
    expect(departed.summary.baselineWorkingDays).toBe(0);
    expect(departed.summary.windowLogged).toBe(1);

    // One-sided future from never produces inverted windowFrom > windowTo
    const oneSidedFuture = resolvePivotTimeWindow(
      {
        ...BUILT_IN_STARTER_VIEWS[1]!.config,
        filters: { projectIds: [], assigneeIds: [], statusSlugs: [], labelNames: [], from: "2027-06-01", to: null },
      },
      "2026-12-21",
      null,
      null,
    );
    expect(oneSidedFuture.from <= oneSidedFuture.to).toBe(true);

    // Default Monthly Burn skips historical timeoff query (returns [today, windowTo])
    const burnTimeoffWin = resolveTimeoffQueryWindow(
      BUILT_IN_STARTER_VIEWS[1]!.config,
      "2026-12-21",
      { from: "2025-01-01", to: "2027-02-28" },
    );
    expect(burnTimeoffWin).toEqual({ from: "2026-12-21", to: "2027-02-28" });
  });
});

describe("flat worklogs & numeric-safe RFC-4180 CSV export", () => {
  it("expands multi-day approved leaves per working day (non-stacking) and neutralizes formula cells while preserving negative numbers", () => {
    const tasks: PivotTaskInput[] = [
      {
        id: "t1",
        projectId: "proj-prc",
        number: 14,
        title: "=CMD|' /C calc'!A0",
        status: "in-progress",
        isFinalStatus: false,
        assigneeId: "user-rs",
        startDate: "2026-12-01",
        dueDate: "2026-12-22",
      },
    ];
    const effortByTaskId = {
      t1: makeEffort(5, {
        "2026-12-21": {
          "user-rs": {
            actualDays: 1.5,
            note: " +SUM(A1:A2)",
            isBlocker: true,
            updatedAt: "2026-12-21T00:00:00Z",
            updatedBy: "user-rs",
          },
        },
      }),
    };
    const leaves: TimeoffRecord[] = [
      // Spans Sat Dec 19 .. Tue Dec 22 -> only Mon Dec 21 & Tue Dec 22 are working days
      {
        id: "2026-12_l1",
        kind: "full_day",
        status: "approved",
        userId: "user-rs",
        memberName: "Rama S.",
        startDate: "2026-12-19",
        endDate: "2026-12-22",
        note: "Year-end",
        createdBy: "user-rs",
        createdAt: "2026-12-01T00:00:00Z",
        decidedBy: "user-rs",
        decidedAt: "2026-12-01T00:00:00Z",
      },
      // Overlapping half_day on Dec 21 should NOT double-count
      {
        id: "2026-12_l2",
        kind: "half_day",
        status: "approved",
        userId: "user-rs",
        memberName: "Rama S.",
        startDate: "2026-12-21",
        endDate: "2026-12-21",
        note: "Overlap",
        createdBy: "user-rs",
        createdAt: "2026-12-01T00:00:00Z",
        decidedBy: "user-rs",
        decidedAt: "2026-12-01T00:00:00Z",
      },
    ];

    const flat = computeFlatWorklogs({
      config: {
        ...BUILT_IN_STARTER_VIEWS[2]!.config,
        filters: {
          projectIds: [],
          assigneeIds: [],
          statusSlugs: [],
          labelNames: [],
          from: "2026-12-01",
          to: "2026-12-31",
        },
      },
      projects: PROJECTS,
      tasks,
      effortByTaskId,
      workspaceLabels: [],
      members: MEMBERS,
      leaves,
      holidays: [],
      today: "2026-12-21",
    });

    const timeoffEntries = flat.entries.filter((e) => e.kind === "timeoff");
    expect(timeoffEntries.map((e) => `${e.date}:${e.days}`)).toEqual([
      "2026-12-22:1",
      "2026-12-21:1",
    ]);
    const ramaSummary = flat.memberSummaries.find((m) => m.userId === "user-rs")!;
    expect(ramaSummary.timeOffDays).toBe(2);
    expect(flat.fullTotals.timeOff).toBe(2);

    const flatCsv = serializePivotCsv(flat);
    expect(flatCsv).toContain("'=CMD|' /C calc'!A0");
    expect(flatCsv).toContain("' +SUM(A1:A2)");

    // Pivot CSV preserves negative capacityDelta as numeric (no leading quote)
    const capPivot = computePivot({
      config: BUILT_IN_STARTER_VIEWS[0]!.config,
      projects: PROJECTS,
      tasks,
      effortByTaskId,
      workspaceLabels: [],
      members: MEMBERS,
      leaves,
      holidays: [],
      today: "2026-12-21",
    });
    const pivotCsv = serializePivotCsv(capPivot);
    expect(pivotCsv).toMatch(/,-\d+(\.\d+)?(\r\n|$)/);
    expect(pivotCsv).not.toMatch(/,'-\d+/);
  });

  it("rolls up Initiatives (parent Stories) by Category and by Member without double counting", () => {
    const storyTasks: PivotTaskInput[] = [
      {
        id: "story-1",
        projectId: "proj-prc",
        number: 1,
        title: "PAS : Pricing",
        status: "in-progress",
        isFinalStatus: false,
        assigneeId: null,
        startDate: null,
        dueDate: null,
      },
      {
        id: "task-p1",
        projectId: "proj-prc",
        number: 2,
        title: "Tariff Upload",
        status: "in-progress",
        isFinalStatus: false,
        assigneeId: "user-rs",
        startDate: "2026-12-21",
        dueDate: "2026-12-23",
      },
      {
        id: "task-solo",
        projectId: "proj-prc",
        number: 3,
        title: "Urgent Hotfix",
        status: "done",
        isFinalStatus: true,
        assigneeId: "user-dk",
        startDate: "2026-12-21",
        dueDate: "2026-12-21",
      },
    ];
    const relationsByProjectId = {
      "proj-prc": [
        { id: "r1", sourceTaskId: "story-1", targetTaskId: "task-p1", relationType: "subtask" as const },
      ],
    };
    const effortByTaskId: Record<string, TaskEffortDocument> = {
      "task-p1": makeEffort(5, {
        "2026-12-21": {
          "user-rs": { actualDays: 2, note: "", isBlocker: false, updatedAt: "", updatedBy: "user-rs" },
          "user-dk": { actualDays: 1, note: "review", isBlocker: false, updatedAt: "", updatedBy: "user-dk" },
        },
      }),
      "task-solo": makeEffort(1, {
        "2026-12-21": {
          "user-dk": { actualDays: 1, note: "", isBlocker: false, updatedAt: "", updatedBy: "user-dk" },
        },
      }),
    };
    const labels: WorkspaceLabelDTO[] = [
      { id: "l1", name: "System Enhancement", color: "#2e75b6", taskId: "story-1", workspaceId: "ws-1" },
      { id: "l2", name: "Operational Support", color: "#548235", taskId: "task-solo", workspaceId: "ws-1" },
    ];

    const byCatStarter = BUILT_IN_STARTER_VIEWS.find((v) => v.id === "starter-initiative-by-category")!;
    const byCat = computePivot({
      config: byCatStarter.config,
      projects: PROJECTS,
      tasks: storyTasks,
      relationsByProjectId,
      effortByTaskId,
      workspaceLabels: labels,
      members: MEMBERS,
      leaves: [],
      holidays: [],
      today: "2026-12-22",
    });
    const pricingRow = byCat.rows.find((r) => r.label === "PAS : Pricing")!;
    expect(pricingRow.parentLabel).toBe("Pricing Governance");
    expect(pricingRow.cells["system enhancement"]?.logged).toBe(3);
    expect(pricingRow.cells["system enhancement"]?.estimate).toBe(5);
    expect(pricingRow.cells["system enhancement"]?.remaining).toBe(2);
    const soloRow = byCat.rows.find((r) => r.label === "Direct / Standalone")!;
    expect(soloRow.cells["operational support"]?.logged).toBe(1);
    expect(byCat.fullTotals.windowLogged).toBe(4);

    const byMemStarter = BUILT_IN_STARTER_VIEWS.find((v) => v.id === "starter-initiative-by-assignee")!;
    const byMem = computePivot({
      config: byMemStarter.config,
      projects: PROJECTS,
      tasks: storyTasks,
      relationsByProjectId,
      effortByTaskId,
      workspaceLabels: labels,
      members: MEMBERS,
      leaves: [],
      holidays: [],
      today: "2026-12-22",
    });
    const memPricingRow = byMem.rows.find((r) => r.label === "PAS : Pricing")!;
    expect(memPricingRow.cells["user-rs"]?.logged).toBe(2);
    expect(memPricingRow.cells["user-rs"]?.estimate).toBe(5);
    expect(memPricingRow.cells["user-dk"]?.logged).toBe(1);
    expect(memPricingRow.cells["user-dk"]?.estimate).toBe(0);
    expect(byMem.fullTotals.windowLogged).toBe(4);
  });
});
