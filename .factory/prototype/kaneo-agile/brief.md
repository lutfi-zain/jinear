# Prototype decision: Hybrid Native-First Agile Plugin, Direct Timeline Planning & Time-off

Owner / date / scope / product locale / target devices: Product Owner & Engineering Team / 2026-12-18 / V1 Kaneo Plugin (`@kaneo/plugin-sdk`, server + web) / `id-ID` & `en-US` via `useT()` / Desktop `1440px` baseline (`390px` mobile pending visual validation)

**Decision due:** Product Owner confirms locked Option 1 (Hybrid Native-First Suite), Man-days one-way Custom Field mirror, zero extra MCP in V1, direct Timeline drag/resize planning rules, and lightweight Catat Cuti mechanics before OpenSpec proposal & scaffolding (or optional Doop visual additions).  
**User and event:** When organizing imported multi-level backlog (Parent Story -> Sub-tasks) and running daily Scrum standups in self-hosted Kaneo `v2.50.0`, PM, Scrum Master, and Developers currently see sub-tasks mixed into flat task lists, must open the `Display` popover to switch views, lack Day/Week/Month timeline grouping by assignee, have no Man-days (`Plan` vs `Actual`) auto roll-up or Scrum/PM dashboard, and cannot deduct team leave from weekly capacity—causing noisy backlogs, slow daily syncs, and hidden overload risk.  
**Success:** Scrum Master can inspect a Story->Sub-task tree, zoom Timeline to day level grouped by assignee, adjust task schedules or log daily standup status/effort/leave inside 1–2 clicks without duplicating task CRUD; **Baseline:** currently 0 Story roll-up views, 0 forecast strips, and 0 Man-days fields in native Kaneo (`0` custom fields configured on sample project); **Target:** 100% of scheduled project sub-tasks preserve parent roll-up (`<= 1` discrepancy), drag/resize persists to host `startDate`/`dueDate` via `useUpdateTask()`, and leaving `0` unmerged local forks of Kaneo Core; **Guardrail & reversal criterion:** Keep Kaneo's native `Board`/`List`/`Calendar` views untouched via `@kaneo/plugin-sdk` only; reopen architecture choice if host users consistently fail to find plugin views inside `Display` or `useUpdateTask()` violates rate/sync guarantees.  
**In scope / excluded with authority:**
- **In scope (Locked V1):**
  - **Option 1 — Hybrid Native-First Suite:** `projectViews` (`agile-tree` collapsible Story->Sub-task tree view + `agile-timeline` Agile Timeline & Forecast replacing built-in `@kaneo/gantt`), `taskPanels` (`effort-log` inside native `896px` Task Detail Sheet), `pages` (`scrum-dashboard` workspace Scrum & PM Dashboard), `settingsPanel` (working days, `1.0d/day` / `5.0d/week` baseline capacity, workspace holidays, and optional Custom Field mirror toggle), and `commands` (`⌘K` quick jumps).
  - **Data Strategy:** `kaneo.storage(workspaceId)` as single source of truth for `Plan (d)`, `Actual (d)`, daily standup notes, blockers, and leave records; optional one-way mirror of total `Plan (d)` and `Actual (d)` to native Kaneo `number` Custom Fields executed from the web entry via `useKaneoApi()`.
  - **Direct Timeline Planning & Catat Cuti:** Click-drag move, edge resize, unscheduled tray scheduling, click-day Daily Update modal, lightweight 3-type Time-off (`Full Day -1.0d`, `Half Day -0.5d`, `Workspace Holiday`), and simple 1-step leave status (`Waiting Approval -> Approved / Rejected`) with Open Trust by default.
- **Excluded with authority:**
  - **No Kaneo Core fork (Technical boundary + PO agreement):** Cannot move native `Board` / `List` / `Calendar` buttons outside the `Display` popover (`@kaneo/plugin-sdk` exposes no toolbar slot).
  - **Zero Extra MCP Server in V1 (PO decision):** Do not build a standalone companion MCP server in V1; Kaneo's built-in MCP (`/api/mcp` / `@kaneo/mcp`) already reads mirrored `Plan (d)` / `Actual (d)` Custom Fields and `subtask` relations, while plugin Hono routes (`/api/plugins/<id>/*`) stay Zod-validated and `KANEO_API_KEY`-compatible for future CLI/skill or V1.1 companion MCP use.
  - **No multi-level HRIS approval chain (PO decision):** Simple 1-step status (`Waiting Approval -> Approved / Rejected`) with **Open Trust by default** (any workspace member can approve/reject without complex RBAC), plus an optional Admin-managed **Designated Approvers** toggle in `settingsPanel` (protected natively by Kaneo `workspace:manage_settings`).
  - **Preserve legacy `Laju` Doop canvas `mOc_2gW1Ay` (PO/Process boundary):** Isolated from this Kaneo plugin brief.

---

## Planning Mechanics: Man-days, Direct Timeline Drag/Resize & Catat Cuti

### 1. Locked Suite Slots & Host Alignment (`DESIGN.md` & `docs/kaneo-host-inventory.md`)
- Uses `lucide-react` (`stroke-width: 2`), `Geist Variable` + `Geist Mono Variable` (`tabular-nums`), and `@kaneo/plugin-sdk/theme.css` tokens so light and dark themes switch natively.
- Honors Kaneo host CSS build gate: prefixed Tailwind v4 (`prefix(...)`), zero preflight, `@kaneo/plugin-sdk/ui` primitives first, single `useToast()` channel.

### 2. Man-days Data Contract & Native Custom Field Mirror
- **Source of truth (`kaneo.storage(workspaceId)`):**
  - Per-task effort plan (`planDays`), daily work logs (`date -> { actualDays, note, isBlocker, updatedBy }`), and member/workspace leave entries.
  - Parent Story totals (`planDays`, `actualDays`, date span) are computed deterministically from child `subtask` relations returned by `GET /api/task-relation/project/{projectId}`, avoiding stale double-counting.
- **Optional One-Way Mirror (`useKaneoApi()`):**
  - Because `PluginServerContext` exposes no server-side `kaneo.api` client, syncing total `Plan (d)` and `Actual (d)` to workspace `number` Custom Fields (`Agile Plan (d)`, `Agile Actual (d)`) runs one-way from the web client via `useKaneoApi()` whenever enabled in `settingsPanel`.
  - Direct edits to those Custom Fields from native UI or Kaneo's built-in MCP never overwrite `kaneo.storage(workspaceId)` history.
  - Must handle the `project.moved` server event to migrate project-scoped storage keys between workspaces.

### 3. Direct Timeline Planning & Drag/Resize Mechanics (`useUpdateTask`)
All schedule changes persist directly to Kaneo native `startDate` and `dueDate` via `useUpdateTask()`, keeping native `Board`, `List`, and `Calendar` synchronized automatically:
1. **Move bar (drag body horizontally):**
   - Shifts `startDate` and `dueDate` in lockstep via `useUpdateTask()`, displaying a live ghost range preview before drop.
   - **Preserves `Plan (d)`** and keeps previously logged historical daily `Actual (d)` + standup notes anchored to their actual logged calendar dates (no historical work is erased or teleported).
   - **Smart working-day skip (optional on drop / toggleable):** Automatically skips weekends (`Sat–Sun` or workspace non-working days) and assignee leave days when computing effective daily load, warning before drop if it hits a leave day.
2. **Resize bar (drag left/right edges):**
   - Updates `startDate` (left handle) or `dueDate` (right handle) via `useUpdateTask()`.
   - **Plan preservation + auto-spread:** Total `Plan (d)` stays fixed by default and is re-distributed evenly across available working days in the new span (`dailyPlanned = Plan ÷ workingDays`), e.g. resizing a `2.0d` task from 2 days to 4 working days recalculates Forecast load from `1.0d/day` to `0.5d/day`.
   - **First-time schedule auto-fill exception:** Only when scheduling a task whose `Plan (d)` is currently unset (`0` / `null`), setting or dragging its date span auto-initializes `Plan (d) = availableWorkingDays × 1.0d` (which the user can still adjust immediately).
3. **Unscheduled tray (`Belum Dijadwalkan`):**
   - Tasks lacking `startDate` / `dueDate` (such as newly imported `MED` stories or backlog items) appear in a collapsible tray alongside `agile-timeline` so PM/SM can drag them straight onto empty Timeline day columns to set `startDate`–`dueDate` and initialize `Plan (d)`.
4. **Click day cell -> Daily Update Modal (`OV-02`):**
   - Clicking any day cell on a sub-task bar opens `OV-02` to update Kaneo `Status`, `Plan (d)`, `Actual (d)` (quick chips `+0.5d`, `+1.0d`), `Daily Standup Note`, `Blocker` flag, and optional per-day plan override.
5. **Parent Story bar (read-only roll-up bracket):**
   - Aggregates `min(child.startDate)` to `max(child.dueDate)` plus summed `Plan (d)` and `Actual (d)` across linked sub-tasks; scheduling happens on actionable Sub-tasks (or standalone tasks without children).

### 4. Catat Cuti (Time-off), 1-Step Approval & Workspace Holidays
1. **Three lightweight types in `kaneo.storage(workspaceId)`:**
   - **Full Day (`-1.0d`):** Selected workspace member unavailable for the full working date(s).
   - **Half Day (`-0.5d`):** Morning/afternoon partial availability; leaves `0.5d` remaining capacity for that member.
   - **Workspace Holiday (`-1.0d` all members):** Workspace-wide public/company holiday affecting every member simultaneously (**auto-approved immediately**).
2. **Simple 1-Step Approval (`Waiting Approval -> Approved / Rejected`):**
   - **Default (Open Trust):** Any task-updating workspace member (`kaneo.guard.workspace("workspaceId", { workspace: ["read"], task: ["update"] })`, keeping read-only `Viewer` roles blocked at `HTTP 403`) can submit leave (`Waiting Approval`) AND 1-click approve/reject (`Approved` / `Rejected`) without configuring custom RBAC rules.
   - **Optional Super Admin / Approver Lock (`settingsPanel`, guarded natively by `workspace:manage_settings`):** Workspace Admin/Owner can toggle **`Restrict Leave Approvers`** (`Batasi Penyetuju Cuti`) ON and select designated approvers (`approverUserIds` loaded from `GET /api/workspace/{workspaceId}/members` showing each member's Kaneo role) atomically in `config:approvers`. When ON, only designated approvers (plus Admin/Owner as safety fallback) can approve or reject requests.
   - **Waiting vs Approved capacity impact:** `Waiting Approval` shows a subtle dashed amber **`WAIT`** indicator on Timeline & Dashboard **without deducting official capacity**. Once **`Approved`**, capacity deducts automatically and leave cells lock in.
3. **Four entry points:**
   - Bottom **Forecast Strip** in `agile-timeline`: click a member's date cell or `+ Catat Cuti` quick button.
   - **Antrean Cuti (`Waiting Approval`)** & **Team Capacity** section in `scrum-dashboard` (`pages`) with 1-click `Approve` / `Reject`.
   - **Mobile Dashboard / Timeline** (`390px`) bottom sticky action & queue cards.
   - **Workspace Settings** (`settingsPanel`): configure default working days (`Mon–Fri`), default daily capacity (`1.0d/day`, `5.0d/week`), `Batasi Approver Cuti` toggle, Custom Field mirror toggle, and workspace-wide holidays.
4. **Dynamic capacity formula & worked example:**
   - `effectiveDailyCap = (isNonWorkingDay || isWorkspaceHoliday) ? 0 : max(0, baseDailyCap - approvedLeaveDeduction)`
   - **Worked example (`Kaneo Lab` · `MED` team in W52):** Baseline `5.0d/week`. When `Bima M.`'s **2 Full Day leaves** (`Mon 21` & `Tue 22`) become **`Approved`**, `Bima M.`'s effective W52 capacity shrinks from `5.0d` to **`3.0d`**. If `Bima M.` still has **`3.5d`** planned across W52, Forecast highlights **`3.5 / 3.0d (+0.5d Overload)`**; meanwhile `Annisa S.`'s `Waiting Approval` leave on `Tue 22` displays an amber `WAIT` indicator while keeping `5.0d` capacity unchanged until approved.
5. **Visual cues & conflict guard:**
   - Approved leave displays diagonal monochrome hatched cells (`--muted` / `--border` stripe pattern) labeled **`LEAVE` / `CUTI` (`0.0d`)** or **`HALF` / `CUTI ½` (`0.5d`)** across both the Timeline date grid and bottom member Forecast Strip; pending leave displays dashed amber **`WAIT`**.
   - Dragging or resizing a task bar across an assignee's **`Approved`** `Full Day` leave or `Workspace Holiday` surfaces an overridable inline amber conflict prompt with two 1-click actions: **`Skip leave days`** (`Lewati hari cuti` — avoids blocked days) or **`Keep anyway`**.

---

## Evidence ledger

| ID | Kind | Source and context | Evidence against | Decision affected | Next test |
|---|---|---|---|---|---|
| E1 | observed | Live Kaneo `v2.50.0` DOM + CSS inspection (`DESIGN.md`, `docs/kaneo-host-inventory.md`) | Plugin slots cannot alter native top `Board \| List \| Calendar` placement outside `Display` | Option 1 Hybrid Native-First chosen over full toolbar bypass | Verify `@kaneo/plugin-sdk` package types against installed host version |
| E2 | observed | Sample imported Jira project audit (`55` tasks: `4` parent stories with `7–24` null-date sub-tasks across `4` members, `0` custom fields) | Only tested against one active project snapshot; multi-project workspaces untested | Story->Sub-task tree aggregation + unscheduled tray UX + `0`-config fallback | Test Tree + Timeline rendering with `0`, `55`, and `200+` tasks in unit/e2e |
| E3 | observed | Official Kaneo docs (`reference.md`, `mcp.md`, `mcp-stateless.md`, `authentication.md`) | No live custom plugin install tested on host yet | One-way mirror via `useKaneoApi()`, dual session + `KANEO_API_KEY` REST routes, zero extra MCP in V1 | Build starter package with `kaneo-plugin build` and check prefixed CSS gate |
| E4 | reported | Stakeholder design review (Option 1 preference, direct Timeline drag/resize + zoom + Man-days + Catat Cuti + 1-step Waiting/Approved leave flow) | Subjective stakeholder preference from interactive prototype exploration (`1` evaluator) | Planning, Catat Cuti & Open Trust leave approval lock | Conduct task card observation after adding Time-off, Approval, Settings & Mobile Doop screens |
| E5 | unknown | Mobile `390px` layout, live light-mode render, and non-admin member view inside Kaneo shell | Inferred responsive CSS rules from `@kaneo/gantt` and `DESIGN.md` tokens only | Open coverage gaps before ship | Render light mode + `390px` mobile states before OpenSpec UI freeze |

---

## Paths under consideration

| Approach | User effort | Cost or risk | Expected benefit | Reject if |
|---|---|---|---|---|
| **Option 1: Hybrid Native-First Suite (Selected)** | Click `Display -> Agile Tree` / `Timeline` once; 1-click sidebar for `Scrum Dashboard` | One extra click inside `Display` to switch from `Board`/`List` unless saved as project default | Preserves Kaneo's clean header, eye-flow continuity, and native `Board`/`List` reuse without core fork | Users repeatedly lose orientation inside `Display` |
| Option 2: Unified Agile Hub Page (Bypass `Display`) | 1 click in sidebar (`pages`), custom inner switcher | Duplicates native header filters/search and creates cramped top chrome | Zero-click switcher across Tree/Timeline/Dashboard | Rejected by stakeholder: visual crowding & tiring eye movement |
| Option 3: Lean Timeline MVP only | Replace `@kaneo/gantt` with Timeline + inline Tree | No dedicated workspace Scrum/PM Dashboard across projects | Fastest build scope | Rejected: lacks multi-project Scrum & Resource Dashboard |
| Extra Standalone Companion MCP Server in V1 | Extra npm process + API key config for AI clients | Doubles API maintenance when Kaneo MCP already exists | Exposes plugin-only standup/forecast tools directly over MCP | Rejected for V1: core Kaneo MCP + REST endpoints suffice for V1 |

**Recommendation, unresolved choice and owner:** Product Owner locked **Option 1 (Hybrid)**, **Storage + One-Way Custom Field Mirror**, **Zero Extra MCP in V1**, **Direct Timeline Drag/Resize**, and **Lightweight Catat Cuti (1-step `Waiting Approval -> Approved/Rejected`, Open Trust default + optional Admin Approver Lock)**, and selected expanding Doop canvas `kXDsJpdFE4` with Leave/Approval, Drag Conflict, Settings Panel, Empty/Loading/Error, and Mobile (`390px`) screens before `/openspec-propose`.

---

## Inventory reconciliation

| Job or existing route | Role and precondition | Current behavior | Keep / change / add / retire | Target `scope.json` ID & Doop scenes (`kXDsJpdFE4`) | Recovery or redirect | Evidence ID |
|---|---|---|---|---|---|---|
| Project Board / List (`.../board`) | PM / SM / Dev on project | Flat list / kanban (`Include Sub Tasks` mixes children); native `Display` popover (`uD2VNEbg0p`) | **Keep** (host shell unchanged) | Native host + `uD2VNEbg0p` (`320×430`) | `Use project default` / fallback to List | E1, E2 |
| Story->Sub-task Backlog Hierarchy | PM / SM / Dev on project | Flat sibling tasks with no roll-up | **Add** (`projectViews`: `agile-tree`) | `project-tree` -> `hU2freTAP2` (`1440×900`), `fhrD_iPvS_` (`Empty`), `ajZXprqys7` (`390×844` Mobile) | Empty state CTA `+ Create Story or Link Sub-task` | E2, E4 |
| Built-in `@kaneo/gantt` (`.../board`) | PM / SM / Dev | Static Gantt without Day zoom, assignee grouping, daily notes, Man-days, or leave forecast | **Retire / Replace** (`projectViews`: `agile-timeline`) | `agile-timeline` -> `QJ60ITFrUU` (`1440×900`), `3ma6gm1axq` (`1D` Drag/Leave Conflict + Tray), `fhrD_iPvS_` (`Empty`), `9LvvVuZXPP` (`390×844` Mobile), `Y2ALtQyEdl` (`OV-02`) | Toggle `agile-timeline` on and `@kaneo/gantt` off in Plugins settings; 1-click `Skip hari cuti` / `Tetap simpan` | E1, E4 |
| Task Detail Sheet (`?taskId=...`) | Dev / SM inspecting a task | Standard description, sub-tasks, relations, timer; no Plan/Actual Man-days or Daily Standup Log | **Keep + Add section** (`taskPanels`: `effort-log`) | `task-effort-panel` -> `Kzagb8J912` (`896×900`); `daily-update-modal` -> `Y2ALtQyEdl` (`480×430`); error fallback on `fhrD_iPvS_` | Read-only fallback when sub-task edits disabled; retry button on load error | E1, E3 |
| Workspace Scrum & PM Dashboard | PM / SM daily standup & capacity review | No cross-project Scrum/PM health, overload, blocker, or leave queue | **Add** (`pages`: `scrum-dashboard`) | `scrum-dashboard` -> `WxyB0vgr3T` (`1440×900`), `xzyPZ5rg8j` (`390×844` Mobile Leave Queue), `fhrD_iPvS_` (`Loading`/`Error`) | Link to Workspace Home if no active projects exist; error boundary keeps native views active | E2, E4 |
| Catat Cuti / 1-Step Approval | PM / SM / Dev submitting or approving leave / holiday | Not supported in Kaneo; manual capacity adjustment outside app | **Add** (`timeoff-modal` + Forecast strip integration) | `timeoff-modal` -> `Q5OfdU_CDa` (`500×490`, `OV-04` Open Trust modal) + `3ma6gm1axq` (`CUTI`/`WAIT`) + `xzyPZ5rg8j` (Mobile Queue) | Cancel / `Simpan Waiting` / `Simpan & Approve` / `Skip hari cuti` conflict prompt | E4 |
| Workspace Plugin Config (`/settings/workspace/plugins`) | Workspace Admin | Generic plugin toggle without working-days, capacity baseline, Open Trust / Approver lock, holidays, or mirror config | **Add** (`settingsPanel`: `plugin-settings`) | `plugin-settings` -> `EH3V9cPIQW` (`1440×900`, `1E` `704px` settings card) | Validation messages + `Reset Default (5.0d/wk)` + Admin/Owner fallback lock | E1, E3 |
| Architecture Comparison Artifacts on Doop (`kXDsJpdFE4`) | Stakeholder comparison | 1 Matrix frame (`4awecddvYS`), Option Picker (`XBlSS_YJmk`), Option 2 Hub (`Yr5n7gpgNH`, `W7AOoicqOe`, `cHYzG_uA1Z`), Option 3 MVP (`mxS0BKtBMj`) | **Keep archived on canvas** for traceability | `4awecddvYS`, `XBlSS_YJmk`, `Yr5n7gpgNH`, `W7AOoicqOe`, `cHYzG_uA1Z`, `mxS0BKtBMj` (`1440×900`) | Switcher returns cleanly to `hU2freTAP2` (Option 1) | E4 |

---

## Task card

- **Participant criteria and accommodations:** `1` Project Manager, `1` Scrum Master, and `1–2` Developers familiar with sprint/daily standups in an issue tracker; test keyboard navigation, light/dark preference, and `id-ID`/`en-US` clarity using anonymized fixtures (`Kaneo Lab`, `MED · Medical Record`, `Rama S.`, `Bima M.`, `Annisa S.`, `Dimas K.`).
- **Consent and data handling:** Verbal/written session consent; run only against anonymized sandbox fixtures (zero production workspace IDs or real team logs).
- **Start state, fixture and neutral scenario:** Pre-load project `MED · Medical Record` (`55` tasks across `4` Parent Stories including `MED-12`, `MED-13` + sub-tasks, `3` unscheduled items in tray, baseline `5.0d/week`, `Bima M.` with `2` Approved leave days logged on `Mon 21–Tue 22` and `Annisa S.` with `1` Waiting Approval request on `Tue 22`).
  1. *PM/SM Planning task:* Find an unscheduled backlog item and schedule it onto `Bima M.` in W52, then resolve the `CUTI` drag-conflict prompt or overload warning cleanly.
  2. *SM Daily Standup + Approval task:* Approve `Annisa S.`'s pending leave request and verify W52 forecast updates immediately; log a `+0.5d` blocker note on `MED-19` for `Rama S.`.
  3. *Leave logging task:* Record a Half Day (`-0.5d`) leave for `Dimas K.` and check both Timeline and Mobile `390px` dashboard views.
- **Observable completion / unsafe outcome / stopping condition:** Complete when assignee schedule, total Story roll-up `Plan (d)`, W51 capacity warning, daily log note, and half-day leave badge update visibly with `0` silent data loss. Stop and flag blocker if dragging silently changes historical logged `Actual (d)` or fails to show leave conflict.
- **Questions after the task:** Ask what they expected after resizing a task bar (whether `Plan (d)` should stay fixed and spread, or auto-change), whether `Display -> Agile Timeline` felt natural to discover, and whether any role lacked needed context.
- **Decision rule before testing:** If `>= 2` testers mistakenly assume resizing a bar silently overwrites `Plan (d)`, add an explicit inline tooltip/toggle (`Auto-spread Plan (2.0d)` vs `Adjust Plan = Days`) during implementation.

---

## Review

| Scene and device | Expected | Observed or untested | Severity | Repair or owner | Retest evidence |
|---|---|---|---|---|---|
| `4awecddvYS` + `00` + `1A`–`1C` + `OV-01`–`OV-03` (`1440×900`, Dark) | Kaneo `v2.50.0` tokens, Picker, Tree, Agile Timeline (`QJ60ITFrUU`), Scrum & PM Dashboard (`WxyB0vgr3T`), overlays | Re-verified edited `QJ60ITFrUU` & `WxyB0vgr3T` via `inspect_frame` + `get_frame_screenshot`: `problemCount: 0`; prior baseline frames retain `0` broken links in `get_prototype` | Pass | Verified baseline | Canvas `kXDsJpdFE4` (`get_prototype`: `157` ix, `0` broken) |
| `Q5OfdU_CDa` · `OV-04` Catat Cuti & Approval (`500×490`) | 1-step `Waiting Approval` / `Approved` / `Rejected`, Open Trust default, capacity impact | Initial pass caught 2-line date wrap; fixed to `22–23 Des 2026` single-line + re-inspected: `problemCount: 0` | Pass | Verified visually | Screenshot `Q5OfdU_CDa` + `inspect_frame` |
| `3ma6gm1axq` · `1D` Drag Conflict, Tray & Leave States (`1440×900`) | Unscheduled tray, hatched `CUTI` cells, dashed `WAIT`, live drag ghost, non-blocking conflict banner, Forecast | Initial pass found 4 clipped labels (`256px` col + long ghost bar); widened label col to `296px`, tightened `2.0d`/`1.5d` & ghost copy, re-inspected: `problemCount: 0` | Pass | Verified visually | Screenshot `3ma6gm1axq` + `inspect_frame` |
| `EH3V9cPIQW` · `1E` Workspace Plugin Settings (`1440×900`, `704px` panel) | Working days (`5.0d/wk`), Custom Field mirror toggle, Open Trust vs Admin Approver Lock, holidays | Inspected via `inspect_frame` + `get_frame_screenshot`: `problemCount: 0`, card fits cleanly (`y=147..688 < 900`) | Pass | Verified visually | Screenshot `EH3V9cPIQW` + `inspect_frame` |
| `fhrD_iPvS_` · `1F` Empty, Loading & Error Recovery (`1440×900`) | Monochrome Tree empty, Timeline empty (`@kaneo/gantt` parity), KPI skeleton, isolated storage error card | Inspected via `inspect_frame` + `get_frame_screenshot`: `problemCount: 0` | Pass | Verified visually | Screenshot `fhrD_iPvS_` + `inspect_frame` |
| `ajZXprqys7`, `9LvvVuZXPP`, `xzyPZ5rg8j` · `1M-A`/`B`/`C` Mobile (`390×844`) | Responsive Tree, Day Strip + `CUTI`/`WAIT` cards, Leave Queue (`Waiting Approval`) & capacity (`>=44px` taps) | Inspected all 3 frames via `inspect_frame` + `get_frame_screenshot`: `problemCount: 0`, cross-wired cleanly | Pass | Verified visually | Screenshots `1M-A`/`B`/`C` + `get_prototype` |
| Light-mode live shell render & `@kaneo/plugin-sdk` build | `:root` contrast (`>= 4.5:1`) and Tailwind prefix CSS isolation under real Kaneo host | **Untested live** — CSS `:root` tokens verified mathematically; runtime plugin build & Light-mode QA queued for OpenSpec | Open Risk | OpenSpec / Plugin build & QA | Pending live browser QA |

Target file or URL, revision, entry point and local/remote mapping:
- **Doop Canvas:** `kXDsJpdFE4` (Page `01 · Design System & Matrix`, `02 · Components` with `8` components, `03 · Architecture Prototypes` with explicit `startFrameId: XBlSS_YJmk`, Hybrid Option 1 screens `hU2freTAP2`, `QJ60ITFrUU`, `3ma6gm1axq`, `WxyB0vgr3T`, `EH3V9cPIQW`, `fhrD_iPvS_`, Mobile `ajZXprqys7`/`9LvvVuZXPP`/`xzyPZ5rg8j`, shared overlays `Kzagb8J912`, `Y2ALtQyEdl`, `uD2VNEbg0p`, `Q5OfdU_CDa`, plus retained Option 2 `Yr5n7gpgNH`/`W7AOoicqOe`/`cHYzG_uA1Z` and Option 3 `mxS0BKtBMj`).
- **Local Repo Files:** [DESIGN.md](../../../DESIGN.md), [docs/kaneo-host-inventory.md](../../../docs/kaneo-host-inventory.md), [brief.md](./brief.md), [scope.json](./scope.json).

Expected / rendered / inspected / exercised counts, exclusions and open risks:
- **Scope (`scope.json`):** `7` product views/surfaces (`31` total lifecycle states across ready/leave-queue/waiting-approval/approved/empty/loading/error/drag/conflict/saving states).
- **Rendered & Prototype Coverage (`kXDsJpdFE4`):** `1` Design System matrix (`4awecddvYS`), `8` component specimens (`AIxb3KdeN-`, `FrQ2e5mCXI`, `5cEjfVqito`, `MJtJ8oiwb_`, `3Ll3mCzLE8`, `aWOSn5r1pW`, `B47H0cPJvM`, `lR8aU43Nz3`), `18` prototype screens/overlays (`27` frames total; `157` wired interactions across `navigate`/`overlay`/`swap-overlay`/`close-overlay`, `0` broken targets). All `9` newly added/updated frames verified with `inspect_frame` (`problemCount: 0`) and `get_frame_screenshot`.
- **Exclusions:** Kaneo Core fork (`Board`/`List` outside `Display`), standalone V1 companion MCP server, multi-level HRIS approval chains (replaced with 1-step Open Trust + optional Admin Approver Lock), legacy canvas `mOc_2gW1Ay`.
- **Open Risks:** Live Light Mode rendering (`:root`) inside the actual Kaneo host and runtime behavior of `@kaneo/plugin-sdk` (`kaneo-plugin build`, `useUpdateTask()` ISO date edge cases, and `GET /api/workspace/{workspaceId}/members` pagination inside `settingsPanel`) remain to be tested during implementation & browser QA after `/openspec-propose`.
