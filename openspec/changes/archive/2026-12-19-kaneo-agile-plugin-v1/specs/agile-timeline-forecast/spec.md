# Spec Delta: Agile Timeline and Workload Forecast

## Purpose

Adds an interactive Day/Week/Month zoom project view (`agile-timeline`, usable alongside or after disabling built-in Gantt) featuring Story/Assignee grouping, an Unscheduled backlog tray, direct schedule move and edge resize persisting to native Kaneo task dates, leave conflict guards, and a bottom Dynamic Workload Forecast strip.

## ADDED Requirements

### Requirement: Timeline Slot Integration and Zoomable Grouping
The plugin MUST register `agile-timeline` inside Kaneo's `Display` menu under schedule scope (with host `First day of the week` control), support `Day`, `Week`, and `Month` zoom levels plus `Story` and `Assignee` grouping (placing unassigned scheduled tasks in an `Unassigned` lane), count scheduled tasks accurately (`startDate` or `dueDate`), and coexist with or supersede `@kaneo/gantt`.

#### Scenario: Zooming to Day view grouped by Assignee
- **WHEN** a Scrum Master selects `Day` zoom and `Group: Assignee` in `agile-timeline` on `MED`
- **THEN** date columns render day-by-day (highlighting local today) with each scheduled task bar grouped under its assigned member (`Rama S.`, `Bima M.`, `Annisa S.`, `Dimas K.`, or `Unassigned`)

### Requirement: Direct Drag Move, Edge Resize, and Unscheduled Tray
Moves and resizes MUST persist `startDate`/`dueDate` (`startDate <= dueDate`), keep existing `planDays > 0` fixed across a 3-tier fallback (`available working -> span working -> calendar` days) weighted by `effectiveCap` (`sum === planDays`), initialize `planDays = min(365, sum(effectiveCap))` across post-conflict working days only when scheduling an unestimated `0d` task, and preserve `Actual (d)` dates.

#### Scenario: Resizing a scheduled task preserves fixed Plan via remainder-safe spread
- **WHEN** a user resizes `MED-21` (`Plan = 2.0d`) from `2` working days to `4` working days via its right drag handle
- **THEN** the task updates `dueDate`, `Plan (d)` stays `2.0d`, and Forecast daily load distributes to `0.5d/day` across those `4` working days

#### Scenario: Dropping an unestimated task from Unscheduled tray onto working days initializes Plan
- **WHEN** a user drops unestimated `MED-24` (`Plan = 0d`, no dates) from the `Unscheduled` tray (`Belum Dijadwalkan` in `id-ID`) onto a target date (`1` working day on Day/Week/Month, or multi-day drag/resize), with weekend-only drops (outside leave/holiday) snapping forward to the next working day
- **THEN** the task persists `startDate` and `dueDate` via host task update and initializes `Plan (d) = min(365, sum(effectiveCap))` across the post-conflict working days

#### Scenario: Unscheduled-task effort failure retains scheduled dates and notifies user
- **WHEN** `MED-24` date persistence succeeds while initializing `Plan (d)` in plugin storage fails
- **THEN** the bar stays rendered on the target dates at `Plan = 0.0d`, an error toast (`useToast().error`) reports the failure, and the user can retry `Plan (d)` setup in `daily-update-modal` or `task-effort-panel`

### Requirement: Read-Only Parent Bracket, Sub-Task Cell Standup Update, and Forecast Strip Entry
Parent Story bars MUST render as read-only roll-up brackets (`min` to `max` child dates computed over full project tasks), clicking an editable leaf task day/period cell MUST open `daily-update-modal` for inline status, `Plan (d)`, `Actual (d)`, standup notes, and blocker updates, Forecast member cells MUST open `timeoff-modal` prefilled for `(member, startDate)`, and `+ Add Time-off` (`+ Tambah Cuti` in `id-ID`) MUST open `timeoff-modal`.

#### Scenario: Clicking sub-task Today cell opens Daily Update Modal
- **WHEN** `Rama S.` clicks the local-today `Fri 18 Dec` cell on sub-task `MED-19`
- **THEN** `daily-update-modal` opens pre-targeted to `MED-19` on `2026-12-18` and reflects any saved status, actual effort, or blocker on the Timeline bar and bottom Forecast strip

#### Scenario: Clicking Forecast Strip member cell opens Time-off Modal
- **WHEN** a user clicks `Bima M.`'s `Mon 21 Dec` cell in the bottom Forecast Strip (`Day` zoom, or a `Week`/`Month` cell defaulting to that period's `startKey`)
- **THEN** `timeoff-modal` opens pre-filled for `Bima M.` starting on `2026-12-21`

### Requirement: Dynamic Workload Forecast and Overridable Leave Conflict Guard
The bottom Forecast strip MUST align with timeline columns using full project `allTasks`, render per-member capacity (`Approved` deducted, `Waiting Approval` non-deducted, `Rejected` omitted, truncation warning if capped), and pause drops/moves/resizes touching an `Approved` `Full Day` leave or `Workspace Holiday` in an overridable conflict banner (`Skip leave days` / `Lewati hari cuti` vs `Keep anyway` / `Tetap simpan`; `Half Day` never blocks).

#### Scenario: Dragging task across Approved full-day leave triggers staged conflict guard
- **WHEN** a user drags `MED-21` assigned to `Bima M.` onto `Mon 21–Tue 22 Dec` where `Bima M.` has `Approved` `Full Day` leave
- **THEN** `agile-timeline` enters `leave-conflict` before calling task date persistence, displays the amber banner with `Skip leave days` (`Lewati hari cuti`) and `Keep anyway` (`Tetap simpan`), and shifts past blocked days preserving working-day count on `Skip leave days` (or commits target dates on `Keep anyway`)

### Requirement: Timeline Lifecycle States and Responsive Narrow-Viewport Support
`agile-timeline` MUST support `ready`, `empty`, `loading`, `error`, `dragging`, and `leave-conflict` states at `1440px` desktop (disabling drag mutations for read-only Viewer roles), and at `390px` mobile MUST provide horizontally scrollable date columns with accessible `>= 44px` tap triggers to `daily-update-modal`, `timeoff-modal`, and Unscheduled `Schedule Today` actions.

#### Scenario: Empty scheduled state preserves Unscheduled Tray recovery
- **WHEN** zero scheduled leaf task bars or visible Story brackets exist in `agile-timeline` (`empty` state)
- **THEN** `agile-timeline` renders `No scheduled tasks` with disabled `Jump to today` and an action to open `Unscheduled` (or filter-clear guidance if scheduled items exist in `allTasks` but are hidden by toolbar filters)

#### Scenario: Loading, dragging, and error states render predictable Timeline feedback
- **WHEN** `agile-timeline` is fetching schedules (`loading`), actively moving/resizing a bar (`dragging`), or encounters a summary fetch failure (`error`)
- **THEN** `loading` renders reserved-height timeline row skeletons, `dragging` shows a live date-range ghost preview without horizontal layout jump, and `error` renders an inline `Retry` banner while keeping native project tabs accessible
