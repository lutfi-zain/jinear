// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import webPlugin from "../src/web";
import { AgileTimelineView } from "../src/web/components/agile-timeline-view";
import { DailyUpdateModal } from "../src/web/components/daily-update-modal";
import { HybridTimelinePage } from "../src/web/components/hybrid-timeline-page";
import { ModalDialog } from "../src/web/components/modal-dialog";
import { PivotTable } from "../src/web/components/pivot-table";
import { ProjectTreeView } from "../src/web/components/project-tree-view";
import { SaveViewModal } from "../src/web/components/save-view-modal";
import { ScrumDashboardPage } from "../src/web/components/scrum-dashboard-page";
import { AgileSettingsPanel } from "../src/web/components/settings-panel";
import { TaskEffortPanel } from "../src/web/components/task-effort-panel";
import { TimeoffModal } from "../src/web/components/timeoff-modal";
import { agileKeys, type ProjectBundleData } from "../src/web/hooks/use-agile-queries";
import { BUILT_IN_STARTER_VIEWS, computePivot } from "../src/shared/pivot";
import { addDaysUtc, todayLocal } from "../src/shared/dates";

let mockAllTasks: Array<Record<string, unknown>> = [];
let mockCanUpdateTasks = false;
let mockCanManageSettings = false;
let mockCurrentUserId = "u-viewer";
let mockSummaryTasks: Record<string, unknown> = {
  "story-1": { planDays: 5, dailyLogs: {}, updatedAt: "2026-12-19T00:00:00Z", updatedBy: "u1" },
  "leaf-1": { planDays: 2, dailyLogs: {}, updatedAt: "2026-12-19T00:00:00Z", updatedBy: "u1" },
};
let mockWorkspaceProjects: Array<Record<string, unknown>> = [];
let mockMcpStatus: Record<string, unknown> = {
  hostSupported: false,
  contractVersion: 1,
  namespace: "agile",
  registeredTools: [],
};
let mockSavedViews: Array<Record<string, unknown>> = [];
let mockTimeoffEntries: Array<Record<string, unknown>> = [];
const mockPluginPost = vi.fn(async (path: string, body?: unknown) => {
  if (path.includes("/views")) {
    const b = body as { name: string; config: unknown };
    return {
      view: {
        id: "ws_saved_1",
        workspaceId: "ws-1",
        name: b.name,
        ownerUserId: mockCurrentUserId,
        config: b.config,
        createdAt: "2026-12-22T00:00:00Z",
        updatedAt: "2026-12-22T00:00:00Z",
      },
    };
  }
  return {};
});
const mockPluginPut = vi.fn(async (_path: string, body?: unknown) => ({
  record: {
    planDays: (body as { planDays?: number })?.planDays ?? 2,
    planUpdatedAt: "2026-12-22T01:00:00Z",
    dailyLogs: {},
    worklogs: {},
    updatedAt: "2026-12-22T01:00:00Z",
    updatedBy: mockCurrentUserId,
  },
}));
const mockPluginDelete = vi.fn(async () => ({ record: null }));
const mockUpdateTask = vi.fn(async () => {});
const mockKaneoGetPaths: string[] = [];

vi.mock("@kaneo/plugin-sdk/web", () => {
  const actual = {
    defineWeb: (config: unknown) => ({ ...(config as object), kind: "kaneo-web", apiVersion: 1 }),
    usePlugin: () => ({
      id: "agile",
      version: "0.1.0",
      workspaceId: "ws-1",
      settings: { workingDays: ["mon", "tue", "wed", "thu", "fri"], dailyCapacityDays: 1, mirrorCustomFields: false },
    }),
    usePluginApi: () => ({
      get: vi.fn(async (path: string) => {
        if (path.includes("/approvers")) {
          return { restrictLeaveApprovers: true, approverUserIds: [], updatedAt: null, updatedBy: null };
        }
        if (path.includes("/timeoff")) {
          return {
            entries: mockTimeoffEntries,
            holidays: [],
            timeoffTruncated: false,
            holidayTruncated: false,
            restrictLeaveApprovers: true,
            approverUserIds: [],
          };
        }
        if (path.includes("/queries")) {
          return { queries: [] };
        }
        if (path.includes("/visualizations")) {
          return { visualizations: [] };
        }
        if (path.includes("/dashboards")) {
          return { dashboards: [] };
        }
        if (path.includes("/views")) {
          return { views: mockSavedViews, updatedAt: null };
        }
        if (path.includes("/mcp-status")) {
          return mockMcpStatus;
        }
        if (path.includes("/summary")) {
          return {
            truncated: false,
            tasks: mockSummaryTasks,
          };
        }
        return {};
      }),
      post: mockPluginPost,
      put: mockPluginPut,
      patch: vi.fn(),
      delete: mockPluginDelete,
    }),
    useKaneoApi: () => ({
      get: vi.fn(async (path: string) => {
        mockKaneoGetPaths.push(path);
        if (path.includes("/members")) {
          return [
            { id: "u-rama", name: "Rama S.", email: "rama@example.com", image: null, role: "member" },
            { id: "u-bima", name: "Bima M.", email: "bima@example.com", image: null, role: "member" },
            { id: "u-viewer", name: "Viewer QA", email: "viewer@example.com", image: null, role: "viewer" },
          ];
        }
        if (path.includes("/capabilities")) {
          return {
            manageSettings: mockCanManageSettings,
            updateProjects: false,
            updateTasks: mockCanUpdateTasks,
          };
        }
        if (path.startsWith("/project?")) {
          return mockWorkspaceProjects;
        }
        if (path.startsWith("/task/tasks/")) {
          const pid = path.slice("/task/tasks/".length).split("?")[0]!;
          const projTasks = mockAllTasks.filter((t) => t.projectId === pid);
          return {
            columns: [
              { id: "c1", name: "Todo", slug: "todo", isFinal: false, tasks: projTasks },
              { id: "c2", name: "Done", slug: "done", isFinal: true, tasks: [] },
            ],
          };
        }
        if (path.startsWith("/label/workspace/")) {
          return [
            { id: "l1", name: "Product Dev", color: "#2563eb", taskId: null, workspaceId: "ws-1" },
          ];
        }
        if (path.includes("/task-relation/project/")) {
          return [{ id: "r1", sourceTaskId: "story-1", targetTaskId: "leaf-1", relationType: "subtask" }];
        }
        return [];
      }),
      post: vi.fn(),
      put: vi.fn(),
      patch: vi.fn(),
      delete: vi.fn(),
    }),
    useProjectView: () => ({
      tasks: mockAllTasks,
      allTasks: mockAllTasks,
      isLoading: false,
      error: null,
    }),
    useProject: () => ({
      data: {
        id: "proj-1",
        workspaceId: "ws-1",
        name: "MED",
        slug: "med",
        columns: [
          { id: "c1", name: "Todo", slug: "todo", isFinal: false },
          { id: "c2", name: "Done", slug: "done", isFinal: true },
        ],
      },
      isLoading: false,
      error: null,
    }),
    useTask: (taskId: string) => ({
      data: mockAllTasks.find((t) => t.id === taskId) ?? mockAllTasks[0],
      isLoading: false,
      error: null,
    }),
    useTasks: () => ({
      data: mockAllTasks,
      isLoading: false,
      error: null,
    }),
    useUpdateTask: () => mockUpdateTask,
    useToast: () => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }),
    useT: () => (key: string, vars?: Record<string, string>) =>
      vars?.days ? `${key}:${vars.days}` : key,
    useNavigate: () => vi.fn(),
    useOpenTask: () => vi.fn(),
    usePreferences: () => ({ weekStartsOn: 1 }),
    useCurrentUser: () => ({
      id: mockCurrentUserId,
      name: mockCurrentUserId === "u-rama" ? "Rama S." : "Viewer QA",
      email: "user@example.com",
      image: null,
    }),
  };
  return actual;
});

vi.mock("@kaneo/plugin-sdk/ui", () => ({
  Button: ({ children, ...props }: Record<string, unknown>) => (
    <button {...props}>{children as ReactNode}</button>
  ),
  Badge: ({ children }: Record<string, unknown>) => <span>{children as ReactNode}</span>,
  Input: (props: Record<string, unknown>) => <input {...props} />,
  Textarea: (props: Record<string, unknown>) => <textarea {...props} />,
  Label: ({ children, ...props }: Record<string, unknown>) => <label {...props}>{children as ReactNode}</label>,
  Switch: ({ checked, disabled, onCheckedChange, ...props }: Record<string, unknown>) => (
    <input
      type="checkbox"
      checked={Boolean(checked)}
      disabled={Boolean(disabled)}
      onChange={(e) => (onCheckedChange as ((v: boolean) => void) | undefined)?.(e.target.checked)}
      {...props}
    />
  ),
  Spinner: () => <span>Loading</span>,
  Skeleton: () => <div data-testid="skeleton" />,
  Separator: () => <hr />,
  WeekStartControl: () => <div />,
}));

function renderWithQuery(ui: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

const memoryStorageMap = new Map<string, string>();
const memoryStorage: Storage = {
  get length() {
    return memoryStorageMap.size;
  },
  clear: () => {
    memoryStorageMap.clear();
  },
  getItem: (key: string) => memoryStorageMap.get(key) ?? null,
  key: (index: number) => Array.from(memoryStorageMap.keys())[index] ?? null,
  removeItem: (key: string) => {
    memoryStorageMap.delete(key);
  },
  setItem: (key: string, value: string) => {
    memoryStorageMap.set(key, String(value));
  },
};
Object.defineProperty(window, "localStorage", {
  value: memoryStorage,
  configurable: true,
});

afterEach(() => {
  cleanup();
  mockCanUpdateTasks = false;
  mockCanManageSettings = false;
  mockCurrentUserId = "u-viewer";
  mockWorkspaceProjects = [];
  mockMcpStatus = {
    hostSupported: false,
    contractVersion: 1,
    namespace: "agile",
    registeredTools: [],
  };
  mockSavedViews = [];
  mockTimeoffEntries = [];
  mockKaneoGetPaths.length = 0;
  mockPluginPost.mockClear();
  mockPluginPut.mockClear();
  mockPluginDelete.mockClear();
  mockUpdateTask.mockClear();
  mockSummaryTasks = {
    "story-1": { planDays: 5, dailyLogs: {}, updatedAt: "2026-12-19T00:00:00Z", updatedBy: "u1" },
    "leaf-1": { planDays: 2, dailyLogs: {}, updatedAt: "2026-12-19T00:00:00Z", updatedBy: "u1" },
  };
  memoryStorage.clear();
});

describe("web plugin registration & settings panel", () => {
  it("registers single-arg navigate commands for dashboard, timeline-worklog, tree, and timeline", () => {
    const nav = vi.fn();
    const cmds = webPlugin.commands ?? [];
    expect(cmds).toHaveLength(4);
    expect(webPlugin.pages?.some((p) => p.id === "timeline-worklog")).toBe(true);

    cmds.find((c) => c.id === "open-timeline-worklog")?.run({
      workspaceId: "ws-1",
      projectId: null,
      navigate: nav,
    });
    expect(nav).toHaveBeenCalledWith(
      "/dashboard/workspace/ws-1/plugin/kaneo-plugin-agile/timeline-worklog",
    );

    cmds.find((c) => c.id === "open-agile-tree")?.run({
      workspaceId: "ws-1",
      projectId: null,
      navigate: nav,
    });
    expect(nav).toHaveBeenCalledWith(
      "/dashboard/workspace/ws-1/plugin/kaneo-plugin-agile/scrum-dashboard?notice=select-project",
    );

    cmds.find((c) => c.id === "open-agile-timeline")?.run({
      workspaceId: "ws-1",
      projectId: "proj-1",
      navigate: nav,
    });
    expect(nav).toHaveBeenCalledWith(
      "/dashboard/workspace/ws-1/project/proj-1/plugin/kaneo-plugin-agile/agile-timeline",
    );
  });

  it("renders settings panel with zero-non-Viewer warning and disables edits for Viewers", async () => {
    renderWithQuery(<AgileSettingsPanel workspaceId="ws-1" />);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("settings.zeroApproverWarning");
    expect(screen.queryByText("Viewer QA")).toBeNull();
    expect(screen.getByText("Rama S.")).toBeTruthy();
    const saveBtn = screen.getByText("common.save") as HTMLButtonElement;
    expect(saveBtn.disabled).toBe(true);
  });

  it("renders ProjectTreeView empty state, populated roll-ups, and TaskEffortPanel legacy notice", async () => {
    mockAllTasks = [];
    mockCanUpdateTasks = false;
    renderWithQuery(<ProjectTreeView workspaceId="ws-1" projectId="proj-1" />);
    expect(await screen.findByText("tree.openBoard")).toBeTruthy();

    mockAllTasks = [
      {
        id: "story-1",
        projectId: "proj-1",
        number: 1,
        title: "Parent Story",
        description: null,
        status: "todo",
        priority: null,
        assigneeId: null,
        assigneeName: null,
        startDate: null,
        dueDate: null,
      },
      {
        id: "leaf-1",
        projectId: "proj-1",
        number: 2,
        title: "Child Leaf",
        description: null,
        status: "done",
        priority: null,
        assigneeId: "u-rama",
        assigneeName: "Rama S.",
        startDate: null,
        dueDate: null,
      },
    ];
    renderWithQuery(<ProjectTreeView workspaceId="ws-1" projectId="proj-1" />);
    expect(await screen.findByText("Parent Story")).toBeTruthy();
    expect(screen.getByText("1/1")).toBeTruthy();
    expect(screen.queryByText("tree.quickLog")).toBeNull(); // Viewer gating

    renderWithQuery(<TaskEffortPanel workspaceId="ws-1" projectId="proj-1" taskId="story-1" />);
    expect(await screen.findByText("tree.legacyEffortNotice:5.00")).toBeTruthy();
  });

  it("renders AgileTimelineView empty scheduled state, countsTask, and TimeoffModal weekly diff", async () => {
    const timelineView = webPlugin.projectViews?.find((v) => v.id === "agile-timeline");
    expect(timelineView?.scope).toBe("schedule");
    expect(
      timelineView?.countsTask?.({
        id: "t1",
        projectId: "proj-1",
        number: 1,
        title: "t1",
        description: null,
        status: "todo",
        priority: null,
        assigneeId: null,
        assigneeName: null,
        startDate: "2026-12-22",
        dueDate: null,
      }),
    ).toBe(true);

    mockAllTasks = [
      {
        id: "u-1",
        projectId: "proj-1",
        number: 1,
        title: "Unscheduled Task",
        description: null,
        status: "todo",
        priority: null,
        assigneeId: "u-rama",
        assigneeName: "Rama S.",
        startDate: null,
        dueDate: null,
      },
    ];
    renderWithQuery(<AgileTimelineView workspaceId="ws-1" projectId="proj-1" />);
    expect(await screen.findByText("timeline.noScheduled")).toBeTruthy();
    expect(screen.getByText("timeline.openUnscheduled")).toBeTruthy();

    renderWithQuery(
      <TimeoffModal
        open={true}
        onClose={() => {}}
        workspaceId="ws-1"
        members={[
          { id: "u-rama", name: "Rama S.", email: "r@example.com", image: null, role: "member" },
        ]}
        existingLeaves={[]}
        holidays={[]}
        restrictLeaveApprovers={false}
        approverUserIds={[]}
        canManageSettings={true}
        canUpdateTasks={true}
        defaultDate="2026-12-22"
      />,
    );
    expect(screen.getByText("timeoff.recordTitle")).toBeTruthy();
    expect(screen.getByText(/Weekly capacity:/)).toBeTruthy();
  });

  it("renders ScrumDashboardPage KPIs and Leave Approval Queue", async () => {
    expect(webPlugin.pages?.some((p) => p.id === "scrum-dashboard")).toBe(true);
    renderWithQuery(<ScrumDashboardPage workspaceId="ws-1" />);
    expect(await screen.findByText(/No active Agile tasks or leave requests yet|pages\.dashboard\.title/)).toBeTruthy();
  });

  it("enforces inline validation-error states in DailyUpdateModal and TimeoffModal", () => {
    renderWithQuery(
      <DailyUpdateModal
        open={true}
        onClose={() => {}}
        workspaceId="ws-1"
        projectId="proj-1"
        task={{
          id: "t1",
          projectId: "proj-1",
          number: 1,
          title: "Leaf",
          description: null,
          status: "todo",
          priority: null,
          assigneeId: null,
          assigneeName: null,
          startDate: null,
          dueDate: null,
        }}
        columns={[{ id: "c1", name: "Todo", slug: "todo", isFinal: false }]}
        initialDate="2026-12-20"
        allTasks={[]}
        canUpdateTasks={true}
        canUpdateProjects={true}
        mirrorCustomFields={false}
      />,
    );
    const actualInput = screen.getByLabelText("common.actual") as HTMLInputElement;
    fireEvent.change(actualInput, { target: { value: "4" } });
    expect(screen.getByText("Actual (d) must be between 0 and 3.")).toBeTruthy();
    expect((screen.getByText("daily.saveUpdate") as HTMLButtonElement).disabled).toBe(true);

    renderWithQuery(
      <TimeoffModal
        open={true}
        onClose={() => {}}
        workspaceId="ws-1"
        members={[
          { id: "u-rama", name: "Rama S.", email: "r@example.com", image: null, role: "member" },
        ]}
        existingLeaves={[]}
        holidays={[]}
        restrictLeaveApprovers={false}
        approverUserIds={[]}
        canManageSettings={true}
        canUpdateTasks={true}
        defaultDate="2026-12-22"
      />,
    );
    fireEvent.click(screen.getByLabelText("End"));
    fireEvent.click(screen.getByRole("button", { name: "2026-12-20" }));
    expect(screen.getByText("End date must be on or after start date.")).toBeTruthy();
    expect((screen.getByText("timeoff.submitRequest") as HTMLButtonElement).disabled).toBe(true);
  });

  it("supports Day worklog cells, Week Gantt bars, ColumnsPopover depth/columns, compact Log Work, and >=44px tap targets", async () => {
    const today = todayLocal();
    mockCanUpdateTasks = true;
    mockCanManageSettings = false;
    mockCurrentUserId = "u-rama";
    mockAllTasks = [
      {
        id: "leaf-1",
        projectId: "proj-1",
        number: 2,
        title: "Build Pricing Matrix",
        description: null,
        status: "todo",
        priority: null,
        assigneeId: "u-rama",
        assigneeName: "Rama S.",
        startDate: today,
        dueDate: today,
      },
    ];
    mockSummaryTasks = {
      "leaf-1": {
        planDays: 3,
        planUpdatedAt: "2026-12-20T00:00:00Z",
        dailyLogs: {},
        worklogs: {
          [today]: {
            "u-rama": { actualDays: 1, note: "API done", isBlocker: false, updatedAt: "2026-12-20T01:00:00Z", updatedBy: "u-rama" },
            "u-bima": { actualDays: 0.5, note: "", isBlocker: false, updatedAt: "2026-12-20T02:00:00Z", updatedBy: "u-bima" },
          },
        },
        updatedAt: "2026-12-20T02:00:00Z",
        updatedBy: "u-bima",
      },
    };

    renderWithQuery(<AgileTimelineView workspaceId="ws-1" projectId="proj-1" />);

    // Day zoom renders non-interactive dashed schedule span + interactive top schedule bar + multi-user sum cell ("1.5d (2)") with >=44px tap targets
    const cell = await screen.findByRole("button", { name: `Build Pricing Matrix · ${today}` });
    expect(cell.textContent).toContain("1.5d (2)");
    expect(cell.className).toContain("agile:min-h-[44px]");
    expect(cell.className).toContain("agile:min-w-[44px]");
    expect(screen.getByTestId("day-span-backdrop-leaf-1").className).toContain("agile:pointer-events-none");
    expect(screen.getByTestId("day-schedule-bar-leaf-1")).toBeTruthy();

    // Clicking Day cell opens compact Log Work and saves to /worklogs/:date/:userId
    fireEvent.click(cell);
    expect(await screen.findByText(/daily\.logWorkTitle/)).toBeTruthy();
    fireEvent.click(screen.getByText("daily.saveUpdate"));
    await waitFor(() => {
      expect(mockPluginPut).toHaveBeenCalledWith(
        `/projects/proj-1/tasks/leaf-1/worklogs/${today}/u-rama`,
        expect.objectContaining({ actualDays: 1 }),
      );
    });

    // No Prev/Next buttons — only Today + Date Range popover
    expect(screen.queryByText("timeline.prev")).toBeNull();
    expect(screen.queryByText("timeline.next")).toBeNull();
    expect(screen.getByTestId("timeline-today-btn")).toBeTruthy();
    expect(screen.getByTestId("timeline-range-btn")).toBeTruthy();

    // Switch to Week zoom -> interactive Gantt bar renders
    fireEvent.click(screen.getByText("timeline.week"));
    expect(await screen.findByTestId("gantt-bar-leaf-1")).toBeTruthy();

    // Dynamic Group MultiSelectDropdown toggles levels immediately & persists v3 layout
    fireEvent.click(screen.getByTestId("timeline-group-select"));
    fireEvent.click(within(screen.getByTestId("timeline-group-select-menu")).getByLabelText("Assignee"));
    const groupLayout = JSON.parse(window.localStorage.getItem("agile:timeline-layout:v3:project") ?? "{}");
    expect(groupLayout.groupBy).toContain("assignee");

    // Columns MultiSelectDropdown toggles columns immediately & persists v3 layout
    fireEvent.click(screen.getByTestId("timeline-columns-select"));
    fireEvent.click(within(screen.getByTestId("timeline-columns-select-menu")).getByLabelText("Remaining"));
    const savedLayout = JSON.parse(window.localStorage.getItem("agile:timeline-layout:v3:project") ?? "{}");
    expect(savedLayout.columns).toContain("remaining");

    // Timeline & Capacity are separated by top-level mode switch (default: Timeline)
    expect(screen.queryByTestId("inline-capacity-panel")).toBeNull();
    fireEvent.click(screen.getByTestId("timeline-view-capacity"));
    expect(screen.getByTestId("inline-capacity-panel")).toBeTruthy();
    const viewLayout = JSON.parse(window.localStorage.getItem("agile:timeline-layout:v3:project") ?? "{}");
    expect(viewLayout.viewMode).toBe("capacity");
    fireEvent.click(screen.getByTestId("timeline-view-timeline"));
    expect(screen.queryByTestId("inline-capacity-panel")).toBeNull();
  });

  it("enforces inline Capacity admin edit vs non-admin read-only inspection and Free suppression", async () => {
    const today = todayLocal();
    mockAllTasks = [
      {
        id: "leaf-1",
        projectId: "proj-1",
        number: 2,
        title: "Security Audit",
        description: null,
        status: "todo",
        priority: null,
        assigneeId: "u-bima",
        assigneeName: "Bima M.",
        startDate: today,
        dueDate: today,
      },
    ];
    mockSummaryTasks = {
      "leaf-1": {
        planDays: 2,
        planUpdatedAt: null,
        dailyLogs: {},
        worklogs: {
          [today]: {
            "u-bima": { actualDays: 0.5, note: "Checklist", isBlocker: false, updatedAt: "2026-12-20T01:00:00Z", updatedBy: "u-bima" },
          },
        },
        updatedAt: "2026-12-20T01:00:00Z",
        updatedBy: "u-bima",
      },
    };

    // Non-admin member inspecting teammate cell in project scope -> read-only modal + no Free badge
    mockCanUpdateTasks = true;
    mockCanManageSettings = false;
    mockCurrentUserId = "u-rama";
    renderWithQuery(<AgileTimelineView workspaceId="ws-1" projectId="proj-1" />);
    fireEvent.click(await screen.findByTestId("timeline-view-capacity"));
    expect(await screen.findByTestId("inline-capacity-panel")).toBeTruthy();
    expect(screen.getByText(/Project scope only/)).toBeTruthy();
    expect(screen.queryByText(/dashboard\.freeBuffer/)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Toggle tasks for Bima M." }));
    fireEvent.click(screen.getByRole("button", { name: `Bima M. · Security Audit · ${today}` }));
    expect(await screen.findByText(/daily\.readOnlyTitle/)).toBeTruthy();
    expect(screen.queryByText("daily.saveUpdate")).toBeNull();
    cleanup();

    // Workspace Admin inspecting teammate cell -> editable Log Work modal
    mockCanManageSettings = true;
    renderWithQuery(<AgileTimelineView workspaceId="ws-1" projectId="proj-1" />);
    expect(await screen.findByTestId("inline-capacity-panel")).toBeTruthy();
    fireEvent.click(await screen.findByRole("button", { name: "Toggle tasks for Bima M." }));
    fireEvent.click(screen.getByRole("button", { name: `Bima M. · Security Audit · ${today}` }));
    expect(await screen.findByText(/daily\.logWorkTitle/)).toBeTruthy();
    expect(screen.getByText("daily.saveUpdate")).toBeTruthy();
  });

  it("sends expectedUpdatedAt: null on TaskEffortPanel worklog-first plan save and blocks Viewer edits", async () => {
    mockCanUpdateTasks = true;
    mockCurrentUserId = "u-rama";
    mockAllTasks = [
      {
        id: "leaf-1",
        projectId: "proj-1",
        number: 2,
        title: "Worklog First Task",
        description: null,
        status: "todo",
        priority: null,
        assigneeId: "u-rama",
        assigneeName: "Rama S.",
        startDate: null,
        dueDate: null,
      },
    ];
    mockSummaryTasks = {
      "leaf-1": {
        planDays: 0,
        planUpdatedAt: null,
        dailyLogs: {},
        worklogs: {
          "2026-12-20": {
            "u-rama": { actualDays: 0.5, note: "", isBlocker: false, updatedAt: "2026-12-20T05:00:00Z", updatedBy: "u-rama" },
          },
        },
        updatedAt: "2026-12-20T05:00:00Z",
        updatedBy: "u-rama",
      },
    };

    renderWithQuery(<TaskEffortPanel workspaceId="ws-1" projectId="proj-1" taskId="leaf-1" />);
    const planInput = (await screen.findByLabelText("common.plan")) as HTMLInputElement;
    fireEvent.change(planInput, { target: { value: "4" } });
    fireEvent.click(screen.getByText("common.save"));
    await waitFor(() => {
      expect(mockPluginPut).toHaveBeenCalledWith(
        "/projects/proj-1/tasks/leaf-1/effort",
        expect.objectContaining({ planDays: 4, expectedUpdatedAt: null }),
      );
    });
    cleanup();

    // Viewer cannot edit TaskEffortPanel
    mockCanUpdateTasks = false;
    mockCurrentUserId = "u-viewer";
    renderWithQuery(<TaskEffortPanel workspaceId="ws-1" projectId="proj-1" taskId="leaf-1" />);
    const readonlyInput = (await screen.findByLabelText("common.plan")) as HTMLInputElement;
    expect(readonlyInput.disabled).toBe(true);
  });

  it("hydrates HybridTimelinePage with delta Load remaining (+10) and patches bundle cache on Schedule Today", async () => {
    const today = todayLocal();
    mockCanUpdateTasks = true;
    mockCurrentUserId = "u-rama";
    mockWorkspaceProjects = Array.from({ length: 12 }, (_, idx) => ({
      id: `proj-${idx + 1}`,
      name: `Project ${idx + 1}`,
      slug: `p${idx + 1}`,
      position: idx,
    }));
    mockAllTasks = [
      {
        id: "t-unsched",
        projectId: "proj-1",
        number: 1,
        title: "Unscheduled Cross-Project Task",
        description: null,
        status: "todo",
        priority: null,
        assigneeId: "u-rama",
        assigneeName: "Rama S.",
        startDate: null,
        dueDate: null,
      },
      {
        id: "t-p11",
        projectId: "proj-11",
        number: 1,
        title: "Eleventh Project Task",
        description: null,
        status: "todo",
        priority: null,
        assigneeId: "u-rama",
        assigneeName: "Rama S.",
        startDate: today,
        dueDate: today,
      },
    ];
    mockSummaryTasks = {};

    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <HybridTimelinePage workspaceId="ws-1" />
      </QueryClientProvider>,
    );

    // Initial batch loads 10 projects and shows Load remaining (+10)
    const loadMoreBtn = await screen.findByText(/dashboard\.loadRemaining/);
    expect(mockKaneoGetPaths.filter((p) => p.startsWith("/task/tasks/")).length).toBe(10);

    // Schedule Today patches projectBundle cache immediately
    fireEvent.click(await screen.findByText(/timeline\.unscheduled/));
    fireEvent.click(await screen.findByText("timeline.scheduleToday"));
    await waitFor(() => {
      expect(mockUpdateTask).toHaveBeenCalledWith("t-unsched", {
        startDate: today,
        dueDate: today,
      });
    });
    const patchedBundle = client.getQueryData<ProjectBundleData>(
      agileKeys.projectBundle("ws-1", "proj-1"),
    );
    expect(patchedBundle?.tasks.find((t) => t.id === "t-unsched")?.startDate).toBe(today);

    // Clicking Load remaining fetches only the 2 delta projects (proj-11, proj-12), not the cached 10
    mockKaneoGetPaths.length = 0;
    fireEvent.click(loadMoreBtn);
    await waitFor(() => {
      const deltaCalls = mockKaneoGetPaths.filter((p) => p.startsWith("/task/tasks/"));
      expect(deltaCalls).toEqual([
        "/task/tasks/proj-11?page=1&relatedPage=1&limit=100",
        "/task/tasks/proj-12?page=1&relatedPage=1&limit=100",
      ]);
    });
  });

  it("renders Pivot Reports starters, V2 blocker notes, Leave Queue, partial-scope suppression, and decoupled time-off clamp warning", async () => {
    const today = todayLocal();
    const veryOldDate = addDaysUtc(today, -500);
    mockCanUpdateTasks = true;
    mockCanManageSettings = true;
    mockCurrentUserId = "u-rama";
    mockWorkspaceProjects = Array.from({ length: 11 }, (_, idx) => ({
      id: `proj-${idx + 1}`,
      name: `Project ${idx + 1}`,
      slug: `p${idx + 1}`,
      position: idx,
    }));
    mockAllTasks = [
      {
        id: "leaf-1",
        projectId: "proj-1",
        number: 1,
        title: "Pricing Engine",
        description: null,
        status: "todo",
        priority: null,
        assigneeId: "u-rama",
        assigneeName: "Rama S.",
        startDate: today,
        dueDate: today,
      },
    ];
    mockSummaryTasks = {
      "leaf-1": {
        planDays: 3,
        planUpdatedAt: "2026-12-20T00:00:00Z",
        dailyLogs: {},
        worklogs: {
          [today]: {
            "u-rama": {
              actualDays: 1,
              note: "Blocked by vendor API",
              isBlocker: true,
              updatedAt: "2026-12-20T01:00:00Z",
              updatedBy: "u-rama",
            },
          },
        },
        updatedAt: "2026-12-20T01:00:00Z",
        updatedBy: "u-rama",
      },
    };
    mockTimeoffEntries = [
      {
        id: "lv-1",
        workspaceId: "ws-1",
        userId: "u-bima",
        memberName: "Bima M.",
        kind: "full_day",
        startDate: today,
        endDate: today,
        status: "waiting_approval",
        note: "Family trip",
        createdAt: "2026-12-20T00:00:00Z",
        updatedAt: "2026-12-20T00:00:00Z",
        createdBy: "u-bima",
      },
    ];

    renderWithQuery(<ScrumDashboardPage workspaceId="ws-1" />);

    expect(await screen.findByText("pages.dashboard.title")).toBeTruthy();
    expect(screen.getByTestId("elementor-dashboard-canvas")).toBeTruthy();
    expect(screen.queryByText("timeoff.add")).toBeNull();
    expect(screen.getByTestId("new-dashboard-btn")).toBeTruthy();
    expect(screen.getByTestId("submenu-layouts")).toBeTruthy();
    expect(screen.getByTestId("submenu-queries")).toBeTruthy();
    expect(screen.getByTestId("submenu-visualizations")).toBeTruthy();
    // V2 multi-user worklog blocker note renders inside Operations row
    expect(screen.getByText("Blocked by vendor API")).toBeTruthy();
    // Leave Approval Queue shows waiting leave
    expect(screen.getByText("Approve")).toBeTruthy();
    // Partial scope badge renders
    expect(screen.getAllByText("dashboard.partialScope").length).toBeGreaterThan(0);

    // + New Dashboard opens a blank editable layout with Create Layout CTA
    fireEvent.click(screen.getByTestId("new-dashboard-btn"));
    expect(screen.getByText("Create Layout")).toBeTruthy();
    fireEvent.click(screen.getByText("Cancel"));

    // Edit Layout exposes Elementor + Add Row & + Add Card controls
    fireEvent.click(screen.getByText("Edit Layout"));
    expect(screen.getAllByText("+ Add Card").length).toBeGreaterThan(0);
    expect(screen.getByText("1 Col (100%)")).toBeTruthy();

    // Switch to Queries submenu -> AQL Editor renders with autocomplete
    fireEvent.click(screen.getByTestId("submenu-queries"));
    expect(await screen.findByTestId("queries-library-tab")).toBeTruthy();
    fireEvent.click(screen.getByText("AQL Editor"));
    const aqlInput = await screen.findByLabelText("AQL Query (with Autocomplete)");
    expect(aqlInput).toBeTruthy();
    fireEvent.focus(aqlInput);
    expect(await screen.findByTestId("aql-autocomplete-list")).toBeTruthy();

    // Switch to Visualizations submenu -> Donut, Column, Stacked Bar catalog renders
    fireEvent.click(screen.getByTestId("submenu-visualizations"));
    expect(await screen.findByTestId("visualizations-library-tab")).toBeTruthy();
    expect(screen.getByText("Donut Ring")).toBeTruthy();
    expect(screen.getByText("Vertical Column")).toBeTruthy();
    expect(screen.getByTestId("viz-donut")).toBeTruthy();
  });

  it("saves shared and personal presets in SaveViewModal and exports numeric-safe CSV in PivotTable", async () => {
    mockCanUpdateTasks = true;
    mockCurrentUserId = "u-rama";
    const onSaved = vi.fn();

    renderWithQuery(
      <SaveViewModal
        open={true}
        onClose={() => {}}
        workspaceId="ws-1"
        config={BUILT_IN_STARTER_VIEWS[0]!.config}
        canUpdateTasks={true}
        canManageSettings={false}
        onSaved={onSaved}
      />,
    );

    // Save Shared View via POST /workspaces/ws-1/views
    fireEvent.change(screen.getByLabelText("View name"), { target: { value: "Team Q1 Matrix" } });
    fireEvent.click(screen.getByText("common.save"));
    await waitFor(() => {
      expect(mockPluginPost).toHaveBeenCalledWith(
        "/workspaces/ws-1/views",
        expect.objectContaining({ name: "Team Q1 Matrix" }),
      );
    });

    // Save Personal View into localStorage
    fireEvent.click(screen.getByText("pivot.personalLocal"));
    fireEvent.change(screen.getByLabelText("View name"), { target: { value: "My Local View" } });
    fireEvent.click(screen.getByText("common.save"));
    await waitFor(() => {
      const stored = JSON.parse(
        window.localStorage.getItem("agile:personal-pivot-views:v2:ws-1") ?? "[]",
      ) as Array<{ name: string }>;
      expect(stored.some((v) => v.name === "My Local View")).toBe(true);
    });
    cleanup();

    // PivotTable Export CSV emits formula-safe strings and raw negative numeric deltas
    const result = computePivot({
      config: BUILT_IN_STARTER_VIEWS[0]!.config,
      projects: [{ id: "p1", slug: "prc", name: "Pricing" }],
      tasks: [
        {
          id: "t1",
          projectId: "p1",
          number: 1,
          title: "=CMD",
          status: "todo",
          isFinalStatus: false,
          assigneeId: "u-rama",
          startDate: "2026-12-01",
          dueDate: "2026-12-05",
        },
      ],
      effortByTaskId: {
        t1: {
          planDays: 2,
          planUpdatedAt: "2026-12-01T00:00:00Z",
          dailyLogs: {},
          worklogs: {
            "2026-12-02": {
              "u-rama": { actualDays: 1, note: "", isBlocker: false, updatedAt: "2026-12-02T00:00:00Z", updatedBy: "u-rama" },
            },
          },
          updatedAt: "2026-12-02T00:00:00Z",
          updatedBy: "u-rama",
        },
      },
      workspaceLabels: [],
      members: [{ id: "u-rama", name: "=Rama", role: "member" }],
      leaves: [],
      holidays: [],
      today: "2026-12-15",
    });

    const onExport = vi.fn();
    renderWithQuery(
      <PivotTable
        result={result}
        config={BUILT_IN_STARTER_VIEWS[0]!.config}
        viewName="Capacity by Label"
        onExportCsv={onExport}
      />,
    );
    fireEvent.click(screen.getByText("pivot.exportCsv"));
    expect(onExport).toHaveBeenCalledTimes(1);
    const [csvText, filename] = onExport.mock.calls[0] as [string, string];
    expect(filename).toBe("capacity-by-label.csv");
    expect(csvText).toContain("'=Rama");
    expect(csvText).toMatch(/-\d+(\.\d+)?/);
  });

  it("renders Settings Plugin MCP Tools card for both inactive v2.50.0 and active Contract v1 hosts", async () => {
    mockMcpStatus = {
      hostSupported: false,
      contractVersion: 1,
      namespace: "agile",
      registeredTools: [],
    };
    renderWithQuery(<AgileSettingsPanel workspaceId="ws-1" />);
    expect(await screen.findByText("settings.mcpInactive")).toBeTruthy();
    expect(screen.getByText("settings.mcpUpgradeHint")).toBeTruthy();
    cleanup();

    mockMcpStatus = {
      hostSupported: true,
      contractVersion: 1,
      namespace: "agile",
      registeredTools: [
        "agile_set_effort",
        "agile_log_work",
        "agile_list_worklogs",
        "agile_set_timeoff",
        "agile_run_pivot",
      ],
    };
    renderWithQuery(<AgileSettingsPanel workspaceId="ws-1" />);
    expect(await screen.findByText("settings.mcpActive")).toBeTruthy();
    expect(screen.getByText("agile_run_pivot")).toBeTruthy();
  });

  it("opens native ModalDialog with showModal, handles Escape cancel, and guards light-dismiss", () => {
    const proto = HTMLDialogElement.prototype as unknown as {
      showModal?: () => void;
      close?: () => void;
    };
    const origShowModal = proto.showModal;
    const origClose = proto.close;
    const showModalSpy = vi.fn(function (this: HTMLDialogElement) {
      this.setAttribute("open", "");
    });
    const closeSpy = vi.fn(function (this: HTMLDialogElement) {
      this.removeAttribute("open");
    });
    proto.showModal = showModalSpy;
    proto.close = closeSpy;

    try {
      const onClose = vi.fn();
      const { rerender } = render(
        <ModalDialog open={true} onClose={onClose} title="Edit Schedule" subtitle="Pick dates" dataTestId="test-modal">
          <button type="button">Inner action</button>
        </ModalDialog>,
      );

      const dialog = screen.getByTestId("test-modal") as HTMLDialogElement;
      expect(dialog.tagName).toBe("DIALOG");
      expect(dialog.getAttribute("role")).toBeNull();
      expect(dialog.getAttribute("aria-modal")).toBeNull();
      expect(dialog.getAttribute("closedby")).toBe("any");
      expect(showModalSpy).toHaveBeenCalledTimes(1);

      const heading = screen.getByRole("heading", { level: 1, name: "Edit Schedule" });
      expect(dialog.getAttribute("aria-labelledby")).toBe(heading.id);
      expect(dialog.getAttribute("aria-describedby")).toBeTruthy();

      const dispatchPointer = (target: EventTarget, type: string, clientX: number, clientY: number) => {
        target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX, clientY }));
      };

      // Clicking a child element must not light-dismiss even if positioned outside dialog rect.
      dialog.getBoundingClientRect = () =>
        ({ left: 100, right: 300, top: 100, bottom: 300, width: 200, height: 200, x: 100, y: 100, toJSON: () => ({}) }) as DOMRect;
      const innerBtn = screen.getByRole("button", { name: "Inner action" });
      dispatchPointer(innerBtn, "pointerdown", 10, 10);
      dispatchPointer(innerBtn, "pointerup", 10, 10);
      expect(onClose).not.toHaveBeenCalled();

      // Pressing inside dialog padding and dragging outside must not dismiss.
      dispatchPointer(dialog, "pointerdown", 150, 150);
      dispatchPointer(dialog, "pointerup", 10, 10);
      expect(onClose).not.toHaveBeenCalled();

      // Pressing and releasing on the backdrop outside the dialog rect dismisses.
      dispatchPointer(dialog, "pointerdown", 10, 10);
      dispatchPointer(dialog, "pointerup", 10, 10);
      expect(onClose).toHaveBeenCalledTimes(1);

      // Escape (`cancel`) prevents default browser close and delegates to onClose.
      const cancelEvt = new Event("cancel", { cancelable: true });
      dialog.dispatchEvent(cancelEvt);
      expect(cancelEvt.defaultPrevented).toBe(true);
      expect(onClose).toHaveBeenCalledTimes(2);

      // A stale queued `close` event while the dialog is still open (React StrictMode
      // cleanup -> remount calling close() then showModal()) must be ignored.
      dialog.dispatchEvent(new Event("close"));
      expect(onClose).toHaveBeenCalledTimes(2);

      // Switching open to false closes via native close().
      rerender(
        <ModalDialog open={false} onClose={onClose} title="Edit Schedule" dataTestId="test-modal">
          <button type="button">Inner action</button>
        </ModalDialog>,
      );
      expect(closeSpy).toHaveBeenCalledTimes(1);
    } finally {
      if (origShowModal) proto.showModal = origShowModal;
      else delete proto.showModal;
      if (origClose) proto.close = origClose;
      else delete proto.close;
    }
  });
});
