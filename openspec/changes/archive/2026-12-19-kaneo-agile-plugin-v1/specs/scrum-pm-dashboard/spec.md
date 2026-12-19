# Spec Delta: Scrum and PM Operational Dashboard

## Purpose

Delivers a workspace-level operational dashboard (`scrum-dashboard`) and Command Palette (`⌘K`) shortcuts aggregating multi-project Story health, weekly team capacity and overload/buffer hints, 1-click pending leave approvals (`Waiting Approval`), and daily standup blocker feeds.

## ADDED Requirements

### Requirement: Workspace Page Registration and Command Palette Shortcuts
The plugin MUST register `scrum-dashboard` in Kaneo's workspace sidebar pages slot and register `⌘K` Command Palette items for `Scrum & PM Dashboard`, plus `Agile Tree` and `Agile Timeline` (each navigating directly to `/dashboard/workspace/:workspaceId/project/:projectId/plugin/agile/:viewId` when inside a project, or opening `/dashboard/workspace/:workspaceId/plugin/agile/scrum-dashboard?notice=select-project` to display `"Select a project first"` when outside a project).

#### Scenario: Invoking command shortcut navigates immediately
- **WHEN** a PM triggers `Scrum & PM Dashboard` from Kaneo's `⌘K` palette
- **THEN** the workspace renders `scrum-dashboard` immediately without entrance animation delay

### Requirement: Operational KPIs, Team Capacity Hints, and Partial-Access Isolation
`scrum-dashboard` SHALL hydrate accessible project bundles (`summary`, tasks, relations; `max 4` concurrent) across active workspace projects (capped at `25` by default with `Load remaining`), isolating failing/`403` projects into a `Partial workspace scope` notice (suppressing `Free` rebalance hints when partial) across 4 KPIs (`Story Completion` and `Effort Plan vs Actual` project totals; `Effective Team Capacity` current-week; `Attention Needed`), capacity bars, and Story health.

#### Scenario: Dashboard flags overloaded member and free buffer
- **WHEN** `Rama S.` has `6.0d Plan / 5.0d Cap` and `Dimas K.` has `3.0d Plan / 5.0d Cap` in the current week across complete active project scope
- **THEN** the dashboard renders an Overload badge (`destructive` tint per `DESIGN.md`) for `Rama S.`, a `2.0d Free` buffer indicator for `Dimas K.`, and a read-only rebalance hint linking to candidate or unassigned tasks

#### Scenario: Restricted project failure isolates with provisional capacity notice
- **WHEN** one project in the workspace fails or returns `403` during bundle hydration (or total active projects exceed the initial `25` batch)
- **THEN** `scrum-dashboard` renders metrics for loaded accessible projects alongside a `Partial workspace scope` notice, excludes incomplete projects from KPI and capacity totals, and suppresses affirmative free-buffer rebalance advice

### Requirement: One-Click Leave Approval Queue and Standup Feed
When workspace members hold `Waiting Approval` leaves, the `ready` dashboard (`leave-queue` state) MUST render `Leave Approval Queue` (`Antrean Cuti` in `id-ID`) with 1-click `Approve` and `Reject` (for authorized approvers, reloading queue state on `HTTP 409`) plus `Detail` (`timeoff-modal`), alongside active blockers (non-final leaf tasks whose single latest chronological daily entry with `date <= todayLocal` has `isBlocker: true`) opening native task details.

#### Scenario: Approving pending leave updates dashboard queue and capacity
- **WHEN** an authorized team member clicks `Approve` on `Annisa S.`'s pending leave card in the Leave Approval Queue
- **THEN** the leave transitions to `Approved`, leaves the pending queue, and immediately updates `Effective Team Capacity` metrics without reloading unrelated project task caches

### Requirement: Dashboard Lifecycle States, Reserved-Height Skeletons, and Mobile 390px Parity
`scrum-dashboard` MUST implement `ready`, `leave-queue` (within `ready`), `empty`, `loading` (with reserved-height placeholders matching KPI and capacity card geometry to prevent layout jump), and `error` states, rendering stacked `2x2` KPI cards and `>= 44px` touch buttons at `390px` viewport width.

#### Scenario: Loading state preserves card geometry without layout jump
- **WHEN** `scrum-dashboard` is fetching workspace capacity and project bundles (`loading` state)
- **THEN** reserved-height KPI placeholders and capacity row placeholders render matching resolved card dimensions without layout shift when data loads

#### Scenario: Empty and error states provide single-action recovery
- **WHEN** a workspace has zero active projects or zero active tasks and zero leaves (`empty`), or workspace time-off/project discovery endpoints fail (`error`)
- **THEN** `empty` renders a centered monochrome prompt linking to Workspace Projects, and `error` renders an inline error banner with a `Retry` button

#### Scenario: Mobile 390px renders stacked Leave Approval Queue and Team Capacity cards
- **WHEN** a Scrum Master opens `scrum-dashboard` on a `390px` viewport
- **THEN** KPIs arrange in a `2x2` grid above stacked `Leave Approval Queue` cards and `Effective Team Capacity` summary with `>= 44px` action buttons and zero horizontal clipping
