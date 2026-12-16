# Pillar 02: Design System, Tokens & UI Craft

Establish `DESIGN.md` and visual structure before implementing frontend components. Design for the actual work users perform on each screen (`Operate` operational dashboards, `Read` documents/portals, `Persuade` landing pages, or `Experience` showcases) using measurable visual physics rather than arbitrary styling defaults.

## 0. Derive `DESIGN.md` From a Verified Reference

`DESIGN.md` is a record of a visual system that was seen and checked, not a system invented while writing tokens. Before generating components:

1. **Find the reference.** Use, in order of preference: an existing `DESIGN.md` in the repository, a rendered prototype board or canvas (from `lz-ui-factory`, FigCraft, Doop, or Figma), or existing production screens. When running prototype-first for an unproven flow, Pillar 02 authors an initial `DESIGN.md` (marked provisional if no rendered frames exist yet) and then promotes the tokens validated in `lz-ui-factory` before Step 4.5 locks handoff. Inventing a visual direction in plain prose without a prototype pass is the last option and must be stated as an assumption.
2. **Read the real values from the reference:** actual colors, type sizes, radii, spacing, and component states at desktop and `390px`, not the values the brief hoped for.
3. **Record the source** at the top of `DESIGN.md` (path, link, or screenshot reference) and run the Step 2 research gate against that reference plus the accessibility target for the product type.
4. **Route to `lz-ui-factory` before handoff** when the flow is not yet proven: when screens, roles, or recovery states still need a map before a component library makes sense. Author initial Pillar 02 tokens in `DESIGN.md`, run `lz-ui-factory` in Step 4.5, promote the verified colors, type sizes, and component states back into `DESIGN.md`, and then carry the synced contract into OpenSpec.

When the reference and the skill guidance conflict (for example the reference has 7 type sizes), fix the reference or document the exception; do not keep a token scale `DESIGN.md` claims but the UI ignores.

## 1. Perceptual Color Architecture (`OKLCH`)

Author color tokens in `oklch(L C H)` so perceived brightness (`L`, `0..1`), vividness (`C`), and hue (`H`, `0..360`) track human vision instead of distorted HSL brightness:
- **Luminance Guidance & Computed WCAG Pairs:** As a starting heuristic, lighter surfaces (`L > 0.65`) usually pair with dark ink and darker surfaces (`L < 0.50`) pair with light ink; because WCAG 2 relative luminance also depends on hue (`H`) and chroma (`C`), always compute exact foreground-to-background contrast ratios (`>= 4.5:1` body/UI text, `>= 3:1` large text and non-text borders/icons) and widen the `L` gap with constant `H` while clamping `C` inside the sRGB display gamut (add `@media (color-gamut: p3)` only as an optional progressive layer).
- **Scale & Hue Discipline:** Keep each tonal ramp on one fixed hue (`<= 10` degree drift across steps). Cap the active UI palette to `2-3` neutral/surface colors plus `1` deliberate brand accent and unambiguous semantic state colors (`Paid` green kept visibly separated from `Brand` hue).
- **Designed Dark Surfaces:** Do not invert Light colors mechanically. Build Dark mode on stepped surface luminance where elevated layers read subtly lighter (`#09090B` canvas -> `#141517` surface -> `#1C1D21` elevated layer), tuning Dark accent lightness/chroma per role so badges remain legible without turning pastel or muddy.

## 2. Typography & Numerical Integrity

- **5-Step Scale Cap:** Define `5` modular token sizes (`xs`, `sm`, `base`, `lg`, `xl`) inside `DESIGN.md`. Avoid ad-hoc one-off pixel sizes across screens.
- **Tabular Numerals:** Apply `font-variant-numeric: tabular-nums` to prices, counters, table numbers, timestamps, and KPI totals so changing values never jitter horizontally.
- **Constant Weight on Interaction:** Never change `font-weight` on `:hover` or active selection (bold text widens bounding boxes and shifts neighboring elements). Signal active state via color, background fill, or a border indicator.
- **Measure & Wrapping:** Keep prose line length around `60-75` characters, body line-height `1.5-1.6`, heading line-height `~1.1` with `text-wrap: balance` on `h1`-`h3`, negative tracking on large headings, slight positive tracking on uppercase labels, and `font-synthesis: none`.

## 3. Surfaces, Concentric Geometry & Layout Safety

- **Unified Corner Rules:** Keep nested radii strictly concentric (`innerRadius = outerRadius - padding`), or keep a deliberate zero-radius beveled/chamfered geometry uniformly without mixing rounded pills inside sharp architectural panels.
- **Deliberate Elevation & High-Contrast Mode:** Pair subtle layered shadows on light themes with crisp `1px` low-alpha border rings (`rgba(255,255,255,0.08-0.16)`) on dark themes, and add `@media (forced-colors: active)` borders where surfaces rely on transparency or clip-path fills.
- **Overflow-Safe Grids & Toolbars:** Put `min-width: 0` on flex/grid children, allow chip/tag bars and header docks to wrap (`flex-wrap: wrap`), and adapt multi-column grids explicitly when narrow options or `1`-card layouts appear.
- **Scoped Stacking Context:** Assign `z-index` values from a short named scale (`dropdown: 100`, `modal: 200`, `tooltip: 300`, `toast: 400`) and use `isolation: isolate` on self-contained modules.
- **One Dominant CTA per Viewport:** Secondary controls must look visually quieter; never place destructive actions immediately adjacent to high-frequency primary actions without friction or visual separation.

## 4. Component Contracts (`whenToUse` & `whenNotToUse`)

Document reusable UI primitives inside `DESIGN.md` with explicit boundaries:
- **Composition over Configuration:** Prefer composable child slots (`CardHeader`, `CardBody`, `CardFooter`) over monolithic 20-prop config objects.
- **Controlled & Uncontrolled Parity:** Support both `value`/`onChange` and `defaultValue` when a component owns interactive state.
- **State Completeness:** Specify empty states (cause + clear creation CTA), progressive skeletons (`> 400ms` delay inside exact loaded dimensions), and 3-signal inline error states (border cue + icon + plain recovery instruction).
- **`whenNotToUse` Clause:** Every documented component must explicitly state when NOT to reach for it (for example, never render a modal dialog for simple inline confirmations).

## 5. Anti-Slop Interface Gates

Strip template artifacts before finalizing design tokens or prototypes:
- Remove unprompted blue-purple radial glows, decorative pulsing dots tracking no real state, repetitive icon bento mosaics, fake metric deltas (`+12% this week` with no real time-series), and `John Doe` placeholder traps inside empty fields.
- Keep decorative layers inert with `pointer-events: none` and `user-select: none` so graphics never block real controls.
- Validate prototype screens at worst-case edge data (`0`, `1`, `100+` items, long unbroken strings) and mobile `390x844` width before implementation.

## Completion Criteria

- [ ] `DESIGN.md` defines Light and Dark OKLCH tokens with computed WCAG AA contrast ratios (`>= 4.5:1` / `>= 3:1`) inside sRGB gamut and `@media (forced-colors: active)` support.
- [ ] Typographic scale (`5` steps), `tabular-nums`, constant hover weight, concentric or uniform corner system, and `z-index` scale are specified.
- [ ] `DESIGN.md` names the verified UI reference it was derived from (existing `DESIGN.md`, prototype board, canvas, or production screens) and includes a `Research log` line linking `.factory/research/02.md`.
- [ ] Every core primitive documents `whenToUse`, `whenNotToUse`, and empty/skeleton/3-signal error states.
- [ ] Worst-case bounds (`0`, `1`, `100+` items, long words) and `390x844` wrapping rules are verified free of horizontal overflow or decorative template artifacts.
