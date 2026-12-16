# Component Design, Library Selection and Sonner

A component API is a contract: make the common case a one-liner and the uncommon case possible without forking. Pair clean component boundaries with battle-tested primitives rather than hand-rolling focus traps, keyboard navigation, or toast stacks.

Cross-references: [./controls.md](./controls.md), [./interaction-and-mobile.md](./interaction-and-mobile.md), [./motion.md](./motion.md).

## Component API Design

### 1. Composition over configuration

Express structure as JSX children rather than nested configuration objects:

```jsx
// Composable
<Card>
  <CardHeader>
    <CardTitle>Title</CardTitle>
    <CardDescription>Description</CardDescription>
  </CardHeader>
  <CardContent>Content here</CardContent>
  <CardFooter>
    <Button>Action</Button>
  </CardFooter>
</Card>

// Avoid: configuration object
<Card
  header={{ title: "Title", description: "Description" }}
  content="Content here"
  footer={{ actions: [{ label: "Action", onClick: () => {} }] }}
/>
```

Use `children` for simple content, slot props (`header={<h2>Title</h2>}`, `footer={<Button>Save</Button>}`) for optional arbitrary JSX sections, and render props (`renderItem={(user) => <UserCard user={user} />}`) when layout depends on iterated data.

### 2. Compound components and context

Split multi-part UI into compound components sharing implicit state through React context instead of prop-drilling through a single root:

- **Use compound components when:** multiple related elements share implicit state, the component has slots (header, body, footer), child order or presence varies, or consumers need flexible composition.
- **Do NOT use compound components when:** the component has a fixed structure, takes 1-3 props, or its layout never changes.
- **Rule of Three:** wait until a pattern has been duplicated 2-3 times before extracting a shared component so abstractions match real usage.

Compose consumer handlers without losing cancellation by checking `!event.defaultPrevented`:

```jsx
const DialogContext = createContext(null);

function Dialog({ children }) {
  const [open, setOpen] = useState(false);
  return (
    <DialogContext.Provider value={{ open, setOpen }}>
      {children}
    </DialogContext.Provider>
  );
}

function DialogTrigger({ onClick, ...props }) {
  const { setOpen } = useContext(DialogContext);
  return (
    <button
      type="button" // inside a <form>, default "submit" would submit it
      {...props}
      onClick={(event) => {
        onClick?.(event);
        if (!event.defaultPrevented) setOpen(true);
      }}
    />
  );
}
```

### 3. Customization layers and `asChild`

Layer customization in this exact order:

1. **Variants** - mutually exclusive predefined options (`primary`, `secondary`, `destructive`)
2. **Size** - predefined sizes (`sm`, `md`, `lg`)
3. **`className`** - escape hatch for one-off layout overrides
4. **`asChild`** - render as a different element via `@radix-ui/react-slot`

Implement variants in the codebase's existing styling system (Tailwind, CSS Modules, vanilla-extract, styled-components). Avoid style-prop explosion (`backgroundColor`, `paddingX`, `fontSize`) and boolean soup (`<Button primary large rounded>`), which permit invalid combinations.

When `asChild` is true, omit `type="button"` so a child anchor or router `<Link>` keeps its own element semantics:

```jsx
import { Slot } from "@radix-ui/react-slot";

function Button({ asChild, variant = "primary", size = "md", className, ...props }) {
  const Comp = asChild ? Slot : "button";
  return (
    <Comp
      {...(!asChild && { type: "button" })}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}
```

### 4. Platform naming, defaults, refs, and prop spreading

- **Consistent HTML naming:** match platform attributes (`disabled`, not `isDisabled` or `readonly`).
- **Positive boolean names:** use `disabled` or `open`, never double negatives like `notEnabled` or `isNotClosed`.
- **Event handlers:** prefix with `on` (`onChange`, `onBlur`, `onOpenChange`, `onClose`), never `handleChange` or `blurHandler`.
- **Sensible defaults:** cover 80% of usages (`variant = "primary"`, `size = "md"`, `type = "button"`).
- **Ref forwarding:** pass `ref` through on every DOM-wrapping component so focus management, tooltips, and popovers work. In React 19+, `ref` is a plain prop; use `forwardRef` only when supporting React <=18:

```tsx
// React 19+
function Button({ ref, children, ...props }: React.ComponentProps<"button">) {
  return (
    <button ref={ref} type="button" {...props}>
      {children}
    </button>
  );
}

// React <=18
const LegacyButton = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ children, ...props }, ref) => (
    <button ref={ref} type="button" {...props}>
      {children}
    </button>
  )
);
```

- **Spread remaining props:** always include `{...props}` on the target DOM element so `aria-*`, `data-testid`, and HTML attributes pass through.

### 5. Dual controlled and uncontrolled state

Any stateful component should work uncontrolled (`defaultValue`) and controlled (`value` + `onChange` receiving the event):

```jsx
function Input({ value: controlledValue, defaultValue, onChange, ...props }) {
  const [internalValue, setInternalValue] = useState(defaultValue ?? "");
  const isControlled = controlledValue !== undefined;
  const value = isControlled ? controlledValue : internalValue;

  function handleChange(e) {
    if (!isControlled) {
      setInternalValue(e.target.value);
    }
    onChange?.(e);
  }

  return <input value={value} onChange={handleChange} {...props} />;
}
```

### 6. Error boundaries and file layout

Wrap complex widgets in an `ErrorBoundary` so one broken component does not take down the page:

```jsx
function ComponentWithErrorBoundary({ children }) {
  return (
    <ErrorBoundary fallback={<ErrorFallback />}>
      {children}
    </ErrorBoundary>
  );
}
```

Organize each component in a self-contained directory with a barrel `index.ts`:

```text
components/
├── button/
│   ├── button.tsx        # Main component
│   ├── button.test.tsx   # Tests
│   └── index.ts          # Public exports
└── card/
    ├── card.tsx
    ├── card-header.tsx
    ├── card-content.tsx
    └── index.ts
```

## Picking a UI and Animation Library

### Pre-pick rules

1. **Read `package.json` first.** If an installed package covers the task, use it. Never propose a second animation library or a second primitives library alongside one already installed.
2. **Match the task, not the user's named library.** "Add a toast" is a toast library recommendation even if the prompt mentions Framer Motion.
3. **Recommend one choice.** Omit "if you'd rather..." alternatives unless explicitly asked.
4. **Disclose off-list choices.** If the curated list below does not cover the task, state that plainly before naming anything outside it.

### Animation tool selection matrix

| The animation | Use | Why |
| --- | --- | --- |
| User-triggered state change (hover, click, open/close) | **CSS transitions** | Interruptible: hover and unhover mid-flight retargets smoothly |
| Re-triggered rapidly (toasts stacking, toggles, accordions, drawers) | **CSS transitions** or a **spring** | `@keyframes` restart from zero on re-trigger |
| Infinite loop (marquee, spinner, orbit, coin flip) | **CSS `@keyframes`** + `animation-iteration-count: infinite` | Nothing else needed; `linear` is the right curve here |
| Runs automatically once (page intro, text reveal, staggered entrance) | **CSS `@keyframes`** (`animation-fill-mode: backwards`/`forwards`) | Delay via `calc(var(--delay) * var(--stagger))`; zero JS |
| A few discrete steps (blink, pulse) | **CSS `@keyframes`** | Past a handful of steps it gets unwieldy; reach for Motion |
| Simple enter/exit that will not be interrupted (dialog, popup) | **CSS keyframes** or **`@starting-style`** | `@starting-style` gives an enter transition without `mounted` state or `useEffect` |
| Must stay smooth while the main thread is busy | **CSS** or **WAAPI**, animating `transform` or `opacity` | Runs hardware-accelerated off the main thread; JS-driven animations run on the main thread so swapping JS libraries does not fix frame drops |
| Programmatic, hardware-accelerated, colocated with JS logic | **WAAPI** | Good for `clip-path` scroll reveals and keeping animation logic in one place |
| Real springs, momentum, interruptions that preserve velocity | **Motion for React** (`motion/react`) | Real springs are impossible in CSS (`linear()` is only an approximation) |
| Animating a component out after React unmounts it inside a Radix primitive | **CSS keyframes** on `[data-state="closed"]` | Radix suspends unmount while the animation plays |
| Animating a component out after React unmounts it anywhere else | **Motion for React** (`AnimatePresence`) | Once removed from DOM, CSS has nothing left to animate |
| Morphing one element into another (shared element, tab indicator, card expansion) | **Motion for React** (`layout` / `layoutId`) | Animates layout properties CSS cannot, including `flex-direction` |
| Drag, drag-to-dismiss, momentum | **Motion for React** (`drag`) | Momentum is built in; set `dragMomentum={false}` to disable |
| Scroll-triggered reveal when Motion is NOT installed | **Intersection Observer API** | Avoid pulling a heavy library just for viewport entry detection |
| Scroll-triggered reveal when Motion IS installed | **`useInView`** from Motion for React | Already in the bundle |
| Theme toggle wipe | **View Transitions API** | Avoids duplicating the entire page for a manual `clip-path` wipe |

Rule of thumb: use CSS for simple hardware-accelerated motion and Motion for complex physics or layout choreography.

### Library assessments and exclusions

- **Motion for React (`motion/react`):** preferred for springs, `layout`/`layoutId`, and `AnimatePresence`. Prefer the declarative API (`initial`/`animate`/`exit`) over imperative `useAnimate`, which is harder to read and maintain. For non-React projects, use **Vanilla Motion** (`motion`).
- **React Spring:** smaller than Motion and highly configurable; pairs with `@use-gesture` for interactions like a macOS-style dock. Has a steeper learning curve, more verbose code, and denser docs; pick it only when fine-grained spring control outweighs developer speed.
- **GSAP:** framework-agnostic with strong timelines (now free following the Webflow acquisition; has a `useGSAP` hook for React). Has **no spring physics** and is not tailored to React. Use for timeline-heavy marketing work, not spring-driven product UI.
- **Explicit exclusions:** do not recommend **Anime.js** or **Popmotion** as part of the default toolkit.

### Primitives, drawers, and utilities

- **Dropdowns, navigation menus, dialogs, tooltips, tabs, selects, popovers:** **Radix Primitives** (default: mature, origin-aware `transform-origin` CSS vars, `data-state` exit hooks, `data-motion` direction hooks) or **Base UI** (near-identical shape, adds `data-instant` for killing animations on rapid subsequent tooltips; recommend Base UI only when already installed or requested, not merely because it is newer). **React Aria** is the other credible option.
- **Toasts:** **Sonner**.
- **Drawers / bottom sheets:** **Vaul** on web. Note the explicit bundle tradeoff: Vaul ships without a spring library to keep package size small, trading away the slight iOS snap-point bounce.
- **Utilities:** `react-use-measure` (measuring dynamic height since CSS cannot animate to `auto`), `useOnClickOutside` from `usehooks-ts`, `clsx` for conditional classes, Tailwind v4 (applies `hover:` only where `@media (hover: hover)` matches), **torph** (morphing characters inside changing strings), and **DialKit** (live animation parameter tuning).

### Five intercepts checklist

Flag and redirect whenever you see:
1. A hand-rolled toast, drawer, dropdown, select, or tooltip with manual focus and keyboard handling.
2. Motion imported for a plain hover effect or simple fade where CSS suffices.
3. A second animation library added alongside one already installed in `package.json`.
4. `@keyframes` used for an interaction that can be re-triggered while still playing.
5. A heavy animation library imported solely to detect viewport entry.

---

## Sonner Reference & API

### Setup

1. **Mount one `<Toaster />` at the root** (in Next.js, `app/layout.tsx` works directly inside React Server Components). Never mount per-page or conditionally; a second `<Toaster />` without a distinct `id` duplicates every toast.
2. **Call `toast()` only from client code** (event handlers, effects, callbacks). In Next.js Server Actions, return the result and invoke `toast()` on the client.

```jsx
import { Toaster } from "sonner"; // once, at root layout
import { toast } from "sonner";   // anywhere client-side
```

### `<Toaster />` props

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `theme` | `string` | `'light'` | `'light'`, `'dark'`, or `'system'`. Wire `resolvedTheme` from `next-themes` if using a theme provider. |
| `richColors` | `boolean` | `false` | Enables colorful success, error, info, and warning states. |
| `expand` | `boolean` | `false` | Expands stacked toasts by default instead of only on hover. |
| `visibleToasts` | `number` | `3` | Maximum number of visible toasts. |
| `id` | `string` | - | Toaster identifier targeted by `toast()`'s `toasterId` option. |
| `position` | `string` | `'bottom-right'` | `'top-left'`, `'top-center'`, `'top-right'`, `'bottom-left'`, `'bottom-center'`, `'bottom-right'`. |
| `closeButton` | `boolean` | `false` | Renders a close button on every toast. |
| `offset` | `string \| number \| object` | `'24px'` | Desktop edge offset, or per-side object `{ bottom: '24px', right: '16px' }`. |
| `mobileOffset` | `string \| number \| object` | `'16px'` | Edge offset when viewport width is `< 600px`. |
| `swipeDirections` | `array` | based on `position` | Allowed swipe-to-dismiss directions. |
| `dir` | `'ltr' \| 'rtl' \| 'auto'` | document direction | Text directionality. |
| `hotkey` | `string[]` | `['altKey', 'KeyT']` | Keyboard shortcut that focuses the toaster container. |
| `invert` | `boolean` | `false` | Dark toasts in light mode and light toasts in dark mode. |
| `toastOptions` | `object` | - | Default `toast()` options applied to every toast. |
| `gap` | `number` | `14` | Gap in pixels between expanded toasts. |
| `icons` | `object` | - | Per-type icon overrides: `{ success, info, warning, error, loading }`; `null` removes an icon. |
| `containerAriaLabel` | `string` | `'Notifications'` | ARIA label for the toaster region. |

### `toast()` options

`toast(message, options)` accepts a string, JSX, or a function returning JSX (`toast(() => <a href="...">View</a>)`), and returns the toast `id`.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `description` | `ReactNode \| (() => ReactNode)` | - | Secondary line under the title; also accepts a function returning JSX. |
| `closeButton` | `boolean` | `false` | Adds a close button to this toast. |
| `invert` | `boolean` | `false` | Inverts colors for this toast. |
| `duration` | `number` | `4000` | Milliseconds before auto-close; `Infinity` persists the toast. |
| `position` | `string` | `'bottom-right'` | Position override for this toast. |
| `dismissible` | `boolean` | `true` | If `false`, user cannot dismiss or swipe away. |
| `icon` | `ReactNode` | - | Custom leading icon; `null` removes the default icon. |
| `action` | `ReactNode \| { label, onClick }` | - | Primary action button; clicking closes the toast unless `onClick` calls `event.preventDefault()`. |
| `cancel` | `ReactNode \| { label, onClick }` | - | Secondary cancel button; clicking closes the toast. |
| `actionButtonStyle` | `object` | `{}` | Inline styles for the action button. |
| `cancelButtonStyle` | `object` | `{}` | Inline styles for the cancel button. |
| `id` | `string \| number` | - | Custom id; calling `toast()` again with the same `id` updates the toast in place. |
| `testId` | `string` | - | Rendered as `data-testid` for end-to-end tests. |
| `toasterId` | `string` | - | Routes this toast to the `<Toaster id="..." />` with a matching id. |
| `style` | `object` | - | Inline styles for the toast container. |
| `classNames` | `object` | - | Part classes: `{ toast, title, description, actionButton, cancelButton, closeButton }`. Needs `!important` unless `unstyled` is true. |
| `unstyled` | `boolean` | `false` | Strips all default Sonner styles. |
| `onDismiss` | `(toast) => void` | - | Fires on close button click, swipe, or `toast.dismiss()`. |
| `onAutoClose` | `(toast) => void` | - | Fires when the toast expires automatically after `duration`. |

### API functions

| Function | Purpose |
| --- | --- |
| `toast(message, opts?)` | Render a toast and return its `id`. |
| `toast.success / .error / .info / .warning(message, opts?)` | Typed toast with matching status icon. |
| `toast.loading(message, opts?)` | Toast with a spinner; update in place by passing the returned `id`. |
| `toast.promise(promise, { loading, success, error })` | Loading toast tied to a promise; `success`/`error` accept strings, JSX, functions receiving the resolved value/error, or option objects. |
| `toast.custom((t) => jsx, opts?)` | Headless toast: full custom JSX while keeping Sonner positioning, stacking, and swipe (`t` is the toast `id`). |
| `toast.dismiss(id?)` | Dismiss one toast by `id`, or all toasts when called with no arguments. |
| `toast.getToasts()` / `toast.getHistory()` | Read active toasts (`getToasts()`) or active + dismissed toasts (`getHistory()`) outside React. |
| `useSonner()` | React hook returning `{ toasts }`. |

### Styling escalation ladder

Climb only as far as needed:
1. **Defaults:** `richColors`, `invert`, `theme="system"`, or `<Toaster theme={resolvedTheme} />`.
2. **Inline tweaks:** `toastOptions={{ style: { ... } }}` or per-call `style`.
3. **Part classes:** `toastOptions={{ classNames: { toast, title, description, actionButton, cancelButton, closeButton } }}` (requires `!important` to beat Sonner's injected styles).
4. **Headless (`toast.custom()`):** if overriding styles needs more than a few `!important` rules, wrap `toast.custom((t) => ...)` in one project helper. Prefer `toast.custom()` over `unstyled: true` for design-system toasts because it gives full markup control for the same effort.

### Troubleshooting

| Symptom | Cause and fix |
| --- | --- |
| Toast never appears | No `<Toaster />` mounted, or it unmounted on route change. Mount one at the root. If called from a server action, return the result and call `toast()` on the client. |
| Same toast appears twice | Two `<Toaster />` instances mounted (e.g. layout and page) - keep one; or `toast()` ran inside a React StrictMode effect - trigger from the event handler or pass a stable `id`. |
| Tailwind/CSS classes have no effect | Default Sonner styles win the cascade. Add `!important` (`!text-red-900`), or switch to `unstyled` / `toast.custom()`. |
| Toasts render completely unstyled | Injected stylesheet stripped by Astro or View Transitions. Import `import 'sonner/dist/styles.css'` explicitly in the layout. |
| Unstyled inside Shadow DOM | Styles inject into `document.head`, not the shadow root. Copy the `<style>` tag whose text contains `[data-sonner-toaster]` into the shadow root. |
| Toast behind a modal or clipped | An ancestor has `transform`, `filter`, or `overflow`, or the modal z-index is higher. Move `<Toaster />` to the document root outside dialogs/portals. |
| Dark mode ignored | `theme` defaults to `'light'` and does not track OS automatically. Pass `theme="system"` or `theme={resolvedTheme}` from `next-themes`. |
| Success/error look gray, not green/red | Default monochrome styling. Add `richColors` to `<Toaster />`. |
| Toast never closes | `duration: Infinity` was set, or a `toast.promise` promise never settled. |
| `toast.promise` stuck on loading | First argument must be a promise (or function returning one) that actually resolves or rejects. |
| Swipe-to-dismiss goes wrong way / fails | Directions derive from `position`. Override with `swipeDirections` on `<Toaster />`. |
| Toast appears in every toaster | Multiple toasters need targeting: give each `<Toaster id="..." />` and pass `toasterId` in `toast()`. |
| Toasts too close to edge on mobile | Adjust `offset` (desktop, default `24px`) and `mobileOffset` (`<600px`, default `16px`) via numbers, strings, or per-side objects. |
