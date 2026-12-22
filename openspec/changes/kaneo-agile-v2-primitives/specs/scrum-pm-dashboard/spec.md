# Spec Delta: scrum-pm-dashboard

## ADDED Requirements

### Requirement: Generic Pivot Matrix and Flat Worklog Reporting Engine
`scrum-dashboard` (`Pivot Reports`) MUST provide `pivot` and `flat_worklog` modes with bounded filters (`Projects`, `Date Range <= 732d`, `Assignees`, `Labels`, `Statuses`), `Rows` (`assignee|project|project_task|label|status`), `Columns` (`label|month|week|project|none`), validated `Metrics` (`logged`, `estimate`, `remaining`, `timeoff`/`capacity_delta` on `assignee`, `unscheduled`/`overdue` on time cols), and formula-safe RFC-4180 CSV export.

#### Scenario: Project by Month pivot separates historical logged burn, Overdue, Unscheduled, Beyond Window, and future forecast
- **WHEN** a PM selects `Rows: project_task`, `Columns: month`, `Window: 2026-08-01 – 2027-02-28` (`today = 2026-12-21`), and `Metrics: logged, remaining, estimate, unscheduled, overdue` across `PRC`, `MED`, and `BILL` containing closed-month worklogs, completed (`Done`) tasks, undated open tasks, overdue open tasks (`dueDate < today`), active/future tasks (`dueDate >= today`, including single-dated `startDate`-only tasks normalized to `[startDate, startDate]`), and a task due in `2027-06`
- **THEN** closed months (`Aug`–`Nov`) sum strictly actual daily worklogs, `Done` tasks contribute `0.0d` remaining, undated open tasks roll into `Unscheduled`, overdue open tasks roll into `Overdue`, in-window open tasks distribute remaining across `[max(today, effectiveStart), effectiveDue]`, post-window forecast (`2027-03`–`2027-06`) rolls into `Beyond Window`, and `Estimate + Overrun - CompletedUnderrun = allTimeLogged + Remaining` reconciles per row

#### Scenario: Flat Worklog mode compiles Monthly Timesheet with worklog, time-off, and CSV export
- **WHEN** a user selects `Mode: flat_worklog`, `Period: 2026-12-01 – 2026-12-31`, `Include: Time-Off Entries` across active workspace members with `12.5d` logged worklogs and `2.0d` approved leaves in Dec 2026
- **THEN** the left summary pane reports `12.5d` total `Logged`, `2.0d` `Time-Off`, and `Net Cap` per member (matching Dec `Logged` in the monthly pivot), the right ledger pane lists both raw daily worklog rows (`date`, `task`, `title`, `labels`, `user`, `days`, `note`) and approved time-off rows, and `Export CSV` downloads a formula-safe RFC-4180 CSV preserving negative numeric deltas (with notice if scope is partial, truncated, or time-off clamped)

### Requirement: Workspace Label Normalization, Subset Picker, and Parent Label Inheritance
When filtering by `filters.labelNames` or pivoting with `label` on `Columns` or `Rows`, the engine MUST aggregate workspace labels by normalized `label.name`, support `labelFilter.names` subset selection (bucketing non-matches in `Unlabeled`), support top-level `inheritParentLabels` (default `true`, walking up to the nearest ancestor carrying a target label with deterministic tie-breaking), and apply `primary_first` attribution so row totals never double-count logged mandays.

#### Scenario: Assignee by Native Label pivot reconciles cross-project work and Time-Off against baseline calendar capacity
- **WHEN** a manager runs `Capacity by Label` across `4` active non-viewer members (`Projects: All`, `Aug–Dec 2026`: `109` weekdays minus `4` workspace holidays = `105` baseline working days/member, `420.0d` total; `382.0d` logged on tasks carrying `[product-dev, sys-enh, security, integration, ops-support]` plus `7.0d` logged on tasks carrying only orthogonal tags `[Q1 2027, Type: Story]` = `389.0d` logged, plus `26.0d` approved Time-Off) selecting `labelFilter.names = [product-dev, sys-enh, security, integration, ops-support]`
- **THEN** each cell sums cross-project worklogs attributed to each `worklog.userId`, untagged subtasks inherit matching parent labels, the `7.0d` on tasks with only orthogonal tags rolls into `Unlabeled` without emitting `Q1 2027` or `Type: Story` columns, and `Accounted = windowLogged + ApprovedTimeOff` (`415.0 / 420.0d`, `Delta = -5.0d`) reconciles without double-counting leave days

#### Scenario: Task with multiple selected labels avoids double-counting via primary_first attribution
- **WHEN** a leaf task with `2.0d` logged carries both `product-dev` and `security` while both labels are selected in `labelFilter.names`
- **THEN** `primary_first` assigns `2.0d` to the earliest ordered label (`product-dev`) and `0.0d` to `security`, `warnings` records the multi-label count, and the row total stays `2.0d`

### Requirement: Guarded Shared Saved Pivot Views and Local Personal Presets
The plugin MUST store up to `30` shared Saved Views (`<= 64 KB`) in `config:saved-views` (untouched by `project.moved`) via `/workspaces/:workspaceId/views(/:viewId)` outside reserved segments, and store personal presets in browser `localStorage`. `GET` MUST require `workspace:read`, writes MUST require `workspace:read` + `task:update` (`403` Viewers), and shared `PUT`/`DELETE` MUST enforce creator-or-admin access (`404`, `403`, `409` on stale `PUT`).

#### Scenario: Saving a shared pivot view makes it available across the workspace
- **WHEN** an authorized user opens `Save Pivot View`, enters `Q4 Capacity Audit`, selects `Workspace (Shared)`, and submits `POST /api/plugins/kaneo-plugin-agile/workspaces/:workspaceId/views`
- **THEN** the server validates the config under lock, appends the view to `config:saved-views` (rejecting with `HTTP 400` if `30` shared views or `64 KB` are exceeded), returns `HTTP 201`, and displays `Q4 Capacity Audit` alongside the 3 built-in virtual starter views and the user's browser-local personal presets

#### Scenario: Viewer role cannot create or delete shared saved views
- **WHEN** a workspace `Viewer` lacking `task:update` sends `POST /workspaces/:workspaceId/views` or `DELETE /workspaces/:workspaceId/views/:viewId`
- **THEN** the server rejects the request with `HTTP 403 Forbidden`

## MODIFIED Requirements

### Requirement: Workspace Page Registration and Command Palette Shortcuts
The plugin MUST register workspace pages `timeline-worklog` (`Timeline & Worklog`) and `scrum-dashboard` (`Pivot Reports`) and `⌘K` commands for `Pivot Reports`, `Timeline & Worklog`, `Agile Tree`, and `Agile Timeline` (project views navigating directly to `.../project/:projectId/plugin/kaneo-plugin-agile/:viewId` inside a project, or `.../plugin/kaneo-plugin-agile/scrum-dashboard?notice=select-project` outside a project).

#### Scenario: Invoking command shortcut navigates immediately
- **WHEN** a PM triggers `Pivot Reports` or `Timeline & Worklog` from Kaneo's `⌘K` palette
- **THEN** the workspace renders the target page with `0ms` CSS transition duration and no entrance animation delay

### Requirement: Operational KPIs, Team Capacity Hints, and Partial-Access Isolation
`scrum-dashboard` SHALL hydrate labels once (`GET /label/workspace/:workspaceId`), run separate time-off queries for the operational current week and the active pivot range (flagging `±365d` partial or full clamping), and hydrate non-archived accessible projects atomically (initial batch `10` with delta `Load remaining`), isolating `403`/failed/`truncated` projects into `Partial workspace scope` (flagging partial deltas/CSV and suppressing `Free` hints).

#### Scenario: Dashboard flags overloaded member and free buffer
- **WHEN** `Rama S.` has `6.0d Plan / 5.0d Cap` and `Dimas K.` has `3.0d Plan / 5.0d Cap` in the current week across complete active project scope
- **THEN** the dashboard renders an Overload badge (`destructive` tint per `DESIGN.md`) for `Rama S.`, a `2.0d Free` buffer indicator for `Dimas K.`, and a read-only rebalance hint linking to candidate or unassigned tasks

#### Scenario: Restricted project failure isolates with provisional capacity notice
- **WHEN** one project in the workspace fails or returns `403` during bundle hydration (or total active projects exceed the initial `10` batch, or any project summary returns `truncated: true`)
- **THEN** `scrum-dashboard` renders metrics for loaded accessible projects alongside a `Partial workspace scope` notice, excludes incomplete projects from KPI and capacity totals, flags accountability/CSV outputs as partial, and suppresses affirmative free-buffer rebalance advice
