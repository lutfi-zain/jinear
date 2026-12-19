# Proposal: kaneo-agile-plugin-v1

- Author: Engineering Team
- Date: 2026-12-18

## Why

Teams running multi-role agile workflows (Project Manager, Scrum Master, and Developer) on self-hosted Kaneo builds with `@kaneo/plugin-sdk` (`usekaneo/kaneo` `main` / `nightly`, verified at commit `b589f20c07c3c2ffcd3938d0abf93b3403dcef59`, package version `2.50.0`) currently lack Story-to-sub-task hierarchy roll-ups, day-level timeline planning, workload forecasting, Man-days (`Plan` / `Actual`) effort tracking, and leave capacity deductions. Sub-tasks linked via Kaneo task relations render as flat sibling rows alongside Parent Stories, requiring manual calculation outside Kaneo during backlog refinement and daily standups.

Doing nothing leaves Scrum Masters without day-by-day standup notes or overload signals, forces Developers to navigate flat sub-task queues without inline effort controls, and risks double-counting or missing capacity bottlenecks for Project Managers during manual planning.

## What Changes

Implement an official-SDK Kaneo plugin (`kaneo-plugin-agile`, plugin ID `agile`, `engines.kaneo: ">=2.50.0 <3"`) across all seven prototype surfaces in `.factory/prototype/kaneo-agile/scope.json` and Doop canvas `kXDsJpdFE4`:

- **Two project views inside Kaneo's native Display menu (`projectViews`):**
  - `agile-tree` (`project-tree`): Collapsible Parent Story to Sub-task tree preserving native Board/List/Calendar workflows with deterministic Story roll-ups and native Task Detail Sheet launch.
  - `agile-timeline`: Day/Week/Month zoomable schedule usable alongside or superseding built-in `@kaneo/gantt` (when operators disable `@kaneo/gantt`), adding Story/Assignee grouping, an Unscheduled tray, direct bar move and edge resize (`startDate`/`dueDate`), sub-task day-cell standup updates, and an aligned Dynamic Workload Forecast strip with an overridable inline leave-conflict banner (`Skip leave days` / `Lewati hari cuti`, `Keep anyway` / `Tetap simpan`).
- **Task Detail Sheet panel & Daily Update Modal (`taskPanels`):**
  - Registers `effort-log` (`task-effort-panel`) inside the `896px` Task Detail Sheet and opens `daily-update-modal` from Tree rows, Timeline sub-task day cells, or the Task Effort Panel for editing `Plan (d)`, daily `Actual (d)`, status, standup notes, and blocker flags, while displaying read-only Story roll-ups and triggering opt-in one-way mirroring to numeric Custom Fields.
- **Workspace Scrum & PM page & Command Palette (`pages`, `commands`):**
  - `scrum-dashboard`: Multi-project Story health, weekly team capacity bars and rebalance hints (with partial-scope safeguards), active blocker feed, 1-click Leave Approval Queue (`Antrean Cuti` in `id-ID`), operational KPIs, and `⌘K` jump commands to `Scrum & PM Dashboard`, `Agile Tree`, and `Agile Timeline`.
- **Time-off / Leave Capacity & Workspace Settings (`settingsPanel`):**
  - Registers `plugin-settings` under **Settings → Workspace → Plugins** and opens `timeoff-modal` (`Record Time-off` / `Catat Cuti` in `id-ID`) from the Timeline Forecast Strip, Scrum Dashboard, or Settings for member `Full Day` / `Half Day` leaves and admin-managed `Workspace Holiday` records.
  - Enforces 1-step `Waiting Approval -> Approved / Rejected` decisions (Open Trust default for `task:update` members plus atomic Workspace Admin `Restrict Leave Approvers` — `Batasi Penyetuju Cuti` in `id-ID` — stored with `approverUserIds`), configurable working days/capacity (`1.0d/day`, `5.0d/wk`), and opt-in Custom Field mirroring (`mirrorCustomFields`).
- **Local Kaneo Sandbox for manual browser QA (`dev/local-kaneo/`):**
  - Containerized PostgreSQL + pinned `ghcr.io/usekaneo/kaneo:nightly-b589f20` Compose setup (Podman Compose and Docker Compose compatible), automated multi-user anonymized `Kaneo Lab` / `MED` seed script, and `kaneo plugin check` gate enabling end-to-end browser QA alongside automated Vitest tests.

This change introduces **no breaking changes** to Kaneo Core APIs, database tables, or native `Board`/`List`/`Calendar` views.

## Capabilities

### New Capabilities

- `effort-and-rollup`: Workspace-scoped `kaneo.storage(workspaceId)` effort and daily log persistence (`Plan (d)`, `Actual (d)`, standup notes, blockers), iterative bottom-up Story roll-ups from `subtask` relations with lowest `number`/`id` cycle breaking, Zod-validated and guard-protected Hono REST routes (including `POST .../summary/batch` lookup fallback past `1,000` stored keys), `project.moved`/`task.moved`/`task.deleted` lifecycle sync, opt-in one-way write-through Custom Field mirroring on explicit web saves, `task-effort-panel`, and `daily-update-modal`.
- `project-tree-view`: Collapsible Story-to-Sub-task `projectViews` extension (`agile-tree`) preserving native toolbar controls, showing inline Story progress (`Plan / Actual (done/total)`), supporting `>= 44px` mobile quick-log actions, and covering all `project-tree` lifecycle states.
- `agile-timeline-forecast`: Interactive Day/Week/Month `projectViews` extension (`agile-timeline`) with Story/Assignee grouping, Unscheduled tray, direct Move/Resize date updates keeping existing `Plan (d)` invariant via 3-tier remainder-safe spread, sub-task day-cell standup updates, overridable inline leave-conflict confirmation, and an aligned bottom Dynamic Workload Forecast strip.
- `timeoff-and-capacity`: Member leaves (`Full Day`, `Half Day` at `timeoff:${startYear}-${startMonth}_${id}`) and admin-isolated `Workspace Holiday` records (`holiday:${holidayId}`), 1-step Open Trust / Restricted Mode RBAC approval, proportional daily/weekly capacity computation, `timeoff-modal`, and atomic `plugin-settings` governance.
- `scrum-pm-dashboard`: Workspace sidebar `pages` dashboard (`scrum-dashboard`) and immediate `⌘K` commands delivering 4 operational KPIs, throttled multi-project bundle hydration with partial-scope isolation, team capacity overload/buffer hints, 1-click pending leave approvals, active blocker standup feed, and `390px` mobile parity.

### Modified Capabilities

None — `openspec/specs/` contains no baseline living specifications in this repository.

## Impact

- **Plugin Package (`kaneo-plugin-agile`):** Root `package.json`, `package-lock.json`, `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`, `src/{index,server,web}.ts(x)`, `src/shared/**`, `src/server/**`, `src/web/**`, prefixed Tailwind v4 CSS (`prefix(agile)`), and unit/component tests under `tests/**`.
- **Vendored Kaneo Dependencies & Inventory Sync:** Because `@kaneo/plugin-sdk` and `@kaneo/config` return HTTP `404` on npm, reproducible `.tgz` tarballs are built from `usekaneo/kaneo` commit `b589f20c07c3c2ffcd3938d0abf93b3403dcef59` (`2.50.0`) into `vendor/` and wired via `package.json` `devDependencies` + `overrides`, while syncing `docs/kaneo-host-inventory.md` with verified `b589f20c` DTOs and endpoints.
- **Host Integration Boundaries:** Uses verified `@kaneo/plugin-sdk` hooks (`usePlugin`, `usePluginApi`, `useKaneoApi`, `useProjectView`, `useTasks`, `useTask`, `useProject`, `useUpdateTask`, `useToast`, `usePreferences`, `useCurrentUser`, `useT`, `useNavigate`, `useOpenTask`), `kaneo.guard.{workspace,project,task}`, and `WeekStartControl`. Built-in `@kaneo/gantt` can be disabled in `kaneo.config.ts`.
- **UI & Design Alignment:** Enforces `DESIGN.md` monochrome Light/Dark tokens (`@kaneo/plugin-sdk/theme.css`), `@kaneo/plugin-sdk/ui` primitives, `docs/kaneo-host-inventory.md` shell geometry, all 7 `scope.json` surfaces (`31` lifecycle states across `en-US` and `id-ID`), and Doop canvas `kXDsJpdFE4`.
- **Local Test Environment:** `dev/local-kaneo/` Compose setup (`postgres:16-alpine` + pinned `ghcr.io/usekaneo/kaneo:nightly-b589f20`), automated multi-user `Kaneo Lab` / `MED` seed script, and browser QA walkthrough checklist.

## Goals and Non-Goals

- **Goals:**
  - Ship a self-contained `@kaneo/plugin-sdk` package (`engines.kaneo: ">=2.50.0 <3"`) passing `kaneo-plugin build` (zero unprefixed Tailwind utility selectors, empty runtime `dependencies`, isolated `dist/web/` assets) and `kaneo plugin check`.
  - Compute Parent Story effort/date roll-ups deterministically from child `subtask` relations (`sourceTaskId` parent -> `targetTaskId` child) without storing duplicate parent totals.
  - Persist Timeline Move/Resize schedule updates to native Kaneo `startDate`/`dueDate` while preserving existing `Plan (d)` via 3-tier remainder-safe spread and keeping logged `Actual (d)` dates intact.
  - Enforce 1-step Open Trust (`task:update`, blocking `Viewer` `HTTP 403`) plus optional atomic Admin approver restriction and `workspace:manage_settings`-isolated holidays, deducting capacity only once `Approved`.
  - Verify end-to-end workflows manually in a local Kaneo browser instance across desktop (`1440px`), mobile (`390px`), and Light/Dark themes.
- **Non-Goals (Explicit V1 Exclusions):**
  - **No Kaneo Core fork or patch:** Native `Board`, `List`, and `Calendar` buttons stay inside Kaneo's `Display` popover, and `/api/mcp` is untouched.
  - **Zero standalone companion MCP server in V1:** Built-in Kaneo MCP reads opt-in mirrored numeric Custom Fields and `subtask` relations directly; plugin REST endpoints accept `KANEO_API_KEY` without running a separate MCP server process.
  - **No multi-level HRIS approval chain:** Restricted to a single 1-step `Waiting Approval -> Approved / Rejected` state machine.
  - **Exclude legacy `Laju` prototype canvas (`mOc_2gW1Ay`):** Standalone exploratory canvas outside this Kaneo plugin scope.

## Six-Lens Shootdown

- **Contrarian / YAGNI:** Mounts strictly on official SDK slots rather than rebuilding task CRUD or filters; computes Parent Story roll-ups dynamically without stored Story totals; keeps Custom Field mirroring opt-in (`false` default) and triggered only on explicit web saves; omits multi-tier HRIS chains and a separate V1 MCP server; and avoids cross-project workspace `/dashboard` routes in favor of per-project `guard.project` summaries plus workspace time-off reads.
- **Cost, quota and token economics:** Single-project views reuse Kaneo's shared task/project queries alongside `GET /task-relation/project/{projectId}` and `GET /api/plugins/agile/projects/:projectId/summary` (falling back to `POST .../summary/batch` only if `truncated: true`). Workspace `scrum-dashboard` bounds per-project `[summary, tasks, relations]` bundles to `4` concurrent calls across up to `25` active projects by default (`Load remaining` + partial-scope guard above `25`), keeping browser sessions exempt from Kaneo's `100 req / 60s` API-key rate limit and performing Custom Field mirror writes only on explicit user effort/daily updates. Zero LLM quota is consumed.
- **UX and developer ergonomics:** Retains native search, filters, and Task Sheets while distinguishing `WAIT` vs hatched `LEAVE` (`CUTI` in `id-ID`) / `HALF` (`CUTI ½` in `id-ID`), gating conflicting schedule changes behind an overridable inline banner (`Skip leave days` / `Keep anyway`), keeping `Plan (d)` stable on resize, and providing a repeatable loopback QA sandbox.
- **Migration and compatibility:** Partitioned keys (`task:project:${projectId}:task:${taskId}`, `timeoff:${startYear}-${startMonth}_${id}`, `holiday:${holidayId}`, `config:approvers`) fit Kaneo's `1,000`-key list ceiling; `project.moved` migrates in `1,000`-key batches under sorted per-task locks preserving newer timestamps; `task.moved`/`task.deleted` hold per-task locks while `kaneo.guard.task` (`projectParam`) and `expectedUpdatedAt` reject mismatched or stale writes; single-process deployment is assumed for in-process locks; and `engines.kaneo: ">=2.50.0 <3"` aligns runtime contracts with `b589f20c`.
- **Observability:** Returns structured Zod `400`, RBAC `403`, missing/disabled `404`, and `409` concurrency/state errors alongside structured `kaneo.log` diagnostics and explicit truncation banners whenever `1,000`-key caps trigger, while UI views render isolated recoverable `error` retry banners.
- **Long-term debt:** Manual vendor tarball refreshes apply until `@kaneo/plugin-sdk` and `@kaneo/config` publish to npm; mirrored native Custom Fields remain stale after REST (`KANEO_API_KEY`) updates or concurrent multi-tab sibling edits until the next web effort edit.

## Alternatives Weighed

- **Unified Agile Hub Page (Bypass `Display`):** Rejected because duplicating Search/Filter chrome inside a custom page crowds headers and breaks navigation familiarity.
- **Minimal Timeline MVP Only:** Rejected because it omits workspace-wide Scrum/PM health, multi-project team capacity, and pending leave queues.
- **V1 Standalone Companion MCP Server (`stdio`):** Deferred beyond V1 so built-in Kaneo MCP handles mirrored Custom Fields and relations while plugin REST endpoints remain `KANEO_API_KEY`-ready.
- **Two-Way Custom Field Sync:** Rejected due to Story roll-up and daily standup overwrite races; opt-in one-way write-through on web saves keeps `kaneo.storage(workspaceId)` authoritative.
- **Custom Kaneo RBAC Permission (`leave:approve`) & Cross-Project Workspace `/dashboard` Route:** Both ruled out by Kaneo SDK limits (fixed 4-resource RBAC actions; `ServerContext` lacks `kaneo.api` so workspace routes cannot enforce `guard.project` ACLs), resolved via atomic `config:approvers` + per-project `guard.project` hydration.
