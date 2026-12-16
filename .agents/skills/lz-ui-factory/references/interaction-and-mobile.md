# Interaction Details, Forms and Mobile Native

Time, distance, tension, velocity, hover intent, timers, accessible forms, and platform-layer mobile fixes. An interface can look complete in a screenshot and still feel wrong in the hand. Check `package.json` first: if Radix, Base UI, React Aria, Vaul, Sonner, or Motion already provides the prop (`skipDelayDuration`, `closeThreshold`, `dragConstraints`), configure the primitive rather than hand-rolling it.

Cross-references: [./controls.md](./controls.md), [./components-and-sonner.md](./components-and-sonner.md), [./motion.md](./motion.md).

## Interaction Walk

Run every interactive element through these six questions in order:

```text
1. Can it fire by accident?              (pointer passing over, scroll starting on button, wobbly tap)
   -> Yes: add intent (delay or distance threshold)                          -> Intent
2. Will people do it many times in a row? (sweeping toolbar, arrowing menu, holding stepper, shortcut)
   -> Yes: second time skips what the first one needed                       -> Repetition
3. Can they push past the end?            (slider at max, sheet fully open, list at top)
   -> Yes: give with tension and spring back; never a hard stop              -> Limits
4. Does how fast they move mean something? (flick, throw, quick swipe)
   -> Yes: decide on distance OR velocity, never distance alone              -> Speed
5. Does the pointer cross gaps on the way? (toolbar buttons, menu to submenu, trigger to hover card)
   -> Yes: close or bridge gaps so crossing never counts as leaving          -> Paths
6. Can they look away or change their mind? (toast while reading, press dragged off, tab switch)
   -> Yes: pause timers for them, and let them back out                      -> Patience
```

### Reference Numbers

| Interaction | Number / Rule |
| --- | --- |
| First tooltip delay / skip window | `500 ms` / `300 ms` |
| Hover open: submenu / nav menu / hover card | `100 ms` / `200 ms` / `600 ms` at rest |
| Drag start threshold | `10 px` touch, `2 px` mouse, `6 px` button-dense panel |
| Tension | iOS rubber band: `0.55` initial ratio approaching dimension; capped: `<= 20 px` |
| Velocity, gesture average: toast / sheet | `0.11 px/ms` / `0.4 px/ms` |
| Velocity at release (Motion): sheet | `500 px/s` |
| Distance: toast / sheet | `45 px` / `25%` of height |
| Long press | `500 ms`, canceled past `10 px` |
| Hold to repeat | first step at once, then `400 ms`, then every `60 ms` |
| Typeahead reset | `1000 ms` after last key |
| Toast lifetime | `4000 ms` (`6000 ms` with action), paused while hovered, pressed, focused, or out of view |

### Failure Modes to Catch

1. Each tooltip waits its own delay sweeping a toolbar -> use one shared provider with `300 ms` skip delay.
2. Tooltips flash on cursor pass (shadcn per-tooltip provider at `delayDuration = 0`) -> one root provider at `500 ms`.
3. Instant tooltip still fades in -> style `[data-instant]` / `[data-state="instant-open"]` with `transition-duration: 0ms`.
4. Slider or sheet stops dead at its limit while cursor keeps moving -> add tension past end, spring back on release.
5. `dragElastic={0.2}` used as rubber band -> constant linear ratio, not tension; set `dragElastic={0}` and apply a tension curve.
6. Sheet closes only past a distance -> add velocity check.
7. Scroll inside sheet overshoots top and closes sheet -> scroll lock + `100 ms` scrolled-ancestor check.
8. Toast counts down while hovered, in background tab, or resets to `4000 ms` on leave -> pause and resume from remaining time.
9. Dead strip between toolbar buttons closes tooltip mid-sweep -> contiguous hit areas (padding, not margin).
10. `Cmd+K` menu animates open -> keyboard-triggered UI skips entrance animation.
11. Dragging a panel by its button also clicks the button -> swallow click for `300 ms` after drag ends.
12. Card that lifts on hover flickers at its edge -> hover on stationary parent wrapper, animate inner child.
13. Clicking outside a select inside a modal closes both -> dismiss topmost layer only.
14. Plain click on select re-picks current value and closes, or touch scroll opens it -> apply opening/release guards.
15. Moving down a menu lags, or submenus flash open on the way past -> `100 ms` open delay + direction-aware safe cone, not a flat grace timer.
16. Arrowing through a list lets idle cursor steal highlight, or hovering last item scrolls list -> highlight on `pointermove`, focus with `preventScroll: true`.
17. Every row lights up as thumb scrolls a list -> delay touch press look `~100 ms` (`data-pressed`), cancel on scroll.
18. Enter in an IME sends message mid-composition -> guard `isComposing` + `5 ms` `compositionend` delay.
19. One trackpad swipe skips five carousel slides -> group wheel burst (`150 ms` silence) into one step per gesture.
20. Panel released with Motion drag glides past target -> `dragMomentum={false}`, pick target on release.

---

## Dragging and Snap Physics

### 10-step drag start tree

Evaluate in order on `pointerdown` and first `pointermove`. Any "no" leaves the gesture with the browser:

1. Primary button? (`e.button === 0`) -> No: not a drag.
2. Started on child with own gesture (`input`, `textarea`, `select`, `slider`, `contenteditable`, `[data-no-drag]`)? -> Yes: child owns pointer. (Buttons/links can start a drag past threshold; click is swallowed if it became a drag.)
3. Text selected (`getSelection().toString().length > 0`)? -> Yes: not a drag.
4. For scrollable containers (sheet/drawer) when pointer went down on scrollable content:
   - Opened `< 500 ms` ago? -> Yes: still animating in, not a drag.
   - Any scrollable ancestor scrolled away from start? -> Yes: scrolling content, not a drag.
   - Content hit its top `< 100 ms` ago? -> Yes: fast scroll overshoot guard (`100 ms` lock), not a drag.
   - Moving toward open direction over content that can still scroll that way? -> Yes: list scrolls natively.
   (Handles, sliders, cards, and floating panels skip these four scroll checks.)
5. Cleared start threshold on drag axis (`10 px` touch, `2 px` mouse, `6 px` mouse on button-dense panels)?
   - Moved further on cross-axis -> drop gesture (e.g. horizontal carousel inside vertical sheet).
   - Cleared threshold -> lock axis, anchor drag at threshold crossing (not `pointerdown`) to prevent jump, and never re-run start checks mid-gesture.

### Tracking, capture, and double-end guard

- Move `1:1` with pointer: set `transition: none` on drag start, write `transform` directly on the element (not React state or a parent CSS variable, which recalculates styles on all descendants), and derive linked values (overlay opacity, backdrop scale) from the same drag progress.
- Ignore pointers after the first until release.
- After threshold, set `user-select: none` and call `getSelection()?.removeAllRanges()`.
- **Pointer capture:** capture on `pointerdown` for button-free surfaces (sheet, toast); capture **only after threshold** on button-dense panels so normal button clicks are not retargeted.
- Call `e.preventDefault()` on `dragstart` and `selectstart` during drag so native link/image drag-and-drop does not cancel the pointer stream.
- **Double-end guard:** guard release cleanup with a single-completion flag because `lostpointercapture` also fires after normal `pointerup`. Commit on `pointerup`; cancel and return to rest on `pointercancel`, `lostpointercapture` without `pointerup`, `contextmenu`, or `Escape`.

### Tension curves and release matrix

```ts
// iOS rubber band: `dimension` is dragged element size (track width, sheet height)
function rubberBand(overshoot: number, dimension: number, c = 0.55) {
  const sign = Math.sign(overshoot);
  const x = Math.abs(overshoot);
  return sign * (1 - 1 / ((x * c) / dimension + 1)) * dimension;
}

// Capped tension (wrong direction): never exceeds `limit`
function capped(delta: number, limit = 20) {
  return delta / (1.5 + Math.abs(delta) / limit);
}
```

- Set `dragElastic={0}` in Motion and apply these curves manually.
- Fill bottom gaps on upward-stretched sheets with `::after { content: ""; position: absolute; top: 100%; left: 0; right: 0; height: 200%; background: inherit; }`.
- Stretched sliders thin across the track: `scaleY = 1 - 0.3 * Math.min(1, stretch / 40)`, clamped at `0` on spring return (`~500 ms`, no bounce).

| Dragged target | Distance | Gesture average | Release velocity |
| --- | --- | --- | --- |
| Toast swipe-to-dismiss | `45 px` | `0.11 px/ms` (Sonner) | - |
| Sheet / drawer close | `25%` of height | `0.4 px/ms` (Vaul) | `500 px/s` (Motion `info.velocity`) |
| Snap points: move one | `< 40%` of viewport | `> 0.4 px/ms` (Vaul) | - |
| Snap points: skip | - | `> 2 px/ms`: jump to last point or close (Vaul) | - |

- Never mix gesture-average thresholds with release-velocity measurements.
- If the pointer sat still for `~90 ms` before release, skip velocity and decide on distance alone.
- Pulling back `>= 10 px` from furthest point cancels the throw even past the distance threshold.
- Throwing to targets (e.g. corner snap): project release `~140 ms` ahead (capped at `400 px`); above `~0.55 px/ms`, prioritize direction alignment over distance. Set `dragMomentum={false}` on target-landing elements.
- In-view landings use subtle bounce (`<= 0.2`) seeded with release velocity; off-screen exits get no bounce; snap-back is `~300 ms` with no bounce.

### Post-drag, handles, reorder, and CSS surface

- Swallow clicks for `~300 ms` after a drag ends; ignore input focus for `~200 ms` after a fast flick.
- Sheet handle: `250 ms` hold cancels tap action; second tap within `120 ms` cancels first; expand hit area with `width: max(100%, 44px); height: max(100%, 44px)` on an invisible child. Suppress hover reactions across other elements while dragging.
- **Touch reorder:** without a drag handle, start on `~250 ms` hold with `~5 px` tolerance; with a handle, set `touch-action: none` on the handle and drag immediately. Dragging into the outer `20%` of a scroll container auto-scrolls faster near the edge. Hovering a closed target (collapsed tree row, tab) opens it after `~800 ms` (spring-loading). Displace siblings on a spring to leave a clear landing gap.
- **CSS surface:** `.sheet { touch-action: none; }`, `.sheet .list { touch-action: pan-y; overscroll-behavior: contain; }`, `.carousel { touch-action: pan-y; }`. Only call `preventDefault()` in a non-passive `touchmove` listener on the inner list when it is at scroll top and pulling downward.

---

## Hover, Tooltips, Timers, Menus and Presses

### Tooltips and hover intent

- **Provider setup:**
  - Radix: `<Tooltip.Provider delayDuration={500} skipDelayDuration={300}>` (defaults are `700` / `300`).
  - Base UI: `<Tooltip.Provider delay={500} timeout={300}>` (defaults are `600` / `400`).
  - shadcn/ui: wraps each tooltip in its own `TooltipProvider` with `delayDuration = 0`. Mount one `TooltipProvider` at the app root and remove the per-tooltip provider from `components/ui/tooltip.tsx`.
- Style `[data-instant]` (Base UI) and `[data-state="instant-open"]` (Radix) with `transition-duration: 0ms` / `animation: none`.
- A click on a tooltip trigger closes the tooltip and keeps it suppressed until the pointer leaves and returns; keyboard focus opens at `0 ms`.
- Decorative hover waits `~100 ms` and only plays hover-out if hover-in ran; start hover UI from `pointermove` so scrolling under a stationary cursor does not trigger hover.
- Bridge gaps in hover-held groups (expanded toast stack, trigger + hover card) with pseudo-elements: `.toast[data-expanded="true"]::after { content: ""; position: absolute; left: 0; bottom: 100%; width: 100%; height: calc(var(--gap) + 1px); }`.

### Timers

- Never call `setTimeout(fn, Infinity)` (32-bit signed integer overflow fires immediately); persistent or loading toasts get no timer.
- Listen to both `visibilitychange` and `window.blur`/`focus`.
- Track overlapping pause causes with `Set<Hold>` (`"hover" | "press" | "focus" | "hidden" | "blurred"`):

```ts
type Hold = "hover" | "press" | "focus" | "hidden" | "blurred";

function createTimer(duration: number, onExpire: () => void) {
  const holds = new Set<Hold>();
  let remaining = duration;
  let startedAt = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let done = false;

  const run = () => {
    if (done || remaining === Infinity) return;
    startedAt = Date.now();
    timer = setTimeout(() => {
      timer = undefined;
      done = true;
      onExpire();
    }, remaining);
  };
  const stop = () => {
    clearTimeout(timer);
    timer = undefined;
    remaining -= Date.now() - startedAt;
  };

  if (typeof document !== "undefined") {
    if (document.hidden) holds.add("hidden");
    if (!document.hasFocus()) holds.add("blurred");
  }
  if (holds.size === 0) run();

  return {
    hold(reason: Hold) {
      if (holds.has(reason)) return;
      holds.add(reason);
      if (holds.size === 1 && timer !== undefined) stop();
    },
    release(reason: Hold) {
      if (!holds.delete(reason)) return;
      if (holds.size === 0) run();
    },
    clear() {
      done = true;
      clearTimeout(timer);
    },
  };
}
```

- Re-check `stack.contains(document.activeElement)` after removing a focused toast so the stack does not stay paused forever.
- Loading indicators: wait `~150 ms` before showing, and keep visible for at least `~300 ms` once shown; disable the submit control immediately.

### Menus, popovers, and safe cones

- **Opening:** mouse (`e.pointerType === "mouse" && e.button === 0 && !e.ctrlKey`) opens on `pointerdown` (`e.preventDefault()`); touch/pen opens on `click`; keyboard (`detail === 0`, `ArrowDown`, `ArrowUp`) opens with an item highlighted.
- **Release guards:** ignore opening `pointerup` if pointer moved `<= 10 px` (Radix) or within `200 ms` of open / `400 ms` on trigger-aligned item (Base UI). Give trigger `~2 px` slack on press-drag-release outside; never treat the trigger itself as "outside".
- **Context menus:** `contextmenu` opens; release over an item picks it; release elsewhere within `500 ms` keeps menu open, later closes it. Hold outside-press dismissal for `500 ms` after opening. Touch long press: `500 ms`, `10 px` wobble tolerance.
- **Highlighting & typeahead:** highlight on `pointermove` (`pointerType === "mouse"`) with `focus({ preventScroll: true })`; keyboard uses `scrollIntoView({ block: "nearest" })`. Typeahead buffer resets `1000 ms` after last key; repeated initials cycle; single letter searches from `current + 1`, multi-letter from `Math.max(current, 0)`; space joins non-empty buffer.
- **Submenu safe cone:** `100 ms` hover open; resolve `ArrowRight`/`ArrowLeft` from writing direction (RTL-aware). On `pointermove` throttled to `50 ms`, if heading within `+/-15 deg` of the submenu's near corners, set `pointer-events: none` on parent items for up to `1000 ms` stall (or use polygon from exit point offset `5 px` back, canceling if speed drops below `0.1 px/ms`). **Never ship a static `clip-path` triangle**, which cannot track the pointer.
- **Hover-opened surfaces:** submenu (`100 ms`), nav menu (`200 ms`, `300 ms` skip, `150 ms` close), tooltip (`500 ms`, `300 ms` skip, immediate close), hover card (`600 ms` at rest, `300 ms` close). Tremor threshold: movements with `movementX^2 + movementY^2 < 2` (`~1.4 px`) do not reset the rest timer. Hover-opened popovers ignore trigger clicks for `500 ms` ("patient click").
- **Dismissal & focus return:** inside-start never dismisses; mouse outside-press dismisses on `pointerdown`, touch on `click`; dismiss topmost layer only. Escape or item selection returns focus to trigger; clicking outside leaves focus where the click landed; modal dialogs always return focus. Track IME composition with a flag cleared `5 ms` after `compositionend` (Safari fires `compositionend` before the closing `keydown`).

### Presses, holds, keys, and wheel

- **Press lifecycle:** sliding off drops pressed look but keeps press alive; sliding back re-arms it; judge target hit using contact area (`pointer.width`/`height`). Capture-phase `scroll` listener on `document` cancels active presses. Rows inside scrolling lists delay `data-pressed` by `~100 ms` (do not style `:active` on those rows). Ignore emulated mouse events for `50 ms` after touch `pointerup`. Buttons inside inputs (clear, stepper, password reveal) call `e.preventDefault()` on `mousedown` so input focus and mobile keyboard stay open.
- **Long press:** `500 ms`, `10 px` tolerance, consume release `click`, restore `user-select` `300 ms` after release on iOS.
- **Hold-to-repeat steppers:** step once on press, wait `400 ms`, repeat every `60 ms`; stop on `> 8 px` touch movement. `Shift+Arrow` / `PageUp` / `PageDown` step by `10`; `Home` / `End` jump to bounds. Accept `e.repeat` only on steppers and arrow navigation, never on toggles, menus, or submit.
- **Double-click:** read `e.detail` (respects OS speed); prevent text selection on rapid clicks with `onMouseDown={(e) => { if (e.detail > 1) e.preventDefault(); }}`.
- **Keys & wheel:** check `e.isComposing || e.keyCode === 229` plus `5 ms` `compositionend` flag. Group trackpad `wheel` bursts (`150 ms` silence), lock axis (`|deltaX| > |deltaY|`), normalize `deltaMode === 1` at `16 px`/line, advance discrete carousels one step per gesture. Wheel edits number inputs only while focused. Zoom around cursor multiplicatively: `scale *= Math.exp(-clamp(e.deltaY, -10, 10) * 0.01)`. Scrub values with `requestPointerLock()` stepping every `2 px` on desktop (skip on touch).

---

## Forms, Touch Accessibility and Mobile Native

### Form semantics and ergonomics

- **Manager suppression:** add `data-lpignore="true" data-1p-ignore` on non-credential inputs where password manager overlays interfere; keep real `autocomplete` tokens on identity, address, password, and `one-time-code` fields.
- **Focus rings:** style `:focus-visible` (not bare `:focus`) with `outline: 2px solid var(--focus-color); outline-offset: 2px;`.
- **16 px touch floor:** set `text-base pointer-fine:text-sm` in Tailwind v4.1+ (or `14 px` default + `16 px` under `@media (pointer: coarse)` in plain CSS); never gate input size on width breakpoints (`md:text-sm`) because tablets are wide and still zoom.
- **Keyboard hints & shortcuts:** surface shortcuts in tooltips (`Save (Cmd+S)`). Detect OS after mount (`const platform = navigator.userAgentData?.platform ?? navigator.userAgent; const isMac = /mac|iphone|ipad/i.test(platform);`).
- **Overlay icons & submit guard:** position prefix/suffix icons inside `.input-wrapper` (`position: relative`) with `pointer-events: none` on the icon and `padding-left` on the input; clear buttons refocus the input. Guard `onSubmit` with `if (isSubmitting) return;` and reset in `try { ... } finally { setIsSubmitting(false); }`.
- **Mobile keyboards:** set `inputmode="numeric"` for codes, `inputmode="decimal"` for currency/amounts, `autocapitalize="none"` and `autocorrect="off"` on usernames/codes, and `enterkeyhint="send" | "search" | "done"`.

### Touch, media, and PWA baselines

- **Div illustrations:** decorative CSS/div illustrations get `aria-hidden="true"`; meaningful ones get `role="img" aria-label="..."`.
- **Inline video & reduced motion:** omit `autoPlay` attribute, keep `muted playsinline loop`, pause off-screen videos with `IntersectionObserver`, and gate playback in `useEffect`:

```jsx
const videoRef = useRef(null);
const [showControls, setShowControls] = useState(false);

useEffect(() => {
  const query = window.matchMedia("(prefers-reduced-motion: reduce)");
  const sync = () => {
    if (query.matches) {
      videoRef.current?.pause();
      setShowControls(true);
    } else {
      videoRef.current?.play().catch(() => setShowControls(true));
    }
  };
  sync();
  query.addEventListener("change", sync);
  return () => query.removeEventListener("change", sync);
}, []);
```

- **Hover & Tailwind v3:** wrap hover rules in `@media (hover: hover) and (pointer: fine)` (in Tailwind v3 set `future.hoverOnlyWhenSupported: true`; v4 does `@media (hover: hover)` automatically).
- **Theme-color & PWA:** provide light/dark `<meta name="theme-color">` matching the top header surface; if theme toggles via a CSS class, update the `<meta name="theme-color">` `content` attribute in JS on toggle. For installed PWAs, align `apple-mobile-web-app-status-bar-style` and manifest `theme_color` / `background_color`.
- **Sticky header cap:** keep sticky headers compact; an `80 px` header on a `375x667` phone in landscape consumes too much vertical space.

### Copy-paste Viewport & CSS Baseline

```html
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content" />
<meta name="theme-color" media="(prefers-color-scheme: light)" content="#ffffff" />
<meta name="theme-color" media="(prefers-color-scheme: dark)" content="#0a0a0a" />
<meta name="color-scheme" content="light dark" />
```

```ts
// Next.js root layout viewport export
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0a0a0a" },
  ],
};
```

```css
html {
  -webkit-tap-highlight-color: transparent;
  -webkit-text-size-adjust: 100%;
  overscroll-behavior: none;
}
input, textarea, select { font-size: 16px; }
button, a, input, [role="button"] { touch-action: manipulation; }
button, [role="button"], .tab, .chip, .drag-handle {
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
}
[id] { scroll-margin-top: 64px; }
@media (hover: hover) and (pointer: fine) {
  /* all :hover rules live here */
}
```

### Mobile Symptom Table

| Problem | Solution |
| --- | --- |
| Hover state stuck after tap | Wrap in `@media (hover: hover) and (pointer: fine)` |
| Gray/blue flash on tap | Set `-webkit-tap-highlight-color: transparent` + explicit `:active` |
| Layout has wrong height | `100dvh` (app shell) or `100svh` (hero) |
| Page zooms into input | Minimum `16 px` input font size on coarse pointers |
| Tap feels laggy | `:active` feedback on press + `touch-action: manipulation` |
| Taps miss small buttons | `44 px` hit area via `::before { inset: -10px; }` |
| Pull-to-refresh hijacks scroll | `overscroll-behavior: none` on `html, body`; `contain` on inner scrollers |
| Content stops at notch | `viewport-fit=cover` + `env(safe-area-inset-*)` |
| Keyboard covers input or CTA | `interactive-widget=resizes-content` + `dvh` (Android); `visualViewport` (iOS) |
| Keyboard opens by itself | Suppress `autoFocus` on `(pointer: coarse)` |
| Long-press selects button text | `user-select: none` on controls only (never `body`) |
| Carousel scrolls vertically | `touch-action: pan-y` on horizontal gesture surface |
| Video opens fullscreen or fails autoplay | `muted` + `playsinline` + script-gated `play()` |
| Status bar color mismatches | `<meta name="theme-color">` per `prefers-color-scheme` |
| Anchor links land under sticky header | `scroll-margin-top` on `[id]` |
| Works in Chrome DevTools, fails on phone | Test on real hardware over LAN IP with remote DevTools |

### Never Ship Checklist

| Never | Instead |
| --- | --- |
| `user-scalable=no` or `maximum-scale=1` | `16 px` inputs to stop iOS zoom |
| Ungated `:hover` | `@media (hover: hover) and (pointer: fine)` |
| Action reachable only via hover | Always rendered on coarse pointers + `:focus-within` |
| `100vh` / `h-screen` on app shell or pinned UI | `100dvh` |
| `100dvh` on marketing hero | `100svh` (no layout shift on scroll) |
| Press feedback on `click` only | `:active` / `pointerdown` |
| `24 px` hit area on a `24 px` icon | Pseudo-element expanded to `44 px` without overlapping neighbors |
| `touchmove` + `preventDefault()` for overscroll | `overscroll-behavior` |
| `overflow: hidden` on `body` for modal lock | Accessible dialog primitive scroll lock |
| `user-select: none` on `body` | Controls only |
| `touch-action: none` on scrollable regions | `pan-x` / `pan-y` |
| `env(safe-area-inset-*)` without `viewport-fit=cover` | Add `viewport-fit=cover` |
| `autoFocus` without pointer gate | Desktop only (`!matchMedia('(pointer: coarse)').matches`) |
| Autoplay video without `muted playsinline` | Both attributes + reduced-motion script gate |
| Single `theme-color` for both schemes | Separate `prefers-color-scheme` meta tags |
| User-agent sniffing to detect touch | `(hover)` / `(pointer)` media queries |
| Declaring mobile fixed from emulation | Verify on physical iOS and Android devices |
