# Implementation tasks

## 1. Vendoring, Manifest & Host Contract

- [x] 1.1 Add scripts/vendor-kaneo-sdk.mjs, pack vendor/kaneo-plugin-sdk-0.1.0-b589f20c.tgz and vendor/kaneo-config-0.1.0-b589f20c.tgz from usekaneo/kaneo b589f20c07c3c2ffcd3938d0abf93b3403dcef59, and sync docs/kaneo-host-inventory.md with verified DTOs, hook/route signatures, column.slug mapping, and Compose env contracts; verify: node scripts/vendor-kaneo-sdk.mjs && tar -tzf vendor/kaneo-plugin-sdk-0.1.0-b589f20c.tgz | grep -q 'package/dist/index.js' && tar -tzf vendor/kaneo-config-0.1.0-b589f20c.tgz | grep -q 'package/dist/index.js' && grep -q 'sourceTaskId' docs/kaneo-host-inventory.md
- [x] 1.2 Scaffold .gitignore, package.json (with devDependencies including tailwindcss and @types/node plus overrides for both vendored tarballs), package-lock.json, tsconfig.json (types: ["vite/client", "node"]), vite.config.ts, vitest.config.ts (mergeConfig + css: false), and src/index.ts; verify: npm install --ignore-scripts && npm run typecheck
- [x] 1.3 Create tests/plugin-manifest.test.ts verifying exports, empty dependencies, and definePlugin factory; verify: npx vitest run tests/plugin-manifest.test.ts
- [x] 1.4 Create README.md documenting SDK vendoring, package layout, and plugin build rules; verify: grep -q 'b589f20c' README.md && grep -q 'kaneo-plugin build' README.md

## 2. Shared Math, Schemas & Domain Invariants

- [x] 2.1 Implement UTC/local date helpers in src/shared/dates.ts, Zod contracts in src/shared/schemas.ts, and iterative bottom-up Story DAG roll-ups in src/shared/rollup.ts, and create tests/shared-math.test.ts for dates/schemas/roll-ups; verify: npx vitest run tests/shared-math.test.ts
- [x] 2.2 Implement drag Move/Resize spread and directional skipLeaveDates in src/shared/timeline-math.ts and leaves-aware proportional capacity in src/shared/capacity.ts, and expand tests/shared-math.test.ts; verify: npx vitest run tests/shared-math.test.ts
- [x] 2.3 Document domain invariants (bottom-up DAG roll-up, capacity, remainder-safe spread, Waiting vs Approved leave rules) in README.md; verify: grep -q 'computeStoryRollups' README.md && grep -q 'effectiveCap' README.md

## 3. Server Storage, Guarded Routes & Lifecycle Events

- [x] 3.1 Implement declarative agileSettings in src/server/settings.ts and serialized task/timeoff/holiday storage (mutex queues, month-partitioned leaves) in src/server/storage.ts, and create tests/server-routes.test.ts for settings/storage/locks; verify: npx vitest run tests/server-routes.test.ts
- [x] 3.2 Implement defineServer entry in src/server.ts, guarded Hono routes in src/server/routes.ts (including checkManageSettings adapter, /summary/batch, and DELETE /holidays/:holidayId), and locked timestamp-safe project.moved / task.moved / task.deleted handlers in src/server/events.ts, and expand tests/server-routes.test.ts; verify: npx vitest run tests/server-routes.test.ts
- [x] 3.3 Document plugin REST endpoints, authorization precedence, KV key prefixes, single-process lock assumption, and API key rate limit in README.md; verify: grep -q '/projects/:projectId/summary/batch' README.md && grep -q 'DELETE /workspaces/:workspaceId/holidays/:holidayId' README.md

## 4. Web Foundation, Settings & Mirroring

- [x] 4.1 Implement src/web.css (prefix(agile), no preflight), src/web/translations.ts (en-US/id-ID), and React Query hooks + ancestor write-through Custom Field mirror in src/web/hooks/use-agile-queries.ts, and create tests/web-hooks-mirror.test.ts; verify: npx vitest run tests/web-hooks-mirror.test.ts
- [x] 4.2 Implement src/web/components/settings-panel.tsx (atomic approvers, holidays, read-only capability gating), register settingsPanel, single-arg navigate commands, and translations in src/web.tsx (with import './web.css'), and create tests/web-views.test.tsx; verify: npx vitest run tests/web-views.test.tsx
- [x] 4.3 Document opt-in write-through mirroring, settingsPanel options, and CSS isolation gates in README.md; verify: grep -q 'mirrorCustomFields' README.md && grep -q 'prefix(agile)' README.md

## 5. Project Tree, Task Effort Panel & Daily Update Modal

- [x] 5.1 Implement src/web/components/daily-update-modal.tsx and src/web/components/task-effort-panel.tsx, and expand tests/web-views.test.tsx; verify: npx vitest run tests/web-views.test.tsx
- [x] 5.2 Implement src/web/components/project-tree-view.tsx and wire agile-tree + effort-log in src/web.tsx, and expand tests/web-views.test.tsx; verify: npx vitest run tests/web-views.test.tsx
- [x] 5.3 Document Project Tree, Task Effort Panel, and Daily Update Modal workflows in README.md; verify: grep -q 'agile-tree' README.md && grep -q 'effort-log' README.md

## 6. Agile Timeline, Forecast Strip & Time-Off Modal

- [x] 6.1 Implement src/web/components/timeoff-modal.tsx (create and detail/approval modes), wire + Add Time-off in src/web/components/settings-panel.tsx, and expand tests/web-views.test.tsx; verify: npx vitest run tests/web-views.test.tsx
- [x] 6.2 Implement src/web/components/agile-timeline-view.tsx, wire agile-timeline in src/web.tsx, and expand tests/web-views.test.tsx; verify: npx vitest run tests/web-views.test.tsx
- [x] 6.3 Document Agile Timeline drag/resize, Forecast Strip, and Time-off workflows in README.md; verify: grep -q 'agile-timeline' README.md && grep -q 'timeoff-modal' README.md

## 7. Scrum & PM Dashboard

- [x] 7.1 Implement src/web/components/scrum-dashboard-page.tsx, wire scrum-dashboard in src/web.tsx, and expand tests/web-views.test.tsx; verify: npx vitest run && npm run typecheck
- [x] 7.2 Document Scrum & PM Dashboard and all 7 scope.json surface/state mappings in README.md; verify: grep -q 'scrum-dashboard' README.md && grep -q 'leave-queue' README.md

## 8. Production Build, Local Kaneo Sandbox & Browser QA

- [x] 8.1 Run production build and verify dist/web/index.css allows only agile:, agile-hatch-leave, and .dark while dist/web/ excludes server bundles; verify: npm run build && test ! -e dist/web/server.js && test ! -e dist/web/server && test -f dist/web/index.css && node -e 'const fs=require("fs");const css=fs.readFileSync("dist/web/index.css","utf8");const bs=String.fromCharCode(92);const re=new RegExp("(?:^|[{},\\s])\\.([a-z][a-z0-9-]*(?:"+bs+bs+":"+"[a-z0-9-]+)*)(?=[\\s{,:.[])","g");for(const m of css.matchAll(re)){if(!m[1].startsWith("agile"+bs+":")&&m[1]!=="agile-hatch-leave"&&m[1]!=="dark"){console.error(m[1]);process.exit(1)}}'
- [x] 8.2 Author local Kaneo sandbox in dev/local-kaneo/ (compose.yml, .env.example, kaneo-project/package.json with overrides for both vendored tarballs, kaneo-project/kaneo.config.ts, prepare-sandbox.mjs, seed-med.mjs); verify: node --check dev/local-kaneo/seed-med.mjs && node dev/local-kaneo/prepare-sandbox.mjs && bash -c 'if podman compose version >/dev/null 2>&1; then rt="podman compose"; elif docker compose version >/dev/null 2>&1; then rt="docker compose"; else echo "No compose runtime" >&2; exit 1; fi; $rt -f dev/local-kaneo/compose.yml run --rm --no-deps --entrypoint /usr/local/bin/kaneo kaneo plugin check --project /kaneo'
- [x] 8.3 Boot local sandbox on 127.0.0.1:5173, run seed-med.mjs, execute full real-browser QA walkthrough (Tree, Timeline drag/resize + Board sync, Record Time-off / Catat Cuti Waiting->Approved + Viewer/non-approver 403 rejection and authorized approver/admin approval, opt-in Custom Field mirror, Empty/Loading/Error, Light/Dark, 1440px & 390px), and record PASS results in README.md; verify: curl -sf http://127.0.0.1:5173/api/health >/dev/null && grep -q 'QA Walkthrough Result: PASS' README.md

## Apply

Run `openspec-schema-egm verify kaneo-agile-plugin-v1 --phase apply` before implementation and when resuming. Stay within the approved `files` list. Scope covers committed changes since `base`, staged, unstaged and untracked paths, including both sides of renames. Only recognized bookkeeping in this active change is exempt.

Write each group's regression tests first. Implement the behavior and update the docs in the same group. Change only `[ ]` to `[x]` after the stated check passes. Capture the actual result for each ID.

## Independent drift review and archive

Once all tasks are checked, have a fresh, read-only reviewer independent of the implementer compare the final changes and check results against the approved design and spec scenarios. Cite code, tests and observed outcomes. Stop on missing coverage, drift or unavailable isolation. Correct discrepancies and repeat the comparison after changes.

Only on a pass, write `openspec/changes/kaneo-agile-plugin-v1/drift.json` as plain JSON, without Markdown fences. Copy `reviewDigest` from the current approval in `review.md`. Replace the example keys with exactly the approved task IDs. Record actual passing results, not just commands.

Run `openspec-schema-egm verify kaneo-agile-plugin-v1 --phase archive` while the change is still active. Only after it passes, use the project's OpenSpec archive workflow. Confirm the archived change and check the living specs against the approved deltas.
