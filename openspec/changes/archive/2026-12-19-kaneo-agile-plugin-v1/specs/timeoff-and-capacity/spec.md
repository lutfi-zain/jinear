# Spec Delta: Time-off Approval and Capacity Engine

## Purpose

Defines workspace-scoped member leave (`Full Day`, `Half Day`) and `Workspace Holiday` tracking, the 1-step `Waiting Approval -> Approved / Rejected` flow with Open Trust default plus optional Admin approver lock, proportional dynamic capacity calculation, `timeoff-modal`, and `plugin-settings`.

## ADDED Requirements

### Requirement: Month-Partitioned Leave and Workspace Holiday Records
Leaves (`Full Day` `100%` deduction, `Half Day` `50%` deduction, `<= 365d`, `startDate` `±365d` of `todayUtc` with `±366d` server cushion) MUST persist at `timeoff:${startYear}-${startMonth}_${id}`, queried (`workspace:read`) across `[from - 365d .. to]` `YYYY-MM` prefixes (within `±366d`, `1,000`/month warning). Holidays (`0%` cap, auto-`Approved`) MUST use `holiday:${holidayId}` (`1,000` warning, `manage_settings`) outside `assets`/`data`/`workspace`/`webhooks`.

#### Scenario: Workspace holiday reduces effective capacity to zero for all members
- **WHEN** a Workspace Admin adds `2026-12-25` (`Holiday`) via `plugin-settings`
- **THEN** `POST /api/plugins/agile/workspaces/:workspaceId/holidays` enforces `workspace:manage_settings`, saves `holiday:${holidayId}`, and reduces effective capacity on `2026-12-25` to `0.0d` for all workspace members

#### Scenario: Non-admin member cannot create or delete workspace holidays
- **WHEN** a regular workspace Member calls `POST /api/plugins/agile/workspaces/:workspaceId/holidays` or `DELETE /api/plugins/agile/workspaces/:workspaceId/holidays/:holidayId`
- **THEN** `kaneo.guard.workspace("workspaceId", { workspace: ["manage_settings"] })` rejects the request with `HTTP 403 Forbidden`

### Requirement: One-Step Approval with Open Trust Default and Viewer Protection
Leaves MUST start as `Waiting Approval` or `Approved`; mutations MUST require `{ workspace: ["read"], task: ["update"] }` (`403` for Viewers). Open Trust (`restrictLeaveApprovers: false`) lets any `task:update` member create, decide, or delete leaves. Restricted Mode (`restrictLeaveApprovers: true`) MUST check `403` before `409` on state, limiting decisions and `Approved` writes/deletes to approvers/admins and pending/rejected deletes to creator, target user, or approvers/admins.

#### Scenario: Open Trust lets task-updating teammates approve leave while blocking Viewers
- **WHEN** `restrictLeaveApprovers` is `false` and a workspace `Member` approves `Annisa S.`'s `Waiting Approval` leave
- **THEN** the server validates `{ workspace: ["read"], task: ["update"] }`, marks the leave `Approved`, and returns `HTTP 200` (while a `Viewer` lacking `task:update` receives `HTTP 403`)

#### Scenario: Restricted mode rejects unauthorized non-approvers before state checks
- **WHEN** `restrictLeaveApprovers` is `true`, `approverUserIds` excludes `Dimas K.`, and `Dimas K.` (without `workspace:manage_settings`) calls `POST .../decision` on any leave (or attempts to `Save & Approve`, delete an `Approved` leave, or delete another user's pending leave)
- **THEN** the server returns `HTTP 403 Forbidden` regardless of whether the target leave is pending or decided

#### Scenario: Re-deciding an already decided leave returns conflict for authorized callers
- **WHEN** an authorized approver posts an approval or rejection decision against a leave already marked `Approved` or `Rejected`
- **THEN** the server returns `HTTP 409 Conflict` without modifying the existing decision

#### Scenario: Creator cancels own waiting or rejected leave request
- **WHEN** `Annisa S.` deletes her own `Waiting Approval` or `Rejected` leave via `DELETE /api/plugins/agile/workspaces/:workspaceId/timeoff/:leaveId`
- **THEN** the server removes `timeoff:${leaveId}` and returns `HTTP 200`

### Requirement: Dynamic Proportional Capacity Formula and Pending Non-Deduction
Effective daily capacity MUST obey `(isNonWorkingDay || isWorkspaceHoliday) ? 0 : max(0, dailyCapacityDays - maxApprovedLeaveDeduction)`, taking the maximum overlapping `Approved` leave deduction (`Full Day` `100%` deduction, `Half Day` `50%` deduction). `Waiting Approval` displays amber `WAIT` (`0%` deduction); `Approved` displays hatched `LEAVE` (`CUTI` in `id-ID`, `100%` deduction) or `HALF` (`CUTI ½` in `id-ID`, `50%` deduction); `Rejected` is hidden from cells.

#### Scenario: Approved 2-day leave shrinks W52 weekly capacity
- **WHEN** `Bima M.` has baseline `5.0d/wk` (`1.0d/day`), `3.5d` planned in W52, and `2` `Full Day` leaves on `2026-12-21`–`2026-12-22` become `Approved`
- **THEN** `Bima M.`'s effective W52 capacity drops from `5.0d` to `3.0d` and Forecast displays `3.5 / 3.0d (+0.5d Overload)`

#### Scenario: Waiting Approval leave does not reduce capacity
- **WHEN** `Annisa S.` submits a `Full Day` leave for `Tue 22 Dec 2026` in `Waiting Approval` status
- **THEN** Timeline and Forecast display a dashed amber `WAIT` indicator on `Tue 22 Dec` while keeping effective weekly capacity at `5.0d`

### Requirement: Workspace Plugin Settings Panel (`settingsPanel`)
Under **Settings → Workspace → Plugins** (`<= 704px`), Kaneo's form SHALL manage `workingDays`, `dailyCapacityDays` (`[0.25, 3]`), and `mirrorCustomFields`. Below it, `plugin-settings` SHALL read `GET .../approvers` (`workspace:read`), save `restrictLeaveApprovers` + `approverUserIds` via `PUT .../approvers` (`manage_settings`, `403` otherwise, warning if `0` non-Viewer approvers), manage holidays, open `timeoff-modal`, gate by `manageSettings`, and implement `ready`/`loading`/`error`/`saving`.

#### Scenario: Admin configures Approver lock, loading, and save states
- **WHEN** a Workspace Admin opens `plugin-settings` (`loading`), enables `Restrict Leave Approvers` (`Batasi Penyetuju Cuti` in `id-ID`), picks `Rama S.` and `Annisa S.`, and saves atomically via `PUT /workspaces/:workspaceId/approvers` (or encounters `error`)
- **THEN** `loading` renders reserved-height skeletons, `saving` disables controls while `PUT` settles, `ready` commits both toggle and approvers into `config:approvers` (`useToast()` confirmation, keeping selections on `error`), and callers lacking `manageSettings` see disabled controls and receive `HTTP 403` on `PUT`

### Requirement: Record Time-off Modal Lifecycle States
`timeoff-modal` (`Record Time-off` / `Catat Cuti` in `id-ID`) SHALL support `ready`, `waiting-approval`, `approved`, `validation-error`, and `saving` across `500x490px` desktop and `390px` mobile triggers (`Forecast Strip`, `Scrum Dashboard`, `Settings`), support inspect/decide/cancel on existing records, show net-diff weekly capacity impact, and restrict `Save & Approve` (`Simpan & Setujui` in `id-ID`) to authorized approvers.

#### Scenario: Saving approved leave displays live W52 capacity impact preview
- **WHEN** an authorized user opens `timeoff-modal`, selects `Bima M.`, dates `2026-12-21` to `2026-12-22` (`Mon–Tue`), `Full Day` (`Cuti Penuh` in `id-ID`), and `Approved` (`Disetujui` in `id-ID`)
- **THEN** the preview banner shows net impact `W52 capacity: 5.0d -> 3.0d (-2.0d)`, transitions through `saving` on submit, and updates Timeline and Forecast immediately

#### Scenario: Opening an existing Waiting Approval record allows 1-step decision or cancellation
- **WHEN** an authorized user clicks a `WAIT` badge or Leave Approval Queue `Detail` action on a pending request (`waiting-approval` state)
- **THEN** `timeoff-modal` renders member, dates, notes, and capacity diff alongside `Approve`, `Reject`, and `Cancel Request` actions disabled while `saving`

#### Scenario: Invalid date range triggers validation-error in Time-off Modal
- **WHEN** a user submits `timeoff-modal` with `endDate < startDate`, span `> 365` days, dates beyond `±365` days, or empty member selection
- **THEN** `timeoff-modal` enters `validation-error`, renders an inline validation message without calling the server, and re-enables submission once corrected
