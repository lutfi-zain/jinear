# Prototype, Lab, Routing, and Video Packaging Harnesses

Operational harnesses for product grilling, divergent UI prototyping, parameter/generator labs, craft-area routing, and deterministic video packaging.

---

## 1. Product Thinking Grill (20 Principles)

Use when an idea, feature, or pivot needs validation before any UI is built. Do **not** open with praise, an assessment, or a plan.

### Strict Grill Posture
- **One question per turn:** ask it, stop, wait.
- **Recommended strong answer:** include a 1-2 line example of what a strong answer sounds like.
- **Phase order:** `Reason to exist` -> `What to build` -> `How to test it` -> `How it wins`. Within a phase, target the weakest principle; skip only what the pitch already answered concretely.
- **Push back on dodges:** "Everyone" is not a user; "it's better" is not a reason to switch; a feature list in response to a question about a person is a dodge; "too expensive" is a story (ask for the literal quote).
- **Fatal-answer phase stop:** no named person with the problem, or no reason to switch that survives perfect distribution, halts downstream phases until resolved.
- **Caps:** at least `2` questions per phase, at most `15` questions total (including gap questions).

### 6-Part Verdict Format
1. **The one good idea** (1 sentence; if unwritable, that is the verdict).
2. **Chain of must-be-trues** (at most 4 links, ordered, current link under test marked).
3. **Biggest unanswered risk** + cheapest discriminating test.
4. **This month:** what is executed at `100%` vs deliberately half-built.
5. **Principles currently violated** (by number, 1 line each).
6. **What the interview did not resolve.**

### The 20 Principles

**Phase 1: Reason to exist**
1. **Find the workaround.** Strongest signal of demand is people contorting themselves with clumsy tools to get the value. *Trap:* inventing value people ought to want. *Ask:* Show the clumsy workaround; where in their week do they feel bad?
2. **Answer "why this instead of what came before" (surviving perfect distribution).** Feature parity + new UI fails; rebuild around what the new medium enables. Distinguish sizzle (why they try) from enduring value (why they stay). *Trap:* assuming distribution compensates for no switch reason.
3. **Say the real motive out loud.** Consumer apps serve one of three: make/save money, find a mate, unplug. B2B tools sell a consensus practice. *Trap:* mission language hiding the motive.
4. **Build for a named person with a specific bad feeling.** First name, email, and the dated moment they swore never again; route complaints directly to the builder. *Trap:* sanitized personas and summarized feedback.
5. **Treat what customers say as a signal, not a finding.** Buyers soften rejection; founders pick fixes they are personally good at (at least 1/3 of the time). *Trap:* repeating a comfortable explanation until it becomes load-bearing.

**Phase 2: What to build**
6. **Your product has one good idea. Count the steps to it.** Mobile attention is ~3s; activation is a tap-count problem. Relive a fresh install on a schedule. *Trap:* setup before value.
7. **Absorb fifty problems, ship one solution.** Inside broad feature requests is a concentrated pool of use cases solvable natively. *Trap:* 1:1 roadmap of inputs.
8. **Think a lot instead of swinging a lot.** Faster code generation does not yield better ideas; every shipped feature taxes every future feature. *Trap:* velocity as progress.
9. **Do less, and remove the switch.** Extend existing primitives; compose rather than siloing. Modes/toggles are temporary until absorbed into a simple default with reachable power. *Trap:* a settings page to resolve disagreement.
10. **Let the promise pick the extreme.** Build both extremes along the core promise and meet where they balance ("too much minus one"). *Trap:* choosing between two moderate, wrong options.
11. **Refuse requests that trade the daily user's day for the buyer's report.** Solve the 3 of 10 deal-deciders plus table-stakes (SSO/provisioning); reject workflow bloat. *Trap:* treating buyer and user as one person.
12. **Design the system, not the mockup.** Review every design with ugly, uneven, hostile real data. *Trap:* falling in love with the comp.

**Phase 3: How to test it**
13. **Write the chain of must-be-trues (<= 4 links).** Validate in sequence; execute at 100% only on the active link, half-build the rest. *Trap:* proving the whole idea in one launch.
14. **Engineer out every excuse before the test.** Manual seeding and hand-holding are for testing (never growth) so failure cannot be blamed on execution; afterward it must grow on its own. *Trap:* leaving an out.
15. **Something workable at 10% of the time, released through widening circles.** Declare v1 not great, hit the demo fast, then expand: team -> early access -> beta -> everyone. *Trap:* polishing an unused v1.
16. **Fit is binary; if you are asking, you do not have it.** Real fit breaks servers/support and forces new metrics; interrogate whether the project matters outside status reports. *Trap:* squinting at dashboards.

**Phase 4: How it wins**
17. **The better product loses to distribution, and positioning decides who helps you.** Match GTM to user == buyer (PLG) vs buyer != user (direct sales); claim neutral unclaimed territory; keep growth loops above board. *Trap:* "build it better and they will come."
18. **Quality comes from irrational investments, and speed is not its opposite.** Half of quality is "unnecessary" polish users notice first; speed comes from competence and iteration. *Trap:* "users won't notice."
19. **Technical moats are comically narrow; product moats last.** Treat technical scaffolding as disposable crutches; invest in relationships, trust, and social proof. *Trap:* polishing workarounds the platform will absorb.
20. **Sell a measurable outcome, and price on it if you can.** Price on completed jobs, not usage; your top support request is your monetization roadmap. *Trap:* selling unattributable productivity.

---

## 2. Divergent Prototype Harness (Picker, Controls, Mix Matrix)

Use when exploring `3` (up to `5`) genuinely different directions on named axes (layout, density, personality, motion, interaction model) - never after a decision is settled.

### Phase 3 Loadout Matrix
Load the matching references **before** writing any variant code (every variant gets equal craft):

| When the brief involves | Reference to load |
| --- | --- |
| Every run (before building) | [visual system](./visual-system.md) (hierarchy, spacing, restraint) |
| Every run (before user sees picker) | [controls](./controls.md) + [evaluation](./evaluation.md) |
| Text, editorial, docs, tables, type scale | [visual system](./visual-system.md) |
| Palette, accent, theme, dark mode, contrast | [visual system](./visual-system.md) |
| Cards, modals, dropdowns, elevation, borders, glass | [visual system](./visual-system.md) |
| Motion, entrances, exits, gestures, drag, press/hover | [motion](./motion.md) |
| Inputs, buttons, validation, signup, checkout, settings | [controls](./controls.md) |
| Long lists, heavy media, frame budget | [evaluation](./evaluation.md) + [prod-prep-lanes](./prod-prep-lanes.md) |
| Shared component API (Phase 7 promotion only) | [evaluation](./evaluation.md) + [handoff](./handoff.md) |

### 3-Branch Harness
1. **Project with dev server (default):** isolated `/proto/<slug>` route, one file per variant, imported by nothing in production.
2. **No project / static context:** single self-contained HTML file with inline CSS/JS.
3. **In-Place Branch (only when context cannot be faked):** keep variant files outside production, add **one greppable, dev-only, fail-closed mount block** at the call site (`NODE_ENV === "development"`), never add variant props/branches inside the real component, and still feed worst-case data.

Render **one variant at a time, full size, in realistic surrounding context** (never postage-stamp thumbnails), switching in `0ms`.

### Invocation Grammar
| Command | Action |
| --- | --- |
| `<description>` | Scope -> recon -> loadout -> 3 variants -> picker -> stop |
| `<description> x5` | Same, up to 5 variants |
| `tune <variant>` | Keep 1 variant, bind uncertain numbers to Control Panel |
| `riff <variant>` | Keep harness, generate new set diverging around that variant |
| `mix <variant>` | Keep base variant, merge features via Mix Matrix |
| `keep <variant>` | Write decision block, promote winner, delete prototype surface |
| `keep <variant>, leave the picker` | Promote winner, retain prototype surface |

### Floating Picker Spec (Verbatim Chrome)
Bottom-center dark-glass floating pill (`data-position="top"` only if a variant occupies bottom-center). Replay button + divider render only when at least one variant has animation. Shortcuts: `1-N`, `ArrowLeft`/`ArrowRight`, `R` (ignored inside inputs/contenteditable or with modifiers). Persist selection via `?v=2`. Add `data-ready` after double-`rAF` so initial highlight placement does not animate.

```html
<nav class="proto-picker" aria-label="Prototype variants">
  <span class="proto-picker-highlight" aria-hidden="true"></span>
  <button type="button" class="proto-picker-item" data-active aria-current="true">Quiet</button>
  <button type="button" class="proto-picker-item">Editorial</button>
  <button type="button" class="proto-picker-item">Playful</button>
  <span class="proto-picker-divider" aria-hidden="true"></span>
  <button type="button" class="proto-picker-item proto-picker-replay" aria-label="Replay animation (R)">&#8635;</button>
</nav>
```

```css
.proto-picker {
  position: fixed; bottom: 24px; left: 50%; transform: translateX(-50%); z-index: 2147483647;
  display: flex; align-items: center; gap: 2px; padding: 4px; border-radius: 999px;
  background: rgba(10, 10, 10, 0.82); -webkit-backdrop-filter: blur(12px) saturate(1.4); backdrop-filter: blur(12px) saturate(1.4);
  box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.08) inset, 0 8px 24px rgba(0, 0, 0, 0.24), 0 2px 6px rgba(0, 0, 0, 0.12);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; font-size: 13px; line-height: 1;
  -webkit-font-smoothing: antialiased; user-select: none; -webkit-user-select: none;
}
.proto-picker-highlight {
  position: absolute; top: 4px; left: 0; height: 28px; border-radius: 999px;
  background: rgba(255, 255, 255, 0.12); will-change: transform;
}
.proto-picker[data-ready] .proto-picker-highlight {
  transition: transform 250ms cubic-bezier(0.23, 1, 0.32, 1), width 250ms cubic-bezier(0.23, 1, 0.32, 1);
}
@media (prefers-reduced-motion: reduce) { .proto-picker[data-ready] .proto-picker-highlight { transition: none; } }
.proto-picker-item {
  position: relative; display: flex; align-items: center; height: 28px; padding: 0 12px; border: 0; border-radius: 999px;
  background: transparent; color: rgba(255, 255, 255, 0.55); font: inherit; cursor: pointer; transition: color 150ms ease-out;
}
.proto-picker-item:hover { color: rgba(255, 255, 255, 0.85); }
.proto-picker-item:active { transform: scale(0.97); }
.proto-picker-item:focus-visible { outline: 2px solid rgba(255, 255, 255, 0.4); outline-offset: 2px; }
.proto-picker-item[data-active] { color: #fff; }
.proto-picker-divider { width: 1px; height: 16px; margin: 0 4px; background: rgba(255, 255, 255, 0.12); }
.proto-picker-replay { padding: 0 10px; font-size: 14px; }
.proto-picker[data-position="top"] { bottom: auto; top: 24px; }
```

### Control Panel (`CONTROLS.md`)
Add whenever uncertain numeric values exist (duration, easing, spring bounce, stagger, blur, radius, spacing, opacity, scale, offset).
- **Library:** `DialKit` in React or plain `<input type="range">` elsewhere (never build a custom panel UI).
- **Placement:** top-right fixed neutral chrome (or top-left if variant occupies top-right). No second replay button.
- **Controls:** bracket ranges wide enough to fail on both sides; curve/spring editor or select of named curves (never free text); speed multiplier (`1x`, `0.5x`, `0.25x`) computed as `duration / speed`.
- **Two implementation rules:**
  1. Write CSS variables directly to prototype root (`root.style.setProperty(...)`), never React state per slider tick.
  2. Display live values with units and provide a copyable numeric summary string (`duration: 180ms - ease: cubic-bezier(0.32, 0.72, 0, 1) - scale: 0.97`).

### Mix Matrix (`MIX.md`)
Run when user names parts across variants (`"Quiet, but with Editorial's headline"`).
1. **Build rows:** fix `<Base>`, diff other variants against it, drop non-portable axis-changing items (state dropped items in 1 line above matrix), merge dependents, cap at **8 rows**.
2. **Columns:** `Feature (2-5 word name + 1 line visual) | Has it (check/-) | <Base> today | Choice (Add / Add as switcher)`. Plus 1 free-text line below.
3. **2-word switchers:** offer `Add as switcher` only if both modes have crisp 2-word labels (`Scene | Take`, `Trim on | off`), rendered inside the variant in product materials (never in the control panel).
4. **Output:** build `<Base>+` (originals stay in picker), re-test `<Base>`'s worst content against ported features, and record adopted + left-behind reasons in Phase 7 decision block.

### Phase 7 Cleanup & Decision Block
Write the decision block (chosen values + rejected options + reasons) **first**, promote the winner, delete `/proto/<slug>` (and revert any in-place mount block + grep for fence comments to confirm zero residue).

---

## 3. Tool Building & Creative Lab (`/lab/<slug>`)

### Tool Building (`diagnose` -> `suggest` -> `build` -> `harvest`)
- **"Closer, but not quite" stop rule:** once a round of prompting lands "closer, but not quite", stop re-prompting and propose a tool.
- **When NOT to build:** (1) direct attempt lands in 1-2 tries, (2) zero judgment calls remain, (3) unclear which side -> make one honest direct attempt first.
- **4-question diagnosis:** (1) What actually ships? (2) Why does prompting miss? (**dial-in tool**, **matching tool**, **converter**, **stage**, or hand off to Creative Lab if no target yet) (3) What knows the process (mine the reference app's settings panel as your parameter list)? (4) What export format does the project need?
- **4-line pitch gate:** `The gap` / `The tool` / `The controls` / `The export`. Pause for correction before coding unless told to proceed.

### Creative Lab (Vibe -> Research -> Generator)
- **Phase 0 routing tree & two-round rule:** if output is precisely describable -> build or matching tool; if discrete UI directions -> prototype picker; if rules already stated -> Phase 2; if only a vibe -> Phase 1 research (never interrogate into a spec). Stop before a second round of prompted variants and switch to this pipeline.
- **Phase 1 Research:** capture vibe verbatim; run parallel research subagents when multi-threaded; answer 3 mandatory questions: (1) What process made this look? (2) What did the process do to color, texture, composition? (3) What are the recurring patterns/motifs called? Compress into **5-10 constraint rules** + named patterns for user approval **before coding**.
- **Phase 2 Bucket Sort:** sort into **Rules** (hardcoded invariants), **Modes** (discrete tabs/selects), and **Knobs** (continuous bounded sliders). If Knobs is empty, build output directly.
- **Phase 3 Build (`/lab/<slug>`):**
  - Pure `render(config)` with seeded PRNG (`mulberry32`) from `config.seed` (never bare `Math.random()`).
  - Full-size single canvas; click canvas = new seed; seed displayed visibly.
  - Unconditional Leva rows (never conditionally render rows inside folders).
  - **Save** writes pretty-printed JSON via dev-server endpoint (plus clipboard fallback) and displays written path; **recall rail** of saved configs for instant comparison.
  - 2-line handoff (`URL` + `"click the canvas for a new one, knobs to tweak, save to keep"`), then stop.
- **Phase 4 Harvest:** read saved JSON directly (never copy by eye), wire into production, keep `/lab/<slug>` in place for reuse.
- **6 Invocation Variants:** `<vibe/thing>`, `diagnose` / `research <vibe>`, `harvest`, `harvest <path>`, `more knobs`, `new mode <desc>`.

---

## 4. Routing Matrices (1-2 Focus Areas Per Pass)

Cap every pass at **1-2 focus areas** (never load 4+ craft bars at once; the 9-lane pre-release sweep is the only intentional exception).

### Phase x Material Matrix
| Phase | Signal | Target |
| --- | --- | --- |
| Undecided | "try a few", "I'm stuck" | Prototype Picker or Creative Lab |
| Foundation | "build this screen", "layout looks off" | [visual-system](./visual-system.md) (hierarchy, type, color) |
| Pieces | "build this card/form/motion" | [visual-system](./visual-system.md), [controls](./controls.md), [motion](./motion.md) |
| Refine | "feels unfinished", "janky", "broken on phone" | [controls](./controls.md), [motion](./motion.md), [evaluation](./evaluation.md), [break-and-cls-catalogs](./break-and-cls-catalogs.md) |
| Check | "review diff", "launch week", "looks AI-made" | [evaluation](./evaluation.md), [prod-prep-lanes](./prod-prep-lanes.md), [unslop](./unslop.md) |

### 19-Row Overlap Disambiguation
| Torn between | Ask | Route |
| --- | --- | --- |
| Layout foundations vs Polish | Is the structure wrong or unfinished? | Wrong -> foundations; unfinished -> polish |
| Polish vs UI Review | Want it fixed or reported? | Fixed -> polish; reported -> review |
| Motion vs Interaction details | How it moves or when/how input responds? | Curve/spring -> motion; delay/threshold/velocity/timer -> interaction details |
| Gestures vs Interaction details | Building the drag or tuning a threshold/limit? | Tracking & release -> gestures; threshold/tension -> interaction details |
| Motion vs Interruptibility | Wrong when playing or when cut off mid-flight? | Plays wrong -> motion; breaks on click -> interruptibility |
| UI Review vs Break UI | Doubt the code or the data? | Code -> review; data -> break-ui |
| Motion vs Performance | Looks wrong or drops frames? | Looks wrong -> motion; drops frames -> performance |
| Performance vs Fix CLS | Slow/janky or content jumping? | Frames/load -> performance; jumps -> CLS catalog |
| Motion vs Frame Inspector | Know what the motion is doing yet? | No -> inspect frames first; yes -> motion |
| Color vs Surfaces | Palette/contrast or shadow/border/elevation? | Values -> color; elevation -> surfaces |
| Typography vs Foundations | Text is the subject or one layout element? | Subject -> typography; element -> foundations |
| Component API vs Visuals | Problem in props or pixels? | Props -> API; pixels -> visual system |
| A11y vs Polish | Broken for someone or merely unpolished? | Broken -> a11y (blocker) |
| UI Review vs Prod Prep | One diff (report) or whole app (fix)? | Diff -> review; launch -> prod-prep-lanes |
| A11y vs Mobile Native | Locked out or feels like a website on phone? | Keyboard/SR/focus -> a11y; viewport/hover/zoom/safe-area -> mobile |
| Mobile Native vs Motion | Feels wrong only on a phone? | Yes -> mobile first (tap delay/stuck hover look like bad motion) |
| System Review vs Kitchen Sink | Agents drift or unseen visual system? | Drift -> review; unseen -> kitchen sink |
| Prototype vs Direct Build | Has the decision been made? | No -> prototype; yes -> build |
| Visual Vocab vs Eng Vocab | Can you see it or does it happen? | See -> visual; behavior -> engineering |

### 8 Ordered Stacking Pipelines
1. **New screen:** Foundations -> material focus (type/color/surfaces) -> UI Review.
2. **New component:** Prototype (if undecided) -> Build -> Motion (if animated) -> A11y.
3. **"Feels cheap":** Polish first -> escalate to Foundations only if structure fails.
4. **"Feels off in use, fine in screenshot":** Interaction details -> Motion.
5. **"Feels slow":** Performance (measured), not Motion.
6. **"Feels off on phone":** Mobile platform tells -> only then Motion or Performance.
7. **"Breaks on fast clicks":** Interruptibility (or Gestures for drags).
8. **Launch week:** 9-lane Prod Prep once -> post-launch human list to owning areas.

**When nothing fits:** these references cover UI (layout, type, color, surfaces, motion, components, forms, a11y, performance). They do **not** cover backend logic, data fetching, state management, build tooling, or unit/E2E testing. State that no UI rule applies and answer normally.

---

## 5. Walkthrough & Video Packaging

Short, muted-first, phone-timeline videos rendered deterministically one frame at a time.

- **Playwright `recordVideo` ban:** never deliver real-time capture or `recordVideo` webm (low bitrate, ghost frames, dropped frames). Use the ported deterministic scripts in `scripts/`:
  - `render.cjs` (composed explainers from `assets/explainer.html` with `window.render(t)` + `window.DURATION`)
  - `reel.cjs` (hover reels of `[data-reel=i]` items)
  - `click.cjs` (single-component `#stage` click-throughs)
  - `lib.cjs` (paused Playwright clock + `delete Element.prototype.animate` + macOS `assets/cursor-arrow.png` and `assets/cursor-hand.png`)
  - `touch-cursor.py` (16pt translucent touch disc overlaid on phone `.mov` recordings)
- **Resolution & H.264 L5.2 math:** Explainers `1080x1080` at `DSF=2` (`2160x2160`), or `1920x1080` at `DSF=2` for single horizontal rows. Live captures leave `40px` margin (reels) or `60px` (click-throughs). Pick `DSF` so `min(w, h) * DSF >= 2000` and `max(w, h) * DSF <= 4096` (H.264 Level 5.2 cap, `60fps`, `crf 14`, `yuv420p`, `+faststart`, no audio).
- **Screen rules:** show 2-4 stills (or 1-item reel clip) for approval before full render; scale components `2-3x` (`8x` for tiny spinners) inside explainers; strip outer page wrappers/borders/step numbers; add `will-change: transform` on scaling text/buttons; copy local `.woff2` files next to `index.html` and await `document.fonts.ready`; verify alignment numerically via `getBoundingClientRect`.
- **Concrete timing specs:**
  - **Explainer:** `20-26s` total, hard cuts between scenes, first action at `0.3-0.4s`, `0.6-0.9s` stillness between runs.
  - **Comparisons:** `[openAt, closeAt, slowdown]` = `[[0.4, 1.4, 1], [2.3, 3.3, 1], [4.2, null, 4]]` (or `1x` on third cycle when comparing duration).
  - **Button press:** `1 -> 0.97` over `90ms`, back over `160ms`, peak on open frame.
  - **Hover reel:** `0.2s` rest, `0.67s` glide in, `0.65s` hold, `0.6s` glide out, `0.5s` rest, hard cut.
  - **Click-through:** `6-9s` total; `0.55s` glide, `0.15s` settle, click, `0.6s` hold.
  - **Authored exits:** `>= 0.8x` entrance duration (`0.3s` in, `0.275s` out).
- **Git-worktree & verification rule:** render long reels from a dedicated git worktree/port so main-checkout branch switches don't delete files mid-batch; use a fresh frames dir after any source/timing edit. Verify every output with `ffprobe` and a `tile=6x5` contact sheet (`ffmpeg -i out.mp4 -vf "fps=30/<duration>,scale=360:-1,tile=6x5" -frames:v 1 sheet.png`).
