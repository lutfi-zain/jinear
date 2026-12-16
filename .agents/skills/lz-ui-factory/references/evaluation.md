# Evaluate the task, then the release

Start with a decision: can participants try this flow unaided, did a change introduce a regression, or can the team release this build? A critique produces findings. A stress test adds reproducible data states within the authorized prototype or test environment. Change product behavior only when fixes are in scope. Keep experiments, recordings and private data out of release builds.

## Choose the evidence

| Decision | What to inspect | Limit of the finding |
|---|---|---|
| Ready for an interview | Follow each task through named canvas frames, including mistakes, exit and reset. Open interactive screens at actual size. Record simulated responses and missing paths. | Connected frames establish coverage. Only observation of participants supports claims about comprehension. |
| Ready for implementation | Compare alternatives against the same scenario and acceptance criteria. Document state transitions, permission differences, recovery rules and unresolved choices. | A prototype can illustrate a declined request. It cannot establish that a server enforces permissions. |
| Ready for release | Exercise the candidate build with representative accounts, supported devices, realistic data and controlled failures. Attach traces, test outcomes and device observations. | Source inspection, simulated devices and lab timings each have limits. State which checks still require hardware, assistive technology or field data. |

For a new product, label assumed limits and outcomes. For an existing product, compare against the current flow using identical inputs. Inspect shared components in each affected context. For a whole-app review, reconcile the route inventory with the canvas: follow every entry, branch, return and cross-role handoff. Flag isolated frames and links to the wrong state. Track inaccessible routes explicitly.

## Role-based review check template

Repeat this record for each product role and critical task. Use the review perspectives below even if one person conducts the review. Never imply that a person approved something without their input.

```text
Task / product role / permission / starting data:
Route or frame IDs / variant / build / environment:
Action sequence / expected outcome / forbidden outcome:
Observed outcome / evidence link or timestamp / untested steps:
Impact / proposed change or decision / owner / retest result:
```

| Reviewer | Check | Evidence to collect |
|---|---|---|
| Product manager | Who can finish the task? What happens to the next person in the process? | Role-to-state diagram with allowed and denied paths |
| Researcher | Give a goal without naming the control. Note detours, assistance and recovery. | Anonymized observation separated from interpretation |
| Designer | Can someone identify the record, primary action and consequence at the intended size? | Paired frames with the competing cues marked |
| Engineer | Which state owner, data constraint or shared component explains the behavior? | Source location and runtime event sequence |
| Quality or accessibility reviewer | Can another input method reach the same result after an error? | Reproduction steps, focus order and spoken feedback where tested |

Example: a requester edits a returned expense and resubmits it. Check that the reviewer sees the revised amount once, the requester cannot self-approve, and a failed resubmission retains the edits. In a prototype, mark the reviewer queue as simulated. In an integrated test, reload both accounts and compare persisted records.

## Review interface and motion diffs against the craft bar

When asked to review a UI diff, generated screen or component, inspect the entire diff first and judge it in priority order without editing files unless requested:

1. **Interaction correctness:** mouse, keyboard and touch behavior, hover intent delays, drag thresholds, release velocity, pauseable timers and IME composition guards ([controls](./controls.md), [motion](./motion.md)).
2. **Accessibility floor:** `44x44px` touch targets, labeled icon actions, visible focus rings, measured contrast, reduced motion/transparency and mobile platform tells (`16px` inputs, `100dvh`, safe areas).
3. **Layout stability:** reserved space for async loading, `tabular-nums` on changing figures and zero `font-weight` hover/active shifts ([break & CLS catalogs](./break-and-cls-catalogs.md)).
4. **Motion:** clear purpose, frequency fit, strong custom easing, `< 300 ms` budget (`300 to 400 ms` page transitions), trigger-aware `transform-origin`, compositor-only properties and mid-flight interruptibility.
5. **Spacing and hierarchy:** consistent spacing scale, aligned edges, dominant next action and domain restraint.
6. **Typography:** size-specific optical tracking and leading, safe wrapping and real font weights.
7. **Surface and depth:** concentric nested radii, consistent shadow vs hairline rules and adapted dark-mode surfaces ([visual system](./visual-system.md)).
8. **Component API:** clear `value` vs `defaultValue` ownership, forwarded refs and ARIA attributes, and slot/children composition (only when introducing a shared component).
9. **Performance:** unbounded or `> 200`-row lists virtualized, images sized and lazy-loaded below the fold, zero per-frame render storms, and nothing blocking first paint.
10. **Final polish:** custom `::selection`, scoped custom scrollbars (never page-wide), designed empty/error states, and `z-index` from a fixed scale or `isolation: isolate`.

### Escalation triggers (flag on sight)

These 13 patterns are almost always defects; flag immediately without deliberation:
1. `transition: all` (or Tailwind `transition-all`) - unbounded property animation.
2. Hover-only access to a core action with no keyboard or touch equivalent.
3. Icon-only button with no accessible label (`aria-label` or visually hidden text).
4. Animating `width`, `height`, `margin`, `top`, or `left` instead of `transform` / `opacity`.
5. `ease-in` on an entrance, hover, or press (`ease-in` is allowed only on a subtle exit of `<= 150 ms` paired with an `ease-out` enter).
6. Animation on a keyboard shortcut, command-palette toggle, or `100+/day` action.
7. Dynamic number or async value with no reserved space or `tabular-nums` (causes layout shift).
8. `<input>` under `16px` where the primary pointer is coarse - iOS zooms on focus (a width breakpoint like `md:text-sm` does not count because an iPad is wide and still zooms; use `text-base pointer-fine:text-sm`).
9. `z-index: 9999` or an arbitrary large `z-index` instead of a scale.
10. Raster image scaled up (blurry on retina) or an untuned SVG dropped in at the wrong size.
11. `font-weight` changing on hover or active (reflows text by a pixel).
12. Unbounded list or list exceeding `200` rows rendered without virtualization.
13. Missing `prefers-reduced-motion` handling on anything that moves.

Lead general UI reviews with a one-line verdict (**Blocked**, **Approve with changes**, or **Ship it**, where **Blocked** means at least one finding breaks interaction or the accessibility floor), then rank findings as **Blocking**, **Should fix**, and **Nits**, citing `file:line` and exact replacement values. Approval is the absence of findings, not the absence of effort: if nothing is wrong, issue a clean **Ship it** rather than manufacturing nitpicks.

For dedicated motion and animation diff reviews, enforce these **Ten Non-Negotiable Standards** and prefer earlier fixes on the **Remedial Preference Hierarchy** (`1. Delete -> 2. Reduce -> 3. Fix easing -> 4. Fix origin/physicality -> 5. Make interruptible -> 6. Move to compositor -> 7. Asymmetric timing -> 8. Polish -> 9. Accessibility & cohesion`):

1. Justified purpose (reject "looks cool" on daily workflows).
2. Frequency-appropriate (`100+/day` and keyboard actions stay at `0 ms`; live selection highlights track the cursor immediately).
3. Responsive, strong custom easing (`ease-in` on entrances/hovers/presses is an automatic block; allowed only on subtle exits `<= 150 ms` paired with an `ease-out` enter; built-in named curves lack acceleration).
4. Sub-`300 ms` product UI matched to curve steepness; exits shorter and simpler than entries.
5. Origin and physical correctness (trigger-anchored popovers, never `scale(0)`, press `scale(0.97)`, hover `1% to 2%` on an inner child).
6. Interruptibility (transitions and springs over `@keyframes` on rapidly toggled UI; `useMotionValue` for `1:1` drags).
7. Compositor-only properties (`transform`, `opacity`, `clip-path`; no inherited parent CSS vars per frame; full `transform` string under load).
8. Accessibility (`prefers-reduced-motion` gentler rather than deleted; CSS hover gated behind `@media (hover: hover) and (pointer: fine)`).
9. Asymmetric timing (slow deliberate hold on `linear`, snappy `ease-out` cancel/release).
10. Cohesion and spatial consistency (one entrance per container, varied non-uniform stagger, exit direction matching entry, subtle `2px` blur crossfade masking).

**Do not flag valid patterns:** `transform-origin: center` on centered modals; `linear` on marquees, spinners, timers, hold-to-confirm or constant 3D rotation; built-in `ease` on hover/color/opacity; fast `ease-out` snap-back on hold release; longer one-shot marketing intros; `500 ms` full sheets on steep `cubic-bezier(0.32, 0.72, 0, 1)`; `@keyframes` on non-interruptible loops or one-shot intros; and Tailwind v4 `hover:` utilities (already media-gated).

Output motion reviews in two required parts:
- **Part 1 - Findings table:** one markdown table with `Before | After | Why` columns (never a bulleted list), citing exact code and replacement values from [motion](./motion.md).
- **Part 2 - Verdict:** findings grouped by impact tier (`1. Feel-breaking regressions`, `2. Missed simplifications`, `3. Performance`, `4. Interruptibility & timing`, `5. Origin, physicality & cohesion`, `6. Accessibility`) citing `file:line`, closing with an explicit **Block** or **Approve** decision.

## Scout, subtract or plan motion across a codebase

Match codebase-wide motion tasks to one of three distinct modes:

- **Scout missing opportunities (read-only):** Start with a default answer of **no** ("sometimes the best animation is no animation") and cap proposals at **5 to 7** per app. Every proposal must state exact values (`cubic-bezier`, duration, transform, `transform-origin`, `file:line`) and pass all four ordered gates: *1. Frequency, 2. Purpose, 3. Speed budget, 4. Function over decoration*. Report an **Opportunities** table (`Location | Today | Proposed motion | Purpose | Frequency`), **Left alone** (2 to 5 rejected candidates naming the exact gate that killed each) and a **Verdict**.
- **Subtract unnecessary motion (subtraction-only edits):** Put every existing animation on trial without adding or retuning motion. Delete keyboard-triggered (`100+/day`), high-frequency navigation/tab/row, refresh-triggered functional data (charts, tables, counters that animate on load instead of value change), purposeless per-section scroll reveals, idle pulsing orbs, spinners/skeletons under `300 ms`, and `transition: all`. Reduce `tens/day` or over-budget motion to `<= 150 ms` color/opacity or `<= 30 ms` staggered fades. Before removing any item, inspect six **Removal Hazards**: (1) hidden `opacity: 0` start states (`forwards` or `initial`), (2) `onAnimationEnd`, `transitionend`, `onExitComplete` or duration `setTimeout` waiters, (3) `AnimatePresence` unmount timing, (4) `layout` animations masking an underlying layout shift (keep and report the shift), (5) focus moved inside animation callbacks, and (6) tests asserting animation classes or durations. Clean up orphaned `@keyframes`, `motion.*` wrappers, empty `AnimatePresence` blocks and unused tokens (ask before uninstalling packages). Report **Removed and reduced** (`# | Location | Was | Verdict | Deciding branch`), **Kept (REQUIRED)** (up to 5 surviving items with saving purpose, plus poorly built keepers routed for fixing), and **Cleanup and verdict**.
- **Audit and write self-contained execution plans (read-only on source):**
  1. *Recon:* map stack, motion definitions, existing tokens, brand personality (crisp fast tool vs expressive consumer app) and surface frequency map.
  2. *Audit:* apply all eight categories (`1. Purpose & frequency`, `2. Easing & duration`, `3. Physicality & origin`, `4. Interruptibility & springs`, `5. Performance`, `6. Accessibility`, `7. Cohesion, hierarchy & spatial consistency`, plus `8. Missed opportunities` separated afterward) to every animated surface. Scale subagent fan-out by effort (`quick` high-traffic HIGH severity only, `standard` all interactive UI, `deep` full repo).
  3. *Vet and prioritize:* re-read every cited `file:line`, filter exemptions and present one table ordered by leverage (`impact / effort`, shared tokens above single-surface issues): `# | Severity (HIGH/MEDIUM/LOW) | Category | Location | Finding | Fix summary`. Confirm selection before generating plans (or take the top 3 to 5 non-interactively).
  4. *Write self-contained plans:* emit `plans/NNN-short-slug.md` and `plans/README.md` stamped with `git rev-parse --short HEAD`, severity, category, problem + broken rule, `Where` table + quoted current code, exact target code (inline every curve, duration and origin; when editing a shared token, audit every consumer's easing role), an exemplar file in the repo, ordered steps, out-of-scope guards and Build / Behavior / Feel verification checkboxes. Support `plan <description>`, `execute <plan>` (isolated worktree + motion diff review) and `reconcile` (mark completed plans and refresh line numbers).

## Stress the data boundary

1. Map each rendered value to its origin, accepted range, optionality and formatting rules. Include derived totals, media, translated actions and collection lengths. Record disagreements between input validation and imported records. Mark missing limits as unknown.
2. Use the normal data input to supply deterministic, synthetic records. Provide a development-only selector or paired canvas frames for typical, mixed extremes, empty, single and high-volume data. Make the selected case reproducible after reload. Vary one input at a time to isolate a failure.
3. Combine short names, combining characters, bidirectional text, a long unbroken reference, missing images, absent metadata, negative balances, rollover dates and counts crossing a digit boundary. Distinguish zero from unknown, an empty account from no matches, and denial from a network failure.
4. Compare the real container, narrowest and widest supported layouts, enlarged text or 200% zoom, and applicable languages and themes. Check clipped glyphs, displaced actions, incorrect plurals, ambiguous identifiers and inaccessible overflow. Let descriptive text wrap, protect action space and expose full shortened values without requiring hover. Keep comparable amounts and distinguishing reference digits visible.
5. Record the triggering value, environment, impact and recommended treatment. Preserve successful cases as regression examples. After an authorized fix, replay all variants, including typical data.

## Diagnose delay and unexpected movement

Measure the reported interaction separately from loading. Use the platform profiler to trace input, work and presentation. Compare like-for-like runs against the agreed budget. For web work, distinguish largest contentful paint, interaction latency and cumulative layout shift (CLS). A single lab interaction does not establish population performance.

- If startup stalls, trace the critical request chain. Prioritize the visible image and necessary fonts, defer offscreen media, and precompute content that does not vary by request. Check transfer size and time to first useful content again.
- If scrolling or canvas navigation stalls, inspect mounted rows, frames and active loops. Page large datasets or render the visible region with a small buffer. Pause unseen media. Verify keyboard navigation, selection, scroll position and frame links survive recycling.
- If dragging or interactive motion drops frames, walk this ordered 7-step diagnosis checklist:
  1. **Non-composited properties:** check for `width`/`height`/`padding`/`margin`/`top`/`left` or paint-tier `box-shadow`/`border-radius` (often hidden inside `transition: all`) and swap down to `transform`, `opacity`, `filter: drop-shadow(...)` or `clip-path`.
  2. **Main-thread collision:** `requestAnimationFrame` drivers (or `motion/react` `x`/`y`/`scale` shorthands and `layout`) stutter when navigation, hydration or data loading occupies JS; switch to CSS, WAAPI or `motion/react`'s full `transform` string.
  3. **React re-renders per frame:** remove `setState` calls inside `requestAnimationFrame`, scroll or gesture handlers; write `style.transform` or a motion value directly.
  4. **Performance degrades as items grow:** check for an inherited CSS variable updated per frame on a parent container (recalculating styles for every descendant); set `transform` directly on the moving element.
  5. **Animated CSS variables:** inspect for `setProperty("--...")` inside drag or scroll loops.
  6. **Heavy `blur()`:** keep animated `filter: blur()` at or below `~20px` (`2 to 5px` for crossfades), especially in Safari.
  7. **CPU/GPU handoff shift or expensive filters:** add `will-change: transform` (or SVG `contain: layout style paint` + `translateZ(0)` on `[data-animate]`) **only after** measuring dropped frames or a 1px shift, never preemptively.
  Confirm every fix with before/after DevTools Performance traces on a real mid-range phone over remote debugging; desktop CPU throttling does not model mobile GPU or memory limits.

For jumps, capture each affected route with an empty cache and slow network at phone and desktop widths. Record a timeline through validation, pending labels, overlay opening, delayed banners, pagination and live updates. Pair layout-shift entries with video or timestamped bounds. Inspect events near input even when CLS excludes them. Distinguish an intentional expansion from a later jump that moves a tappable target.

Trace the first size change upstream of the displaced element. Reserve media proportions, match loading geometry and fallback font metrics, stabilize scrollbar space, or reserve the widest changing label. Equal-width digits still need room for another digit. Fix the shared cause rather than hiding the page. Replay the same sequence and compare matched clips, displacement, timing and CLS where available. Inspect for new movement elsewhere.

## Release decision

On a release pass (the pre-release sweep - see the full 9-lane fix-first procedure in [prod-prep-lanes](./prod-prep-lanes.md) and stress/CLS catalogs in [break-and-cls-catalogs](./break-and-cls-catalogs.md)), check all applicable routes for these four failure groups:

- Unnamed controls, poor contrast, invisible focus, keyboard traps, inaccessible dismissal, hover dependence or motion without a reduced alternative.
- Touch targets obscured by system insets or software keyboards, blocked zoom, lost input, repeated submissions, unclear destructive actions or recovery that discards work.
- Blank pending, empty or failed views; stale data after navigation; broken theme restoration; inconsistent type, spacing, layering or feedback that obscures meaning.
- Debug panels, sensitive logs, sample claims, broken links or test routes in the release. Check page titles and, on public pages, descriptions, indexing directives and sharing previews.

Lead with the scoped verdict: ready, blocked or insufficient evidence. Block on exclusion, data exposure, incorrect transactions or an impossible core task. Rank recoverable defects next and cosmetic observations last. Group repeated symptoms by cause. Cite the frame or source location, proposed correction, status and proof for each. Report actual project check results separately from checks still needed, with an owner and an observable pass condition for each gap.
