# Design, Engineering and Animation Vocabulary

Reverse-lookup and disambiguation corpus for turning loose visual, behavioral, or technical descriptions into exact terminology.

Cross-references: [./communication.md](./communication.md), [./unslop.md](./unslop.md).

## Lookup Contract

1. **Read for intent, not keywords:** map the described sensation, visual symptom, or behavior to the closest term below.
2. **Output format:** return `**Term** - Definition`, followed by 1 to 2 close alternates with a one-line contrast when near-synonyms compete.
3. **Keep it tight:** never mention this glossary or reference file in the answer, and stop after the term, definition, and contrast without unrequested code, fixes, or build steps (even when the term names a bug).
4. **Stay grounded:** quote definitions accurately rather than inventing jargon; if no listed term fits, state that plainly and describe the concept using listed terms.

## Key Disambiguation Pairs

### Design Near-Synonyms

- **Kerning vs Tracking** - Kerning is between two specific characters; tracking is uniform across a run of text.
- **Badge vs Tag** - A badge is attached and informational; a tag is standalone, selectable, or removable.
- **Tooltip vs Popover** - A tooltip cannot hold interactive content; a popover can.
- **Opacity vs Visibility** - Opacity zero still occupies space and receives pointer events; visibility hidden keeps the space but removes interaction.
- **Ease-in vs Ease-out** - Ease-out for things entering and leaving the screen; ease-in only for a subtle exit of 150ms or less.
- **Modal vs Sheet vs Drawer** - Overlay that interrupts vs panel sliding from a side edge vs panel pulling up from the bottom.
- **Voice vs Tone** - Voice is the constant personality; tone shifts with the moment.
- **Chroma vs Saturation** - Chroma is the OKLCH, perceptually-accurate equivalent of saturation.
- **WCAG vs APCA** - WCAG is the established contrast standard; APCA is the newer model that accounts for font size and weight.
- **Variables vs Tokens** - Variables are named values; tokens are design decisions both design tools and code can reference.

### Engineering & Motion Disambiguation

- **Debounce vs Throttle** - Debounce waits until events stop before firing once; throttle caps execution to once per interval while events continue.
- **Lazy loading vs Code splitting** - Code splitting splits the bundle into chunks at build time; lazy loading defers fetching/mounting an image, component, or chunk until needed.
- **SSR vs SSG** - SSR builds HTML per request on the server; SSG pre-builds HTML once at deploy time.
- **Controlled vs Uncontrolled** - Controlled means React props/state own the value on every change; uncontrolled means the DOM owns the value and you read it when needed.
- **Layout animation vs Shared layout animation (`layoutId`)** - Layout animation animates one element's own position/size changes across renders; shared layout animation (`layoutId`) morphs between two separate mounting/unmounting elements sharing an id.
- **`popLayout` vs default `AnimatePresence` vs `wait`** - `popLayout` removes the exiting element from layout flow immediately so siblings reflow in parallel; default mode reserves space until exit finishes; `wait` finishes exiting the old element before entering the new one.
- **`useMotionValue` vs `useSpring`** - `useMotionValue` tracks raw `1:1` values outside React renders; `useSpring` trails a target value with spring physics.

---

## Part 1: Design Vocabulary (12 Categories)

### Typography
- **Kerning** - The space between two specific characters, adjusted manually. Different from tracking, which affects all characters equally.
- **Tracking** - Letter-spacing applied uniformly across a word or block of text. Uppercase labels almost always need more of it.
- **Leading** - The vertical space between lines of text. Too tight and text suffocates. Too loose and it stops reading as a paragraph.
- **Optical kerning** - Spacing adjusted by eye rather than the font's built-in metrics. Removes awkward gaps between certain letter pairs that default metrics leave behind.
- **Tabular nums** - A font feature that gives every digit the same width so numbers in columns stay aligned as they change. Essential for prices, stats, and any data that updates.
- **Type scale** - A predetermined set of font sizes that work together, usually based on a ratio. Picking sizes from the scale keeps hierarchy consistent.
- **Weight** - How thick or thin a typeface's strokes are. Bold is for UI emphasis and hierarchy. Italic is for linguistic stress or citation, not UI hierarchy.
- **x-height** - The height of a lowercase letter like x, relative to the cap height. A high x-height makes a font feel larger at the same point size, which is why two fonts at 16px can look very different in size.
- **Cap height** - The height of a capital letter. Along with x-height, it determines how large a font feels on screen. Useful when matching fallback fonts or pairing typefaces.
- **Ligature** - Two characters that merge into a single glyph to avoid awkward collisions. fi and fl are the most common. Some ligatures are decorative and belong in display use only.
- **Font smoothing** - How the browser renders font edges. On Mac, antialiased renders thinner and lighter than the default. Designers often apply it globally for a crisper feel, though it reduces fidelity on non-retina screens.
- **Text overflow** - What happens when text is longer than its container. Truncation with an ellipsis is the most common solution. Use the single unicode character, not three periods, and never cut mid-word.
- **Hyphenation** - Breaking a word across lines with a hyphen. Helps with narrow columns and justified text. Best left to the browser automatically to avoid breaking at unexpected moments.
- **Clamp** - A technique for fluid type sizing that sets a minimum, preferred, and maximum value. The size scales smoothly between breakpoints without needing separate declarations at each one.
- **Widow** - A single word left alone on the last line of a paragraph. `text-wrap: pretty` fixes it on paragraphs; `balance` is for headings.
- **Orphan** - The first line of a paragraph stranded at the bottom of a column or page, with the rest on the next one. The CSS `orphans` property exists for this, though browser support is inconsistent. Often fixed manually.
- **Font stack** - The ordered list of fonts the browser tries before giving up. A well-matched fallback font avoids layout shift when the primary font loads, since mismatched x-heights and weights cause content to reflow.
- **Line length** - How wide a column of text runs. Around 65 characters is comfortable. Wider and the eye struggles to find the next line.
- **Variable font** - A single font file containing a range of weights, widths, or other axes. Lets you animate weight without layout shift and reduces font file overhead.
- **Superscript** - Raised characters for footnotes or exponents. The HTML `sup` element is too large by default and disrupts line spacing. Proper superscripts are manually sized and shifted.
- **Subscript** - Lowered characters for formulas or notation. The HTML `sub` element has the same problem as `sup`: oversized by default and disruptive to line rhythm if left unstyled.

### Color
- **sRGB** - The standard color space most screens have used for decades. All hex values live here. Its gamut is limited: there are colors a modern display can show that sRGB cannot describe.
- **P3** - A wider color space supported by most modern screens. Allows more vivid colors, particularly greens and reds, that sRGB cannot reach.
- **OKLCH** - A color space that matches how humans perceive brightness. Unlike HSL, two colors at the same lightness value actually look the same brightness. Useful for generating palettes and accessible color mixes.
- **Alpha** - The transparency component of a color, from fully opaque to fully invisible. An alpha border recedes into the surface beneath it. A solid hex sits on top. The difference is subtle but consistently felt.
- **Semantic token** - A color variable named for its purpose rather than its value. `--color-border-subtle` instead of `#e0e0e0`. When the value changes, everything using the token updates.
- **Contrast ratio** - The luminance difference between a foreground and background color. WCAG requires 4.5:1 for body text, 3:1 for large text and UI components.
- **Tinted neutral** - A gray with a slight hue bias. Pure `#808080` looks like a placeholder. A tinted neutral feels chosen.
- **Saturation** - How vivid or muted a color is. Brand colors at full saturation in dark mode can vibrate off the screen. Pulling back 20-30% settles them.
- **Chroma** - The OKLCH equivalent of saturation, but perceptually accurate. Reducing chroma for a light tint keeps the color alive. Reducing opacity does the same but turns it gray and lifeless.
- **Gradient** - A transition between two or more colors. In HSL or sRGB, the midpoint often goes gray. Building gradients in OKLCH keeps the colors vivid throughout.
- **Opacity vs visibility** - Two ways to hide an element. Opacity zero still occupies space and receives pointer events. Visibility hidden removes interaction but keeps the space. Worth knowing which you need.
- **Dark mode** - An interface built on dark surfaces. The brightest surface should sit at the top of the layering hierarchy. Light mode tokens rarely translate directly, so every color decision needs rechecking.
- **Blending** - How a layer interacts with what's beneath it. Multiply darkens, Screen lightens, Overlay does both depending on the base color. Useful for integrating images with colored surfaces and adding depth to illustrations.

### Iconography
- **Stroke weight** - How thick the lines of an icon are. Thin strokes disappear at small sizes. At large sizes they look frail. Weight needs to scale with size.
- **Optical center** - Where something looks centered versus where it mathematically is. A play button centered by coordinates looks left-heavy. Nudge it right and it sits.
- **Filled vs outlined** - Two icon styles for communicating state. Filled often signals active or selected. Outlined signals default. Mixing both without a clear system creates noise.
- **Cap style** - Whether stroke ends are square or round. Round caps feel finished in most UI contexts. Square caps can read as unrefined.
- **Pixel hinting** - Adjusting icon paths to sit cleanly on a pixel grid at small sizes. A full-detail logo at 16px turns to mush without it.
- **Icon library** - A set of icons drawn at the same size, weight, and radius. Mixing two libraries, even similar ones, creates subtle mismatches that compound across a product.

### Layout
- **Border radius** - The rounding on a corner. An inner element inside a rounded container needs a smaller radius, calculated as outer radius minus padding. Matching both creates a visible gap.
- **Gap** - Space between flex or grid children, set on the parent. Unlike margin, it leaves no trailing space after the last item.
- **Negative space** - The empty area around and between elements. It defines shape, creates breathing room, and guides the eye. Crowding elements together removes clarity, it doesn't add information.
- **Flexbox** - A CSS layout model for arranging elements in a row or column. Controls direction, alignment, spacing, and how items grow or shrink to fill available space. The foundation of most modern UI layout.
- **Auto layout** - Figma's implementation of flexbox: elements that space themselves, resize with their content, and respond to direction and alignment rules.
- **Layout shift** - When elements move unexpectedly as a page loads: images popping in, fonts swapping, content reordering. Avoided by reserving space before content loads and using size-matched font fallbacks.
- **Overflow** - What happens when content is larger than its container. Hidden clips silently. Scroll adds a scrollbar. Auto only shows one when needed. Hidden also silently breaks sticky positioning on child elements.
- **Sticky positioning** - An element that scrolls normally until it hits a threshold, then fixes in place. Requires a parent that is not set to `overflow: hidden`, which silently breaks it.
- **Aspect ratio** - The proportional relationship between width and height. Setting it on images and embeds lets the browser reserve the right space before the content loads, preventing layout shift.
- **Viewport units** - Units relative to the browser window. `vw` and `vh` are the classics. `dvh` accounts for the mobile browser chrome that shows and hides on scroll. Using `vh` for full-screen mobile layouts often causes overflow because of this.
- **Safe area** - The part of a screen not obscured by notches or home indicators. Fixed bottom elements need to account for this or they sit underneath the home indicator.
- **Max-width** - A cap on how wide a container gets. Without one, text lines stretch to unreadable lengths on wide screens.
- **Breakpoint** - The point at which a layout changes to suit a different screen size. Best set where the content actually breaks, not at assumed device widths.
- **Responsive** - A design that adapts to different screen sizes rather than being fixed. Achieved through fluid layouts, flexible images, and breakpoints. The baseline expectation for anything on the web.
- **Grid** - A system of columns that organizes layout. 12 columns is conventional. 8 often works better for simpler layouts.
- **Asymmetry** - A layout where columns or elements are intentionally unequal. Creates tension and visual interest. Symmetry is stable but rarely interesting.
- **Baseline grid** - A horizontal rhythm built from the line-height of body text. Creates consistency in editorial layouts. Often overkill in product UI.
- **Z-index** - The stacking order of elements on the same plane. Modals, tooltips, and dropdowns need explicit z-index values or they clip behind things they should sit above.

### Interaction
- **Affordance** - The visual signal that tells you how something can be used. A button looks pressable. A link looks clickable. When affordance is missing, users guess.
- **Hover state** - The visual change when a cursor moves over an interactive element. Should confirm interactivity through cursor change, color shift, or both. Color alone is not enough.
- **Focus state** - The visible indicator that an element is keyboard-focused. Removing it is an accessibility failure. Replace it with a custom style, never just delete it.
- **Active state** - The visual change when an element is pressed. Without it, buttons feel unresponsive. A small scale or color shift is enough.
- **Disabled state** - A non-interactive element. Using opacity alone is unreliable since it can pass or fail contrast checks unpredictably depending on the background. A specific muted token is more predictable.
- **Cursor** - The pointer icon that signals what an element does. Pointer means clickable. Default means static. Text means selectable. The wrong cursor breaks the implicit contract.
- **Pointer events** - Whether an element can receive mouse or touch input. Setting to none makes an element visually present but non-interactive, useful for decorative layers that should not intercept clicks.
- **Optimistic update** - Updating the UI before the server confirms the action. Feels instant. Requires a rollback if the request fails.
- **Debounce** - A delay before firing a function, reset each time it is triggered. Stops a search input making a request on every keystroke. 300ms is a common threshold.
- **Touch target** - The tappable area of an interactive element. The minimum is 44x44px. The visual element can be smaller than the touch target.
- **Copy to clipboard** - A button that copies text. Needs visible confirmation, typically a checkmark for a second or two. Without it, users click it repeatedly thinking it failed.
- **Skip link** - A visually hidden link that jumps to the main content. Appears on focus for keyboard users. Without it, every page requires tabbing through the full navigation first.

### Motion (Design)
- **Easing** - The rate at which an animation speeds up or slows down. Ease-out decelerates into place and feels natural. Ease-in starts slow and makes the interface feel like it's dragging.
- **Ease-out** - Starts fast, slows down. The default for most UI transitions. Use for things entering and leaving the screen.
- **Ease-in** - Starts slow, ends fast. Only for a subtle exit of 150ms or less, paired with an ease-out enter. On entrances, hovers, and presses, it feels reluctant.
- **Stagger** - Animating list items one after another with a small delay between each. 40ms intervals create a sense of arrival. All at once feels like a flash.
- **Duration** - How long an animation takes. Hover transitions around 150ms feel native. 400ms feels like the UI is thinking. Over 400ms with no feedback looks broken.
- **Transition property** - Which CSS properties animate. Animating all properties can accidentally catch layout ones and cause jank. Opacity and transform are the safe pair.
- **Reduced motion** - A user preference for less animation. Ignoring it can trigger vestibular symptoms. Any significant movement should check for it.
- **Skeleton shimmer** - A moving gradient that sweeps across a skeleton loader to suggest activity. Should respect reduced motion preferences.

### Accessibility
- **WCAG** - Web Content Accessibility Guidelines. The standard most teams use for color contrast. AA requires 4.5:1 for body text, 3:1 for large text and UI components.
- **APCA** - Advanced Perceptual Contrast Algorithm. A newer contrast model that accounts for font size and weight. More nuanced than WCAG for real-world conditions. The two specs sometimes disagree.
- **Screen reader** - Software that reads interface content aloud for blind or low-vision users. Navigates by DOM order, heading structure, and ARIA roles, not visual layout. VoiceOver on Mac and iOS, NVDA and JAWS on Windows are the most common.
- **Tab order** - The sequence keyboard focus moves through when pressing Tab. Should follow a logical reading order. Unexpected jumps are often caused by DOM and visual order being out of sync.
- **Prefers color scheme** - A media query that detects the user's system theme preference. The right way to honor dark mode without requiring a separate in-product setting.
- **aria-label** - An accessible name for an element with no visible text. Should describe the action, not the element type. Search, not icon.
- **Focus trap** - Keeping keyboard focus inside an open modal or dialog. Without it, focus escapes to the page behind the overlay.
- **DOM order** - The sequence of elements in the HTML. Screen readers follow this, not visual order. Reordering visually with CSS while leaving the DOM unchanged creates a disconnect between what is seen and what is read.
- **Semantic HTML** - Using the right element for the job. A button handles keyboard events, focus, and role for free. A div styled as a button needs all of that added back manually.
- **Label association** - Linking a label to its input via matching `for` and `id` attributes. Without it, clicking the label does not focus the field.
- **Color-only state** - Using color as the sole signal for a state change. An error shown only by a red border is invisible to colorblind users. Always pair color with an icon or text.

### Information Architecture
- **Progressive disclosure** - Showing only what is needed at each step, revealing complexity as the user goes deeper. The opposite is putting everything on one page.
- **Navigation** - The system for moving between areas of a product. Labels should match how users describe things, not internal terminology.
- **Mental model** - The user's internal picture of how something works. Good IA matches it. When it does not, users get lost and blame themselves.
- **Hierarchy** - The ranking of elements by importance. Without it, everything competes and nothing wins.
- **Empty state** - The view when there is no content yet. Should explain why and offer a next step. No data ends the journey.
- **Error state** - What the UI shows when something fails. Should say what went wrong and offer a specific way to recover.
- **Onboarding** - Introducing a new user to a product. The best onboarding delivers value immediately. A user who completes one meaningful action is more likely to return than one who watched a tour.
- **Confirmation dialog** - A prompt before a destructive or irreversible action. Should describe what will be lost, not just ask are you sure. Keep the destructive and safe actions visually far apart.

### Copywriting
- **Microcopy** - Short UI text: labels, error messages, placeholders, tooltips. Has an outsized effect on how trustworthy a product feels.
- **CTA** - Call to action. The label on the primary action. Save changes builds more trust than Submit. Own the action, do not apologize for asking.
- **Error message** - Text explaining what went wrong and how to fix it. Invalid input names nothing. Your email must include an @ symbol names everything.
- **Placeholder** - Hint text inside an input that disappears when the user starts typing. Cannot replace a label. By the time they need the reminder, it is gone.
- **Sentence case** - Capitalizing only the first word and proper nouns. The default for UI labels. Title Case On Everything reads like a legal document.
- **Front-loading** - Putting the most important word first. Export ready beats Your export is complete and available for download. Users scan.
- **Inline error** - An error message next to the field that caused it. A summary at the top of a form makes users hunt. Inline is unambiguous.

### Tools
- **Design system** - A shared set of components, tokens, patterns, and guidelines. At its best a living product, not a static document. The gap between the system and what ships is where inconsistency lives.
- **Source of truth** - The single place a team defers to for design decisions. Traditionally a Figma file, but increasingly the codebase itself as teams work closer to the real experience than a facsimile of it. Wherever it lives, it only works if everyone uses it.
- **Variables** - Named containers for values like colors, spacing, or type sizes that can be reused and updated from one place. Change the variable and everything referencing it updates. The foundation of any scalable design system.
- **Tokens** - Design decisions stored as named variables that both design tools and code can reference. A token like `--spacing-4` means the same thing in Figma and in a stylesheet. Tokens are what make a design system portable across platforms.
- **Visual language** - The cohesive set of decisions covering color, type, shape, motion, and tone that makes a product recognizable across every touchpoint. When it's working, you know the product without seeing its name.
- **Artboard / Frame** - A named canvas in a design file representing a screen, view, or component. In Sketch they're artboards, in Figma they're frames. Frames also define clipping, layout grids, and auto layout behavior, making them more structural than their name suggests.
- **Prototype** - An interactive mockup used to test or communicate a flow before it's built. Can range from a few linked screens to something nearly indistinguishable from the real product. The fidelity should match the question being asked.
- **Handoff** - The moment design moves to engineering. Done well, it means accurate specs, shared tokens, and a designer who stays available for questions. Done poorly, it means developers making design decisions on their own.
- **Redline / annotation** - Measurements and notes added to designs to communicate intent to developers: spacing values, color tokens, interaction behavior, edge cases. Less necessary when teams share a design system, but still useful for anything non-standard.
- **Moodboard** - A collection of visual references to explore or communicate a direction before committing. Used to align stakeholders on tone and aesthetic. The best ones make an argument. The worst are just Pinterest boards.
- **HiDPI / Retina** - Screens with twice or more the pixel density of a standard display. Assets not prepared for it look blurry. Icons, images, and borders all need to account for 2x and sometimes 3x densities.
- **Open Graph** - The metadata controlling how a link previews when shared: the image, title, and description. Often an afterthought, but the first impression of a page for most people who don't visit it directly.
- **Skeuomorphism** - A design approach that models interfaces on real-world objects: a notes app that looks like a legal pad, a calendar with stitched leather, a trash can that looks like an actual bin. The idea was to make unfamiliar software feel approachable by referencing the physical world. Not to be confused with using shadows or gradients, which are just visual depth tools.

### Analysis
- **A/B test** - Two design variants running simultaneously to measure which performs better. Validates decisions with real behavior rather than internal opinion. Results are only as good as the metric being measured.
- **Heatmap** - A visualization of where users click, tap, or scroll on a page. Shows what draws attention and what gets ignored. Useful for spotting affordance problems and finding content nobody reaches.
- **Session recording** - Video of individual user sessions through a product. Shows exactly where people hesitate, get confused, or give up. More specific than a heatmap, and harder to ignore.
- **Funnel** - The path users take toward a conversion goal: signing up, purchasing, completing a task. Drop-off at any step is a design problem. Most funnels lose the majority of users before the end.
- **Conversion** - The moment a visitor takes the desired action. Design affects it through clarity, trust, friction reduction, and the quality of the CTA.
- **Bounce rate** - The percentage of visitors who leave without taking any action. High bounce rates on key pages often point to a mismatch between what users expected and what they found.
- **Retention** - How many users come back after their first visit. A product can have strong acquisition and terrible retention. Design affects both, but retention is the harder and more important problem.
- **Churn** - Users who stop using the product. The inverse of retention. High churn means the product is not delivering enough value to keep people coming back.
- **NPS** - Net Promoter Score. A measure of how likely users are to recommend a product, on a scale of 0 to 10. A blunt instrument, but widely used as a rough signal of overall satisfaction.
- **Scroll depth** - How far down a page users actually read. Most don't get to the bottom. Content and CTAs buried below the fold may be seen by far fewer people than assumed.

### Components
- **Button** - The primary action trigger. Needs distinct default, hover, active, focus, disabled, and loading states. Never more than one primary button in the same view.
- **Input** - A text entry field. Needs a persistent label above it, not just a placeholder. Each state (default, hover, focus, error, disabled) should be visually distinct.
- **Textarea** - A multi-line input. Needs the same state treatment as a single-line input.
- **Select** - A dropdown for choosing one option from a list. The native HTML element is accessible but hard to style. Custom selects need careful keyboard and focus handling.
- **Checkbox** - A toggle for a binary choice. Clicking the label should toggle it, not just clicking the box itself.
- **Radio group** - A set of options where exactly one can be selected. Distinct from checkboxes, which allow multiple.
- **Switch** - A toggle for an on/off state. Implies an immediate effect. Use for settings that take effect without a save action.
- **Slider** - A control for selecting a value within a range. Should update the value live on drag, not only on release.
- **Modal / Dialog** - An overlay that interrupts the current flow to require attention. Focus must be trapped inside it and the background should be inert to screen readers.
- **Sheet** - A panel that slides in from the screen edge. Common on mobile for secondary navigation or contextual actions. Same focus and dismissal rules as a modal.
- **Drawer** - A bottom sheet that pulls up from the base of the screen. A common mobile replacement for a dialog.
- **Popover** - A small overlay anchored to an element, triggered by click. Can contain interactive content like links or buttons. Different from a tooltip, which cannot.
- **Tooltip** - A small label on hover that explains an element. Cannot contain interactive content. If you need a link inside it, use a popover.
- **Toast** - A temporary notification that auto-dismisses. 4 seconds when it only informs, 6 when it carries an action like Undo, paused while hovered, focused, or the tab is hidden; never a flat 2 seconds.
- **Badge** - A small label attached to another element. Implies a count when numeric. When it carries a word like New or a status label, it behaves more like a tag and needs different treatment.
- **Tag** - A label that categorizes content. Tags are standalone, selectable, or removable. Badges are attached and informational. They are not the same thing.
- **Accordion** - Stacked sections that expand and collapse. Good for FAQs and secondary content. Not a substitute for tabs when users need to compare across sections.
- **Tabs** - Switches between related views in the same space. Best for filtering the same content by time or category. Not for navigating unrelated sections.
- **Stepper** - A multi-step flow that shows progress through a sequence. Showing all steps upfront sets expectations. Hiding them creates anxiety.
- **Carousel** - A horizontally scrollable row of items. On desktop, often a sign the layout hasn't been solved. On mobile, a natural pattern. Either way, the first item gets most of the attention.
- **Navigation menu** - A top-level or flyout structure for moving between major sections. Labels should reflect how users think about the product, not how it was built.
- **Sidebar** - Persistent navigation anchored to an edge. Common in dashboards. Works well when users move between sections frequently.
- **Breadcrumb** - A trail showing location within a hierarchy. Lets users navigate back at depth without using the browser's back button.
- **Pagination** - Controls for moving between pages of content. Use when the full list is too long to load at once. Infinite scroll is an alternative with different tradeoffs.
- **Skeleton** - A placeholder that holds the shape of content while it loads. Keeps the layout stable and signals what's coming. Better than a spinner for list and page loads.
- **Spinner** - An indeterminate loading indicator. Good for short action-level waits. For page or list loads, a skeleton is almost always better.
- **Avatar** - A small image representing a user or entity. Needs a fallback when the image fails, usually initials or a generic icon.
- **Card** - A contained surface grouping related content. The inner radius should be smaller than the outer, calculated from the padding. Making the full surface a link makes text selection impossible.
- **Data table** - A structured grid of rows and columns. Numbers should be right-aligned with tabular nums. Proper alignment does the work zebra striping is often used to compensate for.
- **Combobox** - An input that filters a dropdown as you type. Combines the feel of a text field with the constraints of a select.
- **Command menu** - A keyboard-triggered search interface for navigating or executing actions. Common in tools where power users want to avoid the mouse.
- **Progress** - A bar showing completion through a determinate process. For unknown durations, use a spinner instead.
- **Separator** - A visual divider between items or sections. Often overused when better spacing would do the same job.
- **Empty state** - What a view shows when there is no content yet. Should explain why and offer a first action. No items found tells the user nothing.

---

## Part 2: Engineering Vocabulary (8 Categories)

### Rendering & Loading
- **Server-side rendering (SSR)** - The server sends fully-built HTML for each request, so content shows before JavaScript loads.
- **Static site generation (SSG)** - Pages are pre-built once at deploy time and served as ready-made HTML.
- **Client-side rendering (CSR)** - The browser receives a nearly empty page and JavaScript builds the UI.
- **Hydration** - JavaScript attaches behavior to server-rendered HTML so it becomes interactive.
- **Hydration mismatch** - The server's HTML and the client's first render disagree, causing flicker or console errors.
- **Streaming** - The server sends HTML in chunks as each part is ready instead of waiting for the whole page.
- **Progressive enhancement** - The page works without JavaScript; scripts layer the richer experience on top.
- **Flash of unstyled content (FOUC)** - Content briefly renders with fallback styles or fonts before the real ones load.
- **Layout shift** - Content jumps around as images, fonts, or data load in, moving what the user was about to click.

### Components & Patterns
- **Controlled component** - The parent owns an input's value through props and state; every change flows through code.
- **Uncontrolled component** - The DOM owns the input's value; you read it only when you need it.
- **Compound components** - One component split into pieces that share state, like `Tabs`, `Tabs.List`, and `Tabs.Panel`.
- **Composition over configuration** - Build variations by nesting components instead of piling boolean props onto one.
- **Headless component** - Provides behavior and state with no styling, so you bring your own markup.
- **Render prop** - Passing a function for the component to call, letting you decide what it renders.
- **Slot / asChild** - A component renders the element you pass instead of its own wrapper, transferring its behavior onto yours.
- **Portal** - Rendering an element outside its parent's DOM tree, like a modal mounted at the body level.
- **Prop drilling** - Passing data down through layers of components that don't use it, just to reach a deep child.
- **Polymorphic component** - A component that can render as a different tag or component, usually via an `as` prop.

### State & Data
- **Optimistic update** - The UI updates immediately as if the request already succeeded, then rolls back if it fails.
- **Single source of truth** - One place owns each piece of state; everything else reads from it instead of keeping copies.
- **Derived state** - A value computed from existing state on the fly instead of stored separately and kept in sync by hand.
- **Lifting state up** - Moving state to the closest shared parent so sibling components stay in sync.
- **Stale-while-revalidate** - Show cached data instantly, then fetch a fresh copy in the background and swap it in.
- **Cache invalidation** - Marking cached data as outdated so the next read fetches fresh data.
- **Race condition** - Two async operations finish in an unexpected order and the stale result overwrites the fresh one.
- **Request waterfall** - Requests that run one after another when they could run in parallel, stacking up their latency.
- **Polling** - Repeatedly asking the server for fresh data on an interval.
- **Idempotent request** - Safe to retry: sending it twice has the same effect as sending it once.
- **Exponential backoff** - Retrying a failed request with growing delays between attempts.

### Events & Input
- **Debounce** - Wait until the events stop (typing, resizing) before running the handler, so it fires once at the end instead of on every event.
- **Throttle** - Run the handler at most once per interval while events keep firing, like during scrolling.
- **Event bubbling** - An event travels up from the element to its ancestors, so parents hear their children's events.
- **Event delegation** - One listener on a parent handles events from many children instead of a listener on each.
- **Light dismiss** - Closing an overlay by clicking outside it or pressing Escape, rather than an explicit close button.
- **Passive listener** - A scroll or touch listener that promises not to block scrolling, so the browser keeps it smooth.
- **Pointer events** - One event model that covers mouse, touch, and pen instead of separate handlers for each.
- **Hit area** - The region that responds to a tap or click, often padded larger than the visible element.

### CSS Behavior
- **Specificity** - The scoring system that decides which of two conflicting CSS rules wins.
- **Cascade** - The order and priority rules CSS uses to resolve competing styles from different sources.
- **Stacking context** - A group whose children's z-index values only compete with each other, not the rest of the page, explaining why a huge z-index can still lose to an element outside the group.
- **Containing block** - The ancestor an absolutely-positioned or percentage-sized element measures itself against.
- **Logical properties** - Start/end instead of left/right, so layouts flip automatically for right-to-left languages.
- **Container query** - Styles that respond to a component's own size instead of the viewport's.
- **Breakpoint** - A viewport width at which the layout changes.
- **Sticky positioning** - An element scrolls normally, then pins in place when it reaches an edge of its container.
- **Scroll snapping** - Scrolling settles onto defined points instead of stopping anywhere, like a carousel.
- **Overscroll behavior** - What happens when scrolling hits a boundary: chaining to the parent, rubber-banding, or nothing.
- **Safe area** - The insets that keep content clear of notches, rounded corners, and the home indicator.

### Performance
- **Code splitting** - Breaking the JavaScript bundle into chunks so each page loads only the code it uses.
- **Lazy loading** - Deferring images, components, or code until they're actually needed.
- **Tree shaking** - Dropping code no one imports from the bundle at build time.
- **Preload** - Telling the browser to fetch a resource now because it's needed very soon, like a font.
- **Prefetch** - Fetching a likely-next resource in idle time, like the page behind a link being hovered.
- **Virtualization** - Rendering only the visible rows of a long list and recycling them as the user scrolls.
- **Memoization** - Caching a computed result so it isn't recomputed when the inputs haven't changed.
- **Re-render** - A component's function runs again to reflect new state or props: cheap alone, expensive in storms.
- **Layout thrashing** - Alternating style reads and writes that force the browser to recalculate layout over and over.
- **Long task** - JavaScript that hogs the main thread, so clicks, typing, and rendering stall until it finishes.
- **Core Web Vitals** - User-experience metrics: LCP (loading), CLS (visual stability), and INP (responsiveness).

### Accessibility Mechanics
- **Semantic HTML** - Using elements for what they mean (button, nav, h1) so browsers and assistive tech understand the page.
- **ARIA** - Attributes that describe an element's role and state to assistive technology when HTML alone can't.
- **Accessible name** - The text a screen reader announces for an element, from its label, content, or `aria-label`.
- **Live region** - An area whose content changes are announced by screen readers automatically, like a toast.
- **Focus management** - Deliberately moving keyboard focus: into a dialog when it opens, back to the trigger when it closes.
- **Focus trap** - Keeping Tab cycling inside an open modal instead of escaping to the page behind it.
- **Roving tabindex** - A group is one Tab stop; arrow keys move between the items inside it.
- **inert** - Marking a section unfocusable and invisible to assistive tech, like the page behind a modal.
- **Reduced motion** - Respecting the user's `prefers-reduced-motion` setting by toning down or removing animation.

### Delivery & the Network
- **CDN** - Servers distributed near users that serve static files fast.
- **Cache busting** - Fingerprinting file names with a hash so browsers fetch new versions the moment they change.
- **CORS** - The browser's rules for when a page on one domain may call an API on another.
- **Bundle size** - The total JavaScript shipped to the browser: the budget everything above fights over.

---

## Part 3: Animation Vocabulary (10 Categories)

### Easing & Timing
- **Easing** - The rate at which something changes over time; the single most important part of an animation, able to make a bad one look great or a good one look wrong.
- **`ease-out`** - Starts fast and decelerates to a gentle stop; feels responsive; the workhorse for elements entering or exiting the screen.
- **`ease-in`** - Starts slow and speeds up into the end; feels sluggish and unnatural, generally avoided on UI.
- **`ease-in-out`** - Starts slow, speeds up, slows down (a car accelerating then braking); for elements that move or morph while already on screen.
- **`ease`** - An asymmetric curve that starts faster and ends slower; elegant for gentle hover/color/opacity transitions; the CSS default.
- **`linear`** - Constant speed, no acceleration; robotic and lifeless, only right for constant motion (marquee, timer, spinner, steady rotation, hold-to-delete).
- **Custom easing curve / `cubic-bezier`** - A hand-tuned curve, usually stronger than the built-in named ones, defined from four control-point values.
- **Symmetric vs asymmetric curve** - Symmetric eases in and out equally (can feel slow); asymmetric front-loads or back-loads the motion and feels more alive.
- **Duration** - How long an animation runs; inseparable from easing, and scaled to element size, distance, and frequency of use.
- **Perceived performance / perception of speed** - How fast an interface feels regardless of real time; a faster spinner or a seamless transition makes an app feel quicker.
- **Trackability threshold** - The point below which an animation is too fast for the eye to follow; too fast is as bad as too slow.
- **Frequency of use** - How often a user sees an animation; the key factor in whether to animate at all (high frequency -> little or no motion).
- **Keyframes** - Points you define along an animation (0%, 50%, 100%). The browser fills in everything between them.
- **Interpolation / Tween** - The browser generates every frame between a start value and an end value, so the motion is continuous.
- **Delay** - Time before an animation starts.
- **Stepped animation** - An animation that jumps between fixed steps instead of moving continuously, like a countdown timer.
- **Fill mode** - Whether an element keeps the animation's first or last frame before it starts or after it ends. Set `forwards` and it holds the last one.

### Springs & Physics
- **Spring animation** - Motion modeled on a physical spring (mass, tension/stiffness, damping), with no fixed duration, so it feels organic and alive.
- **Bounce** - A springy overshoot at the end of motion; playful in small doses, best defaulted to zero, and needs to be larger on smaller elements to read.
- **Perceptual duration** - For a spring, the time it feels finished even while subtle residual movement continues.
- **Stiffness / damping / mass** - The physical parameters that shape a spring; higher damping settles faster and less springy.
- **Interruptible animation** - An animation you can redirect mid-flight instead of waiting for it to finish; a property of springs and CSS transitions, not keyframes.
- **Momentum** - Motion that keeps its speed after the input stops, like a flicked card that coasts to a halt.
- **Velocity** - How fast an element is moving and in which direction. Interrupt a spring and it carries that speed into the next animation instead of starting from zero.
- **`linear()`** - A CSS function used to approximate a spring curve (only an approximation: real springs need JS).

### Entrances, Exits & Physicality
- **Fade in / Fade out** - An element appears or disappears by changing opacity. Nothing moves.
- **Slide in** - An element enters from off-screen: left, right, top, or bottom.
- **Scale in** - An element grows to full size as it appears, usually with a fade, from a near-full starting scale (0.9-0.95, never 0) so it feels like it was "always almost there."
- **Pop in** - An element overshoots its final size before settling, so it looks like it bounced into place.
- **Reveal** - A clip-path or mask uncovers the content gradually.
- **Enter / Exit** - The animation an element plays when it's added to or removed from the screen.
- **Scale-from-zero (anti-pattern)** - Animating from `scale(0)`, which looks like the element came from nowhere; avoided.
- **Press / Tap feedback** - Briefly shrinking a control (`scale(0.97)`) on press so it feels physically depressed; felt, not seen.
- **Hold to confirm** - A progress indicator that fills while the user holds a button down (hold to delete).
- **Shake / Wiggle** - A quick side-to-side jitter signaling an error or rejected input.
- **Ripple** - A circle expanding from the point of a tap, confirming the press.
- **The lift** - A hover effect that raises a card; applied to a child/wrapper so the moving element doesn't slip out from under the cursor.
- **Hover flicker (flicker loop)** - An infinite lift-and-drop loop when a hover translate moves the element out from under the pointer, dropping the hover state.
- **Blur transition (motion blur)** - A small `filter: blur()` during motion that fills the gap between two states so the eye reads one smooth transition instead of two objects.
- **Stagger** - Sequencing a group's animations with incremental delays to create a cascade; varied by importance so it doesn't feel mechanical.
- **Orchestration** - Deliberately sequencing multiple elements' animations into a coordinated "wave" rather than everything at once.
- **Layered entry (anti-pattern)** - Stacking two entrances (parent slides in, then children trickle in); avoided in favor of "one entrance per container."

### Spatial Awareness & Navigation
- **Spatial consistency / spatial awareness** - Making the interface feel like one coherent space: exit direction matches entry, navigation maps forward = left / back = right.
- **Object permanence (in UI)** - The principle that an element should visibly travel between states rather than vanish and reappear from nowhere.
- **Origin-aware animation** - Scaling an element in from the point it was triggered (a dropdown from its trigger's edge), not from its center.
- **Direction-aware transition** - Content slides one way going forward and the opposite way going back, so navigation has a sense of direction (menu content sliding in from the side you came from).
- **Transform origin** - The anchor point a scale or rotation grows or spins from.
- **Continuity transition** - A change that connects before and after, so nobody loses the thread. The same rectangle growing and shrinking, rather than one swapping for another.
- **Accordion / Collapse** - A section animates its height open and closed to show or hide content.
- **Page transition** - An animation that plays when navigating from one page or route to another.
- **View transition** - The browser morphs between two states or pages, connecting shared elements.
- **Scroll reveal** - Elements fade or slide into place as they enter the viewport.
- **Scroll-driven animation** - An animation whose progress is tied to scroll position.
- **Crossfade** - One view dissolves out while the next dissolves in with a brief overlap, often with a small directional shift and blur; communicates change without the weight of a slide.
- **Morph / morphing** - One element smoothly changing shape or size while staying on screen (Dynamic Island, feedback popover).
- **Shared element transition** - An element visually morphs/expands from a smaller instance to a larger one (thumbnail -> full view) so the eye tracks the same object across states.

### Motion Layout & Presence
- **Layout animation** - Automatically animating an element between its old and new layout (position/size) across renders, including CSS-unanimatable properties like `flex-direction`.
- **Shared layout animation (`layoutId`)** - Connecting two separate elements with the same id so the library morphs one into the other across mount/unmount (tab indicator, card expansion, trash "throw").
- **`AnimatePresence`** - The wrapper that keeps a component mounted long enough to play its exit animation when it's removed.
- **Removing from flow / `popLayout` mode** - Taking an exiting element out of the layout immediately so its siblings can move into place in parallel with the exit, instead of after it. Motion calls this `popLayout`; `AnimatePresence`'s default mode keeps the exiting element's space until its exit finishes, so siblings move after it.
- **`wait` mode** - An `AnimatePresence` mode for swapping one element for another: it fully animates the old element out before the new one animates in (icon swaps, rich state morphs).
- **Variants** - Named, reusable sets of animation targets referenced by string; can be functions of a `custom` value for direction-aware motion.
- **Motion value** - A value that updates outside React's render cycle for re-render-free 60fps animation (`useMotionValue`, `useSpring`, `useTransform`).
- **Auto-height animation** - Smoothly growing/shrinking a container by measuring its content and animating to that height (since `auto` -> `auto` can't animate).

### SVG
- **Line-drawing / self-drawing stroke** - Revealing a stroke as if it's being drawn, by animating `stroke-dashoffset` with a dash as long as the whole path.
- **`stroke-dasharray` / `stroke-dashoffset`** - The dash-and-gap pattern of a stroke, and the offset that shifts it: the two properties behind line-drawing.
- **Path morphing** - Animating an SVG path's `d` between two shapes of the same point structure so one drawing becomes another.
- **`viewBox`** - The SVG "camera" defining the visible coordinate region and enabling responsive scaling.
- **`transform-box`** - Controls what an SVG element's `transform-origin` is relative to (`fill-box` = its own bounding box, `view-box` = the whole viewBox).

### Gestures & Touch
- **Rubber-banding** - A surface stretching past its natural edge with rising resistance, then snapping back on release (iOS overscroll, over-drag).
- **Momentum dragging** - Dragging that keeps moving after release, decaying naturally, instead of stopping dead.
- **Drag-to-dismiss** - A gesture where drag distance maps directly (via a motion value) to an element's scale/position to dismiss it.
- **Follow-the-cursor** - An element that trails the mouse, usually via a spring so it has momentum instead of tracking rigidly.
- **Hover intent / hover debounce** - Requiring the pointer to dwell briefly (~100ms) before triggering, to avoid accidental activation.
- **Two-tap (touch) pattern** - On touch devices, the first tap plays the hover state and the second plays the click, compensating for the missing hover.

### Performance & Accessibility
- **Hardware acceleration / GPU offload** - Animating `transform`, `opacity`, or `clip-path` so the work runs on the GPU and stays smooth regardless of main-thread load.
- **Layout / Paint / Composite** - The three browser rendering steps; cheap animations touch only Composite (which is why you animate `transform`/`opacity`).
- **`will-change`** - A hint that promotes an element to its own GPU layer (fixing 1px transform shift and jank): added only once dropped frames appear.
- **Reduced motion** - Honoring the user's `prefers-reduced-motion` preference by making animations gentler (opacity/color, no movement), not deleting them outright.
- **Frame rate (FPS)** - Frames drawn per second. 60fps is the baseline for smooth motion.
- **Jank** - Visible stutter when the browser drops frames because it can't keep up with the animation.
- **Dropped frame** - A frame the browser didn't draw, causing a tiny hitch in motion.
- **Compositing** - Letting the GPU move or fade an element on its own layer without redoing layout or paint.
- **Layout thrashing** - Animating width, height, top, or left forces the browser to redo layout on every frame.

### Polish & Effects
- **Clip-path** - Clip an element to a shape. Animate the shape and you get a reveal or a wipe.
- **Mask** - Hide or reveal parts of an element with a shape or gradient. Like clip-path, except the edge can fade.
- **Before / after slider** - A draggable divider that wipes between two overlaid images to compare them.
- **Skeleton / Shimmer** - A placeholder with a moving sheen shown while content loads.
- **Number ticker** - Digits rolling or counting up to a value.
- **Tabular numbers** - Fixed-width digits, so a number doesn't jitter as it changes. Any timer or counter needs them.
- **Typewriter** - Text appearing one character at a time, as if being typed.
- **Skew** - Slant an element along the X or Y axis, so its corners stop being right angles.
- **3D tilt / Flip** - Rotate in 3D space (`rotateX` / `rotateY`) to add depth.
- **Perspective** - How strong the 3D effect looks. A lower value exaggerates depth, as if the viewer is closer.

### Craft & Process
- **Feeling (of an animation)** - Using speed and easing to convey a brand's personality (premium, edgy, fast) the way fonts and color do.
- **Cohesion / single entity** - Tuning all of a component's sub-animations to a shared timing feel so it reads as one object.
- **Taste** - The trained (not innate) ability to tell good animation from bad and justify why; the real differentiator in an age of AI-generated code.
- **Animations as proof of care** - Motion that's invisible in screenshots and non-default, used to demonstrate craft and build trust.
- **Micro-interaction** - A small, easily-missed animated response or loop that confirms an action or adds a moment of delight.
