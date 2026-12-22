# Proposal: kaneo-agile-v2-primitives

- Author: Lutfi / Antigravity
- Date: 2026-12-21
- Baseline Commit: `65f92c8db08c330ab69c30da474b22997dfc76c4`
- Discovery & Prototype Baseline: `.factory/prototype/kaneo-agile/scope.json`, `DESIGN.md`, `docs/kaneo-host-inventory.md`, Doop `kXDsJpdFE4` (V1), and Doop `59kRFGSXhY` page `V3 · Granular Primitives` (`wQJOklFpC7`)

## Why

Teams adopting `kaneo-plugin-agile` V1 need daily actual effort, cross-project capacity, and management reports to reconcile against calendar working-day capacity inside Kaneo rather than external spreadsheets. V1 falls short in four ways:

1. **Single-entry-per-date worklogs (`(task, date)`):** `TaskEffortDocument.dailyLogs` in `src/shared/schemas.ts` stores one entry per calendar date per task (`actualDays`, `note`, `isBlocker`, `updatedBy`). When two members log work on the same task and date, the second write overwrites the first member's attribution, breaking per-person accountability and timesheet exports.
2. **Project-scoped, fixed-layout timeline:** `agile-timeline` (`projectViews`) operates on a single project with fixed columns and a static bottom forecast strip. V1 has no cross-project timeline view, no inline daily worklog entry grid, no configurable column/hierarchy picker, and no expandable person-level daily utilization drill-down.
3. **Rigid dashboard layout:** `scrum-dashboard` renders one fixed KPI, weekly capacity, and leave queue layout. It cannot pivot logged mandays and remaining forecast across configurable axes (`Assignee × Native Label + Time-Off vs Capacity`, `Project › Task × Month` with explicit `Unscheduled`, `Overdue`, and `Beyond Window` remaining, or a flat `Monthly Timesheet` CSV export) without hardcoding bespoke reports per organization.
4. **AI / MCP planning and reporting gap:** Users ingest project charters and query capacity via MCP clients connected to Kaneo `/api/mcp`. Because `@kaneo/plugin-sdk` v0.1.0 (`v2.50.0`) has no MCP tool registration hook (`docs/kaneo-host-inventory.md` §4), AI clients cannot natively read or write plugin primitives (`planDays`, worklogs, time-off, pivot queries).

**Cost of doing nothing:** Teams revert to external spreadsheets for actual mandays reconciliation, monthly burn/forecast pivots, and timesheet exports, leaving Kaneo with stale effort data.

## What Changes

This change evolves `kaneo-plugin-agile` through **three composable primitives** plus a separated Kaneo Core SDK contract:

1. **Multi-User Daily Worklog Primitive (`(task, userId, date) -> actualDays, note, isBlocker`)**
   - Extend `TaskEffortDocument` additively with `worklogs?: Record<string, Record<string, WorklogEntry>>` (`date -> userId -> entry`) and `planUpdatedAt?: string | null` (using a shared `getEffectivePlanUpdatedAt(doc)` helper that preserves `null` on worklog-first tasks). Legacy V1 `dailyLogs[date]` records synthesize on both read and write under `entry.updatedBy || "unassigned"`; V2 writes materialize legacy `dailyLogs[date]` before concurrency checks, backfill `planUpdatedAt` on legacy documents, and remove persisted `dailyLogs[date]` so multi-user sums `> 3.0d` remain valid.
   - Add guarded per-user worklog routes (`PUT` and `DELETE /api/plugins/kaneo-plugin-agile/projects/:projectId/tasks/:taskId/worklogs/:date/:userId`) enforcing self-or-admin authorization and per-entry concurrency (`expectedEntryUpdatedAt`), while preserving V1 `PUT/PATCH /daily/:date` as `actorId` aliases (supporting decoupled `expectedPlanUpdatedAt` + `expectedEntryUpdatedAt` atomically on `PUT /daily/:date`).
   - Follow-up work on completed (`Done`) tasks logs mandays on the new date natively without adding custom status states.

2. **Hybrid Timeline & Worklog + Expandable Person Capacity (`agile-timeline` + workspace page `timeline-worklog`)**
   - Upgrade `agile-timeline` (project view) and add a workspace-level `timeline-worklog` page sharing the hybrid engine:
     - **Customizable left table (`Columns & Hierarchy` popover):** configurable grouping (`Story`, `Project › Task › Subtask` in workspace scope, `Assignee › Task`, `Flat`), tree depth (`L1`/`L2`/`L3`), and column visibility toggles (`Status`, `Assignee`, `Tags / Labels`, `Logged / Estimate`, `Remaining (d)`, `Start – Due Dates`) in fixed semantic order.
     - **Zoomable hybrid time axis (`Day` ↔ `Week` ↔ `Month`):** `Day` zoom (`14` scrollable days) overlays clickable numeric worklog cells atop a non-interactive dashed schedule span; `Week` and `Month` zoom render interactive Gantt bars with actual-logged fill, drag/resize handles, and parent roll-up brackets.
     - **Expandable Person Capacity (`Day` zoom):** docks below the timeline and expands (`⤢ Expand Capacity View`) into a full-viewport `Day`-granular view sharing project/member/tag filters, with expandable member rows revealing contributing cross-project tasks, `OFF` time-off cells, editable cells for self/admin, and read-only inspection for non-admin viewers of teammates.

3. **Generic Pivot & Saved Views Engine (`scrum-dashboard` evolved to `Pivot Reports`)**
   - Upgrade `scrum-dashboard` into a Filter + Pivot Matrix + Flat Worklog reporting workspace while preserving operational weekly KPIs, Leave Approval Queue, and active blockers (with decoupled operational-week vs pivot time-off queries):
     - **Display modes:** `pivot` (`Rows × Columns × Metrics`) and `flat_worklog` (monthly timesheet ledger + formula-safe RFC-4180 `Export CSV`).
     - **Validated axes & metrics:** `Rows` (`assignee`, `project`, `project_task`, `label`, `status`), `Columns` (`label`, `month`, `week`, `project`, `none`), and `Metrics` (`logged`, `estimate`, `remaining`, `timeoff`, `capacity_delta`, `unscheduled`, `overdue`) with schema-enforced axis compatibility, top-level `inheritParentLabels` (default `true`), and task-level `filters.labelNames`.
     - **Workspace Label normalization (by `label.name`):** Hydrates workspace label records once via `GET /label/workspace/:workspaceId`, aggregates label attachments by normalized `label.name`, supports `labelFilter.names` subset selection, and applies deterministic `primary_first` attribution so row totals never double-count logged mandays.
     - **Single-document Shared Views + Browser-Local Personal Views:** Persist up to `30` shared workspace views (`<= 64 KB`) in one workspace storage document (`config:saved-views`, matching V1's `config:approvers` pattern) behind guarded `/workspaces/:workspaceId/views` routes, store personal presets in browser `localStorage`, and ship `3` code-defined read-only virtual starter tabs.

4. **Separated Kaneo Core `@kaneo/plugin-sdk` + `/api/mcp` Extension Contract (`plugin-mcp-sdk-contract`)**
   - **External Kaneo Core SDK Contract (separate Core repository change):** Specify optional version-gated `kaneo.registerMcpTool?(def)` (`mcpToolsVersion: 1`) on `ServerContext` (supporting `mcpNamespace` with Core namespace collision protection, `resourceBindings`, `permissions`, `ctx.isWorkspaceAdmin`, and caller-RBAC-scoped `ctx.core` read methods) documented in `docs/kaneo-core-mcp-sdk-contract.md`.
   - **Plugin Implementation (in this repo, version-gated feature detection):** Register 5 generic primitive tools (`agile_set_effort`, `agile_log_work`, `agile_list_worklogs`, `agile_set_timeoff`, `agile_run_pivot`) plus `GET /workspaces/:workspaceId/mcp-status` and the `plugin-settings` status card; on Kaneo `v2.50.0` hosts lacking compatible `registerMcpTool` v1 support, the plugin boots with zero errors and keeps all HTTP/UI surfaces operational.

## Capabilities

### New Capabilities

- `plugin-mcp-sdk-contract`: Defines the external Kaneo Core `@kaneo/plugin-sdk` + `/api/mcp` `registerMcpTool` contract and `kaneo-plugin-agile`'s 5 generic primitive MCP tools (`agile_set_effort`, `agile_log_work`, `agile_list_worklogs`, `agile_set_timeoff`, `agile_run_pivot`).

### Modified Capabilities

- `effort-and-rollup`: Extends authoritative effort storage and guarded REST APIs additively to multi-user daily worklogs (`(task, userId, date)`) with self-or-admin authorization, decoupled plan/worklog concurrency, V1 `dailyLogs` read synthesis, and `upsertTaskEffort` preservation.
- `agile-timeline-forecast`: Evolves `agile-timeline` and adds workspace page `timeline-worklog` as a hybrid zoomable Timeline + Worklog surface (`Day` numeric cells over non-interactive schedule spans ↔ `Week`/`Month` Gantt bars) with `Columns & Hierarchy` controls and an expandable `Day`-zoom Person Capacity & Workload view.
- `scrum-pm-dashboard`: Evolves `scrum-dashboard` (`Pivot Reports`) into a generic Filter + Pivot Matrix + Flat Worklog engine with single-document shared Saved Views (`config:saved-views`), browser-local personal presets, workspace label normalization by `label.name`, `labelFilter.names` subset selection, parent label inheritance, `primary_first` double-count prevention, explicit `Unscheduled`/`Overdue`/`Beyond Window` buckets, and RFC-4180 CSV export.

## Impact

- **Affected Surfaces (`.factory/prototype/kaneo-agile/scope.json` & Doop `59kRFGSXhY` `V3 · Granular Primitives`):**
  - `agile-timeline` + new workspace page `timeline-worklog` (Hybrid Day Zoom, Timeline Week/Month Zoom, Expanded Capacity Day View, Columns & Hierarchy popover)
  - `scrum-dashboard` (`Pivot Reports`: Capacity by Label, Monthly Burn & Forecast, Monthly Timesheet, Save Pivot View modal)
  - `daily-update-modal` (full standup modal + compact `Log Work` cell popover), `task-effort-panel` (per-user daily worklog breakdown), `timeoff-modal`, and `plugin-settings` (Plugin MCP Tools status card)
- **Affected Plugin Server Routes & Storage (`src/server/`, mounted at `/api/plugins/kaneo-plugin-agile`):**
  - Additive `worklogs[date][userId]` + `planUpdatedAt` inside existing `task:project:${projectId}:task:${taskId}` documents (existing `src/server/events.ts` automatically migrates/deletes whole task documents on `project.moved`, `task.moved`, and `task.deleted`).
  - One workspace-scoped key `config:saved-views` (`<= 30` shared views, `<= 64 KB`, untouched by `project.moved`).
  - New guarded Hono routes:
    - `PUT / DELETE /projects/:projectId/tasks/:taskId/worklogs/:date/:userId`
    - `GET / POST /workspaces/:workspaceId/views`, `PUT / DELETE /workspaces/:workspaceId/views/:viewId`
    - `GET /workspaces/:workspaceId/mcp-status`
- **External Dependency (Separate Kaneo Core Change):**
  - `@kaneo/plugin-sdk` + `/api/mcp` host hook changes live in the Kaneo Core repository (`docs/kaneo-core-mcp-sdk-contract.md`); `kaneo-plugin-agile` compiles and runs on Kaneo `v2.50.0` via version-gated runtime feature detection.
- **Expected File Scope in `jinear`:** See `design.md` `## Detailed Implementation Plan` (10 created, 19 modified; `src/shared/capacity.ts`, `src/shared/timeline-math.ts`, `src/server/events.ts`, `src/web/components/project-tree-view.tsx`, and `vendor/` remain untouched).

## Non-Goals (Explicit Exclusions)

- **No standalone companion MCP server:** MCP exposure goes solely through Kaneo Core's `/api/mcp` via `@kaneo/plugin-sdk` extension (and authenticated HTTP REST on `/api/plugins/kaneo-plugin-agile/*`).
- **No hardcoded org-specific Work Categories entity or `cat:*` prefix convention:** Use native Kaneo workspace Labels + explicit `labelFilter.names` subset selection in Saved Views.
- **No duplicate cell status machine (`Planned / Progress / Done / Reopen / Blocker / WAIT`) or `Reopen` state:** Task workflow status stays native in Kaneo Core; worklog cells store numeric mandays, optional note, and optional blocker flag.
- **No multi-level HRIS leave approval chain:** Preserve V1's 1-step `Waiting Approval -> Approved / Rejected` with Open Trust default and Admin approver lock.
- **No custom KQL query language or 2-way Jira sync engine:** Typed interactive filters and Saved Views JSON suffice; external ingestion runs via MCP clients.

## Six-Lens Shootdown

- **Contrarian / YAGNI:** Excludes speculative org-specific abstractions (`Reopen`, duplicate cell statuses, Work Categories CRUD, `labelFilter.prefix`, `split_equal`, `Label › Task` timeline grouping, column reordering, server-side personal-view storage, redundant Settings Saved Views UI, and `PATCH /worklogs`). Pivot math lives in one pure TypeScript module (`src/shared/pivot.ts`) reused by browser pivots and `agile_run_pivot`.
- **Cost, quota and token economics:** Browser hydration caches each project atomically (`10`-project initial batch × up to `3` calls + `6` workspace calls ≈ `36` cold-load requests; skipping `/task-relation` on `<= 1` task and `/summary` on `0` tasks; `4`-way semaphore; `429` retry suppression), fetching strictly delta projects on filter changes or `Load remaining (+10)` (`~66` requests) to stay within Kaneo's `100 req / 60s` rate limit. `savedViewConfigSchema` bounds filter arrays and `<= 732d` spans; `agile_run_pivot` caps output at `200` rows × `50` columns while returning complete accessible-scope `fullTotals`.
- **UX and developer ergonomics:** `labelFilter.names` + `primary_first` attribution prevent double-counting across multi-tag workspaces; non-interactive `Day`-zoom schedule backdrops prevent tap-vs-drag collisions on 1-day tasks and `390px` screens; constraining `CapacityFullView` to `Day` zoom keeps daily drill-downs distinct from weekly/monthly `Pivot Reports`.
- **Migration and compatibility:** Legacy V1 `dailyLogs[date]` synthesize under `entry.updatedBy || "unassigned"` and retire per upgraded date on V2 write; `upsertTaskEffort` preserves `worklogs`; single-doc `config:saved-views` avoids key-list truncation; version-gated feature detection preserves Kaneo `v2.50.0` compatibility.
- **Observability:** Storage truncation (`>1,000` keys), incomplete workspace scope (`>10` unloaded or `403` projects), `±365d` time-off clamping, and MCP `200×50` caps propagate explicitly into `PivotResult.warnings`, UI banners, and CSV export notices, suppressing affirmative `Free` hints when workspace scope is incomplete or filtered.
- **Long-term debt:** Isolating the external Core MCP contract in `docs/kaneo-core-mcp-sdk-contract.md` and `src/server/mcp-tools.ts` (behind `mcpToolsVersion === 1`) bounds rework when Core ships; keeping `agile-tree` (`project-tree-view.tsx`) untouched preserves V1 parity.

## Alternatives Weighed

- **Early org-specific V2 draft (Doop `59kRFGSXhY` Page 1):** Rejected by the product owner for overfitting one organization's spreadsheet workflow instead of composing generic primitives.
- **Keeping `(task, date)` single-user daily logs (V1 schema unchanged):** Rejected by the product owner in favor of additive `(task, userId, date)` worklogs so collaborators can log mandays on the same task and date without overwriting attribution.
- **Splitting Pillar 1 into a separate release or deferring runtime `src/server/mcp-tools.ts` / `/mcp-status` / Settings card:** Evaluated during design review; the product owner explicitly elected to deliver all three primitives and the version-gated 5-tool MCP adapter + `/mcp-status` + Settings diagnostics card in one change (to be developed and verified end-to-end alongside a local Kaneo Core build), while adopting single-document `config:saved-views` + browser `localStorage` personal presets.
- **Server-partitioned `view:shared:*` / `view:personal:*` CRUD vs single-document `config:saved-views` + `localStorage` personal views:** Adopted single-document `config:saved-views` (`<= 30` shared views, `<= 64 KB`) + browser-local personal presets, eliminating cross-user personal-view storage keys and privacy-oracle edge cases while reusing V1's `config:approvers` pattern.
