# `kaneo-plugin-agile` (`agile`)

Hybrid Native-First Agile Suite for self-hosted Kaneo (`>=2.50.0 <3`, verified on `usekaneo/kaneo` `b589f20c` / `v2.50.0`):

- **Hierarchical Story Roll-ups & Man-days** (`Plan (d)` / `Actual (d)` / daily standups / blockers)
- **Project Views**: `agile-tree` and `agile-timeline` (with Forecast Strip & Unscheduled Tray)
- **Task Sheet Panel**: `effort-log` (`task-effort-panel`) + `daily-update-modal`
- **Workspace Page**: `scrum-dashboard` (4 KPIs, proportional weekly capacity, active blockers, `Leave Approval Queue`)
- **Workspace Governance**: `timeoff-modal` (1-step `Waiting Approval` -> `Approved` / `Rejected`, Open Trust or Admin-locked approvers) & `plugin-settings`

---

## SDK Vendoring & Build Rules

`@kaneo/plugin-sdk` and `@kaneo/config` are not published to npm yet. Both packages are vendored directly from `usekaneo/kaneo` commit `b589f20c07c3c2ffcd3938d0abf93b3403dcef59`:

```bash
node scripts/vendor-kaneo-sdk.mjs
npm install --ignore-scripts
npm run typecheck
npm run test
npm run build   # runs kaneo-plugin build
```

### Package Layout & Isolation
- `vendor/kaneo-plugin-sdk-0.1.0-b589f20c.tgz` & `vendor/kaneo-config-0.1.0-b589f20c.tgz` (pinned via `devDependencies` + `overrides`)
- `src/index.ts` (`"."` -> `definePlugin`)
- `src/server.ts` (`"./server"` -> `defineServer`), `src/server/{settings,storage,routes,events}.ts`
- `src/web.tsx` (`"./web"` -> `defineWeb`), `src/web.css`, `src/web/{translations,hooks/*,components/*}`
- `src/shared/{dates,schemas,rollup,timeline-math,capacity}.ts`
- Runtime `dependencies` stays `{}`; React, React Query, and `react-dom` are externalized; `./web` assets compile to `dist/web/` with zero server code/secrets; all Tailwind v4 utilities use `prefix(agile)` with no preflight.

---

## Domain Invariants

- **Bottom-Up Story DAG Roll-ups (`computeStoryRollups`):** Any task with `>= 1` `subtask` child is structurally a Parent Story. Cycles are broken iteratively by promoting the lowest `(number ?? Infinity, id)` node and severing re-entry edges. Diamond/multi-parent paths deduplicate reachable leaf descendants per Story node; parent `planDays`, `actualDays`, `completedCount`, `totalCount`, `[spanStartDate, spanDueDate]`, and `hasActiveBlocker` are computed strictly from leaf descendants.
- **Proportional Capacity (`effectiveCap`):**
  `effectiveCap = (isNonWorkingDay || isWorkspaceHoliday) ? 0 : max(0, dailyCapacityDays - maxApprovedLeaveDeduction)`
  - `Waiting Approval` (`waiting_approval`) and `Rejected` (`rejected`) leaves deduct `0`.
  - Overlapping `Approved` leaves do not stack beyond `100%` (`full_day = dailyCapacityDays`, `half_day = 0.5 * dailyCapacityDays`, taking the maximum).
- **Remainder-Safe 3-Tier Daily Spread (`distributePlanDaysOverSpan`):**
  Scalar `planDays` is distributed at read time in centi-day (`0.01d`) units across `[startDate..dueDate]` using Tier 1 (`available working`: matches `workingDays`, excludes holidays and `approved` `full_day` leaves), Tier 2 (`span working`), or Tier 3 (`all calendar days`), placing `+0.01` remainders on earliest eligible days so the sum equals `planDays`.
- **Leave-Conflict Rules (`skipLeaveDates`):** `Approved` `full_day` leaves and `Workspace Holiday` spans trigger `leave-conflict` (`Skip leave days` / `Keep anyway`), whereas `half_day` and `waiting_approval` leaves never block drops/moves/resizes.

---

## Server Routes, Storage Keys & Concurrency

All plugin routes mount under `/api/plugins/agile/...` (avoiding Kaneo's reserved prefixes `assets`, `data`, `workspace`, `webhooks`), accept browser cookies or `Authorization: Bearer $KANEO_API_KEY` (`100 req / 60s` sliding API-key rate limit), and serialize mutations through per-entity in-process mutexes (single Node API worker assumption).

- `GET /projects/:projectId/summary` (`project:read`) — scans `task:project:${projectId}:task:` (`limit: 1000`, `truncated: true` + `kaneo.log.warn` at `1,000`)
- `POST /projects/:projectId/summary/batch` (`project:read`) — hydrates up to `200` task IDs directly via `storage.get()`
- `PUT /projects/:projectId/tasks/:taskId/effort` (`task:update`, `expectedUpdatedAt` `HTTP 409`)
- `PUT /projects/:projectId/tasks/:taskId/daily/:date` (`task:update`, strict calendar date, `expectedUpdatedAt` `HTTP 409`)
- `PATCH /projects/:projectId/tasks/:taskId/daily/:date` (`task:update`, mutex-clamped `[0, 3]`)
- `GET /workspaces/:workspaceId/timeoff?from=&to=` (`workspace:read`, `±366d` cushion, `timeoff:${YYYY-MM}_${id}` month-prefix scan)
- `POST /workspaces/:workspaceId/timeoff` (`workspace:read, task:update`)
- `POST /workspaces/:workspaceId/timeoff/:leaveId/decision` (`workspace:read, task:update`, checks `403` **before** `404`/`409`)
- `DELETE /workspaces/:workspaceId/timeoff/:leaveId` (`workspace:read, task:update`)
- `POST /workspaces/:workspaceId/holidays` (`workspace:manage_settings`)
- `DELETE /workspaces/:workspaceId/holidays/:holidayId` (`workspace:manage_settings`)
- `GET /workspaces/:workspaceId/approvers` (`workspace:read`) & `PUT /workspaces/:workspaceId/approvers` (`workspace:manage_settings`, `config:approvers`)

---

## Web Foundation, Settings & Custom Field Mirroring

- **CSS Isolation (`src/web.css`):** Uses Tailwind v4 with `prefix(agile)`, zero Preflight, `@custom-variant dark (&:is(.dark *));`, and `.agile-hatch-leave` for hatched leave cells.
- **Settings Panel (`settingsPanel`):** Exposes declarative `workingDays`, `dailyCapacityDays`, and `mirrorCustomFields` (`false` default), plus `Restrict Leave Approvers` (non-Viewer member picker), `Workspace Holidays` CRUD, and `+ Add Time-off`.
- **Opt-In One-Way Custom Field Mirror (`mirrorCustomFields`):** When enabled, explicit web effort/daily saves serialize per-project in-tab via `useKaneoApi()`, deduplicate `"Agile Plan (d)"` / `"Agile Actual (d)"` (`type: "number"`), and write two-decimal totals (`"2.00"`) for the edited leaf and its full ancestor Parent Story closure. Missing fields with `updateProjects === false` emit a single `403` toast per session without failing plugin storage.

---

## Project Tree, Task Effort Panel & Daily Update Modal

- **Project Tree (`agile-tree`):** Displays hierarchical `subtask` DAGs with rolled-up `Plan (d)`, `Actual (d)`, completion counts, and blocker badges. Empty projects show `Open Board to add tasks`; leaf rows expose `+0.5d` quick-log and `Log Today` (hidden for `Viewer` / `capabilities.updateTasks === false`).
- **Task Effort Panel (`effort-log`):** Mounts inside Kaneo's `896px` Task Sheet drawer. Parent Stories render read-only roll-ups (plus a legacy-effort notice if prior direct effort exists); leaves allow editing `Plan (d)`, `+0.5d`, and opening `Daily Update`.
- **Daily Update Modal (`daily-update-modal`):** Combines status (`useUpdateTask()`), `Plan (d)`, daily `Actual (d)`, standup note, and blocker toggle in one dialog, advancing tracked `record.updatedAt` on `PUT .../daily/:date` success so retrying failed status changes avoids `409 Conflict`.

---

## Agile Timeline, Forecast Strip & Time-off Modal

- **Agile Timeline (`agile-timeline`):** Registers `scope: "schedule"`, `display: WeekStartControl`, and `countsTask` (`startDate || dueDate`). Supports `Day` (`14d`), `Week` (`8w`), and `Month` (`6m`) scales, `Story` and `Assignee` grouping, an `Unscheduled` tray (`Schedule Today` `[today, today]`), drag/drop & edge resize, `leave-conflict` (`Skip leave days` / `Keep anyway`), and a bottom `Forecast` strip computed from `allTasks`.
- **Time-off Modal (`timeoff-modal`):** Supports Create and Detail/Approval modes with live Before -> After weekly capacity diffs, `Open Trust` vs `Restricted Mode` enforcement, and 1-step `Waiting Approval` -> `Approved` / `Rejected` transitions.

---

## Scrum & PM Dashboard & `scope.json` Surface Mapping

- **Scrum & PM Dashboard (`scrum-dashboard`):** Hydrates up to `25` active projects (`4` concurrent) + workspace time-off separately, displaying `Story Completion`, `Effort Plan vs Actual`, `Effective Team Capacity`, `Attention Needed`, `Leave Approval Queue` (`leave-queue`), `Active Blockers`, and `Partial workspace scope` isolation when incomplete.

### 7 Surfaces / 31 Lifecycle States (`scope.json`)
1. `project-tree` (`agile-tree`): `loading`, `empty`, `filtered-empty`, `populated`
2. `agile-timeline` (`agile-timeline`): `loading`, `empty`, `filtered-empty`, `populated`, `leave-conflict`, `error`
3. `scrum-dashboard` (`scrum-dashboard`): `loading`, `empty`, `populated`, `partial-scope`, `error`
4. `task-effort-panel` (`effort-log`): `loading`, `leaf-editable`, `parent-readonly-rollup`, `error`
5. `daily-update-modal`: `open`, `saving`, `conflict`
6. `timeoff-modal`: `create`, `detail-waiting`, `detail-approved`, `detail-rejected`, `saving`
7. `plugin-settings` (`settingsPanel`): `loading`, `open-trust`, `restricted-mode`, `readonly`

---

## Local Kaneo Sandbox & Browser QA

Boot and seed the local Kaneo `v2.50.0` (`nightly-b589f20`) sandbox on `http://127.0.0.1:5173`:

```bash
node dev/local-kaneo/prepare-sandbox.mjs
podman compose -f dev/local-kaneo/compose.yml up -d
node dev/local-kaneo/seed-med.mjs
```

- **Plugin Check:** `kaneo plugin check --project /kaneo` -> `✓ kaneo-plugin-agile 0.1.0` passed startup checks.
- **Browser Walkthrough (`1440×900` & `390×844`):** Verified `Scrum & PM Dashboard`, `Agile Tree` (`4` Stories, `51` sub-tasks), `Agile Timeline` (`Day`/`Week`/`Month`, `Unscheduled`, `Resize`), and `Settings → Workspace → Plugins` (`Restrict Leave Approvers`, `Workspace Holidays`, `+ Add Time-off`).
- **Live RBAC & Concurrency:** Verified `Viewer` `403`, `Annisa S.` `201` waiting leave, non-approver `403` in Restricted Mode, Owner/Admin `200` approval, and duplicate decision `409`.
- **QA Walkthrough Result: PASS**
