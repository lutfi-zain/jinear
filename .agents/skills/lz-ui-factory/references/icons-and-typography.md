# Icons, Illustrations, and Typography

Prescriptive craft rules for iconography, illustration, and web typography. Stay inside the project's existing styling idiom (Tailwind v4 utilities, vanilla CSS, CSS Modules, or CSS-in-JS) when applying fixes.

---

## Part 1: Iconography (17 Rules)

1. **Match stroke to scale:** Do not reuse a 24px icon's stroke width at 16px. Thin the stroke to match the reduced scale so small icons do not look heavy.
2. **Snap strokes to the pixel grid:** Place 1px axis-aligned strokes on half-pixel coordinates (`x.5`) and 2px strokes on whole-pixel coordinates (`x.0`). Strokes straddling the grid blur on 1x displays.
3. **Swap to filled below 12px:** Below ~12px, 1px-stroke icons disappear. Use filled variants at tiny sizes.
4. **Keep one active/selected convention:** Follow the product's existing outlined-vs-filled convention. If none exists, use outlined at rest and filled when active. Never mix conventions across screens.
5. **Center optically, not mathematically:** A play triangle centered mathematically inside a circle looks left-heavy. Nudge it ~1px right.
6. **Use one icon library per surface:** Never mix two icon sets on one surface, even similar-looking ones. Differences in stroke weight and corner radius compound across cards.
7. **Redraw at 48px instead of scaling:** Scaling a 16px icon up to 48px produces a clumsy 3x stroke (or a spindly one under `vector-effect: non-scaling-stroke`). Use the set's larger size or redraw at 48px with a dedicated stroke.
8. **Label ambiguous metaphors:** A bare floppy disk means nothing to many users. Pair ambiguous metaphors with a text label ("Save") instead of a bare icon.
9. **Default to round stroke caps:** Square stroke caps read as unfinished in UI contexts; default to round caps.
10. **Union multipath icons:** Merge multipath icons into a single path with one fill. Multiple fills create multiple targets to restyle, theme, and break.
11. **Match icon stroke to adjacent text weight:** A thin-stroke icon beside bold text looks mismatched.
12. **Simplify favicons for 16px:** Pixel-hint a simplified mark for 16px; a full logo at favicon size turns to mush.
13. **One icon, one meaning:** Never use the same chevron for both "expand accordion" and "go to next page". Use a distinct arrow variant for navigation.
14. **Disambiguate 180-degree rotated pairs:** Icon pairs differing only by 180-degree rotation (upload/download) are too subtle at a glance. Add a second distinguishing signal, especially for colorblind users.
15. **Separate alert shapes:** Use exclamation-in-circle for info/neutral and exclamation-in-triangle for warning (unless the design system already maps them differently, in which case stay consistent).
16. **Give icon-plus-label buttons a 6-8px gap:** Without breathing room, icon and label look collided.
17. **Separate star and heart:** Do not use star for both "favorite" and "rating" in one product. Use heart for favorite and star strictly for rating.

---

## Part 2: Illustrations (9 Rules)

1. **Match illustration stroke to the icon system:** 2px illustration strokes beside 1px icon strokes read as two different products.
2. **Keep perspective consistent:** Do not mix one-point perspective objects with a three-quarter-view character in one scene.
3. **Recolor stock packs to UI tokens:** Never drop stock/community illustrations in with their own palette; map them to the product's color tokens.
4. **Match complexity to context:** A tooltip gets a spot illustration, not a full narrative scene.
5. **Avoid generic blob-plus-character packs:** Amorphous blobs with flat characters signal "no thought". A bespoke typographic treatment or no illustration beats generic.
6. **Build negative space into the illustration:** Design breathing room into the artwork itself instead of forcing whitespace around a clip-art drop-in.
7. **Redraw for 3x dimensions:** Illustrations do not scale up cleanly; redraw for larger containers rather than letting strokes thicken and detail turn coarse.
8. **Limit to ~3 colors:** Six colors pulled from across a brand palette read as indecisive; a reduced ~3-color palette reads as intentional.
9. **Match light and shadow direction:** Align illustration light/shadow direction with the UI's shadow direction.

---

## Part 3: Typography

### 1. File Formats and Rendering

- **Ship `woff2` only:** It uses Brotli compression and works in every modern browser. Keep `woff` only for truly ancient browser requirements. Never serve `ttf` or `otf` on a web server.
- **Forbid synthesized styles:** Set `font-synthesis: none` on `html` so missing weights or italics surface as obvious regressions instead of browser-faked bold or sheared italic.
- **Smooth once at the root:** Declare `-webkit-font-smoothing: antialiased; -moz-osx-font-smoothing: grayscale;` (Tailwind: `antialiased`) once on `body` or the root layout, never per component.

### 2. Variable Axes and OpenType Features

- **Prefer high-level properties over raw tags:**
  - Use `font-weight: 620`, never `font-variation-settings: "wght" 620`.
  - Use `font-optical-sizing: auto`, never hand-set `"opsz"`.
  - Use `font-variant-numeric: tabular-nums` and `slashed-zero`, never `font-feature-settings: "tnum" 1` or `"zero" 1`.
  - High-level properties degrade cleanly on fallback fonts; raw tags silently fail.
- **Reserve raw tags for custom axes and numbered slots:** Use `font-variation-settings` only for custom axes (`"SOFT" 80`, `"WONK" 1`) and `font-feature-settings` only for numbered stylistic sets (`"ss01"`-`"ss20"`) or character variants (`"cv01"`-`"cv99"`). Always document in a code comment what a numbered slot does in that specific font.
- **Registered variable axes:** `wght` (weight), `wdth` (width), `opsz` (optical size), `slnt` (slant), `ital` (italic).
- **Fixed-width digits on updating values:** Apply `font-variant-numeric: tabular-nums` (Tailwind: `tabular-nums`) to timers, live prices, counters, and aligned numeric columns.
- **Genuine small caps and super/subscripts:** Use `font-variant-caps: small-caps` and `font-variant-position: super` / `sub` only after verifying the glyphs exist in the font.

### 3. Typefaces, Optical Cuts, and Pairing

- **Five broad families:** Sans-serif (product UI default), Serif (essays, long-form reading), Monospace (code, diffs, tabular IDs), Display (posters, heroes), Script (rare decorative garnish).
- **Match optical cuts to size:** A family with "Display" or "Big" in its name has hairline contrast meant for poster scale; use Text cuts for paragraph sizes.
- **Two-face norm, three-face ceiling:** One sans plus one mono (`0.875em` as a starting x-height match) covers most product UI and docs. Add a separate display face only when the register earns it. Never pair two lookalike sans-serifs.
- **Compare at assigned sizes:** `font-size` sets the em box, not the x-height. Compare paired faces at their rendered sizes and retune until heading hierarchy clearly wins.
- **Scope rule:** Never swap or add a typeface during a typography fix unless explicitly asked.

### 4. Scale, Leading, Tracking, and Spacing

- **Units:** Use `rem` for font sizes, `em` for properties that scale with the element (tracking, underline offsets, icon sizing), and `px` only for hairlines/borders.
- **Closed type scale (~1.2 ratio):** Seed a scale around `1.2` on a `16px` root (`--step--1: 0.75rem`, `--step-0: 1rem`, `--step-1: 1.125rem`, `--step-2: 1.5rem`, `--step-3: 2rem`), round each step to whole pixels, and keep only steps in use. Use role-based names (`text-caption`, `text-card-title`) on teams.
- **Title-to-lede jump:** Neighbors must differ at a squint. A page title sits at least `~1.75x` above its lede and adds weight; if a role drops weight, increase size to compensate.
- **Four-anchor unitless leading (`line-height`):**
  - Body copy: `1.5`-`1.6`
  - Ledes and 20-24px subheads: `1.35`-`1.5`
  - Page titles (28-40px): `1.15`-`1.2`
  - True display (48px+): `1.05`-`1.1`
  - Always keep `line-height` unitless.
- **Size-indexed tracking (`letter-spacing` in `em`):**
  - Sans headings tighten as they grow: `-0.01em` at 24px, `-0.02em` at 32px, `-0.03em` at 48px+ (serifs need less).
  - Small uppercase labels: open up `0.04`-`0.08em` and drop to `11`-`12px` (below all nearby sentence-case text so caps do not outshout body text).
  - Body text: `0` tracking.
- **Graded header gaps:** Space by relationship, never evenly:
  - Eyebrow to heading: `~8px`
  - Heading to lede: `~16px`
  - Intro block to main content: `>=24px`
- **Trim font headroom (`text-box`):** Use `text-box: trim-both cap alphabetic` (or `trim-start cap` / `trim-end alphabetic`) as progressive enhancement to optically center tags and pull section titles flush.

### 5. Line Behavior, Overflow, and Casing

- **Measure cap:** Hold reading columns to `45`-`75` characters (`max-width: 65ch` / Tailwind `max-w-prose`).
- **Wrap modes per role:**
  - Headings: `text-wrap: balance` (note: browsers cap `balance` at a small line count, around 3-6 lines, and bail beyond it).
  - Standfirsts, card blurbs, empty-state copy: `text-wrap: pretty`.
  - Body paragraphs: `pretty` at most, never `balance`.
- **Overflow protection:** Use `overflow-wrap: break-word` for URLs, hashes, and user-supplied tokens. Use `white-space: nowrap` for badges, buttons, and key-value labels. Use `hyphens: auto` with `lang` set for narrow columns.
- **Truncation with an escape hatch:**
  - One line: `white-space: nowrap; overflow: hidden; text-overflow: ellipsis;` (`truncate`).
  - Multi-line: `display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: N; overflow: hidden;` (`line-clamp-N`).
  - Always provide a route to the full text (tooltip, `title`, expandable row, or detail page) when truncated text carries meaning.
- **Casing is presentation:** Store strings in natural sentence case and apply `text-transform: uppercase` in CSS.
- **Typographic characters in rendered UI:** Use real curly quotes, en dash (`&#8211;` / `\u2013`) for numeric/date spans (`Mon&#8211;Fri`), em dash (`&#8212;` / `\u2014`) for rendered UI asides when appropriate, single ellipsis (`&#8230;` / `\u2026`), `&nbsp;` between values and units (`42&nbsp;GB`), and `&shy;` for soft breaks. Keep straight quotes in code and markdown source.
- **Direction-neutral CSS:** Declare `lang` and `dir="rtl"` where needed, and use logical properties (`padding-inline-start`, `margin-inline-end`, `text-align: start`) instead of `left`/`right`.

### 6. Links, Selection, Inputs, and Accessibility Floors

- **Thickened underline:**
  ```css
  .prose a {
    text-decoration-color: color-mix(in oklab, currentColor 40%, transparent);
    text-decoration-thickness: 0.09em; /* ~1.5px at body sizes */
    text-underline-offset: 0.2em;
    text-decoration-skip-ink: auto;
    transition: text-decoration-color 150ms ease;
  }
  .prose a:hover {
    text-decoration-color: currentColor;
  }
  abbr[title] {
    text-decoration: underline dotted;
  }
  ```
  If an underline animates beyond a color fade, draw it as its own border, pseudo-element, or background gradient.
- **Selection, highlights, and carets:**
  - Keep `::selection` pairs legible.
  - Style text-fragment jumps with `::target-text` and search/collaborative ranges with the CSS Custom Highlight API.
  - Tint insertion bars with `caret-color`.
  - Put `user-select: none` on control chrome/labels only; never put it on `body` on the web (desktop shells like Electron/Tauri invert this and opt copyable content back in).
- **Prevent mobile input zoom:** Set inputs to `16px` on coarse pointers and shrink only on fine pointers: `text-base pointer-fine:text-sm` (Tailwind v4.1+) or `@media (pointer: coarse)` in CSS. Never gate on a width breakpoint (`md:text-sm`) and never use `maximum-scale=1` in the viewport meta.
- **Size floors:**
  - `16px` body copy
  - `14px` dense UI controls/menus (except touch inputs at `16px`)
  - `13px` captions/metadata
  - `12px` minimum floor for normal UI text
  - `11px` permitted only for small uppercase tracked labels
- **Contrast floors (WCAG AA):** `4.5:1` for normal text; `3:1` for large text (`>=24px`, or `>=18.66px` / `14pt` bold). Check both light and dark modes.

---

### 7. Tailwind v4 Mapping Reference

#### Family, Weight, Rendering
| Goal | CSS | Tailwind v4 |
| --- | --- | --- |
| Italic style | `font-style: italic` | `italic` |
| Monospace stack | `font-family: monospace` | `font-mono` |
| Sans stack | `font-family: sans-serif` | `font-sans` |
| Serif stack | `font-family: serif` | `font-serif` |
| Size step from the scale | `font-size: ...` | `text-*` |
| Weight (1-1000) | `font-weight: ...` | `font-*` |
| Block fake bold/italic | `font-synthesis: none` | `[font-synthesis:none]` |
| macOS rendering weight | `-webkit-font-smoothing` + `-moz-osx-font-smoothing` | `antialiased` |

#### Variable-Font and OpenType Controls
| Goal | CSS | Tailwind v4 |
| --- | --- | --- |
| Custom axis value | `font-variation-settings: "SOFT" 80` | `[font-variation-settings:"SOFT"_80]` |
| Size-aware detailing | `font-optical-sizing: auto` | `[font-optical-sizing:auto]` |
| Equal-width digits | `font-variant-numeric: tabular-nums` | `tabular-nums` |
| Distinguish 0 from O | `font-variant-numeric: slashed-zero` | `slashed-zero` |
| Genuine small caps | `font-variant-caps: small-caps` | `[font-variant-caps:small-caps]` |
| Genuine super/subscript glyphs | `font-variant-position: super` | `[font-variant-position:super]` |
| Numbered feature slot | `font-feature-settings: "ss02" 1` | `[font-feature-settings:"ss02"]` |
| Ligature control | `font-variant-ligatures: none` | `[font-variant-ligatures:none]` |

#### Rhythm and Fit
| Goal | CSS | Tailwind v4 |
| --- | --- | --- |
| Leading | `line-height: ...` | `leading-*` |
| Tracking | `letter-spacing: ...` | `tracking-*` |
| Disable pair kerning | `font-kerning: none` | `[font-kerning:none]` |
| Reading-column cap | `max-width: 65ch` | `max-w-prose` or `max-w-[65ch]` |
| Crop leading above/below | `text-box: trim-both cap alphabetic` | `[text-box:trim-both_cap_alphabetic]` |
| Line start/end alignment | `text-align: ...` | `text-start` / `text-center` |

#### Breaking, Overflow, Casing
| Goal | CSS | Tailwind v4 |
| --- | --- | --- |
| Even multi-line headings | `text-wrap: balance` | `text-balance` |
| No stranded final word | `text-wrap: pretty` | `text-pretty` |
| Forbid wrapping | `white-space: nowrap` | `whitespace-nowrap` |
| Allow long tokens to split | `overflow-wrap: break-word` | `break-words` |
| Dictionary hyphenation | `hyphens: auto` | `hyphens-auto` |
| One-line ellipsis | `text-overflow: ellipsis` (+ hidden overflow, nowrap) | `truncate` |
| N-line clamp | `-webkit-line-clamp: 3` (+ `-webkit-box`, vertical, hidden) | `line-clamp-3` |
| Render-time casing | `text-transform: uppercase` | `uppercase` / `capitalize` |

#### Links and Decoration
| Goal | CSS | Tailwind v4 |
| --- | --- | --- |
| Underline on | `text-decoration-line: underline` | `underline` |
| Underline tint | `text-decoration-color: ...` | `decoration-*` |
| Underline weight | `text-decoration-thickness: 0.09em` | `decoration-[0.09em]` (`decoration-1` / `decoration-2`) |
| Weight from font metrics | `text-decoration-thickness: from-font` | `decoration-from-font` |
| Position from font metrics | `text-underline-position: from-font` | `[text-underline-position:from-font]` |
| Distance below baseline | `text-underline-offset: 0.2em` | `underline-offset-[0.2em]` |
| Dotted/dashed/wavy line | `text-decoration-style: ...` | `decoration-dotted` / `decoration-wavy` |
| Break around descenders | `text-decoration-skip-ink: auto` | `[text-decoration-skip-ink:auto]` |

#### Interaction and Ornament
| Goal | CSS | Tailwind v4 |
| --- | --- | --- |
| Insertion-bar color | `caret-color: ...` | `caret-*` |
| Non-selectable text | `user-select: none` | `select-none` |
| Gradient-filled letters | `background-clip: text` | `bg-clip-text` |
| Outlined letters | `-webkit-text-stroke: 1px currentColor` | `[-webkit-text-stroke:1px_currentColor]` |
| Letterform shadow | `text-shadow: ...` | `text-shadow-*` |
| Drop-cap sizing | `initial-letter: 3` | `[initial-letter:3]` |

---

### 8. Fast Diagnoses (15 Symptoms)

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| Layout twitches as a number ticks | Proportional figures | `font-variant-numeric: tabular-nums` |
| Bold looks smudged or too black | Weight file missing; browser faked it | Load the weight; set `font-synthesis: none` |
| Tapping a field on iPhone zooms the page | Input text under `16px` | `16px` unless pointer is fine (`text-base pointer-fine:text-sm`) |
| Headline breaks 7 words / 1 word | Default greedy wrapping | `text-wrap: balance` |
| Paragraph ends on a stranded single word | No orphan control | `text-wrap: pretty` |
| Underline slices through g, y, p | Skip-ink or position off | `text-decoration-skip-ink: auto`, `text-underline-offset: 0.2em` |
| Link underline looks thread-thin | Default 1px thickness | `text-decoration-thickness: 0.09em` (~`1.5px`) |
| Long URL blows out a card | No break opportunity | `overflow-wrap: break-word` |
| Weight change does nothing on some machines | Weight set via `"wght"` raw tag | `font-weight` |
| Text feels cramped in one component, airy in another | One-off sizes and line-heights | Route everything through the scale |
| Reading a paragraph feels like work | Measure far beyond 75 characters | Cap column near `65ch` |
| ALL-CAPS strings scattered through JSX | Casing baked into copy | Sentence case + `text-transform: uppercase` |
| Ellipsis with no way to see the rest | Truncation without escape hatch | Tooltip, `title` attribute, or expand control |
| Layout mirrored wrong in Arabic/Hebrew | Physical margin/padding/text-align | Logical properties, `text-align: start` |
| Faint gray text failing audits | Contrast under `4.5:1` | Darken until AA passes (`3:1` allowed >= `24px` or >= `18.66px` bold) |

---

### 9. Typography Audit Checklist (18 Items)

- [ ] Font binaries are `woff2`
- [ ] `font-synthesis: none` present; nothing renders fabricated bold or italic
- [ ] Weights and features go through `font-weight` / `font-variant-*`; raw tags reserved for custom axes and numbered sets
- [ ] Every `font-size` traces back to the scale
- [ ] Line-height unitless and graded by size (`1.05`-`1.1` for 48px+ display, `1.15`-`1.2` for titles, `1.5`-`1.6` for body)
- [ ] Header gaps graded by relationship (8px / 16px / >=24px), never equal
- [ ] Tracking negative on display sizes, positive on small uppercase, absent on body
- [ ] Reading columns capped near `65ch` (45-75 characters)
- [ ] `text-wrap: balance` on headings, `pretty` on short descriptive blocks
- [ ] Live or changing numbers use `tabular-nums`
- [ ] Every truncation offers a route to the full string
- [ ] Source strings keep human casing; uppercase handled by CSS
- [ ] Underlines thickened to `0.09em`, offset `0.2em`, skip-ink on, muted color darkening on hover
- [ ] Inputs at `16px` or larger on coarse pointers (never a width breakpoint); no `maximum-scale=1`
- [ ] Sizes at or above floors; contrast meets `4.5:1` / `3:1`
- [ ] Smoothing declared once at the root
- [ ] Logical properties plus `lang`/`dir` wherever direction can vary
- [ ] Any `::selection` override stays readable
