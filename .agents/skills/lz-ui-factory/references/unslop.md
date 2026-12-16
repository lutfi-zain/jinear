# Design and Copy Unslop Pass

AI-generated interfaces and prose fail by accumulation: fifty median statistical choices compound into a recognizable watermark. Strip the tells first, then put a deliberate point of view back in.

---

## Part 1: Design De-Slop

Run this two-half pass after generating or reviewing any marketing page, dashboard, or app screen.

### Workflow

1. **Squint test:** Could this screen belong to any of ten thousand other products? Identify what ties it to *this* product specifically. If the only answer is the logo, everything else is up for review.
2. **Subtract first (two-round recursive walk):** Before restyling anything, walk every element on the screen (every icon, line, badge, caption, container, and word) and ask: **What breaks if this is gone?** If the answer is "nothing", delete it. Do not keep elements because they "add visual interest" or "fill the space". Run the walk a second time after round one, because deletions expose elements that only existed to balance something you just removed.
3. **Ordered 7-layer sweep:** Sweep what remains in strict order:
   1. Color (loudest tell)
   2. Typography
   3. Layout
   4. Decoration
   5. Iconography
   6. Fabricated proof
   7. Screen copy
   8. Motion
4. **Put a point of view back in:** Apply the 6 POV rules below. A screen scrubbed of tells with no opinionated choice is still generic.
5. **Final two-question audit:** Ask:
   - "What here would make a designer suspect a model built this?" Fix any survivors.
   - "Name the one choice a competitor could not copy-paste." If nothing answers, return to "Looking designed by someone".

### 7-Layer Design Sweep

#### 1. Color
- **Indigo is not the default brand color:** `bg-indigo-500`, violet, and blue-purple defaults are the loudest AI tell. Purple is allowed only when derived from the product's domain, brand, or content; derive an OKLCH palette (see `./color-and-polish.md`) instead of defaulting to indigo.
- **Max one chosen gradient (or none):** Never stack a purple-to-cyan wash, gradient hero background, gradient border, and gradient text on one page. Keep at most one gradient, give it a clear job, build it from the chosen palette, and ease stops to prevent banding.
- **Dark-and-neon is a costume:** Dark-by-default with glowing borders and neon accents is a shortcut for "premium tech". Choose the default theme from where and when the product is used, and follow dark-mode surface rules (see `./color-and-polish.md`).

#### 2. Typography
- **No gradient text:** Never use `bg-clip-text text-transparent bg-gradient-to-r` on headlines. It hurts contrast and legibility. Headlines use a solid color with real contrast.
- **Default stack is a shrug:** Inter at `font-black tracking-tight`, centered, signals no decision was made. Make one distinctive typographic choice per project (see `./icons-and-typography.md`).

#### 3. Layout
- **Break the default centered hero:** Pill badge ("Announcing v2.0"), centered headline, one-line subhead, primary button plus "Learn more", and a glow orb behind it is a statistical default. Lead with the actual product (real screenshot or live demo), left-align when copy runs long, and cut the announcement pill unless there is a real announcement.
- **Guard against the second-order "tasteful template":** Removing first-order slop often slides into a second-order template: cream or off-white canvas, serif headline with one italic accent word, numbered `01 / 02 / 03` section labels, small uppercase monospace tags, and pill-shaped buttons. Use any of these only when the product chose it.
- **No symmetric 3-card icon grids:** An icon-title-description 3-column grid chosen before knowing the content is a tell. Let features dictate form: one key feature gets full-width treatment with a real screenshot; six small ones get a compact list; unequal features get unequal space.
- **No pre-sized bento grids:** A bento grid whose cells were sized before knowing what goes in them is decoration.

#### 4. Decoration
- **Glassmorphism needs real backdrop content:** `backdrop-blur` with a translucent fill belongs over photos, videos, or scrolling layered content, never floating over a flat dark background.
- **Delete floating orbs and blobs:** Remove blurred gradient orbs and animated blobs behind heroes. If the background feels empty afterward, strengthen the foreground content.
- **One depth cue per surface:** Never combine border, shadow, ring, and gradient on one card. Pick one depth system (shadows or borders) and apply it consistently. Stop using `rounded-2xl` everywhere; derive radii from a scale and compute nested inner radii (`max(0, outer - padding)`).

#### 5. Iconography
- **No emoji icons:** Never use rocket, lightning, lock, or sparkle emojis as feature markers. Emojis render inconsistently across platforms and cannot adopt your palette. Use one icon set with one stroke width, or omit icons entirely (see `./icons-and-typography.md`).
- **No AI sparkles:** Drop the sparkle badge on AI features. If AI matters to the user, state what the feature does in copy; otherwise the badge is noise.

#### 6. Fabricated Proof
- **Zero invented social proof:** Never invent "Trusted by 10,000+ developers", stock-avatar testimonial grids, or unapproved logo walls. Show real numbers, real quotes with real names, or delete the section entirely.

#### 7. Screen Copy
- **Competitor copy-paste test:** If a competitor could paste your headline ("Build faster. Ship smarter.") unchanged, it is slop. Run all interface copy through Part 2 below.

#### 8. Motion
- **No default scroll entrances or non-clickable hover scale:** Remove `fade-in-up` on scroll for static marketing blocks, pervasive staggered children, pulsing blobs, and `hover:scale-105` on non-clickable cards. Cards that are not clickable must not react to hover.

### Looking Designed by Someone (6 POV Rules)

1. **Derive the palette from something real:** Use the product's domain, an existing brand artifact, or the content's own colors.
2. **One distinctive type decision:** Choose a display face with a point of view, an unusual size contrast, or a deliberate pairing. One is enough; three is a costume party.
3. **Show the actual product:** Use a real screenshot, real data, or a working embed instead of abstract illustrations.
4. **Let content break symmetry:** Use an odd number of features, one oversized item, or a section that is just a sentence when content earns it.
5. **Repeat a signature:** Apply one distinctive element (a corner treatment, a rule weight, a motif) consistently across views.
6. **Restraint is a feature:** Delete decoration rather than adding "personality effects" on top.

---

## Part 2: Writing and Microcopy De-Slop

Run this two-half pass over READMEs, docs, release notes, blog posts, marketing copy, and UI microcopy.

### Workflow

1. Read the text once to understand what it is actually trying to say.
2. Sweep in order: **Words -> Sentences -> Punctuation and formatting -> Claims**.
3. Put a human voice back in ("Sounding like someone").
4. Final audit: "Which sentence here would make a reader suspect a model wrote this?" Fix until none remain.

### 4-Layer Writing Sweep

#### 1. Words
Replace overrepresented model vocabulary with plain words:

| Slop | Write instead |
| --- | --- |
| delve into | dig into, look at |
| crucial, pivotal | important, or name the consequence |
| leverage, utilize | use |
| facilitate | help |
| foster, cultivate | build, grow |
| enhance | improve, or the specific change |
| showcase | show |
| underscore | show, stress |
| landscape, tapestry (abstract) | field, mix, or delete the sentence |
| garner | get, earn |
| additionally | also, and |
| numerous | many |
| in the event that | if |

- **Ban metaphor jargon:** Avoid *substrate* (base), *wedge* (way in), *vector* (way, method), *north star* (goal), *flywheel* (describe the actual feedback loop), *primitive* as a noun, *harness* and *scaffolding* as metaphors, *paradigm*, and *nexus*.
- **Say "is" and "has":** Replace "serves as", "stands as", "boasts", "features", and "offers" with "is" and "has".
- **Cut filler on sight:** "In order to" -> "to". "Due to the fact that" -> "because". Delete "It is important to note that".
- **Cut adverbs or fix the verb:** "Runs quickly" -> "is fast" or the measured number. "Significantly improves" -> the measured delta.
- **Cut travel-brochure adjectives:** Remove "vibrant", "stunning", "breathtaking", "groundbreaking", "renowned", "seamless", "robust", and "nestled". Describe the thing instead.

#### 2. Sentences
- **"Not just X, but Y" -> state Y:** Drop the X runway and state what Y actually does.
- **Break the rule of three:** Count the real items. If there are two, write two. If there are five, write five or pick the two that matter.
- **Kill false ranges:** Remove "from X to Y" ("from startups to enterprises") when there is no actual scale. List the things or name the one that matters.
- **Repeat the right word:** Do not cycle synonyms (*the component*, *the element*, *the widget*, *the control*) for the same thing. Pick one word and keep it.
- **One idea per sentence:** Split dense subordinate-clause pileups so the reader never backtracks.
- **Name the actor:** Prefer active voice ("the compiler validates queries") over passive ("queries are validated") unless the actor is unknown or irrelevant.
- **Single-hedge cap:** At most one hedge ("may"), never stacked hedges ("could potentially possibly be argued that it might").

#### 3. Punctuation and Formatting
- **No em dashes or swapped interrupters:** Never use em dashes (`U+2014`), en dashes (`U+2013`), or swap them for parentheses or spaced hyphens to keep the same interrupter rhythm. Use periods or commas; if a thought needs separation, end the sentence.
- **Colons introduce lists and examples only:** Rewrite mid-sentence connector colons ("If you are coming from X: here is the mapping") so the point stands alone.
- **Ban inline bold-header restatements:** Never write `**Performance:** performance improved...`. Convert to prose. A bold lead-in ending in a period that names an item and introduces genuinely new information is fine. Avoid bolding every proper noun or acronym.
- **Sentence-case headings:** Write "Getting started with the API", not "Getting Started With The API".
- **No decorative emojis:** Keep emojis out of headings and bullet markers.
- **Straight quotes in source prose, curly typographic characters in rendered UI:** Markdown, commit messages, code comments, and docs source use straight quotes (`"`, `'`). Rendered UI copy uses real typographic characters (see `./icons-and-typography.md`).

#### 4. Claims
- **Replace puffery with what happened:** Cut "a pivotal moment", "a testament to", "setting the stage for", and "left an indelible mark". State the event.
- **Name the source or cut the claim:** Delete "experts believe", "industry reports suggest", "some critics argue", and unquoted name-drop lists unless you name the source and quote what it said.
- **Delete trailing `-ing` clauses:** Cut tacked-on conclusions like `..., highlighting the importance of testing` or `..., ensuring reliability`. Give real points their own sentence and evidence.
- **No generic conclusions:** Never end with "The future looks bright", "Only time will tell", or "Exciting times ahead." End with a plan, a fact, or simply stop.
- **Strip chatbot residue:** Remove "I hope this helps!", "Let me know if you have questions!", "Great question!", and "Certainly!".
- **Two-part concrete mechanism/number test:** Replace feel-good descriptions ("SQL you can read") with mechanism or numbers ("`.toSQL()` returns the exact string sent to the database"). Every claim must pass two tests:
  1. Can you restate it as a concrete instruction, fact, or number?
  2. Could it appear unchanged in another project's docs?
  If it fails either test, cut it.

### Sounding Like Someone (5 Voice Rules)

1. **Have a reaction:** Real reactions are mixed ("impressive, and a little unsettling").
2. **Vary the rhythm:** Mix short sentences with longer ones that take their time.
3. **Use "I" when it fits:** First person is evidence a person was here.
4. **Be specific over evocative:** Concrete details beat generic mood words.
5. **Let a little mess in:** An aside, tangent, or admission of uncertainty breaks machine-like perfection.
