# Independent Review: kaneo-agile-v2-primitives

## Preflight

- **Repository root:** `/run/media/lutfi/Work/Projects/0.IDEATION/jinear` (baseline commit `65f92c8db08c330ab69c30da474b22997dfc76c4`)
- **Tool version:** `openspec-schema-egm --version` confirmed exact `2.0.1` before every `fingerprint` call.
- **Mode & Preset:** `.openspec.yaml` set to `preset: egm-lite` (`mode: "lite"`, `focused` isolated read-only reviewer).
- **Prior Full EGM History (Preserved Before Human-Authorized Switch to Lite):**
  - Prior to switching to `egm-lite`, four complete 10-lens Full EGM rounds were executed and preserved:
    - Full Round 1 digest: `2267be3eac6088928ea09023eb296e66dde707f96dcbf8f5b30453a1e2e4d136` (dirty; resolved dual-write `[0,3]` overflow, runtime plugin ID `kaneo-plugin-agile` vs `agile`, self-or-admin worklog auth, `?expectedEntryUpdatedAt=` query param, `savedViewConfigSchema`).
    - Full Round 2 digest: `1a0147ed0426d925792d1d40689ad73ed41c5d61554570578ef6fcefcb04daf7` (dirty; resolved task-bound `checkTaskManageSettings`, legacy materialization before concurrency check, `planUpdatedAt`, `dueDate === today` & `Done` underrun math, `±366d` in `createTimeoff`, `putEffort` preservation).
    - Full Round 3 digest: `f9e9903b8bdb60a582f4e1e103bcfed831e1e0b324f75a999e12cb2ea6559248` (dirty; resolved via human decisions `A1`/`A2`/`A3` to adopt single-doc `config:saved-views` + browser `localStorage` personal presets, keep unified V2 suite + version-gated 5-tool MCP adapter + `/mcp-status` + Settings card, lock `CapacityFullView` to `Day` zoom, decouple weekly vs pivot time-off queries, and segment atomic per-project caching).
    - Full Round 4 digest: `0769032268c3a18edaa023be9db41d0ae6ad73ba22d338b7548921aabde15bcf` (dirty; surfaced `planUpdatedAt ?? updatedAt` 409 deadlock on `null`, `PluginTask.archivedAt`, `useUpdateTask` bundle staleness, `savedViewConfigSchema` DoS bounds, `addMonthsUtc` day-1 horizon bug, `serializePivotCsv` negative-number bug, `putDailyBodySchema` symbol name, `role !== "viewer"` exclusion).
  - Because two consecutive clean Full EGM rounds could no longer fit within Round 5, execution stopped for the human owner (Lutfi), who explicitly authorized applying all Round 4 fixes and switching `.openspec.yaml` to `preset: egm-lite` (`A1`, 2026-12-22) to complete focused convergence prior to implementing both `kaneo-plugin-agile` and local Kaneo Core `registerMcpTool` with `agent-browser` verification.
- **Reviewer Isolation Confirmation:** Every `egm-lite` round dispatched a brand-new, isolated, read-only `focused` reviewer subagent (`egm-implementation-readiness`) reading the frozen package and repository files directly from disk with zero inherited chat history or prior review reports.

## Review rounds

- **Round 1 (`3831d4e03f7c31f38ac14298b28747072031573d796c71c7d185f58806844502`) — Dirty (1 blocker, 6 majors, 2 nits):** Fixed React Rules of Hooks crash by splitting pure-props `HybridTimelineGrid` from `AgileTimelineView` (`useProjectView`) and `HybridTimelinePage`; aligned `useWorkspaceMembers` (`/workspace/:id/members`) and `useWorkspaceCapabilities`; widened `computeStoryRollups` and added `parentsByChild`; specified future-day `CapacityFullView` load + `canUpdateTasks` guard; pinned `filters.assigneeIds` attribution; required `projectId` with `taskId` on `agile_list_worklogs`; added `resolveTimeoffQueryWindow`; and applied axis-aware `50`-column cap and `DELETE /worklogs` missing-doc semantics.
- **Round 2 (`a0cc2870f88eeb4d9d2417128845d94011f7757c36c4bdf211358aca116dd1c3`) — Dirty (0 blockers, 4 majors, 2 nits):** Made `StoryNode<T>`/`RollupComputationResult<T>`/`computeStoryRollups<T>` generic defaulting to `PluginTask` (protecting untouched `project-tree-view.tsx`); unified `cols: month|week` + capacity window resolution; specified per-working-day non-stacking `TimeoffRecord` expansion in `computeFlatWorklogs`; added explicit `projectId`-only and conflicting `projectId+projectIds` branches in `agile_list_worklogs`; switched `computePivot` to per-task `isFinalStatus`; fixed exact baseline line references (`server-routes.test.ts:186`, `task-effort-panel.tsx:110`) and optional-only `DailyUpdateModal` props.
- **Round 3 (`6a71a983e6fb9a5c5b8392bb69a2760440b9925a4a7e0b0e7921447a333602e4`) — Dirty (0 blockers, 1 major, 2 nits):** Fixed one-sided `filters.from` / `filters.to` bounds on `cols: month|week` (preventing `>732d` DoS and inverted `from > to` `/timeoff` `400`s); specified open filter bounds for non-capacity/non-time pivots; widened `useTimeoffData` to accept nullable `from`/`to`.
- **Round 4 (`edaf5789167b74fd1d2e454cbe0b37ea30f7e8451d16185b8ddf7d42c869cf6f`) — Dirty (0 blockers, 1 major, 1 nit):** Updated `resolveTimeoffQueryWindow` to accept full `timeWindow?: { from, to }` derived via shared `resolvePivotTimeWindow`; specified per-project `computeStoryRollups` inside `HybridTimelineGrid` using `columnsByProjectId[projectId]`.
- **Round 5 (`5266e8f103e0c6a36707c9ea526a5c3dd8105abc98a4a1e66bbc2021a15216e9`) — Clean (0 blockers, 0 majors, 1 declined nit):** Converged cleanly for `egm-lite`.

## Evidence and resolutions

```egm-review
{
  "version": 1,
  "change": "kaneo-agile-v2-primitives",
  "mode": "lite",
  "rounds": [
    {
      "round": 1,
      "digest": "3831d4e03f7c31f38ac14298b28747072031573d796c71c7d185f58806844502",
      "reviewers": [
        {
          "lens": "focused",
          "status": "completed",
          "isolated": true,
          "attempt": 1,
          "evidence": "Subagent d9e4b4a5-15e7-49d6-a5ab-4dd94ed04792 inspected all 6 change artifacts against src/, tests/, package.json, DESIGN.md, docs/kaneo-host-inventory.md, and @kaneo/plugin-sdk types; raised 1 blocker, 6 majors, and 2 nits."
        }
      ],
      "findings": [
        {
          "id": "F1",
          "lens": "focused",
          "severity": "blocker",
          "evidence": "design.md §2.4 & Task 4.2 had HybridTimelinePage (workspace page) wrapping AgileTimelineView directly, which unconditionally calls useProjectView() (valid only inside projectViews per docs/kaneo-host-inventory.md:38), crashing at runtime.",
          "disposition": "PROPOSE FIX",
          "resolution": "Split pure-props HybridTimelineGrid (zero useProjectView calls) exported from src/web/components/agile-timeline-view.tsx with thin AgileTimelineView and HybridTimelinePage wrappers in design.md §2.4, Group 4, and Task 4.2; verified in Round 2."
        },
        {
          "id": "F2",
          "lens": "focused",
          "severity": "major",
          "evidence": "design.md §2.0 & §2.4 cited /workspace-user/:id/active and role-only admin gating instead of verified GET /workspace/:id/members and useWorkspaceCapabilities (/workspace/:id/capabilities).",
          "disposition": "PROPOSE FIX",
          "resolution": "Updated design.md §2.0 and §2.4 to reference GET /workspace/${workspaceId}/members and useWorkspaceCapabilities(workspaceId) (canManageSettings); verified in Round 2."
        },
        {
          "id": "F3",
          "lens": "focused",
          "severity": "major",
          "evidence": "design.md §2.0 & §2.3 assumed computeStoryRollups().roots was a parent Map and accepted MCP task DTOs omitting PluginTask fields (src/shared/rollup.ts:29-36, 81).",
          "disposition": "PROPOSE FIX",
          "resolution": "Specified RollupTaskInput widening and parentsByChild: Map<string, string[]> on RollupComputationResult in design.md §2.0, §2.3, Group 1, and Task 1.1 (subsequently made generic in F10)."
        },
        {
          "id": "F4",
          "lens": "focused",
          "severity": "major",
          "evidence": "design.md §2.0/§2.4 & specs/agile-timeline-forecast/spec.md did not specify future-day (date > today) utilization/Free formula in CapacityFullView or gate editable Log Work on canUpdateTasks for Viewers.",
          "disposition": "PROPOSE FIX",
          "resolution": "Specified past/today loggedDays vs future plannedLoad (distributePlanDaysOverSpan) and gated edit controls on canUpdateTasks && (isSelf || canManageSettings) in design.md §2.0/§2.4 and agile-timeline-forecast/spec.md; verified in Round 2."
        },
        {
          "id": "F5",
          "lens": "focused",
          "severity": "major",
          "evidence": "design.md §2.3 left filters.assigneeIds behavior on multi-user tasks ambiguous relative to unconditional fullTotals reconciliation.",
          "disposition": "PROPOSE FIX",
          "resolution": "Pinned filters.assigneeIds to filter worklogs by worklog.userId, estimates/remaining by task.assigneeId, and capacity by memberId, scoping fullTotals reconciliation to unfiltered workspace scope in design.md §2.3; verified in Round 2."
        },
        {
          "id": "F6",
          "lens": "focused",
          "severity": "major",
          "evidence": "design.md §2.5 agile_list_worklogs O(1) path required taskKey and archived exclusion without getTask() on PluginMcpCoreReadClient and left taskId-without-projectId undefined.",
          "disposition": "PROPOSE FIX",
          "resolution": "Required projectId whenever taskId is passed (VALIDATION_ERROR otherwise) and documented taskKey: string | null (null on O(1) point-read, skipping archived check) in design.md §2.5 and Task 3.2; verified in Round 2."
        },
        {
          "id": "F7",
          "lens": "focused",
          "severity": "major",
          "evidence": "design.md §2.4 & §2.5 passed historical [windowFrom, windowTo] into useTimeoffData/listTimeoffAndHolidays on default Monthly Burn, triggering false TIMEOFF_WINDOW_CLAMPED warnings.",
          "disposition": "PROPOSE FIX",
          "resolution": "Added shared resolveTimeoffQueryWindow in design.md §2.3, §2.4, §2.5, and Tasks 2.1/3.2/5.1 (refined in F11 and F19); verified in Round 5."
        },
        {
          "id": "F8",
          "lens": "focused",
          "severity": "nit",
          "evidence": "design.md §2.5 kept latest 50-specialCount columns across all axes, dropping top-priority labels/projects on ordered axes.",
          "disposition": "PROPOSE FIX",
          "resolution": "Specified latest 50-specialCount for month/week and first 50-specialCount for label/project in design.md §2.5 and Task 3.2; verified in Round 2."
        },
        {
          "id": "F9",
          "lens": "focused",
          "severity": "nit",
          "evidence": "design.md §2.2/§2.3/§2.4 left implicit patchSummaryInCache updating both summary+projectBundle with finalStatusSlugs, defensive mcpStatus?.registeredTools ?? [], DELETE /worklogs on missing doc, and forecast day < windowFrom rollover.",
          "disposition": "PROPOSE FIX",
          "resolution": "Documented all four edge details explicitly in design.md §2.2, §2.3, §2.4, and Tasks 4.1/5.2; verified in Round 2."
        }
      ]
    },
    {
      "round": 2,
      "digest": "a0cc2870f88eeb4d9d2417128845d94011f7757c36c4bdf211358aca116dd1c3",
      "reviewers": [
        {
          "lens": "focused",
          "status": "completed",
          "isolated": true,
          "attempt": 1,
          "evidence": "Subagent b7488f85-e14c-42d6-9b2c-2fe553cddb42 audited all 6 artifacts against repo source, tests, and SDK types; confirmed zero blockers and raised 4 majors and 2 nits."
        }
      ],
      "findings": [
        {
          "id": "F10",
          "lens": "focused",
          "severity": "major",
          "evidence": "design.md §2.0 & Task 1.1 widened computeStoryRollups non-generically to RollupTaskInput (omitting assigneeName), breaking untouched src/web/components/project-tree-view.tsx:163,250,290 during Task 1.1 typecheck.",
          "disposition": "PROPOSE FIX",
          "resolution": "Specified generic StoryNode<T extends RollupTaskInput = PluginTask>, RollupComputationResult<T>, and computeStoryRollups<T> defaulting to PluginTask in design.md §2.0, Group 1, and Task 1.1; verified in Round 3."
        },
        {
          "id": "F11",
          "lens": "focused",
          "severity": "major",
          "evidence": "design.md §2.3 defined conflicting default windows when combining rows: assignee + cols: month|week + timeoff/capacity_delta, and resolveTimeoffQueryWindow returned early omitting future forecast bounds.",
          "disposition": "PROPOSE FIX",
          "resolution": "Unified capacity and time-column windows when cols is month|week and returned [min(capFrom, today), max(capTo, timeWindowTo)] when both needsCapacity and needsFutureForecast hold in design.md §2.3; verified in Round 3."
        },
        {
          "id": "F12",
          "lens": "focused",
          "severity": "major",
          "evidence": "design.md §2.3 computeFlatWorklogs omitted how multi-day TimeoffRecord spans expand into single-date ledger rows across weekends, holidays, month boundaries, overlaps, and custom dailyCapacityDays.",
          "disposition": "PROPOSE FIX",
          "resolution": "Specified per-working-day non-stacking expansion inside [effectiveCapFrom, effectiveCapTo] using computeDayEffectiveCapacity(..., leaves: []) - computeDayEffectiveCapacity(..., approvedLeaves) emitting rows only when deduction > 0 in design.md §2.3 and Tasks 2.1/2.2; verified in Round 3."
        },
        {
          "id": "F13",
          "lens": "focused",
          "severity": "major",
          "evidence": "design.md §2.5 agile_list_worklogs omitted projectId-without-taskId handling, conflicting projectId+projectIds validation, and inaccessible projectId error code.",
          "disposition": "PROPOSE FIX",
          "resolution": "Added explicit three-branch routing (projectId+taskId O(1), projectId-only single project, projectIds list), VALIDATION_ERROR on projectId+projectIds, and NOT_FOUND on inaccessible projectId in design.md §2.5 and Tasks 3.2/3.3; verified in Round 3."
        },
        {
          "id": "F14",
          "lens": "focused",
          "severity": "nit",
          "evidence": "design.md §2.3 used a single finalStatusSlugs Set instead of per-task isFinalStatus, risking cross-project status slug collisions.",
          "disposition": "PROPOSE FIX",
          "resolution": "Switched computePivot task input to per-task isFinalStatus: boolean in design.md §2.3 and Task 2.1; verified in Round 3."
        },
        {
          "id": "F15",
          "lens": "focused",
          "severity": "nit",
          "evidence": "design.md line references were off by 1-2 lines (tests/server-routes.test.ts:186, task-effort-panel.tsx:110) and did not explicitly note optional-only props on DailyUpdateModal for untouched project-tree-view.tsx:358-371.",
          "disposition": "PROPOSE FIX",
          "resolution": "Corrected line references to :186 and :110 and required all new DailyUpdateModal props to be optional in design.md Group 3/4 and Tasks 3.1/4.1; verified in Round 3."
        }
      ]
    },
    {
      "round": 3,
      "digest": "6a71a983e6fb9a5c5b8392bb69a2760440b9925a4a7e0b0e7921447a333602e4",
      "reviewers": [
        {
          "lens": "focused",
          "status": "completed",
          "isolated": true,
          "attempt": 1,
          "evidence": "Subagent faa21be2-86af-43fe-9c38-53f6dd5d3ff3 audited all 6 artifacts against the full repo and SDK types; confirmed zero blockers, 1 major, and 2 nits."
        }
      ],
      "findings": [
        {
          "id": "F16",
          "lens": "focused",
          "severity": "major",
          "evidence": "design.md §2.3 cols: month|week window formula allowed unbounded >732d spans on one-sided filters.from (DoS) and inverted windowFrom > windowTo on one-sided future from / past to (causing HTTP 400 from timeoffQuerySchema).",
          "disposition": "PROPOSE FIX",
          "resolution": "Specified exact upper/lower clamping (maxDays = 364 for week, 731 for month) across both-set, from-only, and from-null cases guaranteeing windowFrom <= windowTo and span <= 732d in design.md §2.3; verified in Round 4."
        },
        {
          "id": "F17",
          "lens": "focused",
          "severity": "nit",
          "evidence": "design.md §2.3 did not explicitly state windowLogged date bounds for non-capacity, non-time-column pivots when filters.from/to are null.",
          "disposition": "PROPOSE FIX",
          "resolution": "Added explicit open filter bounds [filters.from ?? -infinity, filters.to ?? +infinity] rule for non-capacity, non-time-column pivots in design.md §2.3; verified in Round 4."
        },
        {
          "id": "F18",
          "lens": "focused",
          "severity": "nit",
          "evidence": "design.md §2.4 & Task 4.1 did not explicitly state widening useTimeoffData to accept nullable from/to strings when resolveTimeoffQueryWindow returns null.",
          "disposition": "PROPOSE FIX",
          "resolution": "Updated design.md §2.4, Group 4, and Task 4.1 to widen useTimeoffData(workspaceId, from: string | null, to: string | null) with enabled: Boolean(workspaceId && from && to); verified in Round 4."
        }
      ]
    },
    {
      "round": 4,
      "digest": "edaf5789167b74fd1d2e454cbe0b37ea30f7e8451d16185b8ddf7d42c869cf6f",
      "reviewers": [
        {
          "lens": "focused",
          "status": "completed",
          "isolated": true,
          "attempt": 1,
          "evidence": "Subagent 6fd77959-d967-4b24-9d2a-dffc7ef18381 audited all 6 artifacts against repo source, tests, and SDK types; confirmed zero blockers, 1 major, and 1 nit."
        }
      ],
      "findings": [
        {
          "id": "F19",
          "lens": "focused",
          "severity": "major",
          "evidence": "design.md §2.3 resolveTimeoffQueryWindow(config, today, timeWindowTo) omitted timeWindowFrom, under-fetching historical leaves/holidays on open-start assignee × month|week capacity pivots.",
          "disposition": "PROPOSE FIX",
          "resolution": "Introduced shared resolvePivotTimeWindow and updated resolveTimeoffQueryWindow(config, today, timeWindow?: { from, to }) in design.md §2.3 and Task 2.1; verified in Round 5."
        },
        {
          "id": "F20",
          "lens": "focused",
          "severity": "nit",
          "evidence": "design.md §2.4 did not explicitly state running computeStoryRollups per project with columnsByProjectId[projectId] inside workspace-scoped HybridTimelineGrid.",
          "disposition": "PROPOSE FIX",
          "resolution": "Explicitly specified per-project computeStoryRollups using columnsByProjectId[projectId] inside HybridTimelineGrid in design.md §2.4; verified in Round 5."
        }
      ]
    },
    {
      "round": 5,
      "digest": "5266e8f103e0c6a36707c9ea526a5c3dd8105abc98a4a1e66bbc2021a15216e9",
      "reviewers": [
        {
          "lens": "focused",
          "status": "completed",
          "isolated": true,
          "attempt": 1,
          "evidence": "Subagent deccbece-7470-4ab2-88eb-1ddd5f18eb6d audited all 6 artifacts against repo source, tests, and @kaneo/plugin-sdk types; confirmed zero blockers, zero majors, and 1 minor nit on PivotCell special-column field convention."
        }
      ],
      "findings": [
        {
          "id": "F21",
          "lens": "focused",
          "severity": "nit",
          "evidence": "design.md §2.3 defines both forecast and remaining on PivotCell without explicitly stating whether special columns (overdue, unscheduled, beyond_window) populate cell.remaining vs cell.forecast.",
          "disposition": "DECLINE",
          "resolution": "Acceptable minor implementation convention: Task 2.1/2.2 will consistently populate cell.remaining on overdue/unscheduled/beyond_window columns and cell.logged + cell.forecast on month/week columns without altering the clean reviewed spec digest."
        }
      ]
    }
  ],
  "approval": {
    "decision": "approved",
    "by": "Lutfi",
    "at": "2026-12-22T00:15:00Z",
    "reference": "Explicit user chat approval ('approve') for reviewDigest fea967f3e4d9f5387db66155597faccf2426faac11fe852dd67ad6ef26d7371b",
    "reviewDigest": "fea967f3e4d9f5387db66155597faccf2426faac11fe852dd67ad6ef26d7371b"
  }
}
```

## Human decision

Approved by **Lutfi** on `2026-12-22T00:15:00Z` for `reviewDigest` `fea967f3e4d9f5387db66155597faccf2426faac11fe852dd67ad6ef26d7371b` (`digest` `5266e8f103e0c6a36707c9ea526a5c3dd8105abc98a4a1e66bbc2021a15216e9`). Ready for `openspec-schema-egm verify --phase review`, `tasks.md` generation, and local full-stack implementation.
