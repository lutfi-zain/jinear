---
source: "Self-hosted Kaneo v2.50.0 reference instance"
sdk_contract: "@kaneo/plugin-sdk/theme.css + @kaneo/plugin-sdk/ui"
stack: "Tailwind CSS v4.3.3, Base UI (@base-ui/react, coss ui patterns with data-slot), Sonner toasts, Lucide React icons (stroke-width: 2)"
fonts:
  sans: '"Geist Variable", ui-sans-serif, system-ui, sans-serif (weights 100 900)'
  heading: "var(--font-sans)"
  mono: '"Geist Mono Variable", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace (weights 100 900)'
radii:
  base: "0.625rem (10px, --radius)"
  sm: "calc(var(--radius) - 4px) (6px, badges)"
  md: "calc(var(--radius) - 2px) (8px, compact buttons, settings cards)"
  lg: "var(--radius) (10px, inputs, default buttons, sidebar items)"
  xl: "calc(var(--radius) + 4px) (14px, inset app shell frame)"
  "2xl": "1rem (16px)"
motion:
  ease_out: "cubic-bezier(0.23, 1, 0.32, 1) (--ease-out)"
  default_duration: "150ms (--default-transition-duration)"
  default_timing: "cubic-bezier(0.4, 0, 0.2, 1)"
  press_scale: "0.97 (active:scale-[0.97] transition-[box-shadow,scale] duration-150 ease-out)"
  keyframes:
    - delayed-reveal
    - shell-enter
    - shell-rise
    - skeleton
    - caret-blink
    - spin
    - pulse
shell_geometry:
  sidebar_width: "240px (15rem, 8px padding)"
  header_height: "44px (8px padding)"
  inset_radius: "14px (8px outer inset)"
  task_sheet_width: "896px (max-w-4xl)"
  settings_column_max_width: "704px (44rem / max-w-2xl)"
modes:
  light:
    selector: ":root"
    background: "#fff (resolved #ffffff)"
    foreground: "oklch(26.9% 0 none) (resolved #262626, 15.12:1 on background)"
    card: "#fff (resolved #ffffff)"
    card_foreground: "oklch(26.9% 0 none) (resolved #262626, 15.12:1 on card)"
    popover: "#fff (resolved #ffffff)"
    popover_foreground: "oklch(26.9% 0 none) (resolved #262626)"
    code: "#fff (resolved #ffffff)"
    code_foreground: "oklch(26.9% 0 none) (resolved #262626)"
    code_highlight: "color-mix(in oklab, #000 4%, transparent)"
    primary: "oklch(26.9% 0 none) (resolved #262626)"
    primary_foreground: "oklch(98.5% 0 none) (resolved #fafafa, 14.48:1 on primary)"
    secondary: "color-mix(in oklab, #000 4%, transparent)"
    secondary_foreground: "oklch(26.9% 0 none) (resolved #262626)"
    accent: "color-mix(in oklab, #000 4%, transparent)"
    accent_foreground: "oklch(26.9% 0 none) (resolved #262626)"
    muted: "color-mix(in oklab, #000 4%, transparent)"
    muted_foreground: "color-mix(in srgb, oklch(55.6% 0 none) 90%, #000) (resolved #686868, 5.60:1 on background)"
    border: "color-mix(in oklab, #000 8%, transparent)"
    input: "color-mix(in oklab, #000 10%, transparent)"
    ring: "oklch(70.8% 0 none)"
    destructive: "oklch(63.7% .237 25.331)"
    destructive_foreground: "oklch(50.5% .213 27.518) (resolved #c10007, 6.42:1 on background)"
    info: "oklch(62.3% .214 259.815)"
    info_foreground: "oklch(48.8% .243 264.376) (resolved #1447e6, 6.82:1 on background)"
    success: "oklch(69.6% .17 162.48)"
    success_foreground: "oklch(50.8% .118 165.612) (resolved #007a55, 5.37:1 on background)"
    warning: "oklch(76.9% .188 70.08)"
    warning_foreground: "oklch(55.5% .163 48.998) (resolved #bb4d00, 5.05:1 on background)"
    sidebar: "oklch(98.5% 0 none) (resolved #fafafa)"
    sidebar_foreground: "color-mix(in srgb, oklch(26.9% 0 none) 64%, var(--sidebar)) (resolved #727272, 4.58:1 on sidebar)"
    sidebar_primary: "oklch(26.9% 0 none)"
    sidebar_primary_foreground: "oklch(98.5% 0 none)"
    sidebar_accent: "color-mix(in oklab, #000 4%, transparent)"
    sidebar_accent_foreground: "oklch(26.9% 0 none)"
    sidebar_border: "color-mix(in oklab, #000 6%, transparent)"
    sidebar_ring: "oklch(70.8% 0 none)"
    chart_1: "oklch(64.6% .222 41.116) (orange-600)"
    chart_2: "oklch(60% .118 184.704) (teal-600)"
    chart_3: "oklch(39.8% .07 227.392) (cyan-900)"
    chart_4: "oklch(82.8% .189 84.429) (amber-400)"
    chart_5: "oklch(76.9% .188 70.08) (amber-500)"
  dark:
    selector: ".dark"
    background: "color-mix(in srgb, oklch(14.5% 0 none) 96%, #fff) (resolved #141414)"
    foreground: "oklch(97% 0 none) (resolved #f5f5f5, 16.91:1 on background)"
    card: "color-mix(in srgb, var(--background) 98%, #fff) (resolved #191919, fg 16.19:1)"
    card_foreground: "oklch(97% 0 none) (resolved #f5f5f5)"
    popover: "color-mix(in srgb, var(--background) 98%, #fff) (resolved #191919)"
    popover_foreground: "oklch(97% 0 none) (resolved #f5f5f5)"
    code: "color-mix(in srgb, var(--background) 98%, #fff) (resolved #191919)"
    code_foreground: "var(--foreground) (resolved #f5f5f5)"
    code_highlight: "color-mix(in oklab, #fff 4%, transparent)"
    primary: "oklch(97% 0 none) (resolved #f5f5f5)"
    primary_foreground: "oklch(26.9% 0 none) (resolved #262626, 13.86:1 on primary)"
    secondary: "color-mix(in oklab, #fff 4%, transparent)"
    secondary_foreground: "oklch(97% 0 none) (resolved #f5f5f5)"
    accent: "color-mix(in oklab, #fff 4%, transparent)"
    accent_foreground: "oklch(97% 0 none) (resolved #f5f5f5)"
    muted: "color-mix(in oklab, #fff 4%, transparent)"
    muted_foreground: "color-mix(in srgb, oklch(55.6% 0 none) 90%, #fff) (resolved #818181, 4.74:1 on background, 4.54:1 on card)"
    border: "color-mix(in oklab, #fff 6%, transparent)"
    input: "color-mix(in oklab, #fff 8%, transparent)"
    ring: "oklch(55.6% 0 none)"
    destructive: "color-mix(in srgb, oklch(63.7% .237 25.331) 90%, #fff)"
    destructive_foreground: "oklch(70.4% .191 22.216) (resolved #ff6467, 6.38:1 on background)"
    info: "oklch(62.3% .214 259.815)"
    info_foreground: "oklch(70.7% .165 254.624) (resolved #51a2ff, 7.00:1 on background)"
    success: "oklch(69.6% .17 162.48)"
    success_foreground: "oklch(76.5% .177 163.223) (resolved #00d492, 9.54:1 on background)"
    warning: "oklch(76.9% .188 70.08)"
    warning_foreground: "oklch(82.8% .189 84.429) (resolved #ffb900, 10.74:1 on background)"
    sidebar: "color-mix(in srgb, oklch(14.5% 0 none) 97%, #fff) (resolved #111111)"
    sidebar_foreground: "color-mix(in srgb, oklch(97% 0 none) 64%, var(--sidebar)) (resolved #a3a3a3, 7.47:1 on sidebar)"
    sidebar_primary: "oklch(97% 0 none)"
    sidebar_primary_foreground: "oklch(26.9% 0 none)"
    sidebar_accent: "color-mix(in oklab, #fff 4%, transparent)"
    sidebar_accent_foreground: "oklch(97% 0 none)"
    sidebar_border: "color-mix(in oklab, #fff 5%, transparent)"
    sidebar_ring: "oklch(70.8% 0 none)"
    chart_1: "oklch(48.8% .243 264.376) (blue-700)"
    chart_2: "oklch(69.6% .17 162.48) (emerald-500)"
    chart_3: "oklch(76.9% .188 70.08) (amber-500)"
    chart_4: "oklch(62.7% .265 303.9) (purple-500)"
    chart_5: "oklch(64.5% .246 16.439) (rose-500)"
---

# Kaneo Plugin Design System

## 1. Visual Identity & Aesthetic Rules
- **Monochrome neutral craft:** Keep plugin UI strictly within Kaneo's achromatic neutral palette (`#ffffff` / `#fafafa` light; `#111111` / `#141414` / `#191919` dark). Never add decorative gradients, glowing orbs, unrequested indigo/violet hero accents, or cartoon empty-state illustrations.
- **Quiet surface hierarchy:** Separate chrome and sections with hairline `1px` borders (`--border`) and subtle luminance steps (`--sidebar` < `--background` < `--card`), never by stacking border, drop-shadow, and gradient on the same surface.
- **Empty states:** Render a centered text block (`font-medium` title + `text-muted-foreground` one-line instruction) and at most one explicit recovery action; match `@kaneo/gantt`'s empty state restraint.

## 2. Color & Surface Roles
- **Use public tokens only:** Always consume semantic utilities mapped by `@kaneo/plugin-sdk/theme.css` (`bg-background`, `bg-card`, `bg-sidebar`, `text-foreground`, `text-muted-foreground`, `border-border`, `bg-primary`, `text-primary-foreground`) so plugins automatically adapt across light and `.dark` themes without per-component `dark:` color overrides.
- **Status tints & danger actions:**
  - Use `bg-info/8 dark:bg-info/16 text-info-foreground` for informational badges (e.g. `Built in`), `bg-success/8 dark:bg-success/16 text-success-foreground` for active/healthy states, and `bg-warning/8 dark:bg-warning/16 text-warning-foreground` for caution indicators.
  - Use `Button` `variant="destructive-outline"` for secondary destructive actions (e.g. workspace-level delete/reset) and reserve solid `variant="destructive"` for final modal confirmation.
- **Avoid:**
  - Never hardcode raw hex or RGB/OKLCH literals where a `@kaneo/plugin-sdk/theme.css` token exists; hardcoded colors break theme switching and fail WCAG contrast across modes.
  - Never depend on undocumented host-internal variables (`--board-*`, `--chip-*`, `--priority-*`, `--avatar*`) without wrapping them in a public-token fallback (`var(--board-card, var(--card))`).

## 3. Typography & Density
- **Families:** Always inherit Kaneo's loaded `"Geist Variable"` (`--font-sans` / `--font-heading`) for UI prose and headings, and `"Geist Mono Variable"` (`--font-mono`) with `tabular-nums` for task identifiers (`TASK-12`), version badges (`0.1.0`), counts, timestamps, and package names.
- **Scale & tracking:**
  - Page title (`h1`): `20px/28px` (`text-xl`), `font-semibold` (`600`), `tracking-tight` (`-0.025em` / `-0.5px`).
  - Section title (`h2`): `16px/24px` (`text-md`), `font-medium` (`500`), `-0.025em` tracking (`-0.4px`).
  - Body / control labels: `14px/20px` (`sm:text-sm`) on desktop, stepping up to `16px` (`text-base`) on `<sm` viewports to prevent iOS input focus zoom.
  - Compact metadata & badges: `12px/16px` (`sm:text-xs`), `font-medium` (`500`).
- **Control heights & density:** Match Kaneo's compact desktop bar: `28px` (`h-7`) for inline inputs, selects, and `sm` buttons; `32px` (`h-8`) for default buttons and sidebar menu items; `18px` (`sm:h-4.5`) for badges; `18x30px` (`16px` thumb) for switches.
- **Avoid:** Never swap `font-weight` on hover, focus, or active/selected states (causes 1px horizontal layout reflow); signal state via background surface, ring, or foreground luminance instead.

## 4. Components (`@kaneo/plugin-sdk/ui`)
- **Reuse SDK primitives first:** Always import `Button`, `Badge`, `Input`, `Textarea`, `Label`, `Switch`, `Spinner`, `Skeleton`, `Separator`, and `WeekStartControl` from `@kaneo/plugin-sdk/ui`. Never build custom buttons, toggles, or toast containers, and never mount a second `<Toaster />`—always trigger notifications via `useToast()` (`{ success, error, info }`).
- **Iconography:** Always use `lucide-react` icons at `stroke-width: 2`: `16px` (`size-4`) for navigation and toolbar controls, `14px` (`size-3.5`) for inline chevrons/metadata, and `12px` (`size-3`) inside badges or tight triggers.
- **Touch targets:** Preserve `44x44px` minimum hit targets on coarse pointers (`pointer-coarse:after:min-h-11 pointer-coarse:after:min-w-11` or `min-h-[44px]`) for mobile parity without inflating desktop control heights.
- **Settings surface alignment:** Inside `settingsPanel`, render fields inside Kaneo's `max-w-2xl` (`704px`) `bg-sidebar border border-border rounded-md p-4` (`8px` radius, `16px` padding) container rhythm. Inside `taskPanels`, align cleanly with `Relations`, `Time tracking`, and `Resources` section headings.

## 5. Motion & Interaction
- **Curves & timing:** Use `--ease-out` (`cubic-bezier(0.23, 1, 0.32, 1)`) and `150ms` default transitions; apply `active:scale-[0.97] transition-[box-shadow,scale] duration-150 ease-out` on interactive buttons.
- **Frequency gate:** High-frequency and keyboard-initiated interactions (command palette invocation, view/tab switching, arrow-key navigation) always execute in `0ms` with zero entrance animation.
- **Reduced motion:** Always honor `prefers-reduced-motion: reduce` by eliminating spatial translation and retaining only instant or subtle opacity/color feedback.

## 6. Plugin CSS Isolation (Build Gate)
- **Mandatory Tailwind prefix:** Configure plugin stylesheets with a unique lowercase prefix matching the plugin ID without dashes:
  ```css
  @import "tailwindcss/theme.css" layer(theme) prefix(<pluginid>);
  @import "tailwindcss/utilities.css" layer(utilities);
  @import "@kaneo/plugin-sdk/theme.css";
  ```
- **Avoid:** Never import Tailwind preflight (`@import "tailwindcss";`) and never emit unprefixed utility classes (`.flex`, `.hidden`, `.md:flex`). Plugin CSS loads after Kaneo's app stylesheet; unprefixed classes corrupt the host shell and cause `kaneo-plugin build` to fail.
