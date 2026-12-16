---
name: lz-ui-factory
description: >
  Production frontend design engineering (UI/motion craft, unslop and de-slop passes,
  brownfield audits, 9-lane prod prep, Expo/Apple motion, choreography, accessible
  primitives, CLS/stress testing) and greenfield or brownfield product discovery through
  a clickable full-app prototype. Use for /lz-ui-factory, "design engineering", "unslop",
  "de-slop", "review UI diff", "audit motion", "prep for prod", "fix layout shift",
  "bikin prototype", "brainstorm produk", "interview saya dulu", "petakan semua halaman",
  "prototype aplikasi existing", "from PRD to clickable flows", or "prototype with FigCraft,
  Figma or Doop". Covers OKLCH ramps, optical typography, iconography, Sonner/Radix/Base UI,
  Scout/Subtract/Audit motion ops, variant mixing, rendered DOM audits, taste extraction,
  and OpenSpec handoff. Not for backend logic, infrastructure, or deployment.
license: MIT
---

# UI engineering and prototype factory

## When to Use

- Ship or review production frontend UI and motion: audit UI/motion diffs, run codebase motion Scout/Subtract/Audit passes, select installed primitives, build accessible controls and Reanimated 4 or web choreography, fix dropped frames and layout shift, or tune variants interactively.
- Start with an idea, a feature request, or conflicting user reports. Work with the requester as a product manager and UX researcher before choosing a solution, or extend a working product without breaking existing journeys.
- Match scope to the ask: stop at the requested granular deliverable for a diff review, motion operation, component/fix, tuning aid, interview, or vocabulary question; otherwise deliver an interactive prototype and one navigable board of the entire agreed application (or pair with `lz-software-factory-lite` Step 4.5). Resume from the last decision, not the opening question.

## Inputs

- A problem, example, UI diff, codebase path (`package.json`, routes, tokens, components), PRD (`docs/PRD.md`, `docs/IA.md`, `DESIGN.md`, `docs/ARCHITECTURE.md`), or existing product. One is enough to start. Use the conversation language for discussion and the product's locale for UI.
- Use any supplied research, analytics definitions, design files, target devices, roles, and non-negotiable rules. Ask only about material unresolved choices. A link is context, not permission to overwrite or publish a file.
- `SKILL_DIR` means the installed folder containing this file. Resolve package resources there. Create prototype artifacts in the project's established prototype area, otherwise `.factory/prototype/<slug>/` (called `WORK` below). Never write project content into the installed skill.

## Output Structure

Route each request to the matching deliverable mode without forcing unnecessary ceremony:

### Granular On-Demand Deliverables (stop at the requested outcome without forcing a full canvas board)

- **Unslop design & writing passes:** run the squint test, two-round subtract-first walk, 7-layer visual sweep, 4-layer copy sweep, and voice POV rules ([unslop.md](./references/unslop.md)).
- **UI/motion diff review & 9-lane prod prep:** ranked findings (`Blockers / Should fix / Nits`), 10-dimension UI review (`Before | After | Why` + 3-tier lead verdict) ([evaluation.md](./references/evaluation.md)), or 9-lane production readiness sweep ([prod-prep-lanes.md](./references/prod-prep-lanes.md)).
- **Codebase motion operations & Expo/Apple motion:** read-only *Scout* (5 to 7 opportunities + rejected candidates), *Subtract* pruning (6 removal-hazard checks), or 8-category *Audit* emitting `plans/NNN-short-slug.md` ([animation-audit-and-plans.md](./references/animation-audit-and-plans.md)), plus web/gestures/interruption/LoAF recipes ([motion-recipes.md](./references/motion-recipes.md)) and Expo Reanimated 4 / Apple fluid physics ([expo-and-apple-motion.md](./references/expo-and-apple-motion.md)).
- **Production UI, color, icons, typography & components:** installed primitives and Sonner API ([components-and-sonner.md](./references/components-and-sonner.md)), dragging/hover/menu/press state machines and mobile native rules ([interaction-and-mobile.md](./references/interaction-and-mobile.md)), optical typography and 26 icon/illustration rules ([icons-and-typography.md](./references/icons-and-typography.md)), OKLCH ramps, APCA contrast, surfaces, and polish ([color-and-polish.md](./references/color-and-polish.md)), plus core [controls.md](./references/controls.md), [visual-system.md](./references/visual-system.md), and [motion.md](./references/motion.md).
- **Stress testing & layout-shift diagnostics:** 77 worst-case data payloads and 59-row CLS catalog ([break-and-cls-catalogs.md](./references/break-and-cls-catalogs.md)) with automated measurement via [shifts.cjs](./scripts/shifts.cjs).
- **Variant comparison, creative labs & video walkthroughs:** isolated variants (`0 ms` switcher), floating picker/DialKit/Leva harnesses, routing matrices, and deterministic video packaging ([prototype-and-lab-harnesses.md](./references/prototype-and-lab-harnesses.md)) using [render.cjs](./scripts/render.cjs), [lib.cjs](./scripts/lib.cjs), [reel.cjs](./scripts/reel.cjs), [click.cjs](./scripts/click.cjs), [touch-cursor.py](./scripts/touch-cursor.py), [explainer.html](./assets/explainer.html), [cursor-arrow.png](./assets/cursor-arrow.png), and [cursor-hand.png](./assets/cursor-hand.png).
- **Discovery grill, vocabulary lookup & taste/skill craft:** 1-question-per-turn interview + `brief.md` ([discovery.md](./references/discovery.md)), 336-term reverse-lookup dictionary ([vocabulary.md](./references/vocabulary.md)), copy/walkthrough contract ([communication.md](./references/communication.md)), and taste extraction or corpus-to-skill authoring ([taste-and-skill-craft.md](./references/taste-and-skill-craft.md)).

### Full-App Prototype & `lz-software-factory-lite` Integrated Deliverables

Reuse existing project artifacts instead of keeping competing copies:

1. **Brief:** `WORK/brief.md` (using [brief.md](./assets/brief.md) or equivalent existing document) feeding `docs/PRD.md` Non-Goals / exclusions with decision, affected roles, current path, desired outcome, evidence/uncertainty, alternatives, exclusions with authority and reason, and test scenario.
2. **Inventory:** freeze `scope.json` (using [scope.json](./assets/scope.json)) from the approved brief and existing routes before drawing, feeding `docs/IA.md` routes with 1:1 parity against rendered pages. Give role-specific surfaces distinct page IDs, link every job and route (including overlays and non-URL steps) to its page, and never derive expected scope from finished frames.
3. **Prototype, Design System & Canvas:** `board.json` -> `preview.html` + `handoff.json` (or a connected FigCraft/Figma/Doop canvas with board index and local-to-remote ID map), rendering real frames across the primary journey, alternate paths, and recovery states. Promote verified tokens and component contracts into Pillar 02 `DESIGN.md` and Pillar 05 state/motion rules, and hand `scope.json` + `brief.md` + `handoff.json` into Step 4.5 `/openspec-propose`. A sitemap or sheet of labeled rectangles is not a prototype.
4. **Verdict:** Audit DOM, responsive desktop + `390px` mobile checks, and Step 5 pre-release sweep, reporting what changed, observed coverage vs expected, checks actually run, unresolved risks, and the next product decision while separating stakeholder feedback, task observations, and technical checks.

## Process

1. **Identify the decision and scope.** For any web surface, run [the web capability check](./references/web.md) before HTML, CSS, browser JS, or implementation choices. For design-tool work inspect the requested [canvas adapter](./references/adapters.md) before promising capabilities. For granular UI/motion tasks, inspect `package.json`, target diffs/files, and route directly to the matching branch below ([exploration.md](./references/exploration.md)). For discovery or full-app work, read [discovery.md](./references/discovery.md):
   - **Brownfield:** inspect actual entry points, role gates, deep links, state transitions, tokens, components, tests, and available screenshots. Build an as-is inventory before proposals. Mark each item keep, change, add, or retire, with evidence and migration impact. Record behavior that must stay unchanged.
   - **Greenfield:** identify the first user, trigger, workaround, shortest valuable result, repeat visit, and failure recovery. Derive navigation from tasks, not a generic dashboard. Record what would disprove the idea.
   - **Mixed:** keep the existing shell, access model, and conventions as constraints; use discovery for the new workflow. Reconcile both sets in one inventory. Don't treat an empty checkout as proof no product exists.
2. **Interview, then challenge (when discovery is open).** Ask one unanswered decision-changing question and wait. Use neutral prompts for participants; give options and a recommendation only to decision makers. Follow [discovery.md](./references/discovery.md) through synthesis and test design. If evidence already settles a point or the request is an execution/review task, skip the interview. If instructed to proceed without questions, mark assumptions and build a reversible draft. Never simulate consent or research results.
3. **Choose what to learn.** Compare the current workaround with at least two meaningfully different paths when the solution is open. Recommend one, name a cost and a reversal signal. For missing-evidence routing, variant comparison, parameter tuning panels (wide-enough-to-fail ranges, named curve selectors, `1x`/`0.5x`/`0.25x` speed dividers; prefix `board.json` axis option IDs with a letter such as `speed-1x`, `speed-05x`, `speed-025x`), visual direction calibration, or team preference capture, use [exploration.md](./references/exploration.md). Test the riskiest step first. Then complete the entire agreed inventory, including unchanged context. Do not shrink a full-app request to the experiment.
4. **Design or engineer the shared system, controls, and motion.** Use [visual-system.md](./references/visual-system.md) for hierarchy, anti-template checks (including second-order editorial defaults), size-specific optical typography, OKLCH color/contrast, translucent material depth (`backdrop-filter`, reduced transparency, high contrast), enforceable tokens, and a component specimen. Reuse existing primitives first. Use [controls.md](./references/controls.md) for primitive and library selection, component API contracts, forms, toast/notification lifecycle, hover/press intent windows, mobile platform tells, keyboard, and accessibility; [motion.md](./references/motion.md) for the frequency and purpose gate, custom easing curves and duration budgets, multi-element choreography, fluid springs and gestures (velocity handoff, momentum projection, rubber-banding), native mobile UI-thread worklets and haptics, interruption, and compositor frame-budget performance; [communication.md](./references/communication.md) for visual, behavioral, and motion vocabulary lookup, domain microcopy, and walkthrough packaging. Read only the branches in use. Design with plausible, anonymized data at real bounds.
5. **Assemble the board (for full-app prototypes or visual exploration).** Follow [canvas.md](./references/canvas.md) and [adapters.md](./references/adapters.md). Put the design system and component gallery first. Declare product pages, every entry and labeled transition, device sizes, and individually justified state exceptions. Group by journey. For native-only work use the same coverage and spacing rules on returned IDs and actual bounds, not synthetic HTML. For local work follow [board.schema.json](./assets/board.schema.json) and [board.json](./assets/board.json), create original fragments and shared styles, then run:

   ```sh
   python3 "$SKILL_DIR/scripts/board.py" "$WORK/board.json" \
     --out "$WORK/preview.html" --handoff "$WORK/handoff.json"
   ```

   [The builder](./scripts/board.py) checks scope, transitions, reachability, and geometry before embedding the screens in [viewer.html](./assets/viewer.html). Use Flow map to walk from entry to outcome, cancel, retry, denial, and re-entry. When decisions remain open, compare variants on the same task, use Mix & tune, and save the selected configuration.
6. **Prove the result.** Follow [evaluation.md](./references/evaluation.md) for task and release evidence, UI and motion diff reviews (`Before | After | Why` table and tiered verdict), scouting missing motion opportunities, subtracting unnecessary animations (with removal-hazard checks), whole-codebase motion audits with self-contained execution plans, data-boundary stress testing, layout-shift and dropped-frame diagnosis, and the pre-release sweep. Run Audit DOM for the selected design, inspect all rendered frames at actual dimensions, exercise forms, transitions, and recovery, test responsive boundaries (`1440px` desktop and `390px` mobile), and rerun after fixes. The [DOM checks](./assets/audit.js) do not certify accessibility. Verify focus, reduced motion, and actual use separately. Compare with the brief and brownfield baseline. Run the neutral task with real participants only when available and authorized. If research is pending, deliver the test script instead of claiming validation.
7. **Hand off.** Complete [handoff.md](./references/handoff.md). Give the start link, a short task to try, decisions, expected vs verified counts, unresolved findings, and missing access. When invoked inside `lz-software-factory-lite`, sync verified routes into `docs/IA.md`, promote verified tokens and component contracts into Pillar 02 `DESIGN.md` and Pillar 05 state/motion rules, and pass `scope.json`, `WORK/brief.md`, and `handoff.json` into Step 4.5 `/openspec-propose`. Point to a specific next test. For method provenance or finding additional specialist skills see [research.md](./references/research.md).

## Critical Rules

- Separate what the code does, what the owner wants, what participants did, and what you infer. Do not turn an interview with the owner into claims about customers.
- Keep prototypes and experimental variants isolated with safe fixture data and reversible local state. No live payments, invitations, account changes, production imports, public sharing, or external uploads without explicit authorization. Preserve existing user sessions and collaborators' edits.
- Never invent routes as existing, user quotes, performance numbers, permissions, links, screenshots, or successful remote writes. Surface inaccessible screens and missing adapters explicitly.
- No forced wizard or full canvas board for settled or granular tasks. No generic visual reset in a brownfield product. No approval by silence, and no production deployment as part of prototyping or unrequested edits during read-only reviews.
