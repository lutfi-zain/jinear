# Deliverable Manifest & Skeleton Template (Greenfield Software Factory)

Instantiate relevant sections into `./docs/` (and repo root `GLOSSARY.md`, `DESIGN.md`, `AGENTS.md`) as each active pillar completes. Leave deferred pillars out until they start.

## Pillar 01: PRD & Information Architecture

### `docs/PRD.md` Skeleton
- `# Product Requirements Document: <Project Name>`
- `Research log: .factory/research/01.md`
- `## 1. Core Problem, Primary Outcome & Value Proposition`
- `## 2. Personas, Environments & Role Access Matrix`
- `## 3. Feature Scope: In-Scope (MVP) vs Out-of-Scope (Deferred Phase 2)`
- `## 4. Business Rules & Worst-Case Edge Cases` (`0`, `1`, `100+` items, integer/numeric precision rules, duplicate/concurrency handling)
- `## 5. Non-Functional Targets & Acceptance Scenarios` (`390px` mobile viewport, latency, security posture)

### `docs/IA.md` Skeleton
- `# Information Architecture: <Project Name>`
- `Research log: .factory/research/01.md`
- `## 1. Entities, Attributes & Relationships` (`1:1`, `1:N`, `M:N`, nullability, `RESTRICT` vs `CASCADE`)
- `## 2. State Taxonomy` (Persistent DB states vs derived query/UI states)
- `## 3. Sitemap & Route Tree` (Routes, auth boundary, visible entity fields per screen)
- `## 4. Visible Navigation & Primary CTAs` (Primary nav items, filter tabs, single dominant CTA per route)
- `## 5. External Touchpoints & Export Surfaces` (Mobile portal, deep links, downloadable documents)

### `GLOSSARY.md` Skeleton
- `Research log: .factory/research/01.md`
- Canonical domain nouns, actor names, state names, and domain invariants (implementation-free)

## Pillar 02: Design System & UI Contracts (`DESIGN.md`)
- `Research log: .factory/research/02.md`
- `## Source Reference`: the verified UI reference `DESIGN.md` was derived from (existing file, prototype board, canvas, or production screens) with date and link
- Brand/surface palette in OKLCH + computed WCAG AA contrast table (`>= 4.5:1` / `>= 3:1`) for Light & Dark themes
- 5-step typographic scale, font families, tabular numeral rule, and line measure bounds
- Elevation/surface tokens, concentric corner radii, `forced-colors` fallbacks, and fixed `z-index` scale
- Core component specifications (`whenToUse`, `whenNotToUse`, states: default, loading, empty, error)
- Touch (`>= 44px`, `>= 16px` editable input), keyboard, reduced-motion, and wrapping invariants

## Pillar 03: System Architecture, Data & UML (`docs/ARCHITECTURE.md`, `docs/adr/*.md`)
- `# System Architecture: <Project Name>`
- `Research log: .factory/research/03.md`
- Topology diagram (Mermaid `flowchart`) with exact transport and proxy boundaries
- Physical SQL DDL (PK/FK/UK constraints, `bigint` minor units or fixed numeric money, `timestamptz` and `lock_timeout` on PostgreSQL or ISO-8601 UTC text/integer epoch and `busy_timeout` / bounded `batch()` on D1/SQLite, explicit FK indexes)
- Behavioral UML models (`Use Case`, `Activity` swimlanes, `Sequence` critical paths, `State Machine`)
- Tenant isolation section: PostgreSQL `FORCE RLS` path (runtime role, `SET LOCAL`, `NULLIF`) or the named D1/SQLite query-builder seam with `tenant_id NOT NULL` and cross-tenant negative tests
- API / endpoint contracts (method, path, request/response DTO schemas, error codes)
- Architecture Decision Records (`docs/adr/0001-*.md`) only when all 3 ADR triggers apply
- `## Observability & Analytics Stack Decision` (skeleton below) whenever Pillar 07 is active

### `docs/ARCHITECTURE.md` Skeleton: `## Observability & Analytics Stack Decision`
- `### 1. Runtime Profile`: edge (Cloudflare Workers/Pages), VPS/Docker, managed PaaS, or hybrid; link to the Pillar 08 choice
- `### 2. Stream A (Backend/API traces & logs)`: chosen backend and SDK, export protocol (OTLP HTTP/JSON endpoint, native platform tracing, or collector), environment variable names for the endpoint and headers, sampling rate with rationale, retention, and the first documented quota limit
- `### 3. Stream B (Frontend errors & source maps)`: receiver (collector, Sentry, GlitchTip, lightweight endpoint), global handler strategy, how `trace_id` from stream A is attached, and where source maps are stored with proof they are not in public assets
- `### 4. Stream C (Product analytics)`: chosen tool, dataset or project name, event naming convention (`objek-aksi`), the current event list, and the PII allowlist per event
- `### 5. Stream D (AI/LLM spans, conditional)`: present only when the product calls an LLM/RAG/agent; Semantic Convention version, redaction rule, cost source
- `### 6. Decision Rationale`: why these tools beat the alternatives for this product and team size, what would trigger a switch, and the Decision Board JSON path
- `### 7. Verified Sources`: official documentation URLs for every tool listed, with the check date from `.factory/research/07.md`

## Pillar 04: Backend Resilience & Seams (`src/`)
- Deep domain modules behind narrow public interfaces + boundary DTO mapping
- Atomic DB mutations / transactional outbox (zero network I/O inside DB transactions)
- Outbound HTTP timeouts, jittered backoff retries, scoped idempotency keys, streaming exports, body size caps

## Pillar 05: Frontend Craft & State Integrity (`src/`)
- Concurrent route loaders, `AbortController` cleanup, render-time derived state
- Double-submit guard with rollback, `401` draft retention, `> 400ms` matched-size skeletons
- `data-track="<objek-aksi>"` attributes set at component creation, verified by the headless funnel check
- Desktop (`1440x900`) and mobile (`390x844`, `scrollWidth <= innerWidth`) verified UI states

## Pillar 06: Security, Tenant Isolation & AppSec (`src/`, `supabase/` or migrations, `.env.example`)
- `Research log: .factory/research/06.md` (advisory, audit, and RLS/D1 isolation evidence)
- `Argon2id` password hashing, `HttpOnly`/`SameSite` cookies + CSRF guard, CORS allowlist
- Strict CSP (`script-src` nonce/hash, `frame-ancestors 'none'`) & browser security headers
- IDOR prevention + PostgreSQL `FORCE ROW LEVEL SECURITY` (`BYPASSRLS`-free runtime role, `SET LOCAL`, `NULLIF`), or D1/SQLite parity: one tenant-scoped query seam, `tenant_id NOT NULL`, no raw SQL in route handlers, cross-tenant negative tests
- SSRF IPv4+IPv6 IP pinning + redirect disabled, upload magic-byte verification, webhook HMAC + replay window, masked logs, `.env.example`

## Pillar 07: Observability, Testing & CI/CD (`.github/workflows/`, `tests/`)
- Stream A: OTel spans and logs with `service.name`, `http.request.method`, `url.path`, `http.response.status_code`, `error.type`, `exception.message`, `exception.stacktrace`, W3C `traceparent` continuation, OTLP export, explicit sampling
- Stream B: global `window.onerror` + `unhandledrejection` + ErrorBoundary reports carrying `trace_id`, private source maps
- Stream C: `data-track` funnel events with `objek-aksi` names, separate dataset, PII allowlist
- Stream D (conditional): OTel GenAI spans when the product calls an LLM/RAG/agent
- `/health` & `/ready` checks, independent-oracle red-green seam tests, tenant isolation tests on the deployed engine, real browser E2E checks including `traceparent` and `data-track` assertions
- CI checks: typecheck, lint, unit and tenant-isolation tests, production build, source map privacy, dependency & secret audit, Expand-Contract migration check, controlled-error observability smoke test

## Pillar 08: Infrastructure, Deployment & Living Docs (`docs/DEPLOYMENT.md`, `AGENTS.md`)
- `# Deployment & Operations Runbook: <Project Name>` (`docs/DEPLOYMENT.md`) skeleton:
  - `Research log: .factory/research/08.md`
  - `## 1. Topology & Runtime`: chosen path, pinned image digests (VPS) or `compatibility_date` and bindings (Workers/Pages), TLS termination, trusted proxy IP config
  - `## 2. Lifecycle`: `SIGTERM` drain on VPS, per-request limits, Queue retries and dead-letter queue on Workers
  - `## 3. Configuration`: env var and secret names only (pointing to `.env.example`), `wrangler secret put` list or platform secret sync
  - `## 4. Environments & Previews`: staging, Cloudflare Preview block with isolated D1/R2/KV, access control on preview URLs
  - `## 5. Observability`: destinations for streams A and B from `docs/ARCHITECTURE.md`, retention, sampling, alert or dashboard links
  - `## 6. Backup & Restore Drill`: daily backup retention, `pg_dump` + WAL/PITR on VPS or D1 Time Travel + scheduled export on Workers, dated restore drill record
  - `## 7. Rollback`: code rollback command per path (image digest/tag, `wrangler rollback <VERSION_ID>`, platform release) and database restore step, with the Expand-Contract ordering note
  - `## 8. Post-Rollout Checks`: health checks plus error-rate watch on `service.name` and `http.response.status_code`
- Compact project `AGENTS.md`: verified test/build/deploy commands, canonical entities, 2-3 canonical reference files, and non-negotiable security, data, and telemetry invariants
