# Visual decisions across screens

Use this procedure to establish a visual language, extend an existing product, diagnose inconsistent screens or judge the system as a whole. For a prototype, keep decisions in the prototype and its handoff. Changing shared code, enforcement or team policy requires separate authority. In a review, report evidence without editing the product.

## Find the starting point

**Existing product.** Identify the active styling mechanism, loaded theme, reusable component boundary, preview gallery and guidance. Trace a rendered element back to its definitions and callers. Distinguish authored values from generated outputs and unused files. Confirm uncertain ownership before treating a feature-specific pattern as shared. Include an unchanged representative frame on the canvas.

Inventory color, typography, spacing, corner, depth and motion values with usage counts and example locations. Map recurring raw values to the jobs they perform. Show near matches side by side in context. Merge only with approval and only if they should change together. Identical colors for a grid line and a disabled label may need different mappings in another mode. Preserve intentional distinctions. Record unsupported uses separately from known migration work.

**New product.** Use interview evidence for the audience, most frequent task, working environment, content density, supported scripts, display modes and brand constraints. Resolve missing high-impact choices with examples. Start with the roles needed by the first complete workflow. Compare a busy screen with a sparse one before expanding the system. Mark defaults as provisional until accepted.

Maintain one authoritative definition per decision in the project's existing format. Map base values to semantic roles, then have components consume those roles. For example, a dispatch timeline uses `stop.conflict.text` on `stop.conflict.fill`; both refer to palette entries that can vary by theme. Specify the purpose, allowed backgrounds, example use and any justified alternative. Derive platform artifacts from the same definitions. Verify that the actual preview loads them.

## Arrange information before styling

Write down what users must notice, compare and do. Order the screen and reading sequence accordingly. In dispatch, a late stop needs its promised window, assigned driver and reason for delay together. Align times down the list. Put "Reassign stop" at the point of decision. Keep route deletion separate. Give the current task one dominant action when a next step exists. A monitoring view may need none.

Check every screen against eight foundational principles: **Purpose** (decide what not to build), **Agency** (offer choices, easy undo for slips, and reserve confirmation dialogs strictly for irreversible destructive actions), **Responsibility** (timely privacy prompts, safety guards and previews against harmful AI or operator actions), **Familiarity** (consistent metaphors, placement and physical behavior), **Flexibility** (adapt to touch vs pointer platforms, inclusive sizing and personalization when one layout cannot fit all), **Simplicity over false minimalism** (surface essential context clearly and push secondary controls one level deeper rather than hiding everything behind one icon), **Craft** (defensible spacing, alignment and typography) and **Delight** (earned by getting the first seven right, never decorative confetti).

- Use destination links for distinct places, tabs for alternative views of one subject and buttons for actions. Group settings by user goal. Use interview terms in navigation and persistent field labels, preferring content-specific names (`Schedule`, `Requests`) over vague umbrellas (`Home`). Place controls beside what they affect so mapping is self-evident.
- Answer four wayfinding questions on every screen: *Where am I? Where can I go? What is there? How do I get out?* Support four distinct feedback states: *status, completion, warning* and *error* (validating inline rather than waiting until final submit).
- Use shared alignment edges. Give related items less space than unrelated groups. Set spacing on the container so omitted children leave no holes. Widen or collapse columns where real labels, actions or data stop fitting. Keep the focused item visible beneath fixed controls.
- Distinguish first use, no matches, denied access and failed retrieval. For example, offer "Clear filters" when filters hide every stop. For a failed reassignment, identify the conflict, retain the edit and offer a way to choose a different driver.

Audit against both first-order and second-order generic templates before finalizing visuals. Strip first-order tells first: unchosen indigo/violet gradients, frosted cards over flat fills, floating hero glow orbs, emoji feature badges, gradient-clipped headings, fabricated social proof, and three-card or bento grids sized before knowing the content. When a screen drops those defaults, verify it did not slide into a second-order "tasteful template": cream or off-white canvas, serif headline with one italic accent word, numbered `01 / 02 / 03` section labels, small uppercase monospace tags and pill-shaped buttons. Use any element only when the product chose it; let the domain task dictate the structure (such as a time axis shared by route rows) and repeat one intentional cue across views. Check that a reviewer can locate the urgent stop and explain the next step without relying on color or a walkthrough.

## Set and test type

Define each text role by family, size, weight, leading, tracking and wrapping. Default to the platform system font stack (`system-ui, sans-serif`) unless a custom typeface earns its place, and enable `font-optical-sizing: auto`. Check glyph coverage and distinguishable characters in actual identifiers. Load only required styles and scripts. On the web use compressed font files such as WOFF2, specify supported variable ranges and match fallback metrics. Inspect the rendered face and weights, including delayed or failed loading. Check for synthetic bold, missing glyphs and shifted controls.

Set tracking (`letter-spacing`) and leading (`line-height`) inversely with text size rather than reusing one fixed tracking across every role. Large display titles need negative tracking (`-0.02em` to `-0.035em`) and tight leading (`1.05` to `1.15`). Start body prose near `1rem`, `0` tracking, `1.5` line height and a measure near 65 characters for Latin prose; add slight positive tracking on small labels and uppercase microcopy so letters stay open. Build hierarchy from **weight, size and leading as a set**, using weight to add emphasis without consuming extra horizontal width. Align comparable numbers by place value and enable `tabular-nums` for updating times and counters, reserving space for digit-count changes. Never change `font-weight` on hover, active or selected states; swapping weight reflows text by a pixel, so signal state with color, background or a non-reflowing indicator instead.

Let names wrap before hiding useful information. Supply an accessible way to expand clipped text. Keep units with quantities and allow long identifiers to break without changing copied data. Size layout spacing in `rem` or `em` so containers grow cleanly with Dynamic Type and 200% enlarged text. Mark language and direction, use logical alignment and check translated labels and mixed-direction content. Keep links recognizable, text selection legible and touch input text at least 16 CSS pixels on the web to avoid focus zoom.

## Calibrate color and depth

1. **Choose roles in context.** Separate actions, selected items, system status and warnings by wording or shape as well as color. For new ramps, adjust perceptual lightness in OKLCH around a chosen hue. Reduce chroma as needed to fit the target gamut. Compare different hues relative to each hue's available chroma. Keep an sRGB equivalent for wider-gamut accents. When converting existing values, compare rendered results and retain formats required by consumers.
2. **Adapt each mode.** Reassign roles for background, recessed areas, overlays, text, edges and accents. Tune colored text, tints and filled actions separately. In dark mode, distinguish elevated areas with a surface step or a light edge where shadows disappear. Verify the same visual ordering survives a theme switch.
3. **Measure actual pairs.** Include transparency, underlying images, interaction states and the least favorable part of gradients. For WCAG 2 AA use at least 4.5:1 for ordinary text, 3:1 for large text (18 pt regular or 14 pt bold) and 3:1 for essential non-text controls and indicators against adjacent colors. Adjust lightness and remeasure; a difference in OKLCH lightness alone proves nothing. Record any supplementary perceptual contrast assessment separately, with text size and weight.
4. **Show boundaries deliberately.** Pick one depth cue per surface rather than stacking border, shadow and gradient together. Use hairlines (`0.5px` at `2dppx`, `1px` otherwise) for layout separation such as row dividers and input edges, and a layered translucent shadow stack for elevated cards, menus and dialogs (collapsing light-mode shadows down to a `1px` low-opacity white ring in dark mode). For closely nested concentric corners within `24px`, compute `inner = max(0, outer radius - padding)`. Inspect edges at actual pixel density. Give photos and previews a `1px` inset outline (`outline-offset: -1px`) using pure black at `10%` in light mode and pure white at `10%` in dark mode, never tinted neutrals. If a decorative gradient bands, add eased intermediate stops; use `mask-image` rather than background-matched gradient overlays, and keep fades off readable scroll lists.
5. **Use translucent materials with hierarchy and environmental fallbacks.** Where content scrolls beneath floating navbars, toolbars or sheets, use translucent chrome (`backdrop-filter: blur(20px) saturate(180%)` with a semi-transparent surface and bright `1px` top highlight edge). Encode hierarchy through material weight: darker, heavier translucency for structural sidebars and lighter translucency for floating interactive controls; never stack one light translucent layer directly on top of another. Scale blur strength and shadow depth to surface size and background complexity. Pair modal tasks with a dimming scrim that pushes background layers back, and keep parallel non-blocking panels scrim-free with translucency and offset. Keep text legible over translucent layers via vibrancy (higher contrast, slightly heavier weight, slight positive tracking, with accent color placed on solid layers rather than translucent foreground text). Replace hard `1px` header dividers with soft scroll-edge masks only where floating chrome overlaps scrolling content, and materialize glass panels by animating blur radius and scale together on enter and exit. Always support `prefers-reduced-transparency: reduce` (solid or near-solid opacity with `backdrop-filter: none`) and `prefers-contrast: more` (near-solid backgrounds with high-contrast borders).

For deeper prescriptive rules, see `./unslop.md` (de-slop pass), `./icons-and-typography.md` (iconography and type), and `./color-and-polish.md` (OKLCH, surfaces, and UI polish).

## Make reusable decisions enforceable

Establish and enforce a design system in four gated parts, in strict order. Never start a later part before the earlier one is complete; the agent counts and proposes, while the user approves every merge, role name, and `whenNotToUse` / `Avoid` rule.

### Setup order (4 gated parts)

1. **Part 1 - One source of truth (`DESIGN.md` + `scripts/ds-theme.ts`):**
   - *Existing product:* Inventory all raw colors, type steps, radii, spacing, shadows, durations, and easings with counts and example locations. Shortlist merges when two values differ by `<= 0.02` in both OKLCH lightness and chroma and `<= 10` degrees in hue (skip the hue check when both chromas are `< 0.02`), or `<= 1px` for sizes and radii. Merge only when they perform the same job.
   - *New product:* Ask product/audience, 1-2 visual references, accent color, mode (light/dark/both), and density; propose a minimal token set (`surface`, `content`, `border`, `accent`, `danger`, 5 type sizes, 3 radii, 2 shadows, 2 durations) and verify `>= 4.5:1` contrast.
   - Author `DESIGN.md` under `150` lines of prose with YAML front matter (primitives + per-mode role mappings) and one bullet per role (`Use` line, plus `Avoid` naming `why` and `what to use instead` only for real observed mistakes). Have `scripts/ds-theme.ts` generate the active CSS `@theme` (or JS/TS token module) from `DESIGN.md`. Never use per-component `dark:` overrides.

2. **Part 2 - Components with taste (`<name>.meta.ts`):**
   - Confirm reusable component folders with the user and record them in `DESIGN.md`.
   - For each component (most-imported first), write a co-located `<name>.meta.ts` using a shared `ComponentMeta` schema:
     ```ts
     export const buttonMeta = {
       component: "Button",
       whenNotToUse: [
         {
           when: "Navigating to another page",
           why: "Buttons announce an action; navigation should be a link.",
           instead: "<Link>",
         },
       ],
       limits: {
         maxLabelChars: 24,
         maxPerView: { prop: "variant", value: "primary", max: 1 },
       },
       aliases: ["CTA", "action"],
       replaces: ["button"],
       example: '<Button variant="primary">Save changes</Button>',
     } satisfies ComponentMeta;
     ```
   - `limits` must be numeric (`maxLabelChars`, `maxPerView`), never prose. Include optional `allowedClasses` and `allowedStyles` when checked by the validator.

3. **Part 3 - Verifiable styles (`@shadcn/lint` or narrowed props):**
   - Start strict: callers may pass layout classes only (`margin`, `width`, `flex`).
   - On Tailwind v4 + Node `20.19+` + ESLint `9.30+` or Oxlint `1.80+`, configure `shadcn/no-restyle`, `shadcn/no-raw-colors`, and `shadcn/no-arbitrary-values` (disabled inside the component folder, with `settings.shadcn.note` pointing to `DESIGN.md` and `.meta.ts`). On existing codebases, capture legacy findings in `eslint-suppressions.json` (or `"warn"` in Oxlint for validator gating).
   - Otherwise, enforce `allowedClasses` and `allowedStyles` in the validator and narrow forwarded `style` props (`Pick<React.CSSProperties, "margin" | "width">`) without dropping `className`.

4. **Part 4 - Validator, baseline, hook, and CI (`scripts/ds-validate.ts`):**
   - Read tokens and rules directly from `DESIGN.md` and `*.meta.ts` (never hardcode rules in the validator). Flag raw colors (suggesting a role only on exact match or within Part 1 merge threshold), unknown/deprecated tokens, raw HTML elements listed in `replaces` at call sites, broken numeric `limits`, stale generated theme files, and disallowed classes/styles. Print `file:line rule message` with `why` and `instead`.
   - Record legacy violations in `ds-baseline.json` keyed by `{file, rule, sourceText}` with a count (never by line number). Lower counts automatically on local runs and fail CI on new errors or stale higher counts.
   - Wire `scripts/ds-validate.ts --hook` into `.claude/settings.json` (`PostToolUse` on `Edit|MultiEdit|Write`, exiting `2` on new errors so the agent fixes them before continuing) and run the full check in CI.

### Auditing an existing design system

Score each of the 4 parts as **Missing**, **Partial** (exists but misses any Solid condition), or **Solid**, and rank fixes bottom-up (lowest non-Solid part first):

- **Evidence counts:** Report exact counts with `file:line` locations (independent token sources, primitive vs role usage, raw values, `dark:` overrides, missing `.meta.ts`, passthrough `className`/`style`).
- **3-component override probe:** In a disposable `git worktree` (with uncommitted state copied and dependencies installed), edit calls to the 3 most-imported reusable components with a disallowed override (e.g. padding on `Button`, shadow on `Card`). Confirm the policy diagnostic fires and names the fix, then restore before the drift test.
- **Standardized drift test:** In the clean worktree, run a fresh agent with zero prior context using the prompt: `"Build a settings screen for notification preferences. Use our existing components."` Record caught-and-fixed errors versus escaped drift, attribute each escaped mistake to its root Part gap, and remove the worktree afterward.

## Inspect the system together

Build or extend a single `/kitchen-sink` (or existing `/gallery`) route inside the app using its real layout, fonts, and theme provider. Gate it to return `404` in production unless explicitly public.

| What exists | What to build |
| --- | --- |
| Tokens only, no components | Foundations + one plain-markup screen styled with roles only |
| Tokens and components | Full 7-section kitchen sink |
| Product with no defined system | Full 7-section kitchen sink from current code (duplicates shown side by side) |
| Nothing | Stop and complete Part 1 of setup first |

### Rules for the gallery page

- **Import, never copy:** Render the actual reusable components.
- **Never type a value:** Read displayed hexes, contrast ratios, and sizes from the rendered DOM.
- **Zero gallery exemptions:** Use only system tokens and receive no lint or validator exemptions.
- **One file per section, real content:** Never use "Lorem ipsum", "Button", or "Item 1".

### 7 Required Sections

1. **Color, by job:** Text roles over every allowed surface with measured contrast (flagging `< 4.5:1` or `< 3:1` for `>= 24px` / `>= 18.66px` bold), nested surfaces, borders, accent/status fills, and scale strips with unused steps marked.
2. **Type:** One row per role with rendered family (`document.fonts` verified), size, weight, line-height, wrapped heading/paragraph, and tabular figures.
3. **Shape:** Equal-size radius samples, nested radii (input in card, card in dialog), and shadows ordered on their target surfaces.
4. **Motion:** One press-to-play tile per duration/easing pair (never looping; playable under reduced motion).
5. **Icons:** Complete set at actual use sizes in one grid.
6. **Components:** Hairline-divided cells covering longest real/maxLabelChars text, error with real message, loading beside idle, disabled beside enabled, empty state, working overlay triggers (never pinned open), and paired adjacent controls (input beside button).
7. **Together:** One complete real product screen assembled solely from the parts above (flagging missing components as holes).

### Browser verification and fix loop

Inspect screenshots in every mode at `1440px` and `390px` wide (one per section), and interact with controls (hover, focus, press) while re-measuring contrast in interactive states. Check contrast, near-duplicates, side-by-side component alignment, nested radii, primary action hierarchy, dark-mode edges, `390px` horizontal overflow, interactive state shifts, and missing components. Report at most 10 issues worst-first (`| Problem | Where you see it | Fix in the system |`), then fix `DESIGN.md` or the component source (never the gallery page) and re-verify.
