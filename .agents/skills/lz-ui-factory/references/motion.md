# Motion, choreography, gestures and frame performance

Describe one change in task terms before choosing an effect. For example, a dispatcher pulls up a stop sheet while keeping the selected route visible, and the sheet edge signals where to drag it back. Animating every address delays reading without explaining anything. In a static canvas, connect resting states and annotate trigger, intermediate behavior, cancellation and reduced-motion treatment. Reserve performance claims for a running prototype on target hardware.

For copy-ready code recipes, see [./motion-recipes.md](./motion-recipes.md); for Expo Reanimated 4 and Apple fluid motion, see [./expo-and-apple-motion.md](./expo-and-apple-motion.md); for codebase audits, opportunity scouting, subtraction, and diff reviews, see [./animation-audit-and-plans.md](./animation-audit-and-plans.md).

## 1. Decide whether and how a single element moves

Answer these questions in order before writing animation code: frequency gate, purpose, tool, easing curve, duration and asymmetry, physicality and origin, accessibility.

### Frequency and purpose gates

| Usage frequency | Decision | Examples |
| --- | --- | --- |
| 100+ times/day or keyboard-initiated | **No animation. Ever.** Update in `0 ms`. | Command palette toggle, shortcuts, arrow-key list nav, tab switches, live cursor highlights |
| Tens of times/day | Remove or keep near-imperceptible (`<= 150 ms` color/opacity) | Row hover, sidebar navigation, frequent status toggles |
| Occasional | Standard purposeful motion (`< 300 ms` default) | Modals, drawers, popovers, dropdowns, toasts |
| Rare or first-time | Delight budget lives here | Onboarding, empty-state confirmation, marketing hero |

Button press feedback (`transform: scale(0.97)` on `:active` over `100 to 160 ms`) is the deliberate exception to high-frequency removal because immediate contact confirmation reduces perceived latency. Every animation must state one clear purpose: **feedback**, **spatial consistency** (exiting along the entry path), **state indication**, **preventing a jarring change**, **explanation**, or (rare surfaces only) **delight**. Reject "looks cool" on daily workflows.

### Pick the cheapest tool that fits

| Need | Tool | Reason |
| --- | --- | --- |
| User-triggered state change, hover, press, open/close | **CSS transitions** | Interruptible; reverses smoothly from current rendered values |
| Mount entry or primitive unmount exit without JS state | **`@starting-style`** or `[data-state]` / `[data-ending-style]` | Animates entry without `useEffect`; Radix/Base UI hold unmount for exit |
| Continuous loop, multi-step shake/pulse, one-shot intro | **CSS `@keyframes`** (`animation-fill-mode: forwards` or `both`) | Never use keyframes for rapidly re-triggered UI (they restart from zero) |
| Programmatic compositor motion colocated with JS | **WAAPI (`element.animate`)** | Hardware-accelerated, interruptible and dependency-free (e.g. `clip-path` scroll reveal) |
| Real velocity springs, `layout` / `layoutId`, unmounted exits | **`motion/react`** (`AnimatePresence`, `layout`, springs) | Reach for JS motion only when CSS cannot express the physics or layout morph |

Always put transitions on the base selector rather than `:hover` alone, and name exact properties (never `transition: all`).

### Choose easing before tuning duration

Never use `ease-in` on entries or general UI transitions: it starts slowly during the exact first frames the user is watching and makes equal durations feel sluggish. Allow `ease-in` ONLY on short (`<= 150 ms`) subtle exits paired with `ease-out` enters. Treat built-in named `ease-out` and `ease-in-out` as categories rather than final values; built-in curves have weak acceleration and leave UI feeling flat. Keep built-in `ease` only for gentle hover, color, background or opacity shifts, and `linear` only for constant motion (spinners, marquees, timers, hold-to-confirm fills, steady 3D rotation).

```css
--ease-out-quad:      cubic-bezier(0.25, 0.46, 0.45, 0.94);   /* button press feedback */
--ease-out-quint:     cubic-bezier(0.23, 1, 0.32, 1);         /* general UI enter and exit */
--ease-out-expo:      cubic-bezier(0.19, 1, 0.22, 1);         /* strong card reveal or hover */
--ease-in-out-cubic:  cubic-bezier(0.645, 0.045, 0.355, 1);   /* on-screen move or morph */
--ease-in-out-quart:  cubic-bezier(0.77, 0, 0.175, 1);        /* on-screen cross-travel */
--ease-sheet:         cubic-bezier(0.32, 0.72, 0, 1);         /* steep iOS-style sheet (500 ms) */
--ease-drawer-height: cubic-bezier(0.25, 1, 0.5, 1);          /* snappy height resize (~270 ms) */
```

Choose the curve first, then tune duration to element size and distance. Keep product UI under `~300 ms`: press `100 to 160 ms`, hover `100 to 150 ms`, tooltip or small popover `125 to 200 ms`, dropdown or select `150 to 250 ms`, modal `200 to 300 ms`, auto-height drawer `~270 ms`. Documented exceptions: full sheets on steep `cubic-bezier(0.32, 0.72, 0, 1)` up to `500 ms`, stacked toasts at `~400 ms ease`, and large cross-screen travel up to `~1 s`. Make exits `~20%` shorter and simpler than entries.

Use **asymmetric timing** for deliberate holds: slow `linear` fill while holding (`transition: clip-path 1.5s linear` on `:active`) paired with fast `ease-out` snap-back on release (`transition: clip-path 200ms cubic-bezier(0.23, 1, 0.32, 1)` on the base state). For dynamic containers whose height changes across steps, compute **adaptive duration** from height delta so short steps do not over-fade: `clamp(0.15, abs(newHeight - prevHeight) / 500, 0.27)` seconds.

### Physicality, transforms, `clip-path` and SVG

- **Never animate from `scale(0)`.** Start entrances at `scale(0.9 to 0.95)` with `opacity: 0` (`scale(0.98)` for wide navigation menus) so objects feel like they were always almost present.
- **Press and hover scale:** press uses `scale(0.97)` (felt, not seen; `scale(0.9)` visibly collapses). Hover scale stays at `1% to 2%` (`scale(1.02)`), never `1.05`. Never put a `translateY` hover lift on the hover target itself (lifting moves it out from under the cursor and causes an infinite flicker loop); animate an inner child while the outer box holds the pointer zone.
- **Origin-aware popovers:** scale anchored menus, tooltips and popovers from their trigger edge (`var(--radix-popover-content-transform-origin)` or `var(--transform-origin)`), flipping origin if placement flips. Keep centered modals at `transform-origin: center`.
- **Percentage translates and `clip-path`:** use `translateY(100%)` to hide variable-height sheets and toasts by their own box height. Use `clip-path: inset(t r b l)` for compositor-only, zero-layout-shift scroll reveals (`inset(100%)` to `inset(0)` triggered via `IntersectionObserver`), hold-to-confirm overlays, image comparison sliders and duplicated active-tab highlight pills.
- **Crossfade masking:** if two overlapping states read visibly separately during a crossfade, add `filter: blur(2px)` (always `<= 20px` to avoid Safari lag) and optionally an `8px` directional shift.
- **Shared layout and auto-height:** when using `motion/react` `layout` or `layoutId`, set inline pixel `style={{ borderRadius: 12 }}` (never CSS classes or `rem`) so scale correction preserves corner geometry. Measure dynamic height on an **inner** padded wrapper via `ResizeObserver` / `useMeasure` and animate `height: bounds.height ? bounds.height : null` on the outer `overflow: hidden` container.
- **SVG precision:** always define `viewBox` and `overflow: visible`, close paths with `Z`, and note zero-dimension shapes do not render. For self-drawing strokes, set `pathLength="1"` (normalizing the path to `1` unit), `stroke-dasharray`, `stroke-dashoffset` and `animation-fill-mode: forwards`; when `stroke-linecap: round` is set, make the gap slightly larger than the dash (`stroke-dasharray: 1px 1.1px` at `stroke-dashoffset: 1`, or `100 110` at offset `100` when using `pathLength="100"`) so round caps stay hidden before drawing. Avoid SVG's `(0, 0)` viewBox origin trap with `transform-box: fill-box; transform-origin: center` (or `view-box` + pixel coordinates; in `motion/react`, pass `transformOrigin` in `initial` because `style` gets overwritten). Keep ambient idle loops barely perceptible (`1.5px` over `3 s`, `2deg` over `4 s`) with non-syncing durations, delayed `~2 s` after mount, and disabled entirely under `prefers-reduced-motion: reduce`.

## 2. Choreograph multiple moving parts

Once two or more elements move from the same event, good choreography cuts moving parts and runs related pieces together.

### Hard rules

1. **One entrance per container.** If a panel or drawer slides in, its children are already mounted inside it. Never animate a parent entrance and stagger its children.
2. **Never stagger high-frequency or keyboard UI.** Dropdown items, command menus, tabs and daily-driver lists appear together or in `0 ms`.
3. **Uniform stagger is forbidden.** Equal delay, distance and easing per item creates a mechanical metronome. Vary delay and travel by visual hierarchy using shrinking gaps (`0 ms`, `80 ms`, `140 ms` or eased stagger). Keep product UI staggers at `30 to 80 ms` per item and `<= ~300 ms` total (cap items beyond the 5th at the 5th item's delay).
4. **Never block interaction.** Visible controls must accept clicks and focus immediately while decorative settle finishes.

### Cast, relate and sync

1. **Cast every moving node before setting delays:** assign each element to **Lead** (single focal element: moves first, travels farthest, stays longest), **Support** (secondary copy/actions: shorter travel and duration), **Decoration** (badges, dividers: opacity fade only, zero travel, or static) or **Static** (containers whose children animate, backgrounds). Two competing Leads signal a layout hierarchy flaw, not a timing problem.
2. **Choose one relationship per pair:**
   - **Together:** parts of one visual object or moment. Remove exiting items from flow immediately (`AnimatePresence mode="popLayout"` or `position: absolute` at their offset) so siblings slide closed *while* the item fades rather than waiting. Unify sub-animations of one component under one timing and easing family (`MotionConfig` or shared CSS custom properties) so resizing drawers and crossfading views read as one object.
   - **Overlap (stagger):** reading order or cause-and-effect makes staggering meaningful without visual collision.
   - **Sequence:** simultaneous display would overlap or clash. Use `mode="wait"` when morphing both width and height between dense views (or render a duplicate absolute exiting copy tuned per state pair when crossfading is mandatory). Overlap handoffs slightly (for instance, start a checkmark stroke `0.1 s` before its checkbox finishes).
   - **Carry:** when a shared-layout (`layoutId`) path cannot be steered directly, animate the **parent container** to carry children into place and delay foreground occluders until children nearly land.
3. **Sync accents, directions and idle loops:** land secondary accents across `0.7 to 0.9` of the Lead's timeline (for example, matching keyframes with `times: [0, 0.7, 0.9, 1]`); skip hover buildup on repeat clicks while keeping internal ratios intact. Map navigation direction to user mental models (**forward = content moves left / enters from right; back = content moves right**), passing `custom={direction}` on **both** `AnimatePresence` and its child so exiting nodes do not read stale direction. Exit groups simultaneously without reverse-staggering. Delay idle attention loops by `~2.5 s` initially with `~6 s` `repeatDelay`, stop them immediately on interaction, and restart only after `await Promise.all(...)` confirms reset completion.

When designing multi-part motion, record a timeline table (`Element | Role | Starts | Duration | Motion | Relationship`), up to 5 elements deliberately kept static with reasons, and the exact transition frame to scrub on a recording.

## 3. Build fluid gestures, springs and native mobile motion

Direct manipulation splits cleanly into two phases: while the finger or pointer is down, the UI tracks `1:1`; the instant it lifts, spring physics and momentum take over.

### Direct manipulation, springs, momentum and rubber-banding

- **Own the surface and arm cleanly:** prefer native scroll snap (`scroll-snap-type`) or proven sheet primitives (`Vaul` on web, native `formSheet` on Expo) before custom drags. Set `touch-action: pan-y pinch-zoom` on horizontal drags (or `pan-x` on vertical sheet handles). Arm only after axis travel exceeds jitter (`10px` touch, `2px` mouse, `6px` near buttons), refusing drags from text selection, nested inputs/sliders, or a scrolling sheet within `100 ms` of reaching top scroll. Capture the pointer (`setPointerCapture`), ignore additional touch pointers mid-drag, preserve grab offset (`clientY - rect.top`) so the sheet never snaps its center to the finger, swallow the trailing click for `~300 ms` after a drag, and ignore stray input focus for `~200 ms` after a fast release.
- **Parameterize springs by damping ratio and response:** default UI springs to **critically damped** (`dampingRatio: 1.0` / `bounce: 0`, `response` / `duration: 0.3 to 0.4 s`). Add subtle under-damping (`dampingRatio: ~0.8` / `bounce: 0.15 to 0.2`) **only when a gesture carried momentum** (a throw or flick release). Scale bounce inversely with element size, and decompose 2D drags into independent X and Y springs.
- **Hand off release velocity and project momentum:** seed the spring with the pointer's release velocity (`gestureVelocity / (target - current)` if normalized, or raw `px/s`) so no velocity discontinuity occurs at release. Skip velocity dismissal if the pointer paused `~90 ms` before lifting, and cancel dismissal if the user reverses `10px` from peak travel. Project landing position with Apple's exponential-decay formula (never `v^2 / 2a`):
  ```text
  project(velocity, decelerationRate = 0.998) = ((velocity / 1000) * decelerationRate) / (1 - decelerationRate)
  ```
  Snap toward the valid target nearest `currentPosition + project(releaseVelocity)`. Never use a constant linear ratio such as `dragElastic={0.2}` as boundary tension; apply progressive rubber-banding (`rubberband(overshoot, dimension, 0.55) = (overshoot * dimension * 0.55) / (dimension + 0.55 * abs(overshoot))`), or capped resistance (`delta / (1.5 + abs(delta) / 20)`) on disallowed directions, extending sheet backgrounds (`::after` `200%`) so over-pulling never exposes a gap.

### Native mobile runtimes (React Native and Expo)

- **Keep motion on the UI runtime:** use Reanimated 4 worklets (`'worklet'`) and `react-native-gesture-handler` (`Gesture.Pan()` memoized in `useMemo`, or v3 gesture hooks, always declaring `activeOffsetX` or `activeOffsetY` inside scrollers) rather than `PanResponder` or core `Animated`. Read and write shared values via `.get()` / `.set()` inside worklets, handlers and effects only (never during React render, and never `setState` per frame). Schedule RN callbacks with `scheduleOnRN(fn, ...args)` from `react-native-worklets` (not deprecated `runOnJS`) strictly in `onEnd` or threshold `useAnimatedReaction`, never in `onUpdate`.
- **Interruptibility and platform navigation:** in `onStart`, run `cancelAnimation(sv)` and `context.set(sv.get())` so re-grabbing a settling sheet never teleports. Set `overshootClamping: true` on dismissing sheets so they do not bounce past the bottom edge. Use native Expo Router transitions (`animation: 'default'`, `animationMatchesGesture: true`, `'none'` for peer tab switches, `'fade'` under reduced motion), `NativeTabs`, and `presentation: 'formSheet'` (respecting Android's 3-detent limit, iOS-only grabbers, single-screen Android sheet content, and explicit content sizing for `fitToContents`).
- **Mobile layout and haptics:** collapse headers by translating inner content inside a fixed-height `overflow: 'hidden'` container with `Extrapolation.CLAMP` (never animate header `height` on scroll). Never attach `entering` animations to virtualized `FlatList` / `FlashList` rows; animate the list container once and use module-scoped `itemLayoutAnimation` (`LinearTransition.duration(200)`) for gap closing. Sync keyboard-anchored bars with `react-native-keyboard-controller` (`useReanimatedKeyboardAnimation`) on the UI thread, crossfade static layers instead of animating Android `elevation` or `BlurView` intensity, measure Dynamic Type (`allowFontScaling`) heights via `onLayout`, verify `CADisableMinimumFrameDurationOnPhone` for `120fps` (`8 ms` budget), and judge feel only in release builds on the slowest supported device. Pair causal visual commits with same-frame `expo-haptics` (`selectionAsync` for steps, `impactAsync(Light)` for snaps/detents, `impactAsync(Medium)` for heavy/destructive commits, `notificationAsync` for outcomes), once per semantic event and never as the sole indicator.

## 4. Interrupt, inspect and stay inside the frame budget

### Interruption and compositor rules

Commit logical state at activation, cancel obsolete completion handlers, start reversals from the live rendered presentation value, and release focus and pointer capture the moment an overlay closes logically so fading remnants never capture clicks.

Target `60fps` (`16.7 ms` per frame) and `120Hz` mobile displays (`8 ms` per frame) across two axes:

1. **Composite-only properties:** default to `transform` and `opacity` (plus `clip-path` and small `filter` where cross-browser verified). Swap `width`/`height`/`padding` for `scale()`, `margin`/`top`/`left` for percentage `translate()`, `box-shadow` for `filter: drop-shadow(...)`, and `border-radius` for `clip-path: inset(0 round ...)`. Only childless `position: absolute` indicators (such as a measured tab pill) may safely animate `width`.
2. **Off the main thread:** `requestAnimationFrame` drivers compete with navigation, hydration and data fetching on the JS main thread. `motion/react` v14.2+ hardware-accelerates `x`/`y`/`scale`/`rotate` on HTML elements via WAAPI unless a WAAPI-breaking prop is present (`layout`, `layoutId`, `onUpdate`, `transformTemplate`, `repeatDelay`, `repeatType: "mirror"`, `damping: 0`, `inertia`, or `useTransform`, which fall back to main-thread `requestAnimationFrame`; older `framer-motion` versions only accelerated the full `transform` string). Use CSS, WAAPI, or a clean WAAPI-eligible `transform` string whenever motion overlaps heavy work.
3. **Avoid hidden bottlenecks:** never update an inherited CSS variable on a parent container per drag frame (recalculates styles across all descendants past ~20 items); write `style.transform` directly on the moving node. Keep animated `blur()` `<= 20px` (`2 to 5px` for crossfades). Add `will-change: transform` (or SVG `contain: layout style paint` + `translateZ(0)` on `[data-animate]`) **only after** measuring dropped frames or a 1px CPU/GPU handoff shift.

### Inspect timelines and honor reduced motion

1. Record the baseline interaction before editing; pair DevTools traces with a screen recording for canvas or media.
2. Scrub frame by frame at `0.25x` (`duration / 0.25` or the browser animations inspector) across input, first response, reversal, release and settle, inspecting `getAnimations()` and checking that CSS slow-motion did not leave script timers unscaled.
3. Re-measure after edits at normal speed on representative mid-range hardware over remote debugging.

Under `prefers-reduced-motion: reduce`, treat reduced motion as **gentler, not zero**: keep direct tracking and short opacity/color state transitions that aid comprehension while stripping spatial travel, inertia, bounce and choreography delays. Step-jump essential explanatory diagrams between key frames, disable decorative SVG loops entirely, pause non-decorative infinite loops on a representative mid-cycle frame (`animation-play-state: paused` with negative `animation-delay`), wrap `scroll-behavior: smooth` inside `prefers-reduced-motion: no-preference`, and set `<MotionConfig reducedMotion="user">` app-wide.
