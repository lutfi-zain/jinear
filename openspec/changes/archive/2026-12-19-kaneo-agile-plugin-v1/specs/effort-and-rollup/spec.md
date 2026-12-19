# Spec Delta: Effort Tracking and Story Roll-up

## Purpose

Governs authoritative Man-days (`Plan (d)` and `Actual (d)`), daily standup notes, blocker logs, deterministic Parent Story roll-ups from Kaneo subtask relations, guarded plugin REST endpoints, lifecycle cleanup, and opt-in one-way Custom Field mirroring across `task-effort-panel` and `daily-update-modal`.

## ADDED Requirements

### Requirement: Authoritative Effort Storage Ownership
The plugin MUST persist `planDays` (`0..365`) and daily entries (`actualDays` `0..3`, `note <= 1000`, `isBlocker`, `updatedAt`, `updatedBy`) at `task:project:${projectId}:task:${taskId}`. `PUT` MUST reject values outside `[0, 365]`/`[0, 3]` (`HTTP 400`), verify `expectedUpdatedAt` (`HTTP 409`), and save effort atomically; `PATCH` (`[-3, 3]`) SHALL clamp `actualDays` to `[0, 3]` keeping notes/blockers.

#### Scenario: Developer saves daily actual effort and blocker on task
- **WHEN** `Rama S.` saves `1.5d` actual effort (replacing prior `0d` on that date) and an active blocker note on `MED-19` for `2026-12-18` via `daily-update-modal`
- **THEN** the plugin persists the `2026-12-18` entry inside `MED-19`'s record under `Kaneo Lab` and updates cumulative `Actual (d)` by `+1.5d` while leaving earlier dates unchanged

#### Scenario: Rapid incremental taps preserve concurrent daily notes
- **WHEN** `MED-19` has `0.0d` logged on `2026-12-18` with an existing daily note and blocker flag, two `+0.5d` `PATCH` increments arrive, followed by a stale `PUT` submitting an outdated `expectedUpdatedAt`
- **THEN** serialized `PATCH` updates advance `actualDays` from `0.0d` to `1.0d` within `[0, 3]` while retaining the note and blocker flag, whereas the stale `PUT` returns `HTTP 409 Conflict` instead of overwriting concurrent taps

#### Scenario: Validation rejects negative or invalid daily entry
- **WHEN** a user enters a negative effort value, a daily actual above `3.0d`, or an invalid calendar date string in `daily-update-modal`
- **THEN** `daily-update-modal` enters `validation-error`, highlights the invalid field inline without persisting, disables submission until corrected, and the server rejects invalid payloads with `HTTP 400`

### Requirement: Deterministic Story Roll-Up Aggregation
For `subtask` edges (`sourceTaskId` parent to `targetTaskId` child), the plugin SHALL compute read-only `Plan (d)`, `Actual (d)`, done counts (`column.isFinal`), and `min`..`max` spans from non-archived leaf descendants via iterative bottom-up traversal with lowest `number`/`id` cycle breaking and per-parent leaf deduplication. Promoted parents MUST keep legacy direct entries excluded from roll-ups, KPIs, Forecast, Mirrors, and active blockers.

#### Scenario: Updating child sub-task recalculates multi-level Parent Story roll-up
- **WHEN** sub-task `MED-18` `Plan (d)` increases from `1.0d` to `2.0d` under an intermediate parent and top Story `MED-13` (even if an active tree filter hides sibling children)
- **THEN** all ancestor Stories display read-only aggregate `Plan (d)` increased by `+1.0d` while keeping aggregate fields non-editable and excluding any prior direct effort on promoted parents

#### Scenario: Cyclic or shared subtask relations resolve deterministically
- **WHEN** task relation data contains a cycle between `MED-13` (`number: 13`) and `MED-18` (`number: 18`), or sub-task `MED-21` links to two Parent Stories
- **THEN** cycle breaking promotes `MED-13` deterministically as root without cycles, and shared leaf `MED-21` rolls into each parent Story while counting once in workspace and project KPI totals

### Requirement: Guarded Plugin Effort API and Reserved Path Exclusion
Routes SHALL mount outside reserved root segments (`assets`, `data`, `workspace`, `webhooks`), enforce `kaneo.guard.{project,task}` (`project:read` on `GET /summary` & `POST /summary/batch`, `task:update` + `{ projectParam: "projectId" }` on `PUT/PATCH`) for session and `KANEO_API_KEY` callers, validate Zod schemas, expose `POST .../summary/batch` + UI warning at `1,000` keys, and return `HTTP 404` when disabled.

#### Scenario: Authenticated API key caller updates effort on active workspace
- **WHEN** an API key client with task update permission sends a valid `PUT` payload to `/api/plugins/agile/projects/:projectId/tasks/:taskId/effort` where `agile` is enabled
- **THEN** the task guard authorizes `{ task: ["update"] }`, validates the Zod payload, persists `planDays`, and returns `HTTP 200`

#### Scenario: Disabled workspace rejects plugin summary route
- **WHEN** any caller requests `/api/plugins/agile/projects/:projectId/summary` for a workspace with `agile` disabled
- **THEN** the project guard rejects the request with `HTTP 404`

### Requirement: Project Move, Task Move, and Task Delete Cleanup
On `project.moved`, the server MUST migrate the moved project's `task:project:${projectId}:task:*` records from `fromWorkspaceId` to `toWorkspaceId` in `1,000`-key batches under sorted per-task locks (leaving time-off leaves, holidays, and `config:approvers` untouched); on `task.moved`, it MUST lock, preserve newer `updatedAt`, and re-key (while `guard.task` and `expectedUpdatedAt` reject mismatched-project or stale writes); `task.deleted` MUST delete records in O(1).

#### Scenario: Project moves across workspaces
- **WHEN** project `MED` moves from workspace `W1` to workspace `W2` and triggers `project.moved`
- **THEN** all `MED` task effort and daily standup records copy to `W2` and are removed from `W1` even if `agile` was disabled in `W1`, leaving time-off leaves, holidays, and `config:approvers` in `W1`

#### Scenario: Task moves across projects in the same workspace
- **WHEN** task `MED-19` moves from `Project A` to `Project B` and Kaneo emits `task.moved`
- **THEN** its effort and daily log record moves to `Project B`'s key prefix preserving any newer target write, is removed from `Project A`, and subsequent requests targeting `Project A` fail `guard.task` with `HTTP 404`

#### Scenario: Task deletion removes orphaned plugin records
- **WHEN** task `MED-19` is deleted and Kaneo emits `task.deleted`
- **THEN** `MED-19`'s stored effort and daily-log record is deleted from `kaneo.storage(workspaceId)` so Dashboard and Timeline totals omit deleted tasks

### Requirement: Opt-In One-Way Mirror to Native Custom Fields
Custom Field mirroring (`mirrorCustomFields`) SHALL default to `false`; when enabled, explicit web saves (`updateTasks`) MUST serialize per-project mirror writes, re-fetch fields/summary (`/summary/batch` when truncated)/relations to avoid stale totals, write `Agile Plan (d)` and `Agile Actual (d)` one-way for the leaf and ancestor Stories (`updateProjects` creates missing fields), and preserve `kaneo.storage` on manual native edits.

#### Scenario: Opt-in mirror enabled updates native Board chip and ancestor Stories
- **WHEN** `mirrorCustomFields` is enabled and `Bima M.` saves `Plan = 2.0d` on `MED-21` (previously `0.0d`) under Parent Story `MED-13` (prior total `7.5d`) via `daily-update-modal` or `task-effort-panel`
- **THEN** the web client writes `"2.00"` to `MED-21`'s `Agile Plan (d)` field and updates each affected ancestor Parent Story's `Agile Plan (d)` field (such as `"9.50"` on `MED-13`) via the host Custom Field API so native Board cards and Kaneo's built-in MCP read updated totals

#### Scenario: Direct edit to native Custom Field preserves plugin storage ledger
- **WHEN** a user edits `Agile Plan (d)` directly on the native Task sheet to `"99.00"` while `kaneo.storage` holds `2.0d`
- **THEN** subsequent plugin reads continue displaying `2.0d` from `kaneo.storage(workspaceId)` without altering daily log history

### Requirement: Task Effort Panel and Daily Modal Lifecycle States
`task-effort-panel` (inside Kaneo's `896px` Task Detail Sheet) MUST implement `ready`, `empty`, `loading`, and `error` states (displaying read-only child roll-ups plus a legacy-effort disclosure if a promoted Parent Story holds prior direct entries), and `daily-update-modal` MUST implement `ready`, `validation-error`, and `saving` states matching host typography and spacing.

#### Scenario: Task Effort Panel displays loading, empty, ready, and recoverable error states
- **WHEN** `task-effort-panel` fetches task data (`loading`), opens a task with zero logged plan/actual (`empty`), loads existing effort/daily logs (`ready`), or encounters a storage error (`error`)
- **THEN** it renders a reserved-height placeholder while fetching, an inline prompt to set `Plan (d)` when empty, editable effort and daily log controls when ready, or an inline `Retry` button on error without breaking native Task Sheet sections

#### Scenario: Daily Update Modal displays saving progress, concurrency refresh, and partial-retry
- **WHEN** `Rama S.` submits valid status, `Plan (d)`/`Actual (d)`, and standup note changes in `daily-update-modal`
- **THEN** `daily-update-modal` enters `saving` (disabling duplicate clicks until the atomic daily-update write and optional status update settle, refreshing on `HTTP 409`, or advancing cached `expectedUpdatedAt` with inline status retry if `useUpdateTask` fails), shows toast confirmation, and closes back to `ready`
