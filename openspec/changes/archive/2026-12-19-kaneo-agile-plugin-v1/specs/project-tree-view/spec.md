# Spec Delta: Project Tree View

## Purpose

Adds a collapsible Parent Story to Sub-task layout view (`agile-tree`) inside Kaneo's native Display menu, separating linked sub-tasks from top-level rows while displaying rolled-up Man-days progress and preserving native navigation workflows.

## ADDED Requirements

### Requirement: Display Menu Registration and Native Shell Preservation
The plugin MUST register `agile-tree` inside Kaneo's project `Display` menu layout switcher while leaving Kaneo's native `Board`, `List`, and `Calendar` layout buttons and top project toolbar structure (`Tasks | Backlog`, search, filters, task count) unmodified.

#### Scenario: Switching to Agile Tree from Display menu
- **WHEN** a user opens `MED` project `Display` menu and selects `Agile Tree`
- **THEN** `agile-tree` mounts inside Kaneo's project content canvas below the native `Tasks | Backlog`, search, and filter controls

### Requirement: Collapsible Story Hierarchy and Accurate Filtered Counting
`agile-tree` SHALL group child sub-tasks beneath their parent Story rows (formatted inline as `Plan / Actual (done/total)`), support per-Story collapse toggles, compute Story roll-ups over full project tasks (`useTasks`) while matching displayed row visibility to host search/backlog filters, show an inline Story/task summary, and preserve Kaneo's native toolbar filtered task count.

#### Scenario: Imported project shows nested sub-tasks only under Stories
- **WHEN** `MED` contains parent Story `MED-13` linked to `7` sub-tasks totaling `9.5d` Plan, `2.5d` Actual, and `1` completed sub-task
- **THEN** `MED-13` renders as a collapsible parent row showing aggregate `9.5d Plan / 2.5d Actual (1/7)`, and collapsing `MED-13` hides its `7` child rows

### Requirement: Native Task Opening and Unified Quick Actions
Clicking any Parent Story or leaf task row in `agile-tree` MUST open Kaneo's native Task Detail Sheet, and non-parent leaf task rows MUST display status indicators, assignee avatar, date span, and `Plan (d)` / `Actual (d)` metrics plus—for non-Viewer roles—a quick daily-log trigger opening `daily-update-modal` (while Parent Stories render aggregate roll-ups non-editably and Viewers remain read-only).

#### Scenario: Clicking sub-task row opens native Task Sheet with embedded effort panel
- **WHEN** `Rama S.` clicks `MED-19` inside `agile-tree`
- **THEN** Kaneo opens the native `896px` Task Detail Sheet for `MED-19` containing the embedded `effort-log` (`task-effort-panel`) section

### Requirement: Project Tree Lifecycle States and Responsive Monochrome Parity
`agile-tree` (`project-tree` surface) MUST implement `ready`, `empty`, `loading`, and `error` states using host monochrome tokens across Light/Dark themes and `1440px`/`390px` viewports (`>= 44x44px` tap targets), with `390px` mobile cards also providing `-0.5d`, `Update`, and `+0.5d` quick-log buttons for non-Viewer roles targeting the local calendar date.

#### Scenario: Empty Story tree renders monochrome text recovery prompt
- **WHEN** the project has zero tasks or zero matching filtered tasks in `agile-tree` (`empty` state)
- **THEN** `agile-tree` renders a centered, icon-free text block (`No tasks in project yet` with an `Open Board to add tasks` link navigating to the project's Board route when zero tasks exist, or `No stories or tasks match` advising the user to adjust host toolbar filters)

#### Scenario: Loading and error states isolate failures in Project Tree
- **WHEN** `agile-tree` is fetching project tasks/effort (`loading`) or fails to load plugin effort summaries (`error`)
- **THEN** `loading` renders reserved-height row skeletons matching desktop/mobile row height, and `error` renders an inline recoverable `Retry` banner without hiding or breaking native project navigation

#### Scenario: Mobile 390px viewport preserves 44px touch targets for quick daily logging
- **WHEN** a user opens `agile-tree` at `390px` viewport width and taps `+0.5d` or `-0.5d` on an editable sub-task card
- **THEN** `-0.5d`, `Update`, and `+0.5d` controls render at least `44px` tall with zero horizontal overflow, adjusting the user's local-today `Actual (d)` atomically (clamped within `[0, 3]`) while preserving today's standup note and blocker state
