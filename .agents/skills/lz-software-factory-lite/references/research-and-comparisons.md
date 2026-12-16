# Live Official Docs Research & Comparison Protocol

Never rely solely on memorized defaults when presenting frameworks, SDKs, cloud runtimes, design systems, observability stacks, or deployment targets in greenfield projects. Package ecosystems ship breaking API shifts frequently (for example React Server Components boundaries, PostgreSQL defaults, Tailwind `@theme` v4 syntax, Cloudflare Workers compatibility dates, OpenTelemetry Semantic Convention renames, or framework router changes).

## 1. Mandatory Verification & Offline Fallback

Run this protocol for every pillar the moment it becomes active (see `Per-Pillar Research & Specialist Gate` in `SKILL.md`), not only for stack selection at the start of a project. Later pillars consume earlier pillar output, so research done for Pillar 01 does not cover Pillar 07.

Before finalizing options in prose or generating `.factory/decisions/<pillar>.decision-data.json`:
1. **Query Official Primary Sources:** Search current official documentation pages, release changelogs, standards, or package registry specs for every candidate you plan to list, scoped to both the pillar and the product type.
2. **Verify Cross-Pillar Compatibility:** Confirm each suggested UI library, schema validator, ORM, auth strategy, observability vendor, and runtime works coherently with pillars already marked `[LOCKED]` in Step 0.
3. **Record Verified URLs Only:** Populate every `docs[].url` field inside Decision Board JSON exclusively with canonical `https://` URLs verified during live research (or canonical repository/homepage URLs read directly from verified repository lockfiles/manifests).
4. **Write the Research Log:** Record the questions, the official sources with URLs, the date checked, and the specialist skill or MCP used into `.factory/research/<pillar>.md`. A missing log means the pillar is not complete.
5. **Offline / Airgapped Fallback:** When web lookup is disabled or blocked in the active session, do **not** fabricate deep documentation paths from memory. Disclose the offline gap explicitly to the user, add a `Gap:` line to `.factory/research/<pillar>.md`, mark unverified version/default notes clearly in prose (`docs/PRD.md` / Decision Board subtitle), and fall back to verified local repository manifests or concise terminal comparisons if safe canonical doc links are unavailable.

## 2. Mandatory Research Matrix Per Pillar

For each pillar, research what the product type actually imposes on it, not only what the library documentation says about itself. The right-hand column names the specialist skill or MCP to check before writing judgment calls.

| Pillar | What the research must answer for this product type | Trusted official sources | Specialist skill / MCP to check |
|---|---|---|---|
| **01** PRD & Information Architecture | Regulatory and domain vocabulary the product must use (health, finance, education, logistics onboarding terms); required notices, record retention, or consent categories that shape entities and states; jurisdiction-specific naming or privacy obligations that change the MVP cut line | Official regulator and standards bodies for the domain (for example W3C, IETF RFCs, regional data-protection regulator, sector regulator guidance), plus the product's own existing PRD and route inventory | `lz-ui-factory`, `domain-modeling`, `grilling` |
| **02** Design System & UI Craft | Accessibility conformance target (WCAG 2.1 AA vs 2.2 AA), CSS feature support per target browser, font licensing, contrast and forced-colors behavior, component library version and theme API | W3C WCAG and CSS specifications, MDN compatibility data, the chosen component library's official docs and release notes | `lz-ui-factory`, `doop-design`, `figcraft`, `impeccable`, `antislop-ui`, `design-taste-frontend`, `frontend-design` |
| **03** System Architecture, Data Model & UML | Engine version limits (storage, row size, statement size, parameter count), dialect differences (PostgreSQL vs D1/SQLite), edge CPU, memory and wall-time budgets, regional placement and data residency, transaction and concurrency model | PostgreSQL documentation, SQLite and Cloudflare D1 documentation, Cloudflare Workers limits, managed database vendor docs, IETF RFCs for transport | `figcraft`, `codebase-memory`, official ORM migration docs |
| **04** Backend Resilience & Seams | ORM or query-builder transaction API and pooling behavior, driver timeout and retry defaults, queue or outbox guarantees, body size caps per runtime | Official ORM documentation, database driver docs, queue vendor docs, platform request limits | `codebase-design`, official ORM and driver docs, `codebase-memory` |
| **05** Frontend Craft & State Integrity | Baseline browser support level, framework data-loading and error-boundary contracts, `AbortController` support in target runtimes, touch and viewport behavior, telemetry hook lifecycle | MDN, framework official docs (React, Next.js, Vue, Svelte, Astro), browser vendor compatibility tables | `lz-ui-factory`, `modern-web-guidance`, `web-design-guidelines`, `agent-browser`, `frontend-design` |
| **06** Security, Tenant Isolation & AppSec | RLS availability per engine, password hashing defaults, cookie and CSRF behavior in the framework, CSP directive support, active CVEs and advisory severity, audit output on real lockfiles | OWASP ASVS and Top 10, PostgreSQL RLS docs, SQLite/D1 docs, OSV, GitHub Advisory Database, vendor security advisories, `npm audit` / `pip-audit` output | Advisory sources plus `npm audit` / `pip-audit`, `agent-browser` for header verification |
| **07** Observability, Testing & CI/CD | Trace and log pipeline per runtime (native, collector, vendor), OTel Semantic Convention attribute names and stability, W3C Trace Context propagation format, source map handling, product analytics quota and event limits, sampling and retention | OpenTelemetry specifications and Semantic Conventions, W3C Trace Context, Cloudflare Workers observability docs, Grafana/Prometheus/Loki docs, Umami and PostHog docs | `tdd`, `agent-browser`, official observability stack docs |
| **08** Infrastructure, Deployment & Living Docs | Platform limits (CPU, memory, worker size, request body, retention), secret handling, rollback mechanism, preview environment, backup and point-in-time recovery, DNS and TLS ownership | Cloudflare Workers and D1 limits, Wrangler command reference, Docker documentation, managed PaaS docs, `openspec` repository (Step 4.5 handoff) | `openspec-propose` (Step 4.5 handoff), `openspec-apply-change`, `writing-for-agents` |

Product-type examples that force a different source family:

- Serverless edge SaaS on Cloudflare: D1 storage and query limits, Workers limits, trace retention and OTLP export.
- Self-hosted Docker SaaS with PostgreSQL: transaction isolation, PgBouncer pooling, WAL archiving and restore.
- Regulated product (finance, health, education): sector regulator guidance plus the privacy regulator before entity design.
- Public content portal: WCAG 2.2 AA, Core Web Vitals thresholds, and structured-data guidance.
- AI product: model provider docs, OTel GenAI Semantic Conventions, and token or cost limits.

## 3. Observability & Analytics Stack Is a Decision, Not a Default

The observability stack goes through the same Decision Board as the framework and database. When Pillar 07 is active, the board must carry at least three steps: trace and log backend, frontend error capture, and product analytics. Each step lists the candidate tools with verified URLs, the runtime profile they fit (Cloudflare Workers/Pages, VPS/Docker, managed PaaS, hybrid), monthly quota implications read from official pricing or limits pages, and the reason to pick or defer it. Pillar 07 owns the decision matrix and completion criteria.

## 4. Comparative Evaluation Matrix Rubric

Grade candidates consistently against concrete project constraints rather than generic hype:

| Dimension | Question to Verify |
|---|---|
| **PRD Scope Fit** | Does this option minimize boilerplate for the locked MVP feature cut line? |
| **Operational Complexity** | Can the owner deploy, monitor, debug the three telemetry streams, and run Expand-Contract migrations without unexpected multi-service overhead? |
| **AI Maintainability** | Does the tool expose deterministic schemas, strict typed interfaces, and explicit module seams where tests catch regressions quickly? |
| **Security Posture** | Does the default setup enforce parameterized queries, CSRF/origin validation, tenant/owner isolation, and safe telemetry (no PII in analytics)? |
| **Upgrade Stability** | Is the documented major version stable and actively maintained with direct migration guides? |
| **Quota and Cost Fit** | Do the documented limits (storage, events, ingest, retention) hold at the product's expected scale, with the first hard limit named? |

## 5. Beginner-Friendly Communication Standards

When educating less-experienced builders or presenting Decision Board summaries:
- Explain **what** each mechanism solves in everyday language before comparing libraries (for example explain why SQL migrations need `SET lock_timeout` and explicit foreign-key indexes rather than assuming prior DBA background, or why a trace ID must be attached to a frontend error before the report is useful).
- Pair every "Recommended" flag with concrete PRD justification (*why it matches this specific product and team size*) plus balanced trade-offs (*when an alternative beats it*).
- When the research gate finds that this skill's static text is outdated, say so in one sentence and follow the live documentation.
