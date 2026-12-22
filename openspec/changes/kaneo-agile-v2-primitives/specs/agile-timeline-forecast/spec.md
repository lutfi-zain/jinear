# Spec Delta: agile-timeline-forecast

## ADDED Requirements

### Requirement: Hybrid Day Worklog Cells and Zoomable Gantt Bars
The hybrid timeline (`agile-timeline` and `timeline-worklog`) MUST zoom across `Day`, `Week`, and `Month` (`+`/`−` and segmented controls with `0ms` CSS transition). `Day` zoom (`14` scrollable days) MUST overlay clickable numeric worklog cells (note dot, multi-user badge, no custom cell status) atop a non-interactive dashed schedule span; `Week`/`Month` zoom MUST render interactive Gantt bars with logged fill, drag handles, and parent roll-up brackets.

#### Scenario: Day zoom displays numeric worklog cells over non-interactive scheduled span
- **WHEN** `Rama S.` opens `timeline-worklog` in `Day` zoom across `14` days (`14–27 Dec 2026`)
- **THEN** `PRC-14` renders its non-interactive dashed schedule span behind clickable daily worklog cells (`1.0` Mon–Thu, `0.5` with a `DESIGN.md` accent note indicator dot on Mon 21) and clicking `0.5` opens the compact `Log Work` popover targeting the current user (with contributor switcher for admins, `0.25d`/`0.5d`/`0.75d`/`1.0d` chips, and `Clear Entry`)

#### Scenario: Zooming out from Day to Week switches to interactive Gantt bars
- **WHEN** a user clicks `Week` or `−` zoom in `timeline-worklog`
- **THEN** the right time axis switches with `0ms` CSS transition duration to weekly columns rendering `PRC`, `PRC-01`, and `PRC-02` roll-up brackets, leaf Gantt bars with actual-logged fill and resize handles, and a vertical today indicator line

### Requirement: Customizable Columns, Row Hierarchy, and Tree Depth Control
The hybrid timeline toolbar MUST provide a `Columns & Hierarchy` popover allowing users to select row grouping (`Story`, `Project › Task › Subtask` in workspace scope, `Assignee › Task`, or `Flat`), collapse/expand tree depth (`L1`, `L2`, `L3`, clamped to grouping depth), and toggle visible left-pane columns (`Status`, `Assignee`, `Tags / Labels`, `Logged / Estimate`, `Remaining (d)`, `Start – Due Dates`) in fixed semantic order, persisted separately per scope (`project` vs `workspace`).

#### Scenario: Configuring hierarchy depth and visible columns updates layout immediately
- **WHEN** a PM opens `Columns & Hierarchy` in `timeline-worklog`, sets `Depth` to `L2 · Task`, toggles `Remaining (d)` on, and clicks `Apply Layout`
- **THEN** the left frozen pane collapses leaf subtasks under `PRC-01` and `PRC-02` showing rolled-up `Logged / Est` and `Remaining (d)` columns while preserving timeline column alignment and leaving project-scoped `agile-timeline` preferences isolated

### Requirement: Expandable Full-Screen Person Capacity and Workload View
The Person Capacity dock MUST offer `⤢ Expand Capacity View` (`0ms` CSS transition) into a full-viewport `Day`-zoom view (`⤡ Dock to Timeline` restores prior zoom) sharing active filters, evaluating daily load (`logged` on `date <= today`, distributed `planned` on `date > today`), rendering `OFF` cells, expanding member tasks (editable only when `canUpdateTasks && (isSelf || canManageSettings)`), and hiding `Free` badges when scope is incomplete or filtered.

#### Scenario: Expanding overloaded member reveals contributing tasks across projects
- **WHEN** a Workspace Admin clicks `⤢ Expand Capacity View` from the bottom dock in `timeline-worklog` over a complete unfiltered workspace scope and expands `Rama S.` (`1.5 / 1.0d` overloaded on `Mon 21 Dec`)
- **THEN** the view renders `Day` columns expanding `PRC-14` (`0.5d` in `PRC`) and `MED-19` (`1.0d` in `MED`) directly beneath `Rama S.` with editable member-scoped worklog cells, alongside `Bima M.`'s `OFF` cells (`timeoff-modal`) and `Dimas K.`'s `0.5d Free` headroom

#### Scenario: Non-admin clicking a teammate cell opens read-only inspection and incomplete scope hides Free headroom
- **WHEN** a non-admin member (`Dimas K.`) opens `Capacity & Workload` while one workspace project returns `403` (incomplete scope) and clicks `Rama S.`'s `0.5d` cell on `PRC-14`
- **THEN** `Capacity & Workload` renders a `Partial workspace scope` notice, suppresses affirmative `Free` headroom badges, and opens a read-only entry details popover without issuing an unauthorized write

## MODIFIED Requirements

### Requirement: Timeline Slot Integration and Zoomable Grouping
The plugin MUST register `agile-timeline` inside Kaneo's `Display` menu (schedule scope, host `First day of the week`) and workspace page `timeline-worklog` sharing the hybrid engine, supporting `Day`/`Week`/`Month` zoom, grouping (`Story`, `Project › Task › Subtask` in workspace scope, `Assignee › Task`, `Flat`, unassigned in `Unassigned`), scheduled counting (`startDate` or `dueDate`), and coexistence with `@kaneo/gantt`.

#### Scenario: Zooming to Day view grouped by Assignee
- **WHEN** a Scrum Master selects `Day` zoom and `Group: Assignee › Task` in `agile-timeline` on `MED`
- **THEN** date columns render day-by-day (highlighting local today) with each task's non-interactive dashed schedule span and overlaid clickable numeric worklog cells grouped under its assigned member (`Rama S.`, `Bima M.`, `Annisa S.`, `Dimas K.`, or `Unassigned`)

#### Scenario: Opening workspace Timeline & Worklog aggregates active projects
- **WHEN** a user opens `Timeline & Worklog` from the workspace sidebar in `Kaneo Lab`
- **THEN** the hybrid timeline hydrates accessible non-archived projects (`PRC`, `MED`, `BILL`, initial batch `10` with `Load remaining` delta fetches and `Partial workspace scope` isolation on `403` projects) and renders `Project › Task › Subtask` hierarchy with cross-project daily capacity totals

### Requirement: Timeline Lifecycle States and Responsive Narrow-Viewport Support
`agile-timeline`, `timeline-worklog`, and expanded `Capacity & Workload` MUST support `ready`, `empty`, `loading`, `error`, `dragging`, and `leave-conflict` states at `1440px` desktop (disabling drag and worklog mutations for read-only Viewer roles), and at `390px` mobile MUST provide horizontally scrollable date columns with accessible `>= 44px` tap triggers to `daily-update-modal`, `timeoff-modal`, `Columns & Hierarchy`, and Unscheduled `Schedule Today` actions.

#### Scenario: Empty scheduled state preserves Unscheduled Tray recovery
- **WHEN** zero scheduled leaf task bars or visible Story brackets exist in `agile-timeline` (`empty` state)
- **THEN** `agile-timeline` renders `No scheduled tasks` with disabled `Jump to today` and an action to open `Unscheduled` (or filter-clear guidance if scheduled items exist in the project but are hidden by toolbar filters)

#### Scenario: Loading, dragging, and error states render predictable Timeline feedback
- **WHEN** `agile-timeline` is fetching schedules (`loading`), actively moving/resizing a bar (`dragging`), or encounters a summary fetch failure (`error`)
- **THEN** `loading` renders reserved-height timeline row skeletons, `dragging` shows a live date-range ghost preview without horizontal layout jump, and `error` renders an inline `Retry` banner while keeping native project tabs accessible
