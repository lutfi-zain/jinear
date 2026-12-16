# Decision Board Contract & Zero-Server Workflow

Use `<SKILL_DIR>/assets/decision-board-fui.html` alongside `<SKILL_DIR>/scripts/validate_decision_json.py` whenever a pillar presents non-trivial architectural choices, database trade-offs, or stack selections.

## Why It Exists

Asking users to choose complex stacks through walls of terminal text hides trade-offs and official reference docs. Meanwhile, `fetch('./decision-data.json')` fails under browser CORS on `file://` URLs. To eliminate manual HTTP server setup completely:
1. Agent generates structured `.factory/decisions/<pillar>.decision-data.json` containing the user's exact conversation language.
2. `validate_decision_json.py` validates every contract rule AND (when `--out` is passed) embeds the JSON payload directly into `<script id="decision-data" type="application/json">` inside its auto-detected `<SKILL_DIR>/assets/decision-board-fui.html` template.
3. User opens `.factory/decisions/index.html` via `file://`, explores trade-offs and official links, locks choices across steps, clicks **Copy Prompt**, and pastes `[FACTORY_DECISION]` back into the agent session.

## CLI Commands (Zero HTTP Server)

```bash
# Validate JSON only (prints errors/warnings, writes nothing)
python3 "<SKILL_DIR>/scripts/validate_decision_json.py" \
  .factory/decisions/<pillar>.decision-data.json

# Validate AND emit standalone HTML ready for direct file:// opening
python3 "<SKILL_DIR>/scripts/validate_decision_json.py" \
  .factory/decisions/<pillar>.decision-data.json \
  --out .factory/decisions/index.html
```

Always check exit code `0`. If validation fails, `--out` is never written. Fix reported schema, URL, ID, cardinality, or typography errors first and re-run.

## Key JSON Schema Rules (`schemaVersion: "1.0.0"`)

Inspect `<SKILL_DIR>/assets/decision-contract.schema.json` and `<SKILL_DIR>/assets/decision-data.example.json` for concrete field definitions:
- **Top-level Metadata & Language:** Supply `schemaVersion: "1.0.0"`, `lang` (`>= 2` chars, e.g. `"en"`, `"id"`), and `meta` (`brandBadge`, `pillarCode`, `pillarName`, `project`, `pageTitle`).
- **Complete 51-Key `ui` Dictionary:** Translate every required `ui` string into the user's language (`lang`; plus optional `ui.pageTitle` override). The validator enforces all `51` keys:
  - Navigation & Step Controls: `navAria`, `btnDetail`, `btnSelectSingle`, `btnSelectedSingle`, `btnToggleOn`, `btnToggleOff`, `btnPrevStep`, `btnNextStep`
  - Badges & Status Labels: `recFlag`, `libRecFlag`, `statusSelected`, `statusReady`, `statusActiveSingle`, `selectionSingleBadge`, `selectionMultipleBadge`
  - Summary Dock & Notes: `summaryKicker`, `noneSelected`, `notePlaceholder`, `noteAria`, `selectedCountWord`, `noNotesWord`
  - Prompt Copy & Drawer: `btnCopy`, `btnCopied`, `btnCopyFallback`, `previewOpen`, `previewClose`, `copyReady`, `copyBlocked`, `toastCopied`, `emptyStepPrompt`, `promptIntro`, `promptNotesLabel`, `promptOutro`
  - Tooltips & Inspector Modal: `heuristicButton`, `heuristicAria`, `heuristicKicker`, `modalKicker`, `modalWhat`, `modalFit`, `modalBestPractices`, `modalDocs`, `modalClose`, `modalCloseAria`, `modalConfirmSingle`, `modalConfirmMultiAdd`, `modalConfirmMultiKeep`
  - File Fallback & Empty Group: `loadTitle`, `loadSubtitle`, `loadButton`, `loadErrorPrefix`, `emptyGroupMessage`
- **Multi-Step Support (`steps[]`, `1..7` steps):**
  - `layoutCols`: `"auto"`, `"2"`, `"3"`, `2`, or `3` (`1`-column layout triggers automatically when an empty conditional group fallback renders).
  - `selectionMode: "single"` requires `minSelect` in `0..1`, `maxSelect: 1`, and at most one `defaultSelected: true` item. Setting `autoAdvanceOnSingleSelect: true` waits briefly (`380ms`) before advancing after a single choice.
  - `selectionMode: "multiple"` permits `minSelect: 0..len(items)` and `maxSelect: null` or integer `>= minSelect`. When `maxSelect` is reached, selecting another item evicts the oldest selection (`FIFO` order) rather than silently blocking.
- **Conditional Step Chaining (`dependsOn` + `itemGroups`):** Step 2+ may specify `"dependsOn": "<earlier_single_step_id>"` pointing to an earlier `"single"` step, and map **every** parent `item.id` (exact key parity, zero missing or unknown keys) inside `itemGroups` so choosing a primary architecture displays compatible libraries dynamically.
- **Per-Item Craft:**
  - `id`: kebab-case or snake_case slug (`^[a-z0-9][a-z0-9_-]*$`), unique inside its array.
  - `tags`: `0..5` concise chips (`<= 2` words each).
  - `meters`: `0..4` structured evaluation bars (`max: 1..5`, integer `value: 0..max`).
  - `tooltip`: hover/click/keyboard-pinnable card containing `1..4` sections (`tone`: `"positive" | "negative" | "neutral"`, optional `marker`, and concise `points`).
  - `description` & `fitRationale`: plain beginner explanation plus tie-in to locked PRD/pillar constraints.
  - `bestPractices`: actionable current engineering guidelines verified against official documentation.
  - `docs`: `>= 1` verified `http://` or `https://` documentation links (no whitespace or embedded credentials).
- **Strict Typography Rule:** Zero raw OR Unicode-escaped em-dash (`U+2014`) or en-dash (`U+2013`) anywhere inside JSON values (`--out` rejects both raw and escaped dashes).
