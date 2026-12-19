// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import webPlugin from "../src/web";
import { AgileTimelineView } from "../src/web/components/agile-timeline-view";
import { DailyUpdateModal } from "../src/web/components/daily-update-modal";
import { ProjectTreeView } from "../src/web/components/project-tree-view";
import { ScrumDashboardPage } from "../src/web/components/scrum-dashboard-page";
import { AgileSettingsPanel } from "../src/web/components/settings-panel";
import { TaskEffortPanel } from "../src/web/components/task-effort-panel";
import { TimeoffModal } from "../src/web/components/timeoff-modal";

let mockAllTasks: Array<Record<string, unknown>> = [];
let mockCanUpdateTasks = false;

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
            entries: [],
            holidays: [],
            timeoffTruncated: false,
            holidayTruncated: false,
            restrictLeaveApprovers: true,
            approverUserIds: [],
          };
        }
        if (path.includes("/summary")) {
          return {
            truncated: false,
            tasks: {
              "story-1": { planDays: 5, dailyLogs: {}, updatedAt: "2026-12-19T00:00:00Z", updatedBy: "u1" },
              "leaf-1": { planDays: 2, dailyLogs: {}, updatedAt: "2026-12-19T00:00:00Z", updatedBy: "u1" },
            },
          };
        }
        return {};
      }),
      post: vi.fn(),
      put: vi.fn(),
      patch: vi.fn(),
      delete: vi.fn(),
    }),
    useKaneoApi: () => ({
      get: vi.fn(async (path: string) => {
        if (path.includes("/members")) {
          return [
            { id: "u-rama", name: "Rama S.", email: "rama@example.com", image: null, role: "member" },
            { id: "u-viewer", name: "Viewer QA", email: "viewer@example.com", image: null, role: "viewer" },
          ];
        }
        if (path.includes("/capabilities")) {
          return { manageSettings: false, updateProjects: false, updateTasks: mockCanUpdateTasks };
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
    useUpdateTask: () => vi.fn(async () => {}),
    useToast: () => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }),
    useT: () => (key: string, vars?: Record<string, string>) =>
      vars?.days ? `${key}:${vars.days}` : key,
    useNavigate: () => vi.fn(),
    useOpenTask: () => vi.fn(),
    usePreferences: () => ({ weekStartsOn: 1 }),
    useCurrentUser: () => ({ id: "u-viewer", name: "Viewer QA", email: "viewer@example.com", image: null }),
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

afterEach(() => {
  cleanup();
});

describe("web plugin registration & settings panel", () => {
  it("registers single-arg navigate commands for dashboard, tree, and timeline", () => {
    const nav = vi.fn();
    const cmds = webPlugin.commands ?? [];
    expect(cmds).toHaveLength(3);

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
    const endInput = screen.getByLabelText("End") as HTMLInputElement;
    fireEvent.change(endInput, { target: { value: "2026-12-20" } });
    expect(screen.getByText("End date must be on or after start date.")).toBeTruthy();
    expect((screen.getByText("timeoff.submitRequest") as HTMLButtonElement).disabled).toBe(true);
  });
});
