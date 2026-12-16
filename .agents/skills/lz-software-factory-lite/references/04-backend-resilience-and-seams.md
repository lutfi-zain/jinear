# Pillar 04: Core Backend Resilience & Seams

Design backend modules for **leverage** and **testability**. Push complex domain rules behind compact public interfaces at explicit architectural seams instead of scattering logic across route handlers and pass-through service wrappers.

## 1. Deep Modules & Seam Discipline

- **Deep vs Shallow Modules:** Hide non-trivial orchestration, validation, and calculation logic inside well-bounded modules exposing minimal methods and crisp parameter types. Avoid thin pass-through wrappers where callers still manage multiple internal collaborators manually.
- **Explicit Dependency Injection:** Accept external adapters (clock, database repository, payment gateway, HTTP client) as parameters or constructor interfaces rather than instantiating concrete clients inside domain functions.
- **Pure Domain Logic Separated from Side Effects:** Keep tax/pricing arithmetic, state guard evaluation, and URL builders pure (inputs -> deterministic outputs) so unit tests exercise edge cases without database fixtures.
- **Boundary DTO Projections:** Never serialize raw ORM entities directly into HTTP responses. Map persistence records to explicit response DTOs so internal flags, tokens, and PII columns never leak accidentally.
- **Value Objects for Validated Primitives:** Wrap recurring formatted domain strings (money amounts, normalized E.164 phone numbers, sequential codes) in validated domain types or central parser schemas rather than repeating regex checks in every controller.
- **Hypothetical Seam Guard:** Introduce an interface abstraction only when variation or test isolation genuinely crosses that seam (real adapter + in-memory fake/stub). Skip speculative multi-layer abstractions over simple one-to-one queries.

## 2. Database Transaction & Concurrency Hygiene

1. **Zero Network I/O Inside DB Transactions (Use Transactional Outbox):** Never call third-party HTTP/gRPC endpoints (payment gateways, email APIs, PDF webhooks) while holding an open database transaction or row lock. Persist local state and an outbox row atomically inside the transaction, return fast, and dispatch external side effects asynchronously via an idempotent worker (or commit first, call externally, then write outcome in a short follow-up transaction).
2. **Atomic Concurrency Control:** Replace in-memory `read -> compute -> save` sequences on balances, inventory, or counters with atomic SQL mutations (`UPDATE ... SET seq = seq + 1 RETURNING seq`) or optimistic version checks (`WHERE id = $1 AND version = $2`).
3. **Statement Deadlines:** Apply database query timeouts (`SET statement_timeout = '5s'` for OLTP routes, longer scoped timeouts only for batch exports) so runaway queries cannot saturate the pool.
4. **Batch Lookups Against N+1 & $O(N^2)$ Loops:** Join or preload child rows rather than firing per-row queries inside loops. Index in-memory lookup arrays into `Map` or `Set` (`O(N + M)`) before cross-matching collections on hot paths.

## 3. Network Resilience, Request Bounds & Memory Safety

- **Explicit Client Deadlines:** Configure explicit connect and request timeouts on every outbound HTTP client (`AbortSignal.timeout()` / framework timeout options). Default infinite waits cause cascading thread and connection-pool exhaustion.
- **Exponential Backoff with Full Jitter:** When retrying idempotent outbound operations, apply bounded exponential backoff multiplied by randomized jitter to prevent thundering-herd spikes on recovering downstreams.
- **Scoped Idempotency Keys on Financial/Mutation Flows:** Protect retry-prone mutations (payment recording, webhook ingestion, invoice issuance) with unique database constraints keyed by `(tenant_id, endpoint, idempotency_key)`. Compare the stored request payload hash on replays and return `409 Conflict` / `422 Unprocessable Entity` if the same key is reused with different parameters.
- **Request Body Caps & Streaming Exports:** Cap incoming JSON request payloads explicitly at edge/middleware limits (for example `1MB` default) and stream CSV/PDF exports or multipart uploads rather than buffering multi-megabyte binary responses in heap RAM to avoid out-of-memory failures.
- **Avoid God Classes & Circular Imports:** Split mixed responsibilities (calculation, PDF rendering, notification formatting, repository access) into cohesive single-purpose modules communicating via typed data structures or domain events.

## Completion Criteria

- [ ] Pure domain calculation and state-guard modules have zero direct DB/HTTP side effects and expose tested public seams.
- [ ] Route handlers map database rows into explicit response DTOs (no raw ORM entity passthrough) and enforce incoming payload size limits.
- [ ] All critical write paths keep zero third-party network I/O inside DB transactions, enforce atomic concurrency/idempotency constraints, configure `statement_timeout`, and cap outbound HTTP deadlines.
