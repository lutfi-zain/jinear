# lz-ui-factory

[MIT](https://opensource.org/license/mit) | [Agent Skills](https://agentskills.io/specification) | Python 3.9+ standard library for the offline viewer

UI engineering and product prototype factory. Use it either on-demand for production frontend/motion engineering (UI and motion diff reviews, codebase motion Scout/Subtract/Audit passes, primitive selection, optical typography, OKLCH and translucent surfaces, fluid gestures, dropped-frame/CLS fixes, and variant tuning) or end-to-end for greenfield and brownfield product discovery through a playable offline board or connected design canvas integrated with `lz-software-factory-lite`.

```mermaid
flowchart LR
  UI["UI Diff, Motion Audit, or Component Task"] --> ENG["Granular Engineering & Evaluation"]
  NEW["New Product Brief"] --> DISC["Discovery Interview & Route Inventory"]
  OLD["Existing Routes & Roles"] --> DISC
  DISC --> COMP["Compare Workflows & Mix"]
  COMP --> BOARD["scope.json & board.json"]
  BOARD --> CANVAS["Playable Board or Design Canvas"]
  CANVAS --> SYNC["Promote to DESIGN.md & OpenSpec"]
  SYNC --> VERIFY["Audit DOM & Pre-Release Sweep"]
```

## Two Operating Modes

### 1. Granular On-Demand Frontend & Motion Engineering

Stop cleanly at the requested deliverable without forcing a full canvas board:

- **Unslop design & writing passes:** Run the squint test, two-round subtract-first walk, 7-layer visual de-slop sweep, 4-layer writing/microcopy sweep, and voice POV checks ([unslop.md](./references/unslop.md)).
- **UI & motion diff review and 9-lane prod prep:** Ranked findings (`Blockers / Should fix / Nits`), 10-dimension UI review (`Before | After | Why` + 3-tier lead verdict) ([evaluation.md](./references/evaluation.md)), or 9-lane production readiness sweep ([prod-prep-lanes.md](./references/prod-prep-lanes.md)).
- **Codebase motion operations & Expo/Apple motion:** Read-only *Scout*, *Subtract* pruning, or 8-category *Audit* emitting `plans/NNN-short-slug.md` ([animation-audit-and-plans.md](./references/animation-audit-and-plans.md)), plus copy-ready web/gestures/interruption/LoAF recipes ([motion-recipes.md](./references/motion-recipes.md)) and Expo Reanimated 4 / Apple fluid motion ([expo-and-apple-motion.md](./references/expo-and-apple-motion.md)).
- **Visual system, OKLCH color, icons, typography & polish:** Optical typography & Tailwind v4 mappings ([icons-and-typography.md](./references/icons-and-typography.md)), OKLCH ramps, APCA contrast, surfaces, z-index/scrollbar/no-flash polish ([color-and-polish.md](./references/color-and-polish.md)), and enforceable `DESIGN.md` / kitchen-sink setups ([visual-system.md](./references/visual-system.md)).
- **Components, Sonner, interaction details & mobile native:** Polymorphic `asChild` design, 16-row library matrix, full Sonner API ([components-and-sonner.md](./references/components-and-sonner.md)), dragging/hover/menu/press state machines and mobile native checklists ([interaction-and-mobile.md](./references/interaction-and-mobile.md)), and accessible controls ([controls.md](./references/controls.md)).
- **Stress testing & layout-shift diagnostics:** 77 worst-case data payloads and 59-row CLS catalog ([break-and-cls-catalogs.md](./references/break-and-cls-catalogs.md)) backed by [shifts.cjs](./scripts/shifts.cjs).
- **Variant comparison, creative labs & video walkthroughs:** Isolated side-by-side variants, floating picker/DialKit/Leva harnesses, routing matrices, and deterministic video packaging ([prototype-and-lab-harnesses.md](./references/prototype-and-lab-harnesses.md)) using [render.cjs](./scripts/render.cjs), [lib.cjs](./scripts/lib.cjs), [reel.cjs](./scripts/reel.cjs), [click.cjs](./scripts/click.cjs), [touch-cursor.py](./scripts/touch-cursor.py), [explainer.html](./assets/explainer.html), [cursor-arrow.png](./assets/cursor-arrow.png), and [cursor-hand.png](./assets/cursor-hand.png).
- **Discovery interview, vocabulary lookup & taste/skill craft:** One-question-per-turn product grill + `brief.md` ([discovery.md](./references/discovery.md)), 336-term reverse-lookup dictionary ([vocabulary.md](./references/vocabulary.md)), copy/walkthrough contract ([communication.md](./references/communication.md)), and taste extraction / corpus-to-skill authoring ([taste-and-skill-craft.md](./references/taste-and-skill-craft.md)).

### 2. Full-App Prototype & `lz-software-factory-lite` Integration

Produce linked artifacts from discovery through build verification:

1. **Brief (`WORK/brief.md`):** Captures problem, roles, Non-Goals, and excluded surfaces with authority and reason, feeding `docs/PRD.md`.
2. **Inventory (`scope.json`):** Freezes `{id, role, route, states}` independently from finished frames and feeds `docs/IA.md` routes with 1:1 parity against rendered pages.
3. **Prototype, Design System & Canvas (`board.json` -> `preview.html` + `handoff.json`):** Renders desktop and `390px` mobile screens onto an offline viewer or connected FigCraft, Figma, or Doop canvas; promotes verified tokens and component contracts into Pillar 02 `DESIGN.md` and Pillar 05 state/motion rules; and hands `scope.json` + `WORK/brief.md` + `handoff.json` into `lz-software-factory-lite` Step 4.5 `/openspec-propose`.
4. **Verdict:** Combines `Audit DOM`, responsive desktop (`1440px`) + mobile (`390px`) inspection, and the Step 5 pre-release sweep.

## Try it

- `/lz-ui-factory Review this PR UI diff for accessibility, layout stability, and motion regressions.`
- `/lz-ui-factory Audit motion across src/components and produce self-contained execution plans.`
- `/lz-ui-factory Build a reusable confirmation popover using our installed Radix primitives with origin-aware motion and 390px touch targets.`
- `/lz-ui-factory Bantu saya mencari masalah utama penjadwalan piket. Interview saya dulu, lalu buat prototype semua halaman.`
- `/lz-ui-factory Audit the current returns flow for staff and managers. Preserve deep links, compare two approval paths and build a local board.`
- `/lz-ui-factory Map every screen in this brief to the supplied Doop canvas, including failed requests and retries.`

Read [SKILL.md](./SKILL.md) for the workflow and [research.md](./references/research.md) for public sources. FigCraft, Figma, and Doop use the capabilities of the connected client. No accounts or MCP tools are required for local review.

## Run the example

From this skill's directory:

```sh
python3 scripts/board.py assets/board.json --out /tmp/shift-review.html --handoff /tmp/shift-handoff.json
python3 -m unittest discover -s scripts -p 'test_*.py' -v
```

Open `file:///tmp/shift-review.html`. Play the roster, request a swap, enter a fictional reason, and check the receipt. Withdraw the request. Use **Flow map** to try the failed connection and recovery. The example contains a component gallery and seven product scenes across three pages. The two viewports produce 16 frames. No request leaves the browser.

Choose a review frame, try the three presets, and use **Mix & tune** to combine the stacked layout with the approval callout. Adjust row padding, save the mix, and run **Audit DOM**. The report checks the current mix, not other presets or a screen reader session.

For a new project, freeze [scope.json](./assets/scope.json) independently of [board.json](./assets/board.json). The [schema](./assets/board.schema.json) describes the input; the compiler checks declared scope, state exceptions, actual fragment links, and spatial bounds. The [handoff checklist](./references/handoff.md) covers the implementation package.

Follow [canvas.md](./references/canvas.md) for your own inventory and fragments. The generated file contains the source content. Review it for private data before sharing. A local board does not update a remote design file.
