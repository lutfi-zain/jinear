# Kaneo Host Shell & Plugin Platform Inventory (`v2.50.0`)

Captured from inspection of a self-hosted Kaneo `v2.50.0` reference instance (dark mode at `1447x775`, plus CSS extraction across `:root` and `.dark`) and the official Kaneo plugin documentation (`https://kaneo.app/docs/core/plugins/{index,writing-plugins,reference}.md`). All instance, workspace, project, task, and user identifiers below are sanitized.

---

## 1. Host App Shell & Sanitized Route Inventory

Kaneo renders an inset application shell (`--sidebar` frame outside a `14px`-rounded `sidebar-inset` canvas with a `44px` top header).

| Surface | Sanitized Route Pattern | Layout & Interactive Inventory |
|---|---|---|
| **Workspace Home** | `/dashboard/workspace/:workspaceId` | `240px` left sidebar + inset main canvas (`44px` breadcrumb header); greeting header + `+ New task` primary button; 7-day strip; `Up next`, `Your projects` cards, and `Activity` feed. |
| **Project Board / Views** | `/dashboard/workspace/:workspaceId/project/:projectId/board` | `44px` top bar (sidebar toggle, workspace link, project switcher). Secondary toolbar: `Tasks` \| `Backlog` segmented nav, live filtered task count (e.g. `5 tasks`), `Search tasks`, `Filter`, `Display` popover. Content canvas renders active layout (`Board`, `List`, `Calendar`, or plugin views like `Gantt`). |
| **Display Popover** | In-place popover (`base-ui` `popover-popup`) | Global toggles (`Include Sub Tasks` switch, `Use project default`), 4-up layout switcher (`Board`, `List`, `Calendar`, `Gantt`), followed by view-specific `display` controls (`Sort by` + row attribute chips for Board/List; `First day of the week` select for Gantt) and `Reset`. |
| **Task Detail Sheet & Page** | `?taskId=:taskId` (slide-over) / full task route | `896px` (`max-w-4xl`) right sheet. Top bar: project key badge, `Copy task link`, `Copy task branch`, `More actions`, `Open in full page`, `Close`. Two-column split: left content (`Title`, `Description`, `Sub-tasks`, `Relations`, `Time tracking` + `Start timer`, `Resources`, `taskPanels` plugin slots, `Activity` + comment composer); right properties (`Status`, `Priority`, `Assignee`, `Labels`, `Start`, `Due date`). |
| **Settings Shell** | `/dashboard/settings/...` | Replaces main sidebar with Settings nav (`Back to Workspace`): **Account** (`Profile`, `Preferences`, `Notifications`, `Security`, `API keys`), **Workspace** (`General`, `Roles`, `Labels`, `Plugins`, `Import`), **Projects** (`<Project>`), **Administration** (`Overview`, `Users`, `Roles`, `Workspaces`, `Audit log`, `System`, `Settings`, `Webhooks`). |
| **Workspace Plugins** | `/dashboard/settings/workspace/plugins` | `max-w-2xl` (`704px`) vertical stack of plugin cards (`rounded-md border border-border bg-sidebar p-4`). Card header shows name, version badge (`0.1.0`), `Built in` info badge (if official), `Active` success badge (when enabled), enable/disable `Switch`, description, monospace package name, auto-generated `settings` fields, and custom `settingsPanel` below. |

### Sidebar Anatomy (`240px` width, `8px` padding)
1. **Top utility row:** Workspace switcher dropdown (`<Workspace>`), `Search` (`⌘K` command palette trigger), User avatar menu.
2. **Primary navigation:** `Home`, `Inbox`, `My tasks`, `Members` (`32px` height, `10px` radius, `14px` text; active item uses `--sidebar-active` + `--sidebar-active-shadow`).
3. **Projects group:** Collapsible `Projects` header with `+ Add project` action, project entries with `More` menu. *(Plugin `pages` mount in the sidebar when enabled; exact group position is unverified live because no installed plugin contributed `pages`.)*
4. **Footer:** `Invite people`, `Settings`, version link (`v2.50.0`), and light/dark `Toggle theme` switch.

---

## 2. Plugin Web Extension Points (`@kaneo/plugin-sdk/web`)

Every web contribution renders inside its own React error boundary and suspense boundary, and appears **only** in workspaces where the plugin is enabled.

| `defineWeb` Key | Host Mount Location | Props Received | UX & Layout Contract |
|---|---|---|---|
| `projectViews` | Project **Display** menu layout switch (alongside Board, List, Calendar) | `workspaceId`, `projectId` | Host renders `Tasks`/`Backlog`, search, filters, and task count above your view. Supports `scope` (`"board"` default or `"schedule"` including planned backlog tasks), `countsTask(task)` to keep the toolbar count honest, `shortcut` (single letter/digit after `v`), `icon`, and `display` (controls mounted in Display popover below layout switch). |
| `taskPanels` | Section inside Task Detail Sheet (`896px`) and full Task Page | `workspaceId`, `projectId`, `taskId` | Align heading weight (`text-md font-medium`) and vertical rhythm with `Relations`, `Time tracking`, and `Resources`. Avoid heavy boxed card chrome inside the sheet unless data density requires grouping. |
| `pages` | Workspace sidebar entry + full inset page | `workspaceId` | Renders inside `sidebar-inset` (`14px` radius). Match Settings/Home padding and `44px` top header breadcrumb rhythm. |
| `commands` | Command Palette (`⌘K`) item | `run({ workspaceId, projectId, navigate })` (`projectId` is `null` outside a project) | Must execute in `0ms` with no blocking transition. Keep titles verb-first and unambiguous. |
| `settingsPanel` | Below auto-generated settings form in **Settings → Workspace → Plugins** | `workspaceId` | Use for diagnostics, connection checks, OAuth/sync status, or custom controls that the declarative `settings` schema cannot express. Respect `704px` (`max-w-2xl`) container width. |
| `translations` | Locale dictionary consumed by `useT()` | `{ [locale]: { [key]: string } }` | Provide keys for all user-facing labels (supports `{{var}}` interpolation). |

### Web Hooks & Shared Modules
All hooks come from `@kaneo/plugin-sdk/web`:
- **Context & APIs:** `usePlugin<Settings>()` (`{ id, version, workspaceId, settings }` — secrets omitted), `usePluginApi()`, `useKaneoApi()` (both expose `.get`, `.delete`, `.post`, `.put`, `.patch`).
- **Domain state & mutations:** `useTask(taskId)`, `useTasks(projectId)`, `useProject(projectId)` (`columns` with `{ id, name, slug, isFinal }`), `useProjectView()` (`{ tasks, allTasks, isLoading, error }` — only inside `projectViews` & `display`), `useUpdateTask()` (`title`, `description`, `status`, `priority`, `assigneeId`, `startDate`, `dueDate`).
- **Host UX & navigation:** `useToast()` (`{ success, error, info }`), `usePreferences()` (`{ weekStartsOn }`), `useCurrentUser()`, `useT()`, `useNavigate()`, `useOpenTask()`.
- **Shared runtime modules (never bundled by plugin):** `react`, `react/jsx-runtime`, `react/jsx-dev-runtime`, `react-dom`, `@tanstack/react-query`. Always prefix React Query keys with your plugin ID (`[id, ...]`).

### Reference Case Study: Built-in `@kaneo/gantt` (`v0.1.0`)
Observed on the reference Kaneo `v2.50.0` instance (`/api/plugins/gantt/assets/index.css?v=0.1.0`):
1. **CSS Prefixing:** Uses Tailwind v4.3.3 with `gantt:` class prefix (`gantt:flex`, `gantt:border-border/80`, `gantt:bg-background/95`, `gantt:bg-muted/25`, `gantt:bg-primary/8`, `gantt:rounded-md`, `gantt:min-h-11` / `gantt:min-h-[44px]`).
2. **Display Menu Integration:** Mounts `WeekStartControl` inside its `display` slot (`First day of the week`).
3. **Honest Counts:** Uses `scope: "schedule"` + `countsTask` so the toolbar reports `0 tasks` when tasks have no start/due dates instead of misleadingly showing `5 tasks`.
4. **Restrained Empty State:** Quiet secondary bar (`Jump to today`, disabled when empty) above a centered, icon-free text empty state (`No scheduled tasks` + one sentence explaining how to schedule a task).

---

## 3. Server, Storage, Events & Packaging Boundaries

### Configuration vs Workspace Settings
- **Instance options (`src/index.ts`):** `definePlugin(import.meta.url, { options })` with any Standard Schema (`zod`, `valibot`, `arktype`). Configured by the operator in `kaneo.config.ts`; readable only on the server via `kaneo.options`.
- **Workspace settings (`src/server.ts`):** `defineServer(factory?, { settings, setup })`. Supported field types: `text`, `secret`, `number`, `boolean`, `select`, `multiselect`.
  - Workspace admins manage them in **Settings → Workspace → Plugins** or via `PUT /api/plugins/{pluginId}/workspace/{workspaceId}`.
  - `secret` fields are write-only (`configuredSecrets` indicates presence; never returned to the browser; send `null` to clear, omit to retain). Plugins with `required` settings without defaults cannot be enabled until filled.

### Server Context (`setup(kaneo)`)
- **`routes`:** Hono app mounted at `/api/plugins/<id>`. Protected by Kaneo session or API key auth (`c.get("userId")`). Always attach `kaneo.guard.workspace()`, `kaneo.guard.project()`, or `kaneo.guard.task()` (supports `{ projectParam }` for nested task routes and `{ resource: [actions] }` permission checks for `workspace`, `project`, `task`, `label`). Guards return `404` when the plugin is off in that workspace and populate `c.get("workspaceId")`.
- **Reserved first path segments:** Never register routes starting with `assets`, `data`, `workspace`, or `webhooks`.
- **`webhooks`:** Unauthenticated Hono app at `/api/plugins/<id>/webhooks`. Verify sender signatures/secrets manually (e.g., `timingSafeEqual`) and check `await kaneo.enabledWorkspaces()` before writing.
- **`storage(workspaceId)`:** Isolated per-plugin, per-workspace PostgreSQL-backed JSON KV store (`get`, `set`, `delete`, `list({ prefix?, limit? })`). Retained if disabled/uninstalled; deleted with workspace (or via `kaneo plugin purge`).
- **`schedule(name, cron, run)`:** UTC cron jobs (at-most-once lease per occurrence across API instances); loop over `await kaneo.enabledWorkspaces()`.
- **`on(event, handler)`:** Post-commit, read-only listeners (cannot cancel or mutate the originating write; errors are logged without breaking Kaneo).
  - **11 `PLUGIN_EVENT_NAMES`:** `task.created`, `task.status_changed`, `task.priority_changed`, `task.title_changed`, `task.description_changed`, `task.due_date_changed`, `task.assignee_changed`, `task.moved`, `task.deleted`, `comment.created`, `project.moved`.
  - **Project move rule:** Storage is workspace-scoped, so plugins storing per-project keys **must** handle `project.moved` (delivered even when only source retained storage exists) to migrate data from `fromWorkspaceId` to `toWorkspaceId`.

### Packaging & Security Boundaries
- `package.json` requires `exports["."]` plus at least one of `exports["./server"]` or `exports["./web"]`, `keywords: ["kaneo-plugin"]`, and `engines.kaneo` (e.g. `>=2.29.0 <3`, verified running `v2.50.0`).
- **Public web asset folder rule:** Kaneo serves the folder containing `./web` (e.g. `dist/web/`) at `/api/plugins/<id>/assets/` **without authentication**. Never place server code or secrets inside `dist/web/` (Kaneo refuses to load plugins whose web folder contains `.` or `./server`).
- Keep `dependencies` empty (bundle all non-shared deps), no install scripts, and no native modules.

---

## 4. Kaneo MCP & Plugin Auth Compatibility (Verified)

Verified against `https://kaneo.app/docs/core/integrations/mcp.md`, `mcp-stateless.md`, `api-reference/authentication.md`, and `core/plugins/reference.md`:

- **Core MCP transports & fixed toolset:** Kaneo exposes both a built-in stateless Streamable HTTP MCP endpoint (`/api/mcp`, OAuth 2.1 with PKCE) and an official stdio package (`@kaneo/mcp`, device authorization). Both expose the same fixed core toolset (workspaces, projects, tasks, custom fields `list_project_custom_fields` / `get_task_custom_field_values` / `set_task_custom_field_value`, time entries, comments, labels, and task relations `create/get/delete_task_relation`).
- **No plugin MCP registration hook in stock `v2.50.0` (V2 Core Extension Contract):** Stock `@kaneo/plugin-sdk` (`v0.1.0` / `v2.50.0`) does **not** ship a tool-registration hook. For V2, `kaneo-plugin-agile` separates the host extension contract into `docs/kaneo-core-mcp-sdk-contract.md` (`capabilities: { mcpToolsVersion: 1 }` + `registerMcpTool(def)` on `ServerContext` with `mcpNamespace`, `permissions`, `resourceBindings`, and caller-RBAC `ctx.core`). `src/server/mcp-tools.ts` gates registration on `mcpToolsVersion === 1` so stock `v2.50.0` hosts degrade cleanly (`hostSupported: false` on `GET /workspaces/:workspaceId/mcp-status`) while upgraded Core hosts expose native `agile_*` tools on `/api/mcp`.
- **Dual auth on plugin server routes:** All plugin Hono routes under `/api/plugins/<id>/*` pass through Kaneo's authentication middleware automatically, accepting both browser session cookies and `Authorization: Bearer $KANEO_API_KEY` (subject to Kaneo's sliding `100 req / 60s` API key rate limit), with RBAC and workspace membership enforced by `kaneo.guard.{workspace,project,task}`.
- **Native Custom Field mirror boundary:** `PluginServerContext` (`setup(kaneo)`) exposes isolated `storage(workspaceId)` and `settings(workspaceId)`, with **no** server-side `kaneo.api` client. One-way mirroring of total `Plan (d)` and `Actual (d)` into native Kaneo `number` Custom Fields therefore runs from the web entry via `useKaneoApi()` when the workspace mirror setting is enabled.
- **Timeline schedule sync:** `useUpdateTask()` accepts ISO strings or `null` for `startDate` and `dueDate`, updating the host database and automatically keeping Kaneo's native Board, List, and Calendar views synchronized.

---

## 5. Internal Kaneo Tokens Reference (Observed Live — Unstable Contract)

Observed in `assets/index-Cv6OQ8LV.css` on Kaneo `v2.50.0`. These variables are **not** guaranteed by `@kaneo/plugin-sdk/theme.css`; use them only for visual parity in prototypes or with explicit public-token fallbacks (e.g. `var(--board-card, var(--card))`).

| Token | Light (`:root`) | Dark (`.dark`) |
|---|---|---|
| `--board-lane` | `#00000005` | `#0000001f` |
| `--board-card` / `--board-card-selected` | `#fff` / `#f2f2f2` | `#1c1c1c` / `#262626` |
| `--board-card-border` / `-hover` / `-selected` | `#00000014` / `#0000002e` / `#00000038` | `transparent` / `#ffffff2e` / `#ffffff3d` |
| `--board-card-shadow` | `0 1px 2px #0000000a` | `0 1px 2px #0003, 0 4px 12px -4px #00000059` |
| `--board-card-done` / `-border` | `#fff9` / `#0000000f` | `#ffffff03` / `#ffffff0a` |
| `--board-title` / `--board-title-done` | `#171717` / `#737373` | `#ededed` / `#707070` |
| `--board-id` / `--board-id-done` | `#8a8a8a` / `#a3a3a3` | `#707070` / `#5c5c5c` |
| `--chip-border` / `-hover` / `-open` | `#00000017` / `#00000029` / `#0003` | `#ffffff17` / `#ffffff29` / `#fff3` |
| `--chip-foreground` / `--chip-muted` / `--chip-icon` | `#404040` / `#737373` / `#8a8a8a` | `#cfcfcf` / `#8f8f8f` / `#8a8a8a` |
| `--priority-low` / `-medium` / `-high` / `-urgent` | `#2563eb` / `#d97706` / `#ea580c` / `#dc2626` | `#60a5fa` / `#fbbf24` / `#fb923c` / `#e5484d` |
| `--priority-bar` / `--priority-bar-empty` | `#525252` / `#00000021` | `#a3a3a3` / `#ffffff24` |
| `--due-overdue` | `#dc2626` | `#ff6467` |
| `--avatar` / `--avatar-foreground` / `--avatar-border` | `#e5e5e5` / `#404040` / `#00000017` | `#2e2e2e` / `#d4d4d4` / `#ffffff17` |
| `--avatar-unassigned` / `-foreground` | `#f5f5f5` / `#8a8a8a` | `#262626` / `#8a8a8a` |
| `--sidebar-active` | `linear-gradient(to bottom, #fff, neutral-100)` | `linear-gradient(to bottom, white 9%, white 4%)` |
| `--sidebar-active-shadow` | inset top highlight + `7%` ring + 2-layer drop | inset `8%` top highlight + `6%` ring + `40%` drop |

---

## 6. Observation Coverage & Named Gaps

- **Verified directly:**
  - Dark-mode live rendering (`1447x775` viewport) across Workspace Home, Project Board, Project List, Project Gantt (`@kaneo/gantt`), Display popover, Task Detail Sheet, Settings → Workspace → Plugins, and Settings → Workspace → General.
  - Complete `:root` (light) and `.dark` (dark) token definitions extracted from production stylesheet `assets/index-Cv6OQ8LV.css` (`341,874` bytes) and `@kaneo/gantt` plugin stylesheet (`index.css?v=0.1.0`).
  - Loaded `Geist Variable` and `Geist Mono Variable` fonts, Base UI `data-slot` primitives, icon stroke weights (`2px`), and mathematically computed WCAG 2 AA contrast ratios for all light and dark token pairs.
  - Plugin SDK contract (`reference.md`, `writing-plugins.md`, `plugins/index.md`).
- **Explicitly unverified (named gaps):**
  - Live visual rendering in **light mode** (light tokens were extracted from `:root` CSS and contrast-checked mathematically, not visually screenshotted).
  - Mobile **`390px` viewport** rendering and drawer/sheet responsive breakpoints.
  - Non-admin workspace member permission views (live session had Workspace + Admin access).
  - Exact sidebar ordering and styling of plugin-contributed **`pages`** (no installed plugin on the instance registered a `pages` slot).

---

## 7. Verified Host DTOs, Hook/Route Signatures & Compose Env Contracts (`b589f20c`)

Verified against `usekaneo/kaneo` commit `b589f20c07c3c2ffcd3938d0abf93b3403dcef59` (`v2.50.0` baseline):

### Verified `/api` Host DTOs (`useKaneoApi()`)
- `GET /project?workspaceId=...&includeArchived=false` -> `{ id, workspaceId, slug, name, archivedAt, position }[]`
- `GET /task/tasks/${projectId}?page=1&relatedPage=1&limit=100` -> `{ data: { id, workspaceId, columns, plannedTasks, archivedTasks }, pagination: { page, totalPages, relatedPage, relatedTotalPages } }` (`columns` holds active board column task lists; `plannedTasks` holds backlog/planned tasks; `relatedPage` paginates `plannedTasks`/`archivedTasks`)
- `GET /task-relation/project/${projectId}` -> `{ id, sourceTaskId, targetTaskId, relationType, createdAt }[]` (for `relationType: "subtask"`, `sourceTaskId` = Parent Story and `targetTaskId` = Child Sub-task)
- `GET /workspace/${workspaceId}/members` -> `{ id, name, email, image, role }[]` (`id` is `userId`; built-in roles: `"owner" | "admin" | "member" | "viewer"`)
- `GET /workspace/${workspaceId}/capabilities` -> `Record<WorkspaceCapability, boolean>` (`manageSettings`, `updateProjects`, `updateTasks`)
- `GET /label/workspace/${workspaceId}` -> `{ id: string, name: string, color: string, taskId: string | null, workspaceId: string }[]` (verified live DTO: `taskId === null` marks workspace-level label definitions; non-null `taskId` marks task-attached label instances. Normalized client-side by trimmed lowercase `label.name` for cross-project pivots and filtering; degrades to `"LABELS_UNAVAILABLE"` on `403`/error).
- Custom Fields:
  - `GET /custom-field/project/${projectId}` -> `{ id, projectId, name, type, required, defaultValue, options, hiddenOptions, position, createdAt, updatedAt }[]`
  - `POST /custom-field` (`{ projectId, name, type: "number" }`)
  - `GET /custom-field/project/${projectId}/values` -> `{ id, taskId, fieldId, value: string | null, fieldName, fieldPosition, fieldType, fieldOptions }[]`
  - `PUT /custom-field/value` (`{ taskId, fieldId, value }`)

### Verified Web Hook & Server Signatures
- `useProjectView()` -> `{ tasks, allTasks, isLoading, error }` (`tasks` is toolbar-filtered; `allTasks` is the unfiltered project task list matching `useTasks(projectId)`).
- `PluginTask.status` maps to `column.slug` on `PluginProject.columns` (`{ id, name, slug, isFinal: boolean }`).
- `useUpdateTask()` -> `(taskId: string, changes: TaskChanges) => Promise<void>`.
- `usePreferences()` -> `{ weekStartsOn: 0 | 1 | 2 | 3 | 4 | 5 | 6 }`.
- `useNavigate()` -> `(to: string) => void` (single string argument only).
- `useOpenTask()` -> `(taskId: string) => void`.
- `kaneo.storage(workspaceId)`: `MAX_LIST_LIMIT = 1000`, `MAX_KEY_LENGTH = 512`, `asc(key)` order, cursorless prefix scan, no DB transactions.
- `kaneo.guard.task("taskId", ..., { projectParam: "projectId" })`: asserts `task.projectId === projectId` (`HTTP 404` on mismatch).
- `PLUGIN_EVENT_NAMES`: includes `project.moved`, `task.moved`, `task.deleted`; no `project.deleted` event and no `kaneo.api` host client on `ServerContext`.

### Local Sandbox Compose Env Contracts (`dev/local-kaneo/`)
- Images: `postgres:16-alpine` + `ghcr.io/usekaneo/kaneo:nightly-b589f20`
- Required environment variables: `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `POSTGRES_HOST=postgres`, `AUTH_SECRET`, `KANEO_CLIENT_URL=http://127.0.0.1:5173`
- Port & mount: `127.0.0.1:5173:5173`, mounting `./kaneo-project:/kaneo:ro` with `defineConfig({ official: { gantt: false }, plugins: [agile()] })` from `@kaneo/config`.
