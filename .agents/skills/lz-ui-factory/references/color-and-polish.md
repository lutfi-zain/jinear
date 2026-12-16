# Color, Surfaces, Foundations, and UI Polish

Prescriptive rules for perceptual color in OKLCH, surface depth, foundational UI judgment, and invisible finishing polish. Always stay inside the project's existing styling system (Tailwind, CSS variables, CSS Modules, or CSS-in-JS).

---

## Part 1: OKLCH Color System

### 1. Syntax and Hue Landmarks

```css
color: oklch(0.586 0.222 17.585);          /* saturated crimson */
color: oklch(0.398 0.066 227.392 / 0.9);   /* deep slate-cyan at 90% opacity */
```

- **L (Lightness):** `0` (black) to `1` (white), perceptually uniform.
- **C (Chroma):** `0` (pure gray) up to ~`0.4` depending on L and H.
- **H (Hue):** `0`-`360` degrees. Landmarks: `~20` red, `~90` yellow, `~145` green, `~195` cyan, `~260` blue, `~330` pink.
- **Formatting:** Use 3 decimal places max, trim trailing zeros, write `-0` as `0`, place opacity after `/` (never comma-separated), and omit `/ 1` for fully opaque colors.

### 2. Drift and Contrast Heuristics

- **Light-vs-dark surface cutoff:** `L > 0.6` reads as light (use dark text); `L <= 0.6` wants light text.
- **Near-white ground (`L >= 0.95`):** Body text needs `L <= 0.45`.
- **Near-black ground (`L <= 0.25`):** Neutral body text needs `L >= 0.85`; brand-colored short labels clear ~6:1 around `L 0.66`-`0.72`.
- **Visible hue drift across a ramp:** Spread `> 10` degrees between min and max H means rebuild the ramp on a fixed H.
- **Nearest-opaque-ancestor pairing:** Always establish the actual foreground vs nearest opaque ancestor background before measuring contrast.
- **One-channel contrast repair:** Perceived contrast lives in the `L` gap, not `C` or `H`. Push foreground `L` away from background `L`, keep `H`, and keep `C` unless the new `L` forces a gamut clamp.

### 3. APCA and WCAG Contrast Targets

Prefer APCA (`|Lc|`, ignore sign) for design decisions, and satisfy WCAG 2.x when compliance audits apply:

| Role | APCA `|Lc|` floor | WCAG 2 AA / AAA |
| --- | --- | --- |
| Body copy and 14-16px regular UI text | `>= 75` (`90` preferred) | `4.5:1` AA / `7:1` AAA |
| Content text >= 24px regular or >= 16px bold | `>= 60` | `3:1` AA / `4.5:1` AAA (large) |
| Large/heavy headlines (~36px regular, 24px bold) | `>= 45` | `3:1` AA / `4.5:1` AAA |
| Placeholder, disabled text, non-text essentials (icons, borders, focus rings) | `>= 30` | `3:1` UI components |

**Dark-mode short brand label exception:** Brand-colored links, tabs, and chips on dark surfaces hit pastel territory at `|Lc| 60` (~`L 0.77`). Hold short brand labels on dark to WCAG AA with margin (`~6:1`, landing around `|Lc| 45`-`50`), and keep paragraphs in neutral ink at full APCA targets.

### 4. Building 11/9/5-Step OKLCH Ramps and Dark-Mode Accents

- **Step naming:** 11-step (`50, 100..900, 950`), 9-step (omit `400, 600`), 5-step (`100, 300, 500, 700, 900`). `50` is always the lightest tint; `950` is the darkest shade.
- **3-step ramp algorithm (fixed H):**
  1. Anchor `50` at `L 0.97` and `950` at `L 0.22` (never `0` or `1`, where chroma collapses), and space `L` linearly.
  2. Shape chroma as a curve: `~30%` of the sRGB ceiling at the extremes rising to `~85%` around `400`-`500`.
  3. Clamp `C` against `maxC(L, H)` at every step.
- **Multi-hue families:** Give every `-500` step the same `L`, and give each hue the same *fraction* of its own `maxC(L, H)` ceiling (never the same absolute `C`).
- **Why HSL fails:** Fixed-H HSL ramps drift `~13` degrees toward violet at light steps, and HSL's lightness channel ignores perceived brightness (yellow vs blue at `50%` L).
- **Dark mode:** Mirror neutrals (`50 <-> 950`, `200 <-> 800`, `300 <-> 700`). Never mirror accents; re-pick each accent role on the same `H`:

| Accent role (dark mode) | Target on dark surface | Reason |
| --- | --- | --- |
| Brand text (links, active tabs, chip labels) | Lowest `L` clearing `~6:1` at brand `C`, capped at `~95%` of `maxC(L, H)` | Higher `L` sacrifices chroma on blue/violet hues |
| Tint behind brand text (badges, selected rows) | `~0.07 L` above surface, `C ~0.09` (or ceiling, e.g. `0.05` for cyan/teal) | Must read as the hue, not a muddy dark blob or low-opacity gray |
| Fills (meters, progress, dots) | `L ~0.6`, brand `C` clamped to ceiling | Non-text marks only need `3:1` |
| Solid button with white label | Nudge `L` up (up to `+0.05 L`) until white clears `4.5:1` and button separates from surface | Light-mode brand buttons sink into dark surfaces |

### 5. Converting Existing Colors, P3 Gamut, and Tailwind v4

- **Whole-file conversion order:**
  1. Sweep hex literals (`3`, `6`, `8` digits) first, then `rgb()`/`rgba()` and `hsl()`/`hsla()`.
  2. Inside `linear-gradient()` / `conic-gradient()`, convert only stop colors; keep interpolation hints (`in oklab`, angles, positions).
  3. **Never convert:** keywords (`currentColor`, `transparent`, `inherit`, `initial`, `unset`), gradient machinery, or third-party config/charting fields that parse hex.
  4. Keep comments, indentation, and declaration order intact; re-check contrast-critical pairs afterward.
- **P3 gamut landmarks:** In sRGB at `L 0.5`, violet (`H 285`) reaches `C ~0.29`, red (`H 25`) `~0.20`, cyan (`H 195`) `~0.09`; at `L 0.7`, pink (`H 330`) peaks `~0.31`; at `L 0.9`, spring green (`H 130`) peaks `~0.24`. Clamp out-of-gamut `C` down for sRGB, and layer Display P3 behind capability queries:
  ```css
  .cta { background: #d25bcb; }
  @supports (color: oklch(1 0 0)) {
    .cta { background: oklch(0.66 0.2 330); }
    @media (color-gamut: p3) {
      .cta { background: oklch(0.66 0.32 330); }
    }
  }
  ```
- **Tailwind v4 `@theme` porting:** Define `--color-<name>-<step>: oklch(...)` inside `@theme` (no hex tokens). Slash opacity suffixes (`text-berry-600/75`) compose automatically.

---

## Part 2: Surfaces and Design Foundations

### 1. Elevation, Hairlines, and Theme Variables

```css
:root {
  --border-hairline: 1px;
  --elevation-raised:
    0 0 0 1px rgb(0 0 0 / 0.05),
    0 1px 3px rgb(0 0 0 / 0.05),
    0 4px 10px -4px rgb(0 0 0 / 0.05);
  --elevation-raised-hover:
    0 0 0 1px rgb(0 0 0 / 0.07),
    0 1px 3px rgb(0 0 0 / 0.07),
    0 4px 10px -4px rgb(0 0 0 / 0.08);
}

@media (min-resolution: 2dppx) {
  :root { --border-hairline: 0.5px; }
}

.dark {
  --elevation-raised: 0 0 0 1px rgb(255 255 255 / 0.09);
  --elevation-raised-hover: 0 0 0 1px rgb(255 255 255 / 0.14);
}
```

- **Nested radii:** Compute `innerRadius = max(0, outerRadius - padding)`. Beyond a `24px` gap, surfaces read as independent.
- **Shadows vs borders:** Use stacked translucent shadows for raised elements (cards, menus, dialogs) and transition only `box-shadow` (`150ms ease-out`). Keep real hairline borders for layout separation (row dividers, table gridlines, form inputs).
- **No per-component `dark:` overrides:** Flip numbered CSS variables at `:root` / `[data-theme="dark"]` instead of scattering `dark:` classes across components.
- **Image outlines:** Give photos and previews a `1px` inset outline using pure black or pure white at `10%` (`-outline-offset-1 outline-1 outline-black/10 dark:outline-white/10`), never tinted neutrals (`slate`, `zinc`, `#111827`) or accent colors.
- **Gradients and fades:** Add eased intermediate stops to prevent banding. Use `mask-image` for fades instead of background-matched overlays, and never place fades over scrollable content.

### 2. Surface Symptoms and Fixes (9 Rows)

| Symptom | Fix |
| --- | --- |
| Corners pinch where rounded child meets parent | Derive inner radius (`outer - padding`) |
| Card looks stamped onto page | Replace solid depth border with layered shadow token |
| Cards disappear in dark mode | Collapse shadow stack to 1px low-opacity white ring |
| Shadow hover feels laggy | Transition `box-shadow` only, never `all` |
| Visible stripes across large gradient | Add eased intermediate stops |
| Fade only works on one background | Rebuild with `mask-image` |
| Fade sits over a scrolling list | Remove it; it hides scrollable content |
| Image edges look dirty or smudged | Switch tinted outline to pure black/white at 10% |
| `dark:` overrides scattered through components | Flip a numbered variable scale at theme root |

### 3. Foundational Product UI Rules

- **Audit table format:** Present UI reviews as a single table with `| Before | After | Why |` columns.
- **Color craft:** Derive hover states with `color-mix(in oklch, var(--color) 85%, black)`. Tint neutrals to agree with the brand hue and ban pure `#808080`. If green is the primary brand color, pick a distinct confirmation color for success states. Use a dedicated muted color token for disabled states, never `opacity: 0.4`. Preserve dark-mode layering hierarchy with the topmost canvas surface staying brightest (lightest dark gray).
- **Layout & IA:** Skip baseline grids in product UI (editorial only). Cap wide containers at `~1200px` centered. Use `<= 8` columns for simple marketing grids. Prefer 1-step onboarding that creates the user's first item over multi-stop tours. Separate "Delete" from "Confirm" with whitespace and a visual break. Use tabs for views of one subject and nav links for distinct destinations.
- **Accessibility & components:** Error states require 3 signals (border + error icon + message text). Include a visually hidden "Skip to content" link before long navs. Keep DOM order matching visual order (avoid `order: -1` desynchronization). Distinguish badge (count) from tag (category). Never wrap an entire card in a single `<a>` (use a dedicated CTA link so text stays selectable). Trigger actions on `click`, never `mousedown`/`mouseup`. Confirm copy-to-clipboard with a checkmark for `~1.5s`. Toast lifetimes: `4000ms` informational, `6000ms` with action, paused on hover/focus/hidden tab.

---

## Part 3: UI Polish

### 1. Stacking, Alignment, and Scrollbars

- **Fixed z-index scale and isolation:**
  ```css
  :root {
    --z-dropdown: 100;
    --z-modal: 200;
    --z-tooltip: 300;
    --z-toast: 400;
  }
  ```
  Prefer `isolation: isolate` over `z-index` to contain local stacking contexts (`position: relative` alone does not create one).
- **Optical alignment math:**
  - Button with trailing icon: `icon-side padding = text-side padding - 2px` (`pl-4 pr-3.5`).
  - Play triangles: shift `2px` toward the pointed side (`margin-left: 2px`).
  - Asymmetric icons (stars, arrows, carets): fix the SVG `viewBox`/path itself (`1px` margin as fallback).
- **Native page scrollbars:** Never replace the page scrollbar. Style only small scrollers (like code blocks):
  ```css
  :root { --scrollbar-thumb: rgba(0, 0, 0, 0.2); }
  .dark { --scrollbar-thumb: rgba(255, 255, 255, 0.2); }

  @supports (scrollbar-color: auto) {
    .code-block {
      scrollbar-width: thin;
      scrollbar-color: var(--scrollbar-thumb) transparent;
    }
  }
  @supports not (scrollbar-color: auto) {
    .code-block::-webkit-scrollbar { width: 8px; height: 8px; }
    .code-block::-webkit-scrollbar-thumb {
      background: var(--scrollbar-thumb);
      border-radius: 4px;
    }
  }
  ```

### 2. No Flash on Refresh (3-Tier Pattern)

1. **Server-rendered state** (collapsed sidebar, active tab, density): persist in a cookie and read on the server.
2. **Root theme:** run a blocking inline script in `<head>` to set the class/attribute on `<html>` before first paint.
3. **Other `localStorage`/`sessionStorage` state:** render client-only after hydration inside a placeholder sized to the loaded dimensions.

### 3. Rendering, Interaction, Hit Areas, and Hygiene

- **Typography & weights:** Declare `-webkit-font-smoothing: antialiased` once on `body` and subset custom fonts to used glyphs/languages. Define `--font-weight-*` tokens (`400`, `500`, `600`, `700`) and never change `font-weight` on hover/selected states.
- **Interaction states:** List exact transition properties (`color, background-color, box-shadow`) at `150ms ease-out`; never `transition: all`. Press feedback uses `scale(0.97)` (`150ms ease-out`, never below `0.95`, skip on high-frequency controls). Keep focus outlines gray, black, or white only. Use `will-change` only for `transform`, `opacity`, or `filter` when first-frame stutter is observed.
- **Hit areas:** Minimum `44x44px` on touch/mobile and `40x40px` on desktop. Extend small controls with a pseudo-element (`relative before:absolute before:-inset-3`), shrinking if an extended area would overlap a neighbor.
- **Empty states and inert ornament:** Empty states show headline + explanation + primary action, sized to the filled state's dimensions. Add `pointer-events: none` to decorative layers and `user-select: none` to code-built CSS illustrations. Set `scroll-margin-top` on `[id]` anchors and `env(safe-area-inset-*)` on fixed edges.

### 4. Frequent Offenders (13 Rows)

| Problem | Remedy |
| --- | --- |
| Bold-on-hover tabs shifting layout | Constant weight; signal with color |
| Timer/price digits jiggling | `font-variant-numeric: tabular-nums` |
| Content jumping as images/skeletons load | Hardcode dimensions or `aspect-ratio` |
| `transition: all` | List exact properties |
| `scale(0.9)` on press | `scale(0.97)` (never below `0.95`) |
| Brand-colored focus outline | Gray, black, or white only |
| `z-index: 9999` | Fixed scale (`100`-`400`) or `isolation: isolate` |
| 20px icon button with 20px hit area | Pseudo-element to `44x44` (`40x40` desktop) |
| Icon visually off-center in button | `-2px` padding on icon side; fix SVG `viewBox` |
| Custom page scrollbar | Native on page; customize only small scrollers |
| Blank div for empty list | Headline + explanation + action, sized like filled state |
| Decorative layer blocking clicks | `pointer-events: none` |
| State flashing on refresh | Cookie on server, prepaint `<head>` script, or sized client placeholder |

### 5. UI Polish Checklist (12 Items)

- [ ] `-webkit-font-smoothing: antialiased` on `body`; fonts subsetted
- [ ] No `font-weight` changes on hover/selected states
- [ ] Dynamic numbers use `tabular-nums`
- [ ] Skeletons, placeholders, and images have fixed dimensions
- [ ] Proper typographic characters; `text-wrap: balance` on headings
- [ ] Transitions list specific properties; press uses `scale(0.97)`
- [ ] Focus outlines neutral and intact; `will-change` rare and specific
- [ ] Z-index from fixed scale (`100`-`400`), or `isolation: isolate`
- [ ] Hit areas `>= 44x44` touch / `>= 40x40` desktop, never overlapping
- [ ] Icons optically centered
- [ ] Page scrollbar native; `[id]` anchors have `scroll-margin-top`; safe areas padded
- [ ] Empty states designed and sized; decorative elements inert; no refresh flash
