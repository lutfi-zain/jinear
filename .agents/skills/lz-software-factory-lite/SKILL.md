---
name: lz-software-factory-lite
description: >
  End-to-end greenfield Software Factory workflow across 8 engineering pillars with
  non-linear gap-filling, a per-pillar research and specialist gate that runs every time a
  pillar activates, interactive file:// HTML Decision Boards, OpenTelemetry-native
  observability stack selection, a Cloudflare Workers/Pages track, and per-phase contract
  docs and ADRs. Use when planning or building a greenfield app, drafting a PRD or
  information architecture, setting up a design system, authoring ARCHITECTURE.md or
  UML/ERD models, generating an interactive HTML decision board, choosing an observability
  stack, auditing production foundations, handing a prototype into OpenSpec, or when the
  user says "/lz-software-factory-lite", "plan greenfield app", "8 pillars architecture",
  "PRD and information architecture", "interactive decision board", or "software
  factory lite".
license: MIT
metadata:
  author: lutfi-zain
  version: "1.1.0"
compatibility: "Designed for Antigravity, Claude Code, Codex, Pi, OpenCode, and any agent supporting the Agent Skills v1 specification. Uses Python 3.9+ stdlib for JSON validation and static file:// HTML assembly."
---

# LZ Software Factory Lite

A structured greenfield engineering workflow spanning 8 software production pillars. It inspects decisions already locked in your repository, clarifies only unresolved trade-offs, gates every pillar through a live research and specialist check before any contract or code is written, presents interactive multi-step browser Decision Boards without starting a local HTTP server, and produces concrete architecture specs, ADRs, and verification tests alongside vertical-slice implementation.

## When to Use

- Turning a new product concept or MVP into verified requirements, data models, UI tokens, observability contracts, and security boundaries before generating boilerplate.
- Entering mid-stream with existing stack commitments (for example React and PostgreSQL already chosen) and closing missing pillars such as design tokens, row-level tenant isolation, OpenTelemetry tracing, tests, or deployment ops.
- Establishing clear PRD and Information Architecture boundaries (goals, roles, MVP cut lines, sitemap vs visible navigation, domain entities, and ubiquitous vocabulary).
- Reviewing whether an existing prototype meets production readiness across engineering, AppSec, observability, and deploy operations.
- Handing a verified prototype and spec set into OpenSpec before implementation starts.

## Inputs

- **Project Goal & Context:** Problem statement, target user personas, operational constraints, or an active repository path.
- **Target Language:** Match the user's conversation language (`en`, `id`, etc.) across all interview prompts, specs, ADRs, and Decision Board JSON (`lang` + `ui`).
- **Pre-Locked Decisions (Optional):** Any frameworks, databases, UI systems, auth mechanisms, or hosting providers already fixed.

## Output Structure

Write artifacts progressively into the active project repository as each pillar completes (skeleton templates live in `./assets/phase-outputs-template.md` and `./assets/adr-template.md`):

```text
docs/
├── PRD.md                      # Pillar 01: Goals, personas, MVP vs Phase 2 cut line, edge cases
├── IA.md                       # Pillar 01: Sitemap/routes, navigation hierarchy, screen mapping
├── ARCHITECTURE.md             # Pillar 03: Topology, SQL DDL, UML/sequence models, API contracts
├── DEPLOYMENT.md               # Pillar 08: Runtime packaging, TLS DNS, env vars, observability, rollback
└── adr/
    └── 0001-<decision>.md      # Conditional hard-to-reverse trade-off records
openspec/
├── specs/                      # Synced main specs (maintained across changes)
└── changes/<change-name>/
    ├── proposal.md             # Step 4.5 handoff: proposed change and carried Non-Goals
    ├── design.md               # Step 4.5 handoff: technical design of the change
    ├── specs/<capability>/spec.md # Step 4.5 handoff: capability deltas
    └── tasks.md                # Step 4.5 handoff: ordered implementation checklist
GLOSSARY.md                     # Pillar 01: Canonical domain terms (implementation-free)
DESIGN.md                       # Pillar 02: Perceptual OKLCH tokens, type scale, component rules
.factory/
├── research/
│   └── <pillar>.md             # Per-Pillar Research & Specialist Gate log (01 to 08)
├── decisions/
│   ├── <pillar>.decision-data.json # Validated Decision Board payload (user language)
│   └── index.html              # Standalone file:// HTML generated when choices are open
└── prototype/<slug>/           # Optional prototype workspace produced by lz-ui-factory
AGENTS.md                       # Pillar 08: Compact project rules, test commands, reference paths
```

## Process

Let `<SKILL_DIR>` be the directory containing this `SKILL.md` file whenever invoking scripts or reading assets from inside a target repository.

### Step 0: Greenfield Gap Matrix (Non-Linear Entry)

Inspect existing repository files (`package.json`, `pyproject.toml`, `wrangler.jsonc`, `docs/`, `DESIGN.md`, migrations, `.github/`) before asking questions. Classify all 8 Pillars:

| Pillar | Focus Area | Discovery Signal | Detailed Reference |
|---|---|---|---|
| `01` PRD & Information Architecture | Scope, roles, sitemap, entities, glossary | `docs/PRD.md`, `docs/IA.md`, `GLOSSARY.md` | `./references/01-prd-and-information-architecture.md` |
| `02` Design System & UI Craft | Perceptual tokens, type scale, components | `DESIGN.md`, token stylesheets, comps | `./references/02-design-system-and-ui-craft.md` |
| `03` System Architecture, Data Model & UML | Topology, SQL DDL, UML flows, API, ADRs | `docs/ARCHITECTURE.md`, schema DDL, `docs/adr/` | `./references/03-architecture-data-and-uml.md` |
| `04` Backend Resilience & Seams | Deep seams, DB tx hygiene, timeouts, DTOs | API handlers, domain modules, clients | `./references/04-backend-resilience-and-seams.md` |
| `05` Frontend Craft & State Integrity | Waterfalls, state split, motion, a11y, `data-track` | UI routes, forms, hooks, loading/error states | `./references/05-frontend-craft-and-state.md` |
| `06` Security, Tenant Isolation & AppSec | Auth, IDOR/RLS/D1 scoping, SSRF, CSP, PII redaction | Auth middleware, RLS policies, query-builder seam, `.env.example` | `./references/06-security-isolation-and-appsec.md` |
| `07` Observability, Testing & CI/CD | OTel traces + logs, frontend errors, product funnels, TDD, CI | OTel setup, `traceparent` handling, `data-track` events, tests, workflows | `./references/07-observability-testing-and-cicd.md` |
| `08` Infrastructure, Deployment & Living Docs | VPS/Docker and Cloudflare Workers/Pages deploy, rollback, `AGENTS.md` | `Dockerfile`/compose or `wrangler.jsonc`, `docs/DEPLOYMENT.md`, `AGENTS.md` | `./references/08-deploy-ops-and-living-docs.md` |

Mark each pillar `[LOCKED]`, `[PARTIAL]`, or `[OPEN]`. Respect locked decisions, verify compatibility across pillars, and route directly to the highest-priority `[OPEN]` or `[PARTIAL]` pillar needed for the task.

### Step 1: Frontier Clarification Interview

Read `./references/01-prd-and-information-architecture.md` when Pillar 01 is open or partial. Map unresolved product, domain, and compliance questions into a dependency tree before proposing libraries:
- Ask only resolved-frontier questions whose prerequisites are settled, proposing a concrete recommendation for each branch.
- Read codebase and filesystem facts yourself; reserve questions strictly for human product, business, and risk decisions.
- Surface ambiguities explicitly rather than guessing features, metrics, or columns.

### Step 2: Per-Pillar Research & Specialist Gate

Version 1.1 runs this gate **every time a pillar moves from `[LOCKED]`/`[PARTIAL]`/`[OPEN]` into active work**, not once at the start of the project. A pillar is not allowed to produce a contract, spec, or code until its gate has run in the current session and its log exists. Repeat the gate for Pillar 02 after Pillar 01 output changes, for Pillar 06 after the schema changes, and so on; a lock from an earlier session is not a research result.

For any pillar `01` to `08`, run all three steps:

1. **Live primary research scoped to the pillar AND the product type.** Query official documentation, standards, or vendor limits that govern this pillar for this kind of product (for example: Cloudflare D1 storage and query limits for a serverless SaaS on Pillar 03; OTel Semantic Conventions and W3C Trace Context for Pillar 07 on a microservice product; WCAG 2.2 for Pillar 02 on a public portal). Record exact verified `https://` URLs. Pillar-level source families and product-type triggers are listed in the matrix inside `./references/research-and-comparisons.md`.
2. **Specialist skill and MCP availability check.** Before writing judgment calls, check whether a specialist skill or connected MCP covers this pillar and use it when present. Concrete examples per pillar:
   - `01`: `lz-ui-factory`, `domain-modeling`.
   - `02`: `lz-ui-factory`, `doop-design`, `figcraft`, `impeccable`, `antislop-ui` (plus `design-taste-frontend` or `frontend-design` when shape rather than component is open).
   - `03`: official DB/edge docs plus `figcraft` or `codebase-memory` to map the existing model.
   - `04`: `codebase-design` plus the official ORM/query-builder docs.
   - `05`: `lz-ui-factory`, `modern-web-guidance`, `web-design-guidelines`, `agent-browser`.
   - `06`: advisory sources (OSV, GitHub Advisory Database, vendor CVE feeds) plus `npm audit` / `pip-audit` output on real lockfiles.
   - `07`: `tdd`, `agent-browser`, plus official observability stack docs (OTel, Cloudflare observability, Grafana stack).
   - `08`: `openspec-propose` and its siblings for Step 4.5 spec handoff alongside Pillar 08 living docs, `writing-for-agents` for `AGENTS.md`.
3. **No contract from memory.** Writing a contract, spec, schema, deployment runbook, or code **solely from memory or from this skill's static text is forbidden** when the governing official documentation has not been checked. If the skill text and the live docs disagree, the live docs win and the divergence is recorded.

**Evidence the gate must produce.** Each completed pillar writes `.factory/research/<pillar>.md` (reuse the pillar number as the filename, for example `.factory/research/07.md`) before its contract is marked done. The file holds a `Research log` with:
- The questions the gate had to answer for this pillar and product type.
- Each official source consulted with its verified URL and the date checked (`YYYY-MM-DD`).
- The specialist skill or MCP used, or an explicit reason none applied.
- Any decision changed because live docs contradicted this skill's static text.
- An explicit `Gap:` line when web access is unavailable, the source was unreachable, or a limit could not be verified.

When the environment has no web access, the gate still runs: record the `Gap:` line, cite only locally verifiable facts (lockfiles, `wrangler --version`, installed package versions), and mark every guess in the contract prose as unverified. Never invent a deep documentation URL from memory. The Decision Board JSON `docs[].url` field must still hold a real verified URL; if no URL was verified, omit the option rather than fabricate one.

### Step 3: Interactive `file://` Decision Board (Zero HTTP Server)

Whenever an active pillar presents open architectural or library trade-offs (`single` primary choice chained into compatible supporting libraries or multi-criteria evaluation):
1. Read `./references/decision-board-contract.md` and inspect `./assets/decision-contract.schema.json`.
2. Author `.factory/decisions/<pillar>.decision-data.json` strictly in the user's language (`lang` + all required `ui` keys), including beginner explanations, PRD fit rationale, verified doc URLs from the Step 2 log, and heuristic trade-off sections (`positive` / `negative`). Whenever Pillar 07 is active, include at least three dedicated Decision Board steps (trace and log backend, frontend error capture, and product analytics) matching single-choice step semantics; these choices are not implied by the framework or database choice.
3. Validate the JSON AND generate `.factory/decisions/index.html` using the zero-server Python CLI (it auto-locates `<SKILL_DIR>/assets/decision-board-fui.html` relative to the script):

```bash
python3 "<SKILL_DIR>/scripts/validate_decision_json.py" \
  .factory/decisions/<pillar>.decision-data.json \
  --out .factory/decisions/index.html
```

4. If the user has direct local filesystem browser access, share the clickable `file://` path to `.factory/decisions/index.html` so they can inspect options, lock selections across steps, click **Copy Prompt**, and paste `[FACTORY_DECISION]` back into chat. In headless/remote SSH sessions where local `file://` browser access is unavailable, offer the same choice matrix directly as compact Markdown options with official URLs so decisions stay unblocked.

### Step 4: Contract Specs & Conditional ADRs

Before generating application boilerplate for open pillars:
- Produce `docs/PRD.md`, `docs/IA.md`, and `GLOSSARY.md` following `./references/01-prd-and-information-architecture.md`.
- Produce `DESIGN.md` following `./references/02-design-system-and-ui-craft.md`, derived from a verified UI reference rather than invented in a vacuum.
- Produce `docs/ARCHITECTURE.md` following `./references/03-architecture-data-and-uml.md` and instantiate skeleton sections from `./assets/phase-outputs-template.md`, including the `Observability & Analytics Stack Decision` section whenever Pillar 07 is active.
- Create numbered ADRs under `docs/adr/` using `./assets/adr-template.md` only when a decision meets all 3 ADR triggers in `./references/03-architecture-data-and-uml.md`.
- Every contract file that lands links its pillar's `.factory/research/<pillar>.md` from a `Research log` line so the evidence travels with the spec.

### Step 4.5: Prototype Validation & Spec Handoff (optional, required when the UI flow is unproven)

Run this step when the product has a multi-screen journey that has not been rendered or walked through, when roles and recovery states are still argued in prose, or when the implementation will be large enough that a wrong flow is expensive to unwind. Skip it only when the flow is already proven by an existing, tested UI or the user explicitly accepts the risk.

Order:
1. Confirm the contract inputs exist and are current: `docs/PRD.md`, `docs/IA.md`, `DESIGN.md` (authored in Pillar 02, or provisional tokens ready to be promoted from `lz-ui-factory` when prototype-first), `docs/ARCHITECTURE.md`.
2. Invoke `/lz-ui-factory` with those documents. It freezes `scope.json` (the approved included product page inventory `{id, role, route, states}` with 1:1 parity against rendered pages), records exclusions with authority and reason in `brief.md`, renders real frames (offline board or a connected FigCraft/Figma/Doop canvas), and exercises each page's default/resting view plus required recovery/async states (`empty`, `loading`, `error`, or justified `exceptions`) at desktop and `390px` mobile.
3. Feed the verified prototype back into the contracts: update `docs/IA.md` routes and promote the verified tokens and component contracts into `DESIGN.md` from what the prototype actually proves, not from the original assumption, before locking the handoff.
4. Invoke `/openspec-propose` using the contracts plus the prototype output. This scaffolds change artifacts under `openspec/changes/<change-name>/` (`proposal.md`, `design.md`, `specs/<capability>/spec.md`, and `tasks.md`), while `openspec/specs/` holds synced main specs.
5. Every `Out-of-Scope` / `Non-Goals` entry and excluded surface (with authority and reason) from `docs/PRD.md` and the prototype `brief.md` is copied verbatim into `openspec/changes/<change-name>/proposal.md` Non-Goals, with the same id or slug, so deferred scope cannot silently return during build.

Handoff artifacts to name explicitly in the final report:

| Artifact | Produced by | What it proves |
|---|---|---|
| `scope.json` | `lz-ui-factory` | Frozen approved included product page inventory (`{id, role, route, states}`) with 1:1 parity against rendered pages |
| `brief.md` | `lz-ui-factory` | Prototype decision brief holding Non-Goals / excluded surfaces with authority and reason alongside `docs/PRD.md` |
| Prototype frames and board | `lz-ui-factory` | The primary journey, alternates, default/resting views, and recovery states (`empty`, `loading`, `error`, or justified `exceptions`) actually render |
| `openspec/changes/<change-name>/proposal.md` | `openspec-propose` | Proposed change, rationale, and Non-Goals / excluded surfaces carried over from `docs/PRD.md` and `brief.md` |
| `openspec/changes/<change-name>/design.md` | `openspec-propose` | Technical design tied to `docs/ARCHITECTURE.md` |
| `openspec/changes/<change-name>/specs/<capability>/spec.md` | `openspec-propose` | Capability requirements the build must satisfy (synced to `openspec/specs/` once archived) |
| `openspec/changes/<change-name>/tasks.md` | `openspec-propose` | Ordered implementation checklist for Step 5 |

If `lz-ui-factory` or `openspec-propose` is unavailable in the environment, record that as a `Gap:` in the relevant pillar research log (`.factory/research/<pillar>.md`, specifically `.factory/research/02.md` for prototype/canvas tooling and `.factory/research/08.md` for OpenSpec workflow handoff) and name the missing handoff in the final report instead of simulating either tool's output.

### Step 5: Vertical-Slice Build, Hardening & Living Docs

Load only the pillar reference file required for the active build step (`04` through `08`) and implement features as end-to-end vertical slices:
1. Define public module seams (`04`), write failing tests from independent worked expectations (`07`), implement minimal code inside the seam, and verify green.
2. Build accessible responsive views (`05`) using `lz-ui-factory` for primitive selection, optical typography, motion choreography, and `390px` mobile craft, verified at both desktop (`1440x900`) and mobile (`390x844`) with zero horizontal overflow, verified contrast, zero console errors, and `data-track` attributes attached as each component is created, then run the `lz-ui-factory` UI/motion diff review and pre-release sweep across all applicable routes.
3. Wire the three observability streams selected by the Pillar 07 Decision Board (`07`), then enforce AppSec boundaries (`06`), CI checks (`07`), deployment plus observability verification and expand-contract rollouts (`docs/DEPLOYMENT.md`), and concise repository rules (`AGENTS.md`) (`08`).

## Critical Rules

- **Research gate before every pillar:** Run Step 2 every time a pillar activates, including within the same session after an earlier pillar changes its inputs. No contract, spec, or code from memory when official documentation was not checked.
- **Log the evidence:** Each completed pillar writes `.factory/research/<pillar>.md` with questions, verified official URLs, check date, specialist skill or MCP used, and any `Gap:` line. A missing log means the pillar is not done.
- **Verify before recommending:** Record exact verified `https://` URLs in Decision Board JSON; disclose offline gaps plainly rather than guessing URLs or versions.
- **Standalone zero-server Decision Boards:** Never start a background HTTP server to preview a Decision Board; assemble `.factory/decisions/index.html` via `<SKILL_DIR>/scripts/validate_decision_json.py --out` so `file://` loads without CORS errors.
- **Language parity:** Match the user's conversation language (`lang`) across every `ui` label, card explanation, tooltip, spec, and ADR.
- **Spec contracts before implementation:** Lock open PRD, IA, data schema, and user stack selections before scaffolding full feature code unless the user explicitly directs skipping planning to execute a later pillar. When the UI flow is unproven, pass through Step 4.5 before Step 5.
- **Evidence-grounded writing:** Include only verified metrics, authentic domain examples, and plain ASCII punctuation (zero em-dash `U+2014` or en-dash `U+2013`, enforced by the validator).
- **Load references on demand:** Read only the pillar reference (`./references/01-*.md` to `./references/08-*.md`) active for the current step.

## References & Assets Index

- `./references/01-prd-and-information-architecture.md` - PRD cut lines, Sitemap vs Navigation, entity dictionary, `GLOSSARY.md`
- `./references/02-design-system-and-ui-craft.md` - `DESIGN.md` from verified references, OKLCH contrast, type scale, component contracts, anti-slop gates
- `./references/03-architecture-data-and-uml.md` - Topology heuristics, PostgreSQL and D1/SQLite DDL rules, tenant isolation parity, 5 UML views, ADR triggers
- `./references/04-backend-resilience-and-seams.md` - Deep modules, DB transactions, outbox, idempotency, DTOs
- `./references/05-frontend-craft-and-state.md` - Parallel loaders, state split, abort/lock safety, motion, `data-track` contract, `390px` touch floors
- `./references/06-security-isolation-and-appsec.md` - Auth/CSRF/CSP, tenant IDOR with RLS and D1 query-builder parity, SSRF IP pinning, upload and log hygiene
- `./references/07-observability-testing-and-cicd.md` - Three-stream OTel-native observability, frontend source maps, product funnels, stack decision matrix, seam TDD, CI gates
- `./references/08-deploy-ops-and-living-docs.md` - VPS/Docker and Cloudflare Workers/Pages deploy, observability wiring, rollback, expand-contract, `AGENTS.md`
- `./references/decision-board-contract.md` - Multi-step JSON payload guide and zero-server CLI usage
- `./references/research-and-comparisons.md` - Per-pillar research matrix, live docs verification protocol, offline fallback, comparison rubric
- `./assets/decision-board-fui.html` - Zero-dependency HUD/FUI interactive Decision Selector template
- `./assets/decision-contract.schema.json` - Formal JSON Schema (`1.0.0`) for Decision Selector configurations
- `./assets/decision-data.example.json` - Validated 2-step example configuration (`single` -> conditional `multiple`)
- `./assets/phase-outputs-template.md` - Deliverable skeleton sections across Pillars 01 to 08 with observability and deployment skeletons
- `./assets/adr-template.md` - Lightweight Architecture Decision Record template
- `./scripts/validate_decision_json.py` - Zero-dependency JSON contract validator and static `index.html` assembler

## Changelog

- `1.1.0`: Step 2 became `Per-Pillar Research & Specialist Gate` running on every pillar activation with a mandatory `.factory/research/<pillar>.md` log; added the per-pillar research matrix; rewrote Pillar 07 as three OTel-native streams (backend traces, frontend errors with source maps, product funnels) plus conditional LLM spans and a stack decision matrix; added a Cloudflare Workers/Pages track to Pillar 08; added D1/SQLite tenant-isolation parity to Pillars 03 and 06; linked `DESIGN.md` and `data-track` to verified prototype references in Pillars 02 and 05; added Step 4.5 for prototype validation and OpenSpec handoff.
- `1.0.0`: Initial 8-pillar workflow with the zero-server Decision Board.
