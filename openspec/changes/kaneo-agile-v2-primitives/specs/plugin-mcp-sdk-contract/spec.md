# Spec Delta: plugin-mcp-sdk-contract

## Purpose

Defines the external Kaneo Core `@kaneo/plugin-sdk` + `/api/mcp` `registerMcpTool` plugin registration contract (Core repository boundary) and `kaneo-plugin-agile`'s 5 generic primitive MCP tools (`agile_set_effort`, `agile_log_work`, `agile_list_worklogs`, `agile_set_timeoff`, `agile_run_pivot`).

## ADDED Requirements

### Requirement: Generic Plugin MCP Tool Registration Contract in Kaneo Core SDK
`@kaneo/plugin-sdk/server` (external Core boundary) MUST expose optional `kaneo.registerMcpTool?(def)` gated by `capabilities.mcpToolsVersion === 1`, with unprefixed `def.name`, optional `mcpNamespace` (`${mcpNamespace ?? pluginId}_${def.name}`, rejecting name collisions), `permissions`, `resourceBindings`, `ctx.isWorkspaceAdmin`, and caller-RBAC `ctx.core` reads, enforcing auth, enablement (`tools/list` + `tools/call`), and ownership before handlers.

#### Scenario: Enabled workspace exposes plugin MCP tools on /api/mcp
- **WHEN** an authenticated MCP client (OAuth 2.1 or `KANEO_API_KEY`) lists tools on `/api/mcp` for workspace `Kaneo Lab` (`ws-lab`) where `kaneo-plugin-agile` is enabled
- **THEN** Kaneo Core includes the 5 registered `agile_*` tools (derived from `mcpNamespace: "agile"` + unprefixed names `set_effort`, `log_work`, `list_worklogs`, `set_timeoff`, `run_pivot`) with JSON Schema input definitions and read/write annotations, and omits them (and rejects `tools/call` with `NOT_FOUND`) when the plugin is disabled in that workspace

#### Scenario: Unauthorized or cross-project MCP write is rejected before handler execution
- **WHEN** a `Viewer` lacking `task:update` invokes `agile_log_work`, or a member supplies a `taskId` that does not belong to `projectId` in `workspaceId`
- **THEN** Kaneo Core enforces `permissions` and `resourceBindings` and returns a structured `FORBIDDEN` or `NOT_FOUND` MCP error without executing the plugin handler

### Requirement: Graceful Degradation on Kaneo v2.50.0 Hosts Without Compatible registerMcpTool
`kaneo-plugin-agile` MUST verify both `typeof kaneo.registerMcpTool === "function"` and `kaneo.capabilities?.mcpToolsVersion === 1` at startup so the plugin boots and serves all HTTP routes and web views safely on Kaneo `v2.50.0` (or incompatible future SDK versions), while exposing `GET /workspaces/:workspaceId/mcp-status` (`workspace:read`) for `plugin-settings` diagnostics.

#### Scenario: Plugin boots cleanly on Kaneo v2.50.0 without MCP extension
- **WHEN** `kaneo-plugin-agile` initializes on a Kaneo `v2.50.0` host whose `ServerContext` lacks compatible `registerMcpTool` (`mcpToolsVersion !== 1`)
- **THEN** startup logs one informational message (`MCP registration skipped: host SDK lacks compatible registerMcpTool v1`), all REST routes and UI surfaces remain operational, and `GET /workspaces/:workspaceId/mcp-status` returns `{ hostSupported: false, contractVersion: 1, namespace: "agile", registeredTools: [] }`

### Requirement: Five Generic Agile Primitive MCP Tools
When `registerMcpTool` v1 exists, the plugin MUST register 5 tools returning `{ ok, data }` / `{ ok, error }`: `agile_set_effort` (`write`), `agile_log_work` (`write`, self/admin + member check), `agile_list_worklogs` (`read`, optional `taskId` or `<=50` projects), `agile_set_timeoff` (`write`, self/admin create + `config:approvers` + `±366d`), and `agile_run_pivot` (`read`, `savedViewId` + `filterOverrides` XOR `config`, `200×50` cap + `fullTotals`).

#### Scenario: AI client sets plan estimate and logs work via native MCP tools
- **WHEN** an authenticated MCP client (`Rama S.`, `user-rs`) calls `agile_set_effort({ workspaceId: "ws-lab", projectId: "proj-prc", taskId: "task-prc-14", planDays: 4.0 })` followed by `agile_log_work({ workspaceId: "ws-lab", projectId: "proj-prc", taskId: "task-prc-14", userId: "user-rs", date: "2026-12-21", actualDays: 0.5, note: "QA edge case" })`
- **THEN** both calls validate inputs, persist under `task:project:proj-prc:task:task-prc-14` using shared entity locks without wiping `worklogs`, and return `{ ok: true, data: { record } }`

#### Scenario: AI client executes a saved or ad-hoc pivot scoped strictly to caller-accessible projects
- **WHEN** an MCP client calls `agile_run_pivot({ workspaceId: "ws-lab", savedViewId: "Q4 Capacity Audit", filterOverrides: { from: "2026-12-01", to: "2026-12-31" }, today: "2026-12-21" })` or passes an ad-hoc `config` (`rows: "assignee"`, `cols: "label"`, `labelFilter: { names: ["product-dev", "sys-enh"] }`, `inheritParentLabels: true`)
- **THEN** the handler resolves `savedViewId` by ID or case-insensitive name against virtual starters and `config:saved-views` (`NOT_FOUND` if absent), applies `filters.projectIds` before capping at `<= 50` non-archived accessible projects (isolating per-project errors into `partialScope`, recovering truncated task lists via bounded point-reads, and loading time-off/holidays with clamp warnings), computes the pivot, and returns `{ ok: true, data: { mode, columns, rows, fullTotals, truncated, partialScope, warnings } }` capped deterministically at `200` rows × `50` columns
