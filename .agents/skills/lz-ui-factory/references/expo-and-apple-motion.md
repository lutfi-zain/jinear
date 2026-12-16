# Expo Reanimated 4 and Apple Fluid Motion

Reference for React Native / Expo Reanimated 4 + Gesture Handler implementations and Apple fluid interface principles translated to web and native runtimes. For core motion gates and web recipes, see [./motion.md](./motion.md) and [./motion-recipes.md](./motion-recipes.md).

---

## 1. Expo & React Native Runtime Rules

Mobile changes three constraints: there is no hover (affordances live in press, position, or nothing), there are two runtimes (the React Native JS runtime and the UI worklet runtime), and the user's finger is directly on the element.

### Hard Rules

1. **Run the decision sequence in order:** frequency gate (`100+` times/day = `0ms` / platform default, `animation: 'none'` for peer tab switches; tens of times/day = `< 150ms`; occasional = `< 300ms` / platform default; rare = delight budget) and one-word purpose (**feedback**, **spatial consistency**, **state indication**, **preventing a jarring change**, **explanation**, or **delight**).
2. **Use Reanimated, not core `Animated` or `PanResponder`.** Core `Animated` cannot run gesture thresholds or release springs on the UI thread.
3. **Keep shared values off the render path.** Read and write shared values via `.get()` / `.set()` (compiler-safe for React Compiler; `.value` is opaque to it) strictly inside worklets, gesture/scroll handlers, and `useEffect`. Never read or write during React render, and never call `setState` per frame.
4. **Use `scheduleOnRN` from `react-native-worklets`, not `runOnJS`.** `runOnJS` is deprecated in Reanimated 4. Call `scheduleOnRN(fn, ...args)` only in `onEnd` or a threshold `useAnimatedReaction`, never in `onUpdate` or `onScroll`. Mark helper functions called from worklets with `'worklet'` as their first line.
5. **Reduced motion ships with the animation.** Use `useReducedMotion()` and `reduceMotion: ReduceMotion.System`.
6. **Judge feel only in release builds on the slowest supported device.** Expo Go and simulators mask JS-thread bottlenecks.

### Tool Selection Table

| Need | Tool |
| --- | --- |
| State-driven change without a gesture (press, toggle, color) | **Reanimated CSS transition** (`transitionProperty` in `StyleSheet`) |
| Loop, multi-stage, or mount-only intro with no state change | **Reanimated CSS animation** (`animationName` keyframes) |
| Mount/unmount or list reflow | **Layout animations** (`entering` / `exiting` / `itemLayoutAnimation`) |
| Finger-driven drag or scroll-derived motion | **`useSharedValue` + `Gesture` + `useAnimatedStyle`** |
| Screen-to-screen navigation | **Native stack options in Expo Router** (never hand-roll in JS) |
| Bottom sheet that is its own destination | **`presentation: 'formSheet'`** (native `UISheetPresentationController`) |
| Tab bar | **`NativeTabs`** (`expo-router/unstable-native-tabs`) |
| Context menu, press-and-hold preview (iOS) | **`Link.Menu` / `Link.Preview`** (Expo Router) |
| Collapsing large-title header (iOS) | **`headerLargeTitleEnabled`** on native stack (`headerLargeTitle` is deprecated) |
| Pull to refresh | **`RefreshControl`** (custom only for signature threshold interactions) |
| Keyboard-tracking UI | **`react-native-keyboard-controller`** (`useReanimatedKeyboardAnimation`) |
| Vector illustration / celebration | **`lottie-react-native`** (illustration only, never UI state) |
| Large animated scene / custom canvas | **`@shopify/react-native-skia`** |

### Properties, Transforms, and Platform Quirks

- **`transform` and `opacity` only** on UI-thread animations. `width`, `height`, `margin`, `padding`, `flex`, `top`, `left`, and `gap` trigger Yoga layout passes for the node and its siblings every frame.
- **Exception:** an absolutely positioned childless element (tab pill, progress bar fill) may animate `width` so corner radii do not smear under `scaleX`.
- **Never `scale(0)`.** Start entrances at `scale(0.9-0.97)` with `opacity: 0`.
- **RN `transform` array order matters:** `[{ translateY }, { scale }]` scales after translating; reversed, the translation distance is scaled too. Keep translate first unless scaling the travel is intended.
- **Android `elevation` and `BlurView` intensity:** animating `elevation` or `BlurView` intensity re-renders shadows/blurs every frame on Android. Crossfade the `opacity` of a pre-shadowed or static `BlurView` layer instead.
- **Touch targets and press:** highlight on `onPressIn`, commit on `onPressOut`. Use `scale(0.97)` in `100-150ms`, `44x44pt` iOS / `48dp` Android minimum touch target via `hitSlop` (without inflating visual bounds), and `pressRetentionOffset`. Use Android ripple only in Material-styled apps.
- **Dynamic Type (`allowFontScaling`):** text scales up to 200%, so never animate to hardcoded text heights; measure with `onLayout` or animate transforms.

### Reanimated 4 Springs and Curves

```js
import { Easing } from 'react-native-reanimated';

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);     // strong ease-out for UI
const EASE_IN_OUT = Easing.bezier(0.77, 0, 0.175, 1); // on-screen movement
const EASE_SHEET = Easing.bezier(0.32, 0.72, 0, 1);   // iOS sheet curve
```

Never use `Easing.in(...)` on UI elements. Use Apple's designer spring parameters (`duration` + `dampingRatio`), not mass/stiffness/damping:

| Interaction | Config |
| --- | --- |
| Default settle, no overshoot | `{ duration: 400, dampingRatio: 1 }` |
| Reposition / snap back after a drag | `{ duration: 400, dampingRatio: 0.8, velocity }` |
| Sheet, drawer | `{ duration: 300, dampingRatio: 0.8, velocity }` |
| Must not pass a hard edge | Add `overshootClamping: true` |

### Dependencies, Setup, and 120fps

Install with `npx expo install` (not `npm install`) so native versions match the Expo SDK:

```bash
npx expo install react-native-reanimated react-native-worklets react-native-gesture-handler expo-haptics
```

- **Babel plugin:** `babel-preset-expo` configures the worklets Babel plugin automatically. Only bare React Native projects without `babel-preset-expo` add the plugin manually in `babel.config.js`, and it must be **last** in the plugins list (missing/misplaced throws `Failed to create a worklet` at runtime). Reanimated 4 requires the New Architecture.
- **Root wrappers:** wrap the app root once in `GestureHandlerRootView` (and `KeyboardProvider` when using `react-native-keyboard-controller`).
- **120fps ProMotion (`8ms` budget):** confirm `CADisableMinimumFrameDurationOnPhone` is `true` in `app.json` under `expo.ios.infoPlist`:

```json
{ "expo": { "ios": { "infoPlist": { "CADisableMinimumFrameDurationOnPhone": true } } } }
```

### Reduced Motion

```jsx
import { useReducedMotion, ReduceMotion, withSpring } from 'react-native-reanimated';

const reduced = useReducedMotion();
const y = useSharedValue(reduced ? 0 : SHEET_HEIGHT);

withSpring(0, { duration: 300, dampingRatio: 0.8, reduceMotion: ReduceMotion.System });
```

### Haptics Rules

| Moment | Call |
| --- | --- |
| Step tick (picker, slider detent, segmented control) | `Haptics.selectionAsync()` |
| Snap home, detent catch, drag commit | `Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)` |
| Heavy object landing, destructive commit | `Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)` |
| Operation succeeded or failed | `Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success / Error)` |

- Fire on the **same frame** as the causal visual event (via `scheduleOnRN(Haptics.selectionAsync)` from a worklet).
- Fire **once per semantic event** (never per frame, never on scroll, never on passive mount).
- Never rely on haptics as the sole indicator (many users disable haptics or use silent Android hardware).

---

## 2. Expo Reanimated 4 & Gesture Handler Recipes

### Shared Setup, Worklet Helpers, and Gesture Handler v3

```jsx
// app/_layout.tsx
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { Stack } from 'expo-router';

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <KeyboardProvider>
        <Stack />
      </KeyboardProvider>
    </GestureHandlerRootView>
  );
}
```

```js
// Shared imports and worklet physics helpers
import { useState, useEffect, useMemo } from 'react';
import Animated, {
  useSharedValue, useAnimatedStyle, useAnimatedScrollHandler, useAnimatedReaction,
  withSpring, withTiming, cancelAnimation, interpolate, Extrapolation, Easing,
  FadeInDown, FadeOutDown, LinearTransition,
} from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import * as Haptics from 'expo-haptics';

function project(velocity, decelerationRate = 0.998) {
  'worklet';
  return ((velocity / 1000) * decelerationRate) / (1 - decelerationRate);
}

function rubberband(overshoot, dimension, constant = 0.55) {
  'worklet';
  return (overshoot * dimension * constant) / (dimension + constant * Math.abs(overshoot));
}
```

**Gesture Handler v3 (`usePanGesture`):** Expo SDK defaults to v2 (`Gesture.Pan()` wrapped in `useMemo` so renders do not drop active drags). If using Gesture Handler v3, use the hook API (`onStart` becomes `onActivate`, `onEnd` becomes `onDeactivate`, `success` becomes inverted `event.canceled`, and no `useMemo` is needed):

```jsx
const pan = usePanGesture({
  activeOffsetY: [-10, 10],
  onActivate: () => { context.set(translateY.get()); },
  onUpdate: (e) => { translateY.set(context.get() + e.translationY); },
  onDeactivate: (e) => { /* settle with withSpring */ },
});
```

### Recipe 1: PressableScale (Reanimated CSS Transition)

```jsx
import { useState } from 'react';
import Animated from 'react-native-reanimated';
import { Pressable, StyleSheet } from 'react-native';

function PressableScale({ onPress, children }) {
  const [pressed, setPressed] = useState(false);
  return (
    <Pressable
      onPress={onPress}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      hitSlop={12}
      pressRetentionOffset={16}
    >
      <Animated.View style={[styles.box, pressed && styles.pressed]}>{children}</Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  box: {
    transform: [{ scale: 1 }],
    transitionProperty: 'transform',
    transitionDuration: '120ms',
    transitionTimingFunction: 'cubic-bezier(0.23, 1, 0.32, 1)',
  },
  pressed: { transform: [{ scale: 0.97 }] },
});
```

### Recipe 2: Drag-to-Dismiss Bottom Sheet

Prefer `presentation: 'formSheet'` when the sheet is a route. Use this when the sheet must live inside an existing screen:

```jsx
const translateY = useSharedValue(0);
const context = useSharedValue(0);

const pan = useMemo(() => Gesture.Pan()
  .activeOffsetY([-10, 10])
  .onStart(() => {
    cancelAnimation(translateY);
    context.set(translateY.get());
  })
  .onUpdate((e) => {
    const next = context.get() + e.translationY;
    translateY.set(next >= 0 ? next : rubberband(next, HEIGHT));
  })
  .onEnd((e) => {
    const projected = translateY.get() + project(e.velocityY);
    if (projected > HEIGHT * 0.4) {
      translateY.set(withSpring(HEIGHT, {
        duration: 300, dampingRatio: 1, velocity: e.velocityY, overshootClamping: true,
      }, (finished) => { if (finished) scheduleOnRN(onClose); }));
    } else {
      translateY.set(withSpring(0, { duration: 300, dampingRatio: 0.8, velocity: e.velocityY }));
      scheduleOnRN(Haptics.impactAsync, Haptics.ImpactFeedbackStyle.Light);
    }
  }), [onClose]);

const sheetStyle = useAnimatedStyle(() => ({
  transform: [{ translateY: translateY.get() }],
}));

const backdropStyle = useAnimatedStyle(() => ({
  opacity: interpolate(translateY.get(), [0, HEIGHT], [1, 0], Extrapolation.CLAMP),
}));
```

### Recipe 3: Swipe to Delete a Row

Use `ReanimatedSwipeable` from `react-native-gesture-handler/ReanimatedSwipeable` when revealing action buttons. Use custom pan + momentum projection for swipe-to-commit:

```jsx
const x = useSharedValue(0);
const context = useSharedValue(0);

const pan = useMemo(() => Gesture.Pan()
  .activeOffsetX([-10, 10])
  .onStart(() => { cancelAnimation(x); context.set(x.get()); })
  .onUpdate((e) => { x.set(Math.min(0, context.get() + e.translationX)); })
  .onEnd((e) => {
    const projected = x.get() + project(e.velocityX);
    if (projected < -SWIPE_THRESHOLD) {
      x.set(withTiming(-WIDTH, { duration: 200, easing: EASE_OUT }, (f) => {
        if (f) scheduleOnRN(onDelete, id);
      }));
    } else {
      x.set(withSpring(0, { duration: 300, dampingRatio: 1, velocity: e.velocityX }));
    }
  }), [onDelete, id]);

// Close the list gap at module scope:
const ROW_CLOSE = LinearTransition.duration(200);
// <Animated.FlatList data={items} itemLayoutAnimation={ROW_CLOSE} ... />
```

### Recipe 4: Collapsing Header on Scroll

Never animate `height` on scroll. Translate inner content inside a fixed-height `overflow: 'hidden'` wrapper with `Extrapolation.CLAMP`:

```jsx
const scrollY = useSharedValue(0);
const onScroll = useAnimatedScrollHandler((e) => { scrollY.set(e.contentOffset.y); });

const titleStyle = useAnimatedStyle(() => ({
  opacity: interpolate(scrollY.get(), [0, 60], [1, 0], Extrapolation.CLAMP),
  transform: [{ translateY: interpolate(scrollY.get(), [0, 60], [0, -12], Extrapolation.CLAMP) }],
}));

// <Animated.ScrollView onScroll={onScroll} scrollEventThrottle={16}>
```

### Recipe 5: List Entrances (Non-Virtualized Only)

Never attach `entering` to `FlatList` or `FlashList` rows (recycled cells re-trigger on scroll). Animate the container once or use `itemLayoutAnimation` for gap closing. For static short lists:

```jsx
function Row({ item, index }) {
  const entering = useMemo(() => FadeInDown.duration(250).delay(index * 40), [index]);
  return <Animated.View entering={entering}>{/* ... */}</Animated.View>;
}
```

### Recipe 6: Keyboard-Synced UI

Never use `Keyboard.addListener` + `withTiming` (JS delivery lags the private system keyboard curve). Drive transforms from `react-native-keyboard-controller` on the UI thread:

```jsx
import { useReanimatedKeyboardAnimation } from 'react-native-keyboard-controller';

const { height } = useReanimatedKeyboardAnimation(); // 0 -> -keyboardHeight on UI thread
const footerStyle = useAnimatedStyle(() => ({
  transform: [{ translateY: height.get() }],
}));
```

### Recipe 7: Tab / Segmented Indicator (`onLayout` Pill)

Measure once with `onLayout`, then animate `translateX` and `width` (sanctioned on a childless `position: 'absolute'` pill):

```jsx
const [layouts, setLayouts] = useState({});
const x = useSharedValue(0);
const w = useSharedValue(0);

useEffect(() => {
  const l = layouts[active];
  if (!l) return;
  x.set(withTiming(l.x, { duration: 250, easing: EASE_IN_OUT }));
  w.set(withTiming(l.width, { duration: 250, easing: EASE_IN_OUT }));
}, [active, layouts]);

const pillStyle = useAnimatedStyle(() => ({
  transform: [{ translateX: x.get() }],
  width: w.get(),
}));
```

### Recipe 8: Screen Transitions (Expo Router)

```jsx
<Stack screenOptions={{ animation: reduced ? 'fade' : 'default' }}>
  <Stack.Screen name="settings" options={{ animation: reduced ? 'fade' : 'slide_from_right', animationMatchesGesture: true }} />
  <Stack.Screen name="compose" options={{ presentation: 'modal' }} />
  <Stack.Screen name="filter" options={{
    presentation: 'formSheet',
    sheetAllowedDetents: 'fitToContents',
    sheetGrabberVisible: true,
  }} />
</Stack>
```

- Set `animationMatchesGesture: true` whenever setting a custom `animation` so iOS interactive back-swipe reverses the custom transition.
- `formSheet` platform differences: Android caps `sheetAllowedDetents` at 3 (silently truncates extras), `sheetGrabberVisible` is iOS-only, Android form sheets cannot host native headers or nested stacks (use `presentation: 'modal'` if nested navigation is required), and `fitToContents` requires explicitly sized content (a `flex: 1` root has no intrinsic height).

### Recipe 9: Toast and Threshold Reactions

```jsx
const TOAST_ENTER = FadeInDown.duration(300).easing(EASE_OUT);
const TOAST_EXIT = FadeOutDown.duration(250).easing(EASE_OUT);

<Animated.View
  entering={TOAST_ENTER}
  exiting={TOAST_EXIT}
  style={{ position: 'absolute', bottom: insets.bottom + 16, left: 16, right: 16 }}
/>
```

Fire threshold side effects (haptics, arming pull-to-refresh) once on crossing with `useAnimatedReaction`:

```jsx
const armed = useSharedValue(false);

useAnimatedReaction(
  () => pullDistance.get() > REFRESH_THRESHOLD,
  (isArmed, wasArmed) => {
    if (isArmed !== wasArmed) {
      armed.set(isArmed);
      scheduleOnRN(Haptics.impactAsync, Haptics.ImpactFeedbackStyle.Light);
    }
  }
);
```

---

## 3. Apple Fluid Interface Principles for Web and Native

### Concrete Spring Table and `motion` JS Config

| Interaction | Damping Ratio | Response (s) |
| --- | --- | --- |
| Move / reposition (e.g. PiP) | `1.0` (critically damped, no overshoot) | `0.4` |
| Rotation | `0.8` | `0.4` |
| Drawer / sheet | `0.8` | `0.3` |

Use `damping: 1.0` by default; reserve `damping ~0.8` (`bounce: 0.2`) for momentum-driven interactions (a flick, throw, or drag release). In `motion`:

```js
import { animate } from 'motion';

// Critically damped default (no overshoot)
animate(el, { y: 0 }, { type: 'spring', bounce: 0, duration: 0.4 });

// Momentum interaction (bounce only after a flick)
animate(el, { y: target }, { type: 'spring', bounce: 0.2, duration: 0.4 });
```

### Direct Manipulation, Velocity History, and Gesture Recognition

- **Kill latency:** respond on `pointerdown` (`:active`), never wait for `click`/`pointerup` release; update 1:1 continuously during drag.
- **Pointer capture and history buffer:** call `el.setPointerCapture(e.pointerId)` and preserve `grabOffset = e.clientY - el.getBoundingClientRect().top`. Maintain a short ring buffer of recent `{ x, y, time }` `pointermove` timestamps (not just the last point) to compute accurate release velocity.
- **Parallel recognition and disambiguation:** detect all plausible gestures in parallel from the first move (`~10px` hysteresis), then immediately cancel the losing recognizers once intent is clear. Avoid final-state-only events (`swipeleft`). Double-tap detection delays single taps; only pay that cost where double-tap genuinely exists.
- **Trajectory hinting:** intermediate frames should telegraph the destination (e.g., growing outward toward the pointer) so users predict the final state from motion.
- **2D springs:** decompose 2D drags into independent X and Y springs so differing X/Y velocities do not desync.
- **Velocity normalization:** if a spring API requires relative velocity instead of raw `px/s`, compute `relativeVelocity = gestureVelocity / (targetValue - currentValue)`.
- **Momentum projection & rubber-banding:** project landing with `current + ((v / 1000) * 0.998) / (1 - 0.998)` (never `v^2 / 2a`) and clamp boundaries with `(overshoot * dimension * 0.55) / (dimension + 0.55 * Math.abs(overshoot))`.
- **Fast motion:** very fast motion benefits from subtle directional stretch or motion blur (`<= 20px`) rather than a sharp, strobing streak.

### Materials, Depth, and Translucent Chrome

- **Translucent bars:** build toolbars/nav/sheets with `backdrop-filter: blur(20px) saturate(180%)`, semi-transparent fill, and a `1px` bright top border (`rgba(255, 255, 255, 0.4)`) so content scrolls underneath.
- **Material weight:** darker/heavier materials separate structural regions (sidebars); lighter materials highlight interactive controls. Never stack a light translucent surface on another light translucent surface.
- **Context-aware shadow density and stacked sheets:** larger surfaces carry stronger blur and deeper shadows; increase shadow weight over busy text/content and lighten over plain backgrounds. Modal tasks pair with a dimming scrim and push background layers back/down; parallel non-blocking panels use translucency and offset without a scrim. On stacked sheets, progressively dim and scale back each parent layer.
- **Vibrancy and scroll edge effects:** over translucent surfaces, avoid flat gray text; use higher contrast, slightly heavier weight, and slightly wider letter-spacing, placing color on solid layers rather than translucent foregrounds. Replace hard `1px` sticky-header dividers with a subtle gradient/blur fade where floating chrome overlaps content.
- **Materialize on enter/exit:** animate `backdrop-filter` blur radius and `scale` together so glass surfaces materialize rather than flat-fading.

### Multimodal Feedback (Causality, Harmony, Utility)

1. **Causality:** trigger audio and haptics (Web Vibration API `navigator.vibrate(...)` or `expo-haptics`) on the exact causal event (toggle flip, snap home) matching its physical weight.
2. **Harmony:** fire visual, audio, and haptic feedback on the **same frame**; do not let a CSS transition lag the vibration or sound.
3. **Utility:** reserve multimodal feedback for meaningful commits (success, error, snap, destructive action). Over-feedback desensitizes users.

### Vestibular Triggers and Accessibility Media Queries

Respond independently to three user preferences:
- `prefers-reduced-motion: reduce`: replace slides/springs/parallax with short opacity crossfades (`transition: opacity 200ms ease; transform: none !important;`), drop overshoot.
- `prefers-reduced-transparency: reduce`: make translucent chrome solid (`background: white; backdrop-filter: none;`).
- `prefers-contrast: more`: use near-solid backgrounds with defined, high-contrast borders.

Eliminate vestibular triggers:
- Avoid full-viewport moving backgrounds and slow looping oscillations near `0.2 Hz` (one cycle per `5s`).
- Avoid abrupt brightness jumps (ease light/dark theme switches).
- Make large moving objects semi-transparent during travel, or fade big surfaces out during a large reposition and back in once settled.

### Optical Typography and Eight Design Principles

- **Optical sizing, tracking, leading:** tighten `letter-spacing` on large display headings (`-0.02em`) and leave body near `0` (slightly positive for tiny labels). Keep `line-height` tight on display (`1.05`) and looser on body (`1.5`). Use `rem`/`em` spacing so layouts scale with Dynamic Type, and default to `system-ui` unless a custom typeface earns its cost.
- **Eight design principles:** Purpose, Agency (undo over excessive confirmation dialogs), Responsibility, Familiarity, Flexibility, Simplicity (not minimalism; show common path first), Craft, and Delight (emergent from the first seven). Pair with four feedback types (status, completion, warning, error), clear wayfinding, spatial grouping/mapping, and specific labels.
