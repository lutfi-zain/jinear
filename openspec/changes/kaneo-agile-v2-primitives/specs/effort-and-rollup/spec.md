# Spec Delta: effort-and-rollup

## ADDED Requirements

### Requirement: Multi-User Daily Worklog Entries and Legacy Read Compatibility
`TaskEffortDocument` MUST additively support `worklogs` (`date -> userId -> { actualDays 0..3, note <= 1000, isBlocker, updatedAt, updatedBy }`) and `planUpdatedAt` (`string | null`). Legacy `dailyLogs[date]` MUST synthesize to `entry.updatedBy || "unassigned"` on both read and write materialization. V2 writes MUST materialize legacy `dailyLogs[date]` before concurrency checks, backfill `planUpdatedAt` on legacy docs (and set `null` on worklog-first docs), and delete persisted `dailyLogs[date]`.

#### Scenario: Two members log work on the same task and date without overwriting or capping total at 3d
- **WHEN** `Rama S.` (`user-rs`) logs `2.0d` (`note: "Parser"`) and `Dimas K.` (`user-dk`) logs `1.5d` (`note: "QA review"`) on task `task-prc-14` (`PRC-14`, project `proj-prc`) for `2026-12-21` via `PUT /api/plugins/kaneo-plugin-agile/projects/proj-prc/tasks/task-prc-14/worklogs/2026-12-21/:userId`
- **THEN** both entries persist under `worklogs["2026-12-21"]`, persisted `dailyLogs["2026-12-21"]` is removed, `PRC-14` cumulative `Actual (d)` increases by `+3.5d`, and per-user attribution assigns `2.0d` to `user-rs` and `1.5d` to `user-dk`

#### Scenario: Legacy V1 dailyLogs records synthesize and accept first V2 edit without false 409
- **WHEN** a V1 `task:project:proj-med:task:task-med-19` document contains `dailyLogs["2026-12-18"]` (`actualDays: 1.0`, `updatedBy: "user-rs"`, `updatedAt: "2026-12-18T09:00:00Z"`) with no `worklogs` field, and `Rama S.` updates it via `PUT .../worklogs/2026-12-18/user-rs` supplying `expectedEntryUpdatedAt: "2026-12-18T09:00:00Z"`
- **THEN** read synthesis exposes `worklogs["2026-12-18"]["user-rs"]`, the server materializes `dailyLogs["2026-12-18"]` before verifying `expectedEntryUpdatedAt`, backfills `planUpdatedAt` to the prior document `updatedAt`, updates the entry (`HTTP 200`), and deletes persisted `dailyLogs["2026-12-18"]`

#### Scenario: Logging follow-up work on a completed task records actual effort without custom Reopen state
- **WHEN** `task-prc-14` (`PRC-14`) already has `4.0d` logged across `2026-12-14`–`2026-12-17` and native Kaneo status in a final column (`Done`), and `Rama S.` logs `0.5d` on `2026-12-22` (`note: "Rounding edge case"`)
- **THEN** the worklog persists under `worklogs["2026-12-22"]["user-rs"]`, `PRC-14` cumulative `Actual (d)` becomes `4.5d`, and Kaneo's native task status stays unchanged with zero plugin `Reopen` state

#### Scenario: Saving task Plan (d) via PUT /effort preserves multi-user worklogs without colliding (including worklog-first tasks)
- **WHEN** `task-prc-14` was either created by a worklog write (`planUpdatedAt: null`) or migrated from V1 (`planUpdatedAt` backfilled) and holds multi-user entries in `worklogs["2026-12-21"]`, and an authorized user saves `planDays` via `PUT /api/plugins/kaneo-plugin-agile/projects/proj-prc/tasks/task-prc-14/effort` supplying `expectedUpdatedAt` equal to `planUpdatedAt === undefined ? updatedAt : planUpdatedAt`
- **THEN** `planDays` and `planUpdatedAt` update (`HTTP 200`) while `worklogs` and untouched legacy `dailyLogs` remain intact without spurious `HTTP 409 Conflict`

### Requirement: Guarded Per-User Worklog CRUD, Authorization, and Per-Entry Concurrency
Routes MUST expose `PUT` and `DELETE /projects/:projectId/tasks/:taskId/worklogs/:date/:userId` guarded by task-scoped `task:update` outside reserved segments (`assets`, `data`, `workspace`, `webhooks`). Self-writes MUST be allowed; cross-user writes MUST pass task-scoped `workspace:manage_settings` (`403`). `PUT` body and `DELETE` query `expectedEntryUpdatedAt` MUST check entry `updatedAt` (`409`); V1 `/daily/:date` MUST alias `actorId` with decoupled plan/entry checks.

#### Scenario: Concurrent collaborators on the same task do not collide on per-entry concurrency
- **WHEN** `Rama S.` (`user-rs`) and `Dimas K.` (`user-dk`) concurrently `PUT` their own worklog entries on `task-prc-14` for `2026-12-21` supplying `expectedEntryUpdatedAt: null`
- **THEN** both requests succeed (`HTTP 200`) under serialized task locks without triggering spurious `HTTP 409 Conflict` against each other

#### Scenario: Deleting a user's worklog entry removes only that user's attribution
- **WHEN** `Rama S.` sends `DELETE /api/plugins/kaneo-plugin-agile/projects/proj-prc/tasks/task-prc-14/worklogs/2026-12-21/user-rs?expectedEntryUpdatedAt=...` while `Dimas K.` (`user-dk`) also has `0.5d` logged on `2026-12-21`
- **THEN** the server verifies entry concurrency, removes only `user-rs`'s entry under `2026-12-21`, preserves `user-dk`'s `0.5d` entry, and returns `HTTP 200` with the updated record

#### Scenario: Non-admin member cannot overwrite or delete another member's worklog while Workspace Admin can
- **WHEN** `Dimas K.` (without `workspace:manage_settings`) calls `PUT` or `DELETE` on `/projects/proj-prc/tasks/task-prc-14/worklogs/2026-12-21/user-rs`, whereas a Workspace Admin calls the same route
- **THEN** `Dimas K.` receives `HTTP 403 Forbidden`, while the Workspace Admin passes the task-bound `workspace:manage_settings` guard and succeeds (`HTTP 200`)

## MODIFIED Requirements

### Requirement: Authoritative Effort Storage Ownership
The plugin MUST persist `planDays` (`0..365`), `planUpdatedAt`, legacy `dailyLogs` (read-only fallback), and multi-user `worklogs` (`date -> userId -> { actualDays 0..3, note <= 1000, isBlocker, updatedAt, updatedBy }`, capped at `2000` entries/task) at `task:project:${projectId}:task:${taskId}`. `PUT` MUST reject invalid payloads/prototype keys (`400`), check concurrency (`409`), and save atomically; legacy `PATCH /daily/:date` (`[-3, 3]`) SHALL clamp `actualDays` to `[0, 3]`.

#### Scenario: Developer saves daily actual effort and blocker on task
- **WHEN** `Rama S.` saves `1.5d` actual effort (replacing prior `0d` on that date) and an active blocker note on `task-med-19` (`MED-19`) for `2026-12-18` via `daily-update-modal`
- **THEN** the plugin persists the `2026-12-18` entry inside `task-med-19`'s record under `Kaneo Lab` and updates cumulative `Actual (d)` by `+1.5d` while leaving earlier dates unchanged

#### Scenario: Rapid incremental taps preserve concurrent daily notes
- **WHEN** `task-med-19` has `0.0d` logged on `2026-12-18` with an existing daily note and blocker flag, two `+0.5d` `PATCH /daily/2026-12-18` increments arrive, followed by a stale `PUT /daily/2026-12-18` submitting an outdated `expectedEntryUpdatedAt` (or legacy `expectedUpdatedAt`)
- **THEN** serialized `PATCH` updates advance `actualDays` from `0.0d` to `1.0d` within `[0, 3]` while retaining the note and blocker flag, whereas the stale `PUT /daily/2026-12-18` returns `HTTP 409 Conflict` instead of overwriting concurrent taps

#### Scenario: Validation rejects negative or invalid daily entry
- **WHEN** a user enters a negative effort value, a daily actual above `3.0d`, or an invalid calendar date in `daily-update-modal`
- **THEN** `daily-update-modal` enters `validation-error`, highlights the invalid field inline without persisting, disables submission until corrected, and the server rejects invalid payloads with `HTTP 400`

#### Scenario: API rejects reserved prototype userId keys
- **WHEN** an API caller sends `PUT` or `DELETE /projects/proj-prc/tasks/task-prc-14/worklogs/2026-12-21/__proto__` (or `constructor` / `prototype`)
- **THEN** the server rejects the `:userId` path parameter with `HTTP 400` before mutating storage

### Requirement: Task Effort Panel and Daily Modal Lifecycle States
`task-effort-panel` (inside Kaneo's `896px` Task Detail Sheet) MUST implement `ready`, `empty`, `loading`, and `error` states (displaying per-user worklog entries plus read-only child roll-ups and legacy-effort disclosure on promoted Parent Stories), and `daily-update-modal` (plus compact `Log Work` cell popover) MUST implement `ready`, `validation-error`, and `saving` states matching host typography and spacing.

#### Scenario: Task Effort Panel displays loading, empty, ready, and recoverable error states
- **WHEN** `task-effort-panel` fetches task data (`loading`), opens a task with zero logged plan/actual (`empty`), loads existing effort/daily logs (`ready`), or encounters a storage error (`error`)
- **THEN** it renders a reserved-height placeholder while fetching, an inline prompt to set `Plan (d)` when empty, editable effort and per-user worklog controls when ready, or an inline `Retry` button on error without breaking native Task Sheet sections

#### Scenario: Daily Update Modal displays saving progress, concurrency refresh, and partial-retry
- **WHEN** `Rama S.` submits valid status, `Plan (d)`/`Actual (d)`, and standup note changes in `daily-update-modal`
- **THEN** `daily-update-modal` enters `saving` (disabling duplicate clicks until the atomic daily-update write and optional status update settle, refreshing on `HTTP 409`, or advancing cached timestamps with inline status retry if task status update fails), shows toast confirmation, and closes back to `ready`
