# Pillar 07: Observability, Product Analytics, Testing & CI/CD

Separate **how the system performs** (operational traces and logs) from **what failed in the browser** (frontend errors with source maps) and from **what users accomplished** (product funnel events). Three streams that share one correlation ID beat one mixed JSON log line, and the stack chosen for them is a real decision, not a leftover from the framework default.

## 1. Three Streams Plus One Conditional

| Stream | Purpose | Minimum implementation | Storage and export |
|---|---|---|---|
| **A. Backend/API traces & logs (OTel)** | Diagnose latency spikes, failed dependencies, DB stalls, uptime | OpenTelemetry spans and structured logs using Semantic Conventions: `service.name`, `http.request.method`, `url.path`, `http.response.status_code`, span duration, `error.type`, `exception.message`, `exception.stacktrace`; export over OTLP | OTel Collector, native platform tracing, or direct OTLP HTTP/JSON endpoint |
| **B. Frontend errors & source maps** | Know which user hit which exception on which build, with a readable stack | Global handlers (`window.onerror`, `unhandledrejection`, framework `ErrorBoundary`) send to a collector, Sentry, GlitchTip, or a lightweight endpoint; every report carries `trace_id` from stream A | Collector or error tracker; source maps uploaded privately, never served as public assets |
| **C. Product click & funnel telemetry** | See activation, drop-off steps, and repeat use | Named events from `data-track` attributes, separate dataset and pipeline from error logs, with explicit PII rules | Product analytics tool (self-hosted or managed) or analytics store |
| **D. AI/LLM spans (conditional)** | Follow prompts, retrievals, and agent steps when the product calls an LLM, RAG store, or agent | OTel GenAI spans exported over OTLP alongside stream A, prompt and completion bodies redacted by default | Same OTLP destination as stream A |

Streams A and B share a **trace ID**. The browser generates the `traceparent` header (W3C Trace Context) for outgoing API calls, the backend continues that trace instead of starting a new one, and the frontend error reporter replays the same `trace_id` so an error card links straight to the failing request. Stream C never carries a trace ID as its primary key; it is product data, not diagnostics.

### 1.1 Stream A: Backend traces, logs, and W3C correlation

- **Accept the W3C header.** Parse `traceparent` (`version-trace-id-parent-id-flags`, 55 characters for version `00`) and `tracestate` on every inbound request. Validate format and reject malformed values, then either continue the trace or start a new one with the sanitized header replaced by a freshly generated valid value. Sanitizing `X-Request-Id` against `^[A-Za-z0-9._-]{8,64}$` is still required for legacy proxies, but it is an attribute on the span, not the correlation mechanism.
- **Use Semantic Convention names, not ad-hoc fields.** `service.name` on the resource, `http.request.method`, `url.path` (without query string or high-cardinality ids), `http.route` for the matched template, `http.response.status_code`, span duration, `error.type`, `exception.message`, and `exception.stacktrace`. Rename ad-hoc `traceId`, `route`, `status`, `durationMs`, `errCode` fields into these attributes rather than keeping both.
- **Export over OTLP.** Configure the exporter endpoint and headers from environment variables, never hardcoded. Keep the sampler explicit (head sampling with a documented rate) instead of the implicit default once traffic grows.
- **Logs correlate, not duplicate.** Emit one structured JSON line per request that references `trace_id` and `span_id`; keep stack traces on the span events, not inside log strings.
- **Mask PII before export.** Same redaction rules as Pillar 06: emails masked, tokens and cookies removed, request bodies not captured by default.

### 1.2 Stream B: Frontend errors with trace correlation and private source maps

- **Install global handlers early**, before the app framework mounts: `window.addEventListener('error', ...)`, `window.addEventListener('unhandledrejection', ...)`, and a framework `ErrorBoundary` that renders a fallback UI with a safe reload action. Capture `error.name`, `error.message`, the stack, route, release or commit SHA, and `trace_id`.
- **Propagate the trace ID.** Generate or reuse the `traceparent` for in-flight API calls and attach the same `trace_id` to the error report. Without this link, an error card and a server span cannot be joined.
- **Choose the receiver deliberately.** A collector endpoint (OTLP or a thin HTTP receiver), Sentry (cloud or self-hosted), or GlitchTip (lightweight, Sentry-compatible) all work. Pick by runtime, quota, and data location; record the choice on the Decision Board.
- **Source maps are private build artifacts.** Upload them to the error tracker at deploy time and serve them only behind controlled access. Never place `.map` files in public static assets, never expose them through a public `sourceMappingURL`, and never ship them to the browser on a public route. Rotate, delete, or overwrite old maps per release so a leaked map cannot map a newer build.
- **Do not leak secrets in the fallback.** Error UI shows a short human message and a correlation id, never the internal stack.

### 1.3 Stream C: Product funnels, event naming, and PII

- **Separate from error logs.** Product events live in their own dataset and pipeline. An event indicates user intent or completion, never a diagnostic detail.
- **Naming convention.** Use `kebab-case`, `objek-aksi` (object then action): `invoice-create`, `invoice-publish`, `invoice-charge-whatsapp`, `payment-record`, `public-link-open`. Reuse `GLOSSARY.md` nouns for the object part so `invoice` never becomes `bill` or `tagihan` in a second place. No suffixes like `_btn` or `_click`; no version numbers inside the name.
- **Declare `data-track` in the frontend contract.** Every action surface carries `data-track="<event-name>"` on the element that triggers the event, set by the component author in Pillar 05, not patched in later. Optional attributes carry safe, low-cardinality context such as `data-track-section`; never put user-entered text into the attribute.
- **PII rule.** Do not send phone numbers, full names, full addresses, emails, invoice amounts tied to a person, or raw document identifiers to product analytics. Send an opaque subject id (internal user or organization id), the event name, and non-identifying properties. Document the exact allowlist per event in `docs/ARCHITECTURE.md`.
- **Consistency check.** A funnel step without a matching `data-track` attribute is a defect, not a design choice. The CI or end-to-end check verifies that the declared events exist in the rendered DOM.

### 1.4 Stream D: AI and LLM spans (conditional)

Only when the product calls an LLM, a RAG store, or an agent:

- Emit spans following the OTel GenAI Semantic Conventions, exported over OTLP to the same destination as stream A, so an LLM call nests inside the request span.
- Attribute model, provider, operation, token counts, and latency. Prompt and completion content is captured only when the user has explicitly approved the data policy; otherwise record lengths and identifiers.
- Cost and token budgets are values to monitor, not guesses: read the provider's current pricing page during the Step 2 gate and record it in `.factory/research/07.md`.

## 2. Decision Matrix: Observability Stack Per Product/Runtime Profile

Fill this matrix into `docs/ARCHITECTURE.md` under `Observability & Analytics Stack Decision` and across the Pillar 07 Decision Board steps (trace and log backend, frontend error capture, and product analytics). Each row needs a chosen tool, a reason tied to the PRD, and a verified official URL.

| Runtime profile / scope | Stream A (traces and logs) | Stream B (frontend errors) | Stream C (product analytics) | Watch out for |
|---|---|---|---|---|
| **Cloudflare Workers / Pages** | Native Workers Logs plus Workers Traces (`observability.logs`, `observability.traces`); export to any OTLP/JSON destination (Honeycomb, Grafana Cloud, Axiom, Sentry, and others) through an account-level destination, or `persist: false` for a third-party-only pipeline | Sentry, GlitchTip, or a Worker endpoint that forwards to the collector; `upload_source_maps` for server maps, private upload for browser maps | Analytics Engine write binding with the SQL API, or an external tracker | Traces have limited retention and head sampling; D1 `batch()` throughput depends on query duration; log data per request is capped |
| **VPS / Docker** | Self-hosted OTel Collector with Prometheus (metrics), Loki (logs), and a trace backend such as Tempo, or a managed OTLP backend | Same browser SDK pointed at the self-hosted or managed receiver | Umami self-hosted for lightweight page and funnel events, or PostHog for deeper product analytics | Collector and storage need backup and retention; disk growth from logs; TLS and auth in front of the collector |
| **Managed PaaS** (for example Fly.io, Render, Railway) | Platform logs plus an OTLP exporter to a managed backend | Managed error tracker | Managed product analytics | Egress cost, log retention limits, vendor-specific OTLP header format |
| **Hybrid** (edge frontend plus VPS API) | Edge native tracing exported to the same collector the API uses | Same receiver as the API | One analytics tool for the whole product | Both sides must share the `traceparent` propagation rule and `service.name` naming |
| **Product analytics choice** | Not applicable | Not applicable | **Umami self-host:** smallest footprint, low quota risk, good for one team. **PostHog:** funnels, session context, feature flags, heavier. **Cloudflare Analytics Engine:** already inside the Workers stack, SQL over events, no third-party cookie | Umami has fewer product analytics features; PostHog is heavier to host and needs PII review; Analytics Engine needs you to own the SQL and dashboards |

Selection criteria, in order:
1. The runtime profile already fixed in Pillar 03 and Pillar 08.
2. One place that joins stream A and stream B by `trace_id`.
3. The documented quota covers the PRD scale; name the first limit that will hurt.
4. PII and data-residency posture acceptable for the product.
5. Operational cost the owner can actually carry: fewer moving services wins for a single maintainer.

## 3. Red-Green Seam Testing Strategy

Follow disciplined vertical-slice TDD:
1. **Agree on Public Seams First:** Identify public behavioral seams before writing tests (tax/money calculator, state machine guard, API route boundary, public link token check, tenant-scoped query builder). Do not couple tests to private helper internals or CSS class noise.
2. **Test One Vertical Slice at a Time:** Avoid bulk horizontal test generation against imagined APIs. Follow `failing test -> minimal implementation -> green`, advancing one slice per iteration.
3. **Never Write Tautological Assertions:** Derive expected values from independent worked hand-calculations or written PRD specs (`assert calculateTax(1000000) == 110000`) rather than reproducing production arithmetic inside the test body.
4. **Mock Only External Boundaries:** Use in-memory fakes/stubs at external edges (third-party HTTP clients, mailers, clock, analytics sender) rather than mocking internal domain collaborators.
5. **Test the telemetry seams too:** one test that a malformed `traceparent` is replaced with a valid generated header, one test that a cross-tenant read returns `404` or `403` on the active engine, and one test that a declared `data-track` event fires.

## 4. End-to-End Browser Verification

Verify rendered features on real headless Chromium against live state rather than guessing from markup alone:
- Zero uncaught `pageerror` exceptions and zero failed network or console error logs.
- Complete key journeys end-to-end (form submission validation error recovery -> valid publish -> list refresh -> public read-only view).
- Check desktop (`1440x900`), wide zoom-out (`2400x1500`), and mobile (`390x844`, `scrollWidth <= innerWidth`).
- Capture outbound request headers and assert that `traceparent` is present and well formed on the API call for a key journey.
- Confirm the declared `data-track` events fire for the primary funnel, without sending PII in the payload.

## 5. Automated Pre-Commit & CI Pipeline

Before launch, configure automated fast-fail gates in `.github/workflows/` (plus optional local pre-commit hooks):
- Static typecheck (`tsc --noEmit` / Python type check) and lint checks.
- Deterministic domain unit tests and schema validation suite.
- Tenant-isolation integration tests on the engine actually deployed: PostgreSQL with `FORCE RLS`, or D1/SQLite cross-tenant negative tests through the query-builder seam. Keep the PostgreSQL suite when PostgreSQL is the target; do not replace it with a D1 stub.
- Dependency vulnerability audit (`npm audit` / `pip-audit`) and secret-leak scan on tracked files.
- Production build check confirming zero broken imports or missing required config defaults, plus a check that source maps are uploaded to the tracker and not published to the public asset directory.
- Migration dry-run check verifying `SET lock_timeout` on PostgreSQL or the equivalent batched D1 migration path, additive Expand-Contract forward safety (matching Pillar 08 rather than naive destructive down-migrations), and idempotent seed checks.
- **Observability smoke test:** trigger one controlled error (a test route that throws, or a fixture that hits a known 4xx/5xx path) and assert the signal lands in the chosen backend: a span with `error.type`, a log line carrying the `trace_id`, and a frontend error report joined to it. The test fails when the pipeline silently drops events. Keep it behind a dedicated environment and a toggle so it never pollutes production dashboards with daily noise.

## Completion Criteria

- [ ] `.factory/research/07.md` records the OTel Semantic Convention and W3C Trace Context versions used, the chosen stack per stream, verified vendor URLs, quota limits read from official pages, and any `Gap:` line.
- [ ] Stream A emits OTel spans with Semantic Convention attributes, continues W3C `traceparent`, and exports over OTLP with explicit sampling.
- [ ] Stream B installs global error handlers, attaches `trace_id` from stream A, and keeps source maps private to the tracker and never in public assets.
- [ ] Stream C uses `objek-aksi` kebab-case names from the `data-track` contract, a separate dataset, and an explicit PII allowlist with no phone numbers or full names.
- [ ] Stream D exists only when the product calls an LLM/RAG/agent, nests under stream A spans, and redacts prompts by default.
- [ ] The observability stack decision is recorded on the Decision Board and in `docs/ARCHITECTURE.md` with the runtime profile and the first quota limit named.
- [ ] Red-green unit tests cover critical domain seams with independent expected values; tenant isolation is tested on the deployed engine (PostgreSQL RLS or D1/SQLite cross-tenant negative test).
- [ ] Headless browser checks pass desktop, wide, and mobile journeys with zero runtime errors and a valid `traceparent` asserted.
- [ ] CI enforces typecheck, lint, unit and tenant-isolation tests, build, source map privacy, dependency and secret scans, Expand-Contract migration validation, and the controlled-error observability smoke test.
