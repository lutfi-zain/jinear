# Kaneo Core `@kaneo/plugin-sdk` + `/api/mcp` Extension Contract (v1)

This document defines the separated Kaneo Core SDK & MCP server host contract consumed by `kaneo-plugin-agile` (`src/server/mcp-tools.ts`). Kaneo `v2.50.0` hosts without this extension continue to boot and serve all HTTP/UI plugin features cleanly via version-gated feature detection (`capabilities?.mcpToolsVersion === 1`).

---

## 1. Host SDK Surface (`@kaneo/plugin-sdk/server`)

```ts
export type PluginMcpCoreReadClient = {
  listAccessibleProjects(): Promise<
    Array<{ id: string; slug: string; name: string; archivedAt: string | null }>
  >;
  listProjectTasks(projectId: string): Promise<
    Array<{
      id: string;
      number: number | null;
      title: string;
      status: string;
      isFinalStatus: boolean;
      archivedAt: string | null;
      assigneeId: string | null;
      startDate: string | null;
      dueDate: string | null;
    }>
  >;
  listProjectRelations(projectId: string): Promise<
    Array<{
      id: string;
      sourceTaskId: string;
      targetTaskId: string;
      relationType: string;
    }>
  >;
  listWorkspaceLabels(): Promise<
    Array<{
      id: string;
      name: string;
      color: string;
      taskId: string | null;
      workspaceId: string;
    }>
  >;
  listWorkspaceMembers(): Promise<Array<{ id: string; name: string; role: string }>>;
};

export type PluginMcpHandlerContext = {
  workspaceId: string;
  userId: string;
  isWorkspaceAdmin: boolean;
  storage: PluginStorage;
  settings: Record<string, unknown>;
  core: PluginMcpCoreReadClient;
};

export type PluginMcpToolDefinition<TInput extends z.ZodTypeAny = z.ZodTypeAny> = {
  /** Unprefixed snake_case name (e.g. "set_effort"). Core exposes "${mcpNamespace ?? pluginId}_${name}". */
  name: string;
  /** Optional namespace prefix (defaults to kaneo.plugin.id). Collisions with Core or other plugins MUST be rejected. */
  mcpNamespace?: string;
  description: string;
  mode: "read" | "write";
  permissions: PermissionRequirement;
  resourceBindings?: {
    workspaceParam: string;
    projectParam?: string;
    taskParam?: string;
  };
  inputSchema: TInput;
  handler: (input: z.output<TInput>, ctx: PluginMcpHandlerContext) => Promise<unknown>;
};

// Extension on ServerContext:
export type McpServerContextExtension = {
  capabilities?: {
    mcpToolsVersion?: number; // Must equal 1 for this contract
  };
  registerMcpTool?: <TInput extends z.ZodTypeAny>(def: PluginMcpToolDefinition<TInput>) => void;
};
```

---

## 2. Host Security & Enforcement Invariants (`/api/mcp`)

1. **Authentication:** Every `/api/mcp` request authenticates via OAuth 2.1 or `Authorization: Bearer $KANEO_API_KEY`.
2. **Name Collision Protection:** Core reserves all built-in Core tool names/prefixes and rejects duplicate `${mcpNamespace ?? pluginId}_${name}` registrations across plugins during startup.
3. **Workspace Enablement:**
   - `tools/list` MUST include a plugin's tools ONLY when that plugin is enabled in the caller's active workspace.
   - `tools/call` MUST reject invocations with structured `NOT_FOUND` when the plugin is disabled in `workspaceId`.
4. **Permissions & Resource Ownership Before Handler Execution:**
   - Core parses `inputSchema`, verifies `permissions` for `(userId, workspaceId)`, and verifies `resourceBindings` (`taskId ∈ projectId ∈ workspaceId`), returning `FORBIDDEN` or `NOT_FOUND` without invoking `handler`.
5. **Caller-Scoped `ctx.core`:** Every method on `ctx.core` MUST filter results strictly by `ctx.workspaceId` and the caller's RBAC permissions (never returning inaccessible projects or cross-workspace records).
6. **Custom Field Mirroring Caveat (`mirrorCustomFields`):** Because `PluginMcpCoreReadClient` is read-only and `PluginServerContext` has no general `kaneo.api` write client, headless MCP writes (`agile_set_effort`, `agile_log_work`) persist authoritatively in `kaneo.storage(workspaceId)` and return a non-blocking `"MIRROR_CUSTOM_FIELDS_DEFERRED"` warning when `mirrorCustomFields === true` (browser edits continue mirroring one-way via `useKaneoApi()`).

---

## 3. Registered `kaneo-plugin-agile` Tools (`mcpNamespace: "agile"`)

All 5 tools return `{ ok: true, data, warnings? }` on success and `{ ok: false, error: { code, message } }` on failure (`VALIDATION_ERROR`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `STORAGE_ERROR`):

| Exposed Tool | Mode | Permissions | Summary |
|---|---|---|---|
| `agile_set_effort` | `write` | `task:update` | Updates `planDays` (`getEffectivePlanUpdatedAt` concurrency) preserving `worklogs`. |
| `agile_log_work` | `write` | `task:update` | Logs/clears `(task, userId, date)` worklog (self-or-admin + workspace member validation). |
| `agile_list_worklogs` | `read` | `workspace:read` | O(1) `projectId+taskId` lookup, single-project `projectId` scan, or `<=50`-project workspace query (`<=500` point-read fallback). |
| `agile_set_timeoff` | `write` | `workspace:read`, `task:update` | Discriminated `create` (self-or-admin + member + `±366d` + `config:approvers`), `decide`, and `delete` (V1 Open Trust / Restricted Mode parity). |
| `agile_run_pivot` | `read` | `workspace:read` | Runs starter/shared (`id` or name + `filterOverrides`) or ad-hoc `SavedViewConfig` (`<=50` projects, `5000` tasks, `200×50` cap + `fullTotals`). |
