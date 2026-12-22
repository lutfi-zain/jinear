import "./web.css";
import { WeekStartControl } from "@kaneo/plugin-sdk/ui";
import { defineWeb } from "@kaneo/plugin-sdk/web";
import { AgileTimelineView } from "./web/components/agile-timeline-view.js";
import { HybridTimelinePage } from "./web/components/hybrid-timeline-page.js";
import { ProjectTreeView } from "./web/components/project-tree-view.js";
import { ScrumDashboardPage } from "./web/components/scrum-dashboard-page.js";
import { AgileSettingsPanel } from "./web/components/settings-panel.js";
import { TaskEffortPanel } from "./web/components/task-effort-panel.js";
import { translations } from "./web/translations.js";

export default defineWeb({
  projectViews: [
    {
      id: "agile-tree",
      title: "Agile Tree",
      shortcut: "t",
      component: ProjectTreeView,
    },
    {
      id: "agile-timeline",
      title: "Agile Timeline",
      shortcut: "a",
      scope: "schedule",
      display: WeekStartControl,
      countsTask: (task) => Boolean(task.startDate || task.dueDate),
      component: AgileTimelineView,
    },
  ],
  taskPanels: [
    {
      id: "effort-log",
      title: "Effort & Daily Log",
      component: TaskEffortPanel,
    },
  ],
  pages: [
    {
      id: "scrum-dashboard",
      title: "Dashboard",
      component: ScrumDashboardPage,
    },
    {
      id: "timeline-worklog",
      title: "Timeline & Worklog",
      component: HybridTimelinePage,
    },
  ],
  settingsPanel: AgileSettingsPanel,
  commands: [
    {
      id: "open-scrum-dashboard",
      title: "Open Dashboard",
      run({ workspaceId, navigate }) {
        navigate(`/dashboard/workspace/${workspaceId}/plugin/kaneo-plugin-agile/scrum-dashboard`);
      },
    },
    {
      id: "open-timeline-worklog",
      title: "Open Timeline & Worklog",
      run({ workspaceId, navigate }) {
        navigate(`/dashboard/workspace/${workspaceId}/plugin/kaneo-plugin-agile/timeline-worklog`);
      },
    },
    {
      id: "open-agile-tree",
      title: "Open Agile Tree",
      run({ workspaceId, projectId, navigate }) {
        if (projectId) {
          navigate(
            `/dashboard/workspace/${workspaceId}/project/${projectId}/plugin/kaneo-plugin-agile/agile-tree`,
          );
        } else {
          navigate(
            `/dashboard/workspace/${workspaceId}/plugin/kaneo-plugin-agile/scrum-dashboard?notice=select-project`,
          );
        }
      },
    },
    {
      id: "open-agile-timeline",
      title: "Open Agile Timeline",
      run({ workspaceId, projectId, navigate }) {
        if (projectId) {
          navigate(
            `/dashboard/workspace/${workspaceId}/project/${projectId}/plugin/kaneo-plugin-agile/agile-timeline`,
          );
        } else {
          navigate(
            `/dashboard/workspace/${workspaceId}/plugin/kaneo-plugin-agile/scrum-dashboard?notice=select-project`,
          );
        }
      },
    },
  ],
  translations,
});
