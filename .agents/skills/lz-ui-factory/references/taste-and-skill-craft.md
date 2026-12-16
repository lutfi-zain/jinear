# Taste Extraction, Corpus Distillation, and Skill Craft

Three workflows for turning design corrections, external bodies of work, and team judgment into durable, testable agent instructions.

---

## 1. Learn Taste (Session Corrections -> `DESIGN.md` or Lint Checks)

Extract only taste expressed by the user during sessions (never invent rules or add unrequested best practices).

### Hard Rules
1. **Only the user's taste:** every rule traces to an explicit statement, silent edit, repeated nudge, revert, or confirmed choice.
2. **Never invent a why:** if no reason was given, propose one marked `*inferred*` and get confirmation before writing.
3. **Propose, then stop:** present candidates and write only what the user approves.
4. **Hard Rule #4 - Check beats a sentence:** if a violation is detectable via code matching (banned value, raw hex instead of token, forbidden property), propose a lint rule, token restriction, or test alongside a 1-line `DESIGN.md` entry. A check runs every time; a sentence gets skipped when context is full.
5. **Write for an agent that wasn't here:** name the component class, value, token, and file (never "like earlier").

### 6-Phase Workflow
- **Phase 1 - Collect corrections:** read the entire conversation from turn 1 (plus named session JSONL transcripts under `~/.claude/projects/<project>/` if available, or run in `prune` mode on an existing `DESIGN.md`). Detect **5 signals**:
  1. **Explicit correction:** `"No, semi-transparent shadow, not a border"` -> rule + why.
  2. **Silent git-diff / outside edit:** user changed `duration: 400` to `200` in a file you wrote -> your default was wrong; their value is the rule.
  3. **Repeated nudge landing value:** `"Smaller." -> "Still too big." -> "Ok"` -> record where they landed, not intermediate steps.
  4. **Revert or rejection:** `"Undo that"`, picking B over A, deleting generated code -> what not to do (why goes to questions).
  5. **Confirmed non-obvious choice:** `"Yes, keep the icon outside the button"` -> record only if a fresh agent would plausibly do otherwise.
  Skip functional bugs, single-screen copy edits, and task-understanding fixes.
- **Phase 2 - Filter tree:**
  ```text
  Would a fresh agent building a DIFFERENT component in this repo make the same mistake?
  +-- No (one-off) -> Skipped
  +-- Yes
      +-- Covered by DESIGN.md, AGENTS.md/CLAUDE.md, or project skills?
          +-- Yes, same rule -> Existing rule failed; rewrite stricter (number/token/"never"), don't duplicate
          +-- Yes, contradicts -> Conflict; show both, user picks
          +-- No -> Check candidate? (lint/test + 1-line rule) or ask global vs project scope
  ```
- **Phase 3 - Generalize and find why:** pick the narrowest level that protects the next component (`2+` components = class-level evidence):

  | Level | Example | Verdict |
  | --- | --- | --- |
  | Instance | "The pricing card gets a shadow, not a border" | Too narrow |
  | Class | "Raised surfaces (cards, popovers, menus) separate with `shadow-raised`, never a solid border" | Write this |
  | Universal | "Never use borders" | Too broad (breaks inputs, dividers, tables) |

  Use strict wording (`"always"`, `"never"`, exact tokens/numbers; never `"prefer"` or `"try to"`). **Blind self-test:** read only the rule + why and picture the original task; if an agent knowing nothing else could still produce the wrong version, add the missing value, token, or exception.
- **Phase 4 - Decide destination:**
  - Check candidates -> lint rule/test + 1-line rule in `DESIGN.md`.
  - If a `DESIGN.md` section exceeds **~40 lines** AND applies only to some tasks (e.g., motion rules), move that section into a project skill and leave a 1-line pointer in `DESIGN.md`.
  - Default -> `DESIGN.md` at repo root under `Surfaces`, `Color`, `Typography`, `Spacing & layout`, `Motion`, `Interaction`, or `Copy`.
  - Ensure `AGENTS.md` / `CLAUDE.md` includes: `Before building or changing UI, read DESIGN.md.`
  - Entry format with dated HTML quote comment:
    ```md
    ## Surfaces

    - **Raised surfaces (cards, popovers, menus) use `shadow-raised`, never a solid border.**
      Why: a solid border makes a raised surface look flat and heavy; a semi-transparent shadow separates it from the background and adapts to both themes.
      <!-- 2026-11-12: "no, semi-transparent shadow, not a border" -->
    ```
- **Phase 5 - Propose-then-stop 5-section report:**
  1. **Rules to add** (`# | You said | Rule | Why | Where`)
  2. **Needs your answer** (every `*inferred*` why, ambiguous level, global-vs-project question + recommendation)
  3. **Conflicts** (existing rule vs new correction + recommendation)
  4. **Make it a check** (exact rule/test config + current codebase hit count)
  5. **Skipped** (1 line per skipped item + reason)
  Close with: `"Say write all or write 1, 3, and answer the questions above."`
- **Phase 6 - Write on approval:** write only approved items, show diffs, run new checks across the repo (report violation count and ask before fixing component code). Also supports `prune` mode (merge duplicates, resolve contradictions, tighten vague rules in `DESIGN.md`).

---

## 2. Borrow a Brain (6-Phase Corpus-to-Skill Pipeline)

Distill a person's or organization's public body of work into a cited skill that answers strictly from that corpus (`Scope -> Collect -> Extract -> Cluster -> Write SKILL.md -> Test`).

### Pipeline Phases
1. **Scope:** pick one primary corpus and derive a single citation scheme (`(slug)`, `(/slug/)`, or session number). Choose collection method by source type:
   - Essays/blog with index/sitemap/RSS -> enumerate and fetch every URL
   - Talks/videos/podcasts -> transcripts only (skip items without transcripts)
   - Newsletter -> public archive
   - Social posts -> user-provided export/archive only (never scrape timelines)
   - Books/paywalled -> out of scope
   *(If >500 pieces or weekly updates, pair the distilled skill with a search tool over the raw corpus.)*
2. **Collect:** enumerate index and record exact count `N` (used in `description` as `"distilled from all N pieces"`). Store one untouched markdown file per piece in `~/brains/<person>/corpus/` (**outside** the skill folder so raw files are never globbed into agent context). Verify `file count == index count` parity before extracting; retry and list any failed fetches.
3. **Extract (batches of 10-15 sources):** write `notes/<slug>.md` with a claim-based one-line thesis (verb + position, never a topic), `3-8` claims (reasoning + concrete number/story/example), 1-line coined terms, `<= 25`-word quotes, and `(`slug`)` at the end of every bullet. Note dates on contradictions.
4. **Cluster:** only after all notes exist, group into **8-12 question-named themes** (e.g., `pricing`, `fundraising` - never author chronology or site categories). Write `40-100`-line `references/<theme>.md` files (preserve dated contradictions rather than averaging them), alphabetical `references/glossary.md`, and complete `references/article-index.md` (count must match Phase 2).
5. **Write `SKILL.md` (80-120 lines):** fixed skeleton so agents reuse one reading strategy across brain skills. Core philosophy holds `10-14` load-bearing ideas answering ~80% of broad questions without loading references.
6. **Test (4 verification prompts):**
   - 3 broad corpus questions -> leads with their position and cites right slugs.
   - 1 specific piece by name -> finds via `article-index.md` and pulls detail from theme file.
   - 1 out-of-corpus question -> states `"the collected corpus doesn't cover this"` (never invents generic advice in their voice).
   - 1 contested position -> presents their unsoftened position + reasoning.
   Fix failures by adding to references or core list, never by adding hedges to `SKILL.md`. Update corpus, note, index, and `description` count when new pieces publish.

### 7 File Templates

**1. Folder layout:**
```text
~/brains/<person>/
  corpus/            # raw, 1 file per piece, untouched
  notes/             # 1 note per piece (Phase 3)

<skills-dir>/<person>/
  SKILL.md           # 80-120 lines
  references/
    <theme-1>.md ... <theme-n>.md   # 8-12 files, 40-100 lines each
    glossary.md
    article-index.md
```

**2. Corpus file (`corpus/<slug>.md`):**
```md
---
url: https://example.com/ds.html
title: Do Things that Don't Scale
date: 2013-07
type: essay
---

<raw text, untouched>
```

**3. Extraction note (`notes/<slug>.md`):**
```md
# ds - Do Things that Don't Scale

**Thesis:** Startups take off because founders push them: recruit users manually, delight them pathologically, do unscalable things.

## Claims
- **Startups don't take off by themselves.** Founders assume launch = growth; first users are hand-recruited (example: installing on laptops on the spot). (`ds`)

## Coined terms
- **Collison installation** - closing a signup by setting the product up for the user right there. (`ds`)

## Quotable
- "Startups take off because the founders make them take off." (`ds`)
```

**4. Theme reference (`references/<theme>.md`, 40-100 lines):**
```md
# Pricing

One paragraph: what this theme means in their thinking and why it matters.

## The core principle
- **Price on value, never on cost.** Value lives in the customer's context, not your hours; tiered pricing captures this. (`/pricing-test/`)

## Key source articles
`/slug-one/` - `/slug-two/` - `/slug-three/`
```

**5. Glossary line (`references/glossary.md`, alphabetical):**
```md
- **schlep blindness** - The way tedious, unpleasant work hides great startup ideas from you. (`schlep`)
```

**6. Article index line (`references/article-index.md`, complete count == N):**
```md
## Startups: starting and running one (`references/startups.md`)

- `ds` - **Do Things that Don't Scale** - Startups take off because founders push them: recruit users manually, delight them pathologically.
```

**7. `SKILL.md` skeleton (80-120 lines):**
```md
---
name: <person-slug>
description: The complete <Name> philosophy, distilled from all <N> <pieces> on <site>. Covers <8-10 topics>. Use when the user asks about <situations>, or the ideas of <Name> / <aliases>.
---

# <Name>

This skill encodes the body of work published at [<site>](<index url>) by **<Name>**, <one clause>. Distilled from all <N> <pieces> (<first year>-<last year>).

## What this is for
<5-6 question types>. Cite by slug, e.g. (`<slug>`) -> `<full url>`. `references/article-index.md` lists all <N>; `references/glossary.md` defines coined terms.

## The one-sentence thesis
> **<A sentence they would sign.>**

Everything else is a corollary of this.

## The core philosophy (the load-bearing ideas)
1. **<Bold claim.>** <2-3 sentences of their reasoning + concrete example.> (`<slug>`, `references/<theme>.md`)
<10-14 entries>

## The <Name> method, end to end
1. **<Step>** - <one line>. (`<slug>`)

## Reference files
- **`references/<theme>.md`** - <comma list of ideas>.
- **`references/glossary.md`** - <N> coined terms with sources.
- **`references/article-index.md`** - all <N> <pieces> grouped by theme.

## How to answer
- **Write like <Name>:** <3-4 observed traits with phrases>.
- **Prefer the concrete:** <numbers, stories, named concepts>.
- **Always cite** source slug(s).
- Check `references/article-index.md` first for specific pieces.
- Present contested views as their arguments with their reasoning, unsoftened.
- If the corpus doesn't cover the question, say so; never invent outside their work.

## Scope
Holds only published <Name> material. <Exclusions and overriding user decisions.>
```

---

## 3. Writing Skills (Process Over Output)

Write skills so probabilistic agents execute the same **process** every run rather than guessing at an outcome.

### 6 Core Principles
1. **Encode process, not output:** use ASCII decision trees so every run walks the same branches:
   ```text
   Is the element entering or exiting the viewport?
   +-- Yes -> ease-out
   +-- No
       +-- Moving/morphing on screen? -> ease-in-out
       +-- Hover change? -> ease
       +-- Constant motion? -> linear
       +-- Default -> ease-out
   ```
2. **Pair non-obvious rules with why:** bare rules get applied blindly or break on edge cases; reasoning lets the agent generalize accurately:
   - *Bad:* `Start scale animations from 0.95.`
   - *Good:* `Start scale animations from 0.95, not 0. Elements appearing from nothing feel unnatural; real objects always have a visible shape.`
3. **Be strict; ban hedge words:** eliminate `"reasonably"`, `"tasteful"`, `"where appropriate"`, `"try to avoid"`. Anchor behavior with numbers, `"always"`, `"never"`, `"strict"`:
   - *Bad:* `Try to keep animations reasonably short. Use tasteful easing curves where appropriate.`
   - *Good:* `UI animations stay under 300ms. Exit animations are ~20% faster than entrances. Larger elements animate slower than smaller ones.`
4. **Every line must earn its place:** delete explanations of things the agent already knows (what CSS transforms or modals are); extra prose dilutes attention.
5. **Keep skills focused:** one aspect per skill (animation, typography, layout) beats one do-everything monolith.
6. **Test with line-ablation:** run a real task with and without a candidate line and compare outputs.

### 6 Common Mistakes
1. Describing outcomes instead of process (`"feel smooth"` vs a decision tree).
2. Rules without reasoning (`why`).
3. Hedge words (`"reasonably"`, `"tasteful"`, `"where appropriate"`, `"try to avoid"`).
4. Explaining baseline concepts the model already knows.
5. One giant do-everything skill spreading attention thin.
6. Shipping untested without running real tasks.

### 6-Item Pre-Ship Checklist
- [ ] Rules are decision procedures the agent walks identically every run.
- [ ] Every non-obvious rule states its `why`.
- [ ] Zero hedge words; constraints are numeric or absolute (`always`/`never`).
- [ ] Every line changes agent behavior (baseline explanations deleted).
- [ ] Skill covers one focused aspect.
- [ ] Verified by running tasks with and without key lines.
