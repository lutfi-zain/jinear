# Communicate a prototype decision

Choose the deliverable by audience. A participant needs a task they can attempt without coaching. A product owner needs the choice and its consequences. An implementer needs an observable contract. If the question asks only for a term, return the exact term and a one-line definition (`**Term** - Definition`), followed by 1 to 2 close alternates with a one-line contrast, and stop there without unrequested code or build steps.

See [./vocabulary.md](./vocabulary.md) for the full design, engineering, and animation reverse-lookup glossary, and [./unslop.md](./unslop.md) for prose and copy anti-slop rules.

## Translate a description into a testable term

Identify the object, trigger, visible change and timing. Read the user's description for visual or physical sensation rather than keywords alone. Check the project's glossary, component names and existing usage. For a proposed term, test its defining condition against the example. For a vague description, rank candidates by the behavior they explain and contrast near-synonyms explicitly. Ask one discriminating question only when the distinction changes the decision. Avoid diagnosing a mechanism from a screenshot.

| Description | Distinction to make | How to settle it |
|---|---|---|
| The receipt title looks crowded | Kerning adjusts a particular letter pair. Tracking affects a span of text. Leading concerns successive lines. | Mark the offending pair, word or lines on the frame. |
| The small label beside a claim | A status badge reports state. A removable filter chip changes the result set. | Determine whether activating it should do anything. Name interactive controls by their action. |
| Help appears beside the amount | A tooltip explains the trigger. An interactive popover can contain a conversion table or link. A modal requires completing or dismissing it before returning. | Specify how it opens, where focus goes and how it closes. |
| The button disappeared | Transparency can leave an invisible hit target. Hiding, removing from layout and disabling interaction have different effects. | Check occupied space, pointer response, tab order and accessibility exposure separately. |
| Search waits for me | A trailing debounce resets a delay with each edit. Throttling limits how often work runs during continuous input. | Compare event and request times during uninterrupted typing. |
| The saved amount changes back | An optimistic update displays a proposed value before confirmation. A rollback follows rejection. An older response overwriting a newer one suggests a race. | Match response order and status to the edit each request represents. |
| A panel sits behind the header | Stacking contexts constrain paint order. Ancestor clipping cuts off descendants regardless of their order. | Check whether the boundary follows a container edge or an overlapping surface. |
| Only nearby records appear | Pagination partitions data. Virtualization limits mounted rows. Lazy loading postpones retrieval. These can coexist. | Compare fetched records with rendered rows during scrolling. |
| Menu grows out of the trigger button | **Origin-aware animation** anchors `transform-origin` to the opening control rather than defaulting to `center`. **Direction-aware transition** slides forward/back along navigation intent. | Inspect computed `transform-origin` and forward vs back slide direction. |
| One shape or screen becomes another | **Morph** smoothly reshapes one element on screen. **Crossfade** dissolves two views in place (often with an `8px` directional shift and `2px` motion blur). **Shared element transition** (`layoutId`) moves an item across mount/unmount from card to detail. | Check whether one box resizes in place, two nodes dissolve in place, or separate nodes share identity across views. |
| Items cascade in vs double entrance | **Stagger / Orchestration** sequences group items with varied delays by importance. **Layered entry** is an anti-pattern that slides a panel in and then trickles children (violating one entrance per container). | Remove child staggers whenever the parent container already animates into view. |
| Siblings close gap while chip fades vs wait | **`popLayout` mode** removes the exiting element from layout flow immediately so neighbors reflow in parallel. **`wait` mode** finishes exiting the old view before entering the new one. Default sync keeps space reserved until exit finishes. | Observe whether neighbors slide closed during exit or only after it ends. |
| Bouncy entrance vs near-full arrival vs popping from zero | **Pop in** overshoots resting size via a spring. **Scale in** grows from `scale(0.9 to 0.95)` with opacity. **Scale-from-zero** (`scale(0)`) is an anti-pattern where elements appear out of nowhere. | Inspect starting transform scale at keyframe 0 or initial style. |
| Hovering a card makes it jitter up and down | **Hover flicker (flicker loop)** happens when `translateY` moves the hovered element out from under the cursor. **The lift** must animate an inner child while the outer wrapper keeps the pointer box still. | Separate the static hover boundary from the translated inner card wrapper. |
| Pulling past the limit resists vs coasting after throw | **Rubber-banding** applies rising progressive resistance past bounds and snaps back on release. **Momentum dragging** coasts with release **velocity** handoff. Use `useMotionValue` for `1:1` drag and `useSpring` for spring-interpolated trailing. | Test drag tracking at edge bounds and flick release behavior. |
| Line draws itself in vs shape converts | **Self-drawing stroke** animates `stroke-dashoffset` against `stroke-dasharray` (normalized with `pathLength="1"` using `1px 1.1px` at offset `1`, or `pathLength="100"` using `100 110` at offset `100`). **Path morphing** interpolates SVG `d` between matching point structures. | Inspect SVG path attributes and whether point count matches across states. |
| Animation stutters or looks robotic | **Composite-only animation** (`transform`, `opacity`, `clip-path`) avoids **layout thrashing** (`width`, `height`, `top`, `left`). **Trackability threshold** marks durations too short for the eye; **perceived performance** captures how fast transitions feel. | Check animated CSS properties in DevTools and record at `0.25x` playback. |

For handoff, turn the diagnosis into a contract: `Given [role and state], when [event], show [feedback]. On [result], preserve [invariant]. Verify with [observable check].` Example: while an approver edits a limit, a late response for the previous amount must not replace the current draft. Test by reversing response order. The contract remains useful if the implementation changes.

## Write for the moment

1. Extract the supported facts, audience, decision and uncertainty. Preserve names, units, eligibility rules and meaningful exceptions. Keep interview quotations exact and separate paraphrases from interpretation. Remove identifying details or omit the quote if redaction would change its meaning.
2. Use the team's domain noun consistently. Prefer an actor and a concrete verb over a claim about quality. Replace broad promises with supported behavior. If only a design exists, say what the prototype shows. Reserve claims about adoption, speed or preference for evidence with a source and scope.
3. Match the user's register and locale. Keep familiar phrasing; cut ceremonial openings, repeated conclusions, inflated adjectives and mechanical lists. Read the result aloud. If two adjacent sentences make the same point, keep the one that helps the reader decide.
4. Check the words in the actual state. A button names the consequence. An error says what failed, what remains and what the person can do. A success message must reflect confirmed state. Check narrow layouts, enlarged text, translations and accessible names.

For example, to test receipt replacement, ask: "You attached last month's receipt. What would you do now?" Avoid naming the replacement control. If the old file survives a failed upload, the interface can say: "Upload failed. The previous receipt is still attached. Try again." If retention is unknown, verify it before promising it. For the decision record, distinguish the participant's action from the proposed change and state what would disprove the recommendation.

## Package a walkthrough when requested

Choose one question the viewer should be able to answer after watching. Agree on audience, aspect ratio, length, sound, captions and whether the result is private or publishable. Use synthetic records and cleared assets. Exclude personal data, session details and notifications.

- For a comparison, align both variants at the same scale, synchronize the trigger and change only the disputed variable. For a composed explanation, derive each frame from a fixed timeline so edits are repeatable.
- For a reel, show each live item at rest, activated and released. For a click-through, follow one real path and hold on its outcome. Position the pointer over the actual target without covering the changed label. Mark simulations and speed changes. Keep unedited, real-time evidence for performance claims.
- For a self-recording request, provide a private stage with stable dimensions, reset and previous/next controls. Keep shortcuts out of text entry. If annotating supplied phone footage, align touch markers to confirmed gestures. Label inferred locations or omit them. Do not extend contact through inertial scrolling.

Preview representative stills or one short segment before an expensive render. Check font readiness, alignment, the largest expanded state and legibility at viewing size without sound. For a shorter cut, remove repetition before shortening the time needed to read. If looping, match the end state to the beginning. Keep editable inputs and versioned exports separate; regenerate affected frames after changes.

Inspect the encoded result at rest, during movement, at cuts and at the end. Check playback, crop, timing, audio and caption sync. Deliver the requested file or recording surface, dimensions, frame rate, duration, size, checks performed and any simulation limits. Publishing requires separate permission.
