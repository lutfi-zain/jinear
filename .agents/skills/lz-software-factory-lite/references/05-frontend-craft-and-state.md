# Pillar 05: Frontend Craft & State Integrity

Build user interfaces that eliminate unnecessary re-renders, protect layout stability across loading states, behave predictably over keyboard and touch, and preserve responsiveness on constrained viewports. Consult `lz-ui-factory` whenever choosing or reviewing UI primitives (`package.json` audit), motion choreography, or `390px` mobile interaction craft.

## 1. Async Data Flow & State Integrity

- **Eliminate Async Waterfalls:** Fetch independent API payloads concurrently (`Promise.all()`) in route loaders or server components rather than blocking behind sequential `await` chains.
- **Abort Stale Fetches:** Bind an `AbortController` to typeahead searches, filter switches, and route transitions so stale out-of-order HTTP responses are canceled or discarded instead of overwriting newer UI state.
- **Submit Lock & Rollback:** Lock submit triggers immediately on submission until the server settles to prevent double-POSTs. If optimistic updates are used, snapshot prior state and roll back visibly on request failure.
- **Preserve Unsaved Drafts on Session Expiry:** Handle `401`/`403` during long form edits by caching unsaved form state locally (or prompting inline re-auth) rather than immediately redirecting and discarding user work.
- **Compute Derived State Inline:** Calculate filtered totals, formatted badges, and derived labels synchronously during render instead of syncing state through redundant `useEffect` passes that trigger double renders.
- **Split High-Frequency vs Static Context:** Isolate rapidly updating state (keystrokes, active hover indices, cursor coordinates) from low-frequency session/auth state so background components do not re-render on every input event.
- **Resource Lifecycle Cleanup:** Unsubscribe every global `window`/`document` event listener, interval timer, `AbortController`, and media subscription inside cleanup hooks before unmount.
- **Direct Imports Over Heavy Barrels:** Import heavy client dependencies selectively or split rarely used routes/charts dynamically to protect first-paint bundle size.

## 2. Interaction Correctness & Keyboard Parity

- **100% Keyboard Reachability:** Every action reachable by mouse hover or click must work via `Tab`, `Enter`/`Space` activation, and `Escape` dismissal for overlays/dialogs.
- **Focus Integrity:** Keep visible `:focus-visible` rings intact (never strip `outline: none` without a high-contrast replacement). Trap focus intentionally only inside open modal dialogs and restore focus back to a live trigger element (re-querying if needed) on close.
- **No Hover-Only Secrets:** Never hide critical explanatory data or mandatory actions exclusively behind hover states. Treat hover as a progressive enhancement on fine pointers (`@media (hover: hover) and (pointer: fine)`) while keeping click/tap triggers (`View Details`, info buttons) directly accessible on touch and keyboard; follow `lz-ui-factory` primitive selection rules (inspect `package.json` before adding libraries and reuse Radix, Base UI, React Aria, or Vaul rather than hand-rolling focus traps or custom drawers) and hover/press intent guards.
- **Real Disabled Semantics:** Disabled buttons must disable interaction in DOM semantics (`disabled`, `aria-disabled`) and communicate the requirement visually before submission.

## 3. Motion Restraint & Micro-Interaction Craft

- **Purposeful Motion Only:** Move elements solely to communicate state change, spatial continuity, or tactile confirmation. Keep interactive product transitions brisk (`100-300ms`; exits slightly shorter than entrances) using `ease-out` curves for entering overlays and smooth curves for on-screen shifts. Avoid `ease-in` on UI entrances or presses.
- **GPU-Composited Properties Only:** Animate `transform` and `opacity` (plus brief color/border shifts on hover). Never apply `transition: all` or animate layout-triggering geometry (`width`, `height`, `top`, `left`, `margin`).
- **Tactile Press & Interruptibility:** Apply subtle press feedback at `scale(0.97)` on deliberate buttons (skip scale bounce on high-frequency typing or repetitive rows). Prefer interruptible CSS transitions/springs over fixed restart-from-zero `@keyframes` on rapidly toggled UI.
- **Reduced Motion Parity:** Wrap positional animations inside `@media (prefers-reduced-motion: reduce)` checks, preserving subtle opacity fades while dropping spatial travel and decorative movement.
- **Choreography & Motion Audits:** For custom easing curves, multi-element choreography (single entrance per container, non-uniform staggered delays), gesture/spring physics, `60fps`/`120Hz` compositor budgets, or `Before | After | Why` motion diff reviews, defer to `lz-ui-factory`.

## 4. Layout Stability & Progressive Feedback

- **`> 400ms` Skeleton Delay:** Avoid flashing skeleton loaders for instant `< 400ms` cache hits. Size skeletons identically to their loaded containers (`width`, `height`, `aspect-ratio`) so async arrival causes zero Cumulative Layout Shift (`CLS = 0`).
- **Fixed-Width Confirmation States:** Reserve consistent width or fixed icon slots on copy/submit buttons (`"Copy Prompt"` -> `"Copied"`) so inline layout never hops when labels swap.
- **Actionable 3-Signal Validation:** Present inline errors using border accent + explicit icon + plain instructions explaining how to fix the field rather than relying on color alone or generic alert popups.
- **Honest Loading, Empty & Error States:** Explain why a list is empty with one primary creation button, name what failed alongside a retry action, and never leave bare blank containers.

## 5. Telemetry Attribute Contract (`data-track`)

Product telemetry is a property of the component, set when the component is written. Patching it in after the UI is "done" is a defect generator: half the actions end up unnamed, renamed in one screen but not another, or wrapped in a button that loses the attribute on refactor.

- **Every action surface ships with `data-track`.** Any element that starts a funnel action (create, submit, publish, send, share, open public link) carries `data-track="<objek-aksi>"` from the first commit of that component. The name comes from the Pillar 07 convention (`invoice-create`, `invoice-charge-whatsapp`) and reuses `GLOSSARY.md` nouns.
- **Declare it where the component is defined, not where it is used.** A `Button` accepts `data-track` as an explicit prop; a feature component passes the event name. Do not derive names from visible label text, because labels change and translate.
- **One event per user intent.** A submit button does not emit both `invoice-create` and `form-submit`; the wrapper does not duplicate the inner event. Guard against double firing on rapid clicks with the existing submit lock.
- **Low-cardinality context only.** Optional `data-track-section`, `data-track-role`, or similar attributes carry values from a fixed set. User-entered text, phone numbers, names, and raw identifiers never enter an attribute.
- **Verify in the browser.** The headless check from Pillar 07 asserts the declared event is present and fires on the key funnel, so a removed or renamed attribute fails CI instead of silently disappearing from the analytics.

## 6. Mobile & Touch Floor (`390x844` Baseline)

- **Hit Target Minimums:** Maintain at least `44x44px` interactive tap targets on touch views (expand compact buttons via negative-inset pseudo-elements without overlapping neighbors).
- **Anti-Zoom Input Floor:** Set editable form inputs to `>= 16px` font-size in touch/coarse-pointer contexts so mobile Safari never auto-zooms on focus.
- **Safe Area & Zero Horizontal Overflow:** Add `env(safe-area-inset-bottom)` clearance to sticky action bars (`100dvh` for dynamic shells, `100svh` for stable opening views), verify `document.documentElement.scrollWidth <= window.innerWidth` across `390px` viewports, and apply `lz-ui-factory` `390px` mobile platform checks (`visualViewport` keyboard offsets, touch-action guards, and Step 5 pre-release sweep).

## Completion Criteria

- [ ] Independent data loads run in parallel with `AbortController` cancellation, submit locks/rollbacks, and `401` draft retention.
- [ ] Keyboard navigation (`Tab`, `Enter`/`Space`, `Escape`), visible `:focus-visible` rings, modal focus restoration, and non-hover touch triggers work end to end.
- [ ] All transitions run under `prefers-reduced-motion` parity without layout-thrashing properties, and skeletons match container dimensions.
- [ ] Every funnel action component carries `data-track="<objek-aksi>"` with no PII in attributes, and the headless check asserts the key events fire.
- [ ] Rendered views pass desktop (`1440x900`) and mobile (`390x844`, `>= 44px` tap targets, `>= 16px` inputs, `scrollWidth <= innerWidth`) checks with zero console errors.
