<div align="center">

# lz-software-factory-lite

**Non-Linear 8-Pillar Greenfield Planning, Architecture, and Verification Skill**

[![Agent Skill Spec](https://img.shields.io/badge/Agent_Skill-v1.1.0-09090B?style=for-the-badge)](https://agentskills.io/specification)
[![Validate CI](https://img.shields.io/github/actions/workflow/status/lutfi-zain/lz-skills/validate.yml?branch=main&style=for-the-badge&logo=githubactions&label=CI)](https://github.com/lutfi-zain/lz-skills/actions/workflows/validate.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-F2F4F6?style=for-the-badge)](https://github.com/lutfi-zain/lz-skills/blob/main/LICENSE)
[![Zero Server CLI](https://img.shields.io/badge/Decision_Board-Zero_Server-EB5A36?style=for-the-badge)](#interactive-decision-board)

[![Python 3.9+](https://img.shields.io/badge/Python-3.9%2B_Stdlib-3776AB?style=flat-square&logo=python&logoColor=white)](#cli-usage)
[![8 Pillars](https://img.shields.io/badge/Coverage-8_Engineering_Pillars-1C1D21?style=flat-square)](#pillar-reference-map)
[![OWASP ASVS](https://img.shields.io/badge/Security-OWASP_ASVS_Defaults-141517?style=flat-square)](#pillar-reference-map)
[![WCAG AA](https://img.shields.io/badge/UI_Contrast-WCAG_2.1_AA-09090B?style=flat-square)](#pillar-reference-map)

</div>

---

## Why this skill exists

Default coding-agent prompts jump straight into scaffolding UI panels or installing dependencies while leaving entity boundaries, foreign-key indexes, row-level security, loading thresholds, and logging strategy unaddressed. Heavy enterprise processes slow small builds down, so this skill packs the concrete contracts required to plan, build, and verify a production web application.

The workflow is non-linear. If you already chose Next.js and PostgreSQL, the opening workspace scan marks those choices as locked and routes straight into the open pillars (`DESIGN.md`, RLS policies, structured logs, tests, or deployment).

## How the workflow runs

```mermaid
flowchart LR
    G["0. Gap Scan"] --> I["1. Frontier Interview"]
    I --> R["2. Per-Pillar Research & Specialist Gate"]
    R --> D["3. file:// Decision Board"]
    D --> C["4. Contract Docs & ADRs"]
    C --> P["4.5. Prototype & OpenSpec Handoff"]
    P --> B["5. Vertical-Slice Build & Ops"]

    style G fill:#09090B,stroke:#F2F4F6,color:#F2F4F6
    style D fill:#141517,stroke:#EB5A36,color:#F2F4F6
    style B fill:#1C1D21,stroke:#F2F4F6,color:#F2F4F6
    style P fill:#141517,stroke:#EB5A36,color:#F2F4F6
```

In Step 2 (Pillars `01`, `02`, `05`), Step 4.5, and Step 5, `lz-software-factory-lite` pairs with `lz-ui-factory` (`/lz-ui-factory`) to freeze `scope.json` and `WORK/brief.md` before `/openspec-propose`, promote verified prototype tokens into `DESIGN.md`, guide accessible primitive selection and motion choreography, and close with the `390px` mobile and pre-release sweep.

## File Layout

```text
lz-software-factory-lite/
├── SKILL.md                                     # Core router and step workflow
├── README.md                                    # Skill documentation and research map
├── assets/
│   ├── decision-board-fui.html                  # Zero-dependency HTML Decision Selector template
│   ├── decision-contract.schema.json            # Formal JSON Schema v1.0.0
│   ├── decision-data.example.json               # Example 2-step multi-select payload
│   ├── phase-outputs-template.md                # Deliverable manifest across all 8 pillars
│   └── adr-template.md                          # Conditional ADR template
├── references/
│   ├── 01-prd-and-information-architecture.md   # PRD cut line, Sitemap vs Nav, entities, glossary
│   ├── 02-design-system-and-ui-craft.md         # OKLCH contrast, type scale, component boundaries
│   ├── 03-architecture-data-and-uml.md          # Topology, Postgres/D1 DDL & tenant parity, 5 UML views
│   ├── 04-backend-resilience-and-seams.md       # Deep modules, outbox, retries, DTOs, body caps
│   ├── 05-frontend-craft-and-state.md           # Waterfalls, abort/lock, data-track, 390px touch floor
│   ├── 06-security-isolation-and-appsec.md      # Auth/CSP/CORS, RLS & D1 tenant seam, SSRF, masked PII
│   ├── 07-observability-testing-and-cicd.md     # 3-stream OTel observability, funnels, seam TDD, CI
│   ├── 08-deploy-ops-and-living-docs.md         # VPS/Docker and Cloudflare Workers tracks, rollback
│   ├── decision-board-contract.md               # Authoring guide for multi-step JSON boards
│   └── research-and-comparisons.md              # Per-pillar research matrix, docs verification rules
└── scripts/
    ├── validate_decision_json.py                # CLI validator and static HTML assembler
    ├── test_validate_decision_json.py           # Decision Board CLI unittest suite
    └── test_skill_packaging.py                  # Version, research matrix, and dash hygiene tests
```

## Pillar Reference Map

| Pillar | Primary Artifact | Key Invariants Enforced |
|---|---|---|
| **01. PRD & Information Architecture** | `docs/PRD.md`, `docs/IA.md`, `GLOSSARY.md` | Hard MVP vs Phase 2 cut line, Sitemap separated from Navigation, canonical domain terms |
| **02. Design System & UI Craft** | `DESIGN.md` | Derived from a verified UI reference, OKLCH contrast tokens, 5-step type scale, tabular numerals, `whenNotToUse`, `forced-colors` |
| **03. System Architecture, Data Model & UML** | `docs/ARCHITECTURE.md`, `docs/adr/` | Integer/numeric currency, explicit FK indexes, `lock_timeout`, tenant isolation for PostgreSQL RLS and D1/SQLite, 5 UML diagrams |
| **04. Backend Resilience & Seams** | Backend domain & API modules | Zero HTTP calls inside DB transactions, outbox, scoped idempotency, request size caps |
| **05. Frontend Craft & State Integrity** | Responsive views & form flows | `Promise.all` + `AbortController`, submit locks, `>400ms` skeletons, `>=44px` / `>=16px` mobile, `data-track` at component creation |
| **06. Security, Tenant Isolation & AppSec** | Auth middleware, RLS SQL or tenant query seam, `.env.example` | `Argon2id`/CSRF/CSP/CORS, `FORCE RLS` or D1/SQLite seam parity, SSRF IP pinning, masked log PII |
| **07. Observability, Testing & CI/CD** | OTel traces and logs, error reporter, analytics, tests, `.github/workflows/` | Three OTel-native streams with `traceparent` correlation, private source maps, `objek-aksi` funnels with PII rules, stack decision matrix, seam TDD, observability smoke test |
| **08. Infrastructure, Deployment & Living Docs** | `docs/DEPLOYMENT.md`, `AGENTS.md` | VPS/Docker track with `SIGTERM` drain, Cloudflare Workers/Pages track with `wrangler.jsonc`, `wrangler rollback`, expand-contract rollouts, backup restore drills |

## Interactive Decision Board

When a pillar offers architectural or library alternatives, the agent translates options and verified official links into JSON using your conversation language and assembles `.factory/decisions/index.html`:

<p align="center">
  <img src="https://raw.githubusercontent.com/lutfi-zain/lz-skills/main/.github/assets/decision-board-preview.png" alt="Interactive HTML Decision Selector preview showing hover focus blur and heuristic trade-off card" width="840" />
</p>

### CLI Usage

`validate_decision_json.py` runs strictly as a local CLI tool with zero HTTP server and automatically locates `<SKILL_DIR>/assets/decision-board-fui.html` relative to itself:

```bash
# 1. Validate JSON strictly (exits 0 on pass, 1 on schema/URL/typography failure)
python3 "<SKILL_DIR>/scripts/validate_decision_json.py" \
  .factory/decisions/stack.decision-data.json

# 2. Validate and emit standalone .factory/decisions/index.html ready for file://
python3 "<SKILL_DIR>/scripts/validate_decision_json.py" \
  .factory/decisions/stack.decision-data.json \
  --out .factory/decisions/index.html
```

## Local Verification

```bash
python3 -m unittest discover -s skills/lz-software-factory-lite/scripts -p "test_*.py" -v
```

## Engineering References

| Source | Focus Area | How Applied |
|---|---|---|
| [Agent Skills Specification v1](https://agentskills.io/specification) | Skill packaging | Frontmatter constraints, progressive disclosure, one-level asset layout |
| [OpenSpec](https://github.com/Fission-AI/OpenSpec) | Spec-driven workflow | Explicit requirements, delta clarity, planning-before-code discipline |
| [Martin Fowler, Refactoring](https://refactoring.com/catalog/) | Modularity & seams | Deep module interfaces, boundary DTOs, removing primitive obsession |
| [Markus Winand, Use The Index, Luke!](https://use-the-index-luke.com/) | SQL indexing | SARGable range predicates and explicit foreign-key indexing |
| [PostgreSQL Wiki, Don't Do This](https://wiki.postgresql.org/wiki/Don't_Do_This) | Relational storage | Avoiding unbounded lock escalation and unguarded `ALTER TABLE` locks |
| [Michael Nygard, Release It!](https://pragprog.com/titles/mnee2/release-it-second-edition/) | Backend stability | Explicit network timeouts, jittered retries, separating DB locks from HTTP I/O |
| [OWASP ASVS v4.0](https://owasp.org/www-project-application-security-verification-standard/) | AppSec baseline | Auth/CSRF/CSP, IDOR & RLS isolation, SSRF IP pinning, PII log redaction |
| [WCAG 2.1 Guidelines](https://www.w3.org/TR/WCAG21/) | UI accessibility | Contrast ratios (`4.5:1` / `3:1`), keyboard operability, touch target sizing |
| [OpenTelemetry Semantic Conventions](https://opentelemetry.io/docs/specs/semconv/) | Observability | Stable attribute names for HTTP, service, error, exception, and GenAI spans |
| [W3C Trace Context](https://www.w3.org/TR/trace-context/) | Distributed tracing | `traceparent` and `tracestate` propagation between frontend and backend |
| [Cloudflare Workers observability](https://developers.cloudflare.com/workers/observability/) | Edge runtime | Workers Logs, Workers Traces, OTLP export, source maps |
| [Cloudflare D1 limits](https://developers.cloudflare.com/d1/platform/limits/) | Edge database | Storage, statement, parameter, and throughput limits that shape schema design |

## License

[MIT License](https://github.com/lutfi-zain/lz-skills/blob/main/LICENSE)
