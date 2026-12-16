# Pillar 06: Security, Tenant Isolation & AppSec Baseline

Embed application security controls during architecture and schema setup rather than bolting on patches before launch. Enforce defaults grounded in OWASP Top 10 and OWASP ASVS.

## 1. Access Control & Multi-Tenant / Owner Isolation

- **Prevent IDOR on Every Endpoint:** Never query records strictly by request `id` (`SELECT * FROM invoices WHERE id = $1`). Scope every authenticated read, update, and delete by the verified session tenant/owner (`WHERE id = $1 AND organization_id = $2`), returning `404` or `403` on mismatch.
- **PostgreSQL `FORCE ROW LEVEL SECURITY` & Pooling Traps:** For tenant-scoped tables in PostgreSQL, enable RLS (`ALTER TABLE ... ENABLE ROW LEVEL SECURITY; ALTER TABLE ... FORCE ROW LEVEL SECURITY;`). Follow three strict operational guards:
  1. Never let the application connection pool authenticate as table owner, superuser, or a role with `BYPASSRLS`.
  2. With transaction pooling (such as PgBouncer), always bind tenant identity per request inside a transaction using `SET LOCAL app.organization_id = ...` instead of session-level `SET` that can bleed across pooled clients.
  3. Wrap reads inside policies with `NULLIF(current_setting('app.organization_id', true), '')::uuid` so unset variables fail closed instead of throwing cast exceptions or matching blank strings.
- **Tenant Isolation Without RLS (D1, SQLite, Turso):** When the engine has no row-level security, the guarantee moves to exactly one seam and is enforced by tests, not by discipline. Do not delete or weaken the PostgreSQL path above; treat this as its required equivalent.
  1. **Single query-builder seam.** Every tenant-scoped read, insert, update, and delete goes through one module that receives the verified tenant context from auth middleware and injects `tenant_id` itself. Route handlers and page loaders never call the database binding (`env.DB.prepare`, `D1Database.batch`, or a raw driver) and never contain SQL literals; a lint rule or review gate rejects both.
  2. **`tenant_id` is mandatory at the schema level.** Every tenant-owned table declares `tenant_id ... NOT NULL` with an index and a foreign key to the tenant table, and tenant-scoped uniqueness uses `UNIQUE (tenant_id, natural_key)`.
  3. **Fail closed on missing context.** The seam throws when the tenant context is absent rather than executing an unscoped query, the same intent as `NULLIF(current_setting(...))` on PostgreSQL.
  4. **Cross-tenant negative tests per table.** A test with two tenant fixtures asserts that tenant A cannot read, update, or delete tenant B's row through any public function, returning empty, `403`, or `404`.
  5. **D1 specifics.** Use `batch()` for dependent multi-row writes so an order, ledger entry, and balance change commit or roll back together. D1 is a single Durable Object per database with query-duration-bound throughput, so per-tenant databases are a valid isolation and scaling choice; when read replication is enabled, use Sessions bookmarks so reads stay sequentially consistent.
- **Restricted Public Capability Links:** When public read-only links exist without login (for example `/i/:public_token`), generate tokens with `>= 24-32` characters (`>= 128` bits cryptographic entropy via CSPRNG). Expose public lookups exclusively via scoped server functions/RPCs returning curated fields only, never by granting `anon` direct table `SELECT`.
- **Verify Role Gates Server-Side:** UI hiding never secures actions. Enforce authentication and role checks inside middleware and handlers, including form actions, file uploads, exports, and webhooks.

## 2. Authentication, Browser Headers, CORS & Uploads

- **Password Hashing & Session Cookies:** Hash user passwords with `Argon2id` (falling back to `scrypt` only where runtime support lacks Argon2id). Store session tokens in `HttpOnly`, `Secure`, `SameSite=Lax` (or `Strict`) cookies, rotate session identifiers on privilege elevation/login, and enforce explicit anti-CSRF tokens or `Sec-Fetch-Site` origin validation on state-changing routes.
- **Browser Security Headers & Strict CSP:** Ship `Content-Security-Policy` (nonce or hash-based `script-src`, `object-src 'none'`, `base-uri 'self'`, `frame-ancestors 'none'`), `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, and `Referrer-Policy: strict-origin-when-cross-origin`.
- **Origin-Locked CORS:** Restrict cross-origin resource sharing to an explicit allowlist of trusted origins; never return `Access-Control-Allow-Origin: *` alongside `Access-Control-Allow-Credentials: true` or bearer auth endpoints.
- **File Upload Hygiene:** Validate allowable extensions AND inspect magic bytes (`libmagic` / file header bytes) rather than trusting `Content-Type`. Enforce byte size limits, strip EXIF/metadata on images, store files under freshly generated random object keys, and serve downloads with `Content-Disposition: attachment` from a separate domain or non-scriptable content header (`X-Content-Type-Options: nosniff`).
- **Webhook Signature Verification:** Verify third-party webhook signatures with constant-time HMAC comparison over the exact raw request body bytes AND reject stale timestamps outside a bounded replay window (`<= 5 minutes`).

## 3. Injection, Mass Assignment & SSRF Defense

1. **Strict Parameterization:** Use bound parameters (`$1`, `?`, or typed ORM query builders) across every query. Never interpolate user input strings into SQL, shell commands, or template fragments.
2. **Schema Allowlisting (Anti-Mass Assignment):** Validate request payloads through explicit schema parsers (Zod/Pydantic) and pass allowlisted fields into persistence writes rather than spreading `...req.body` directly into inserts or updates.
3. **SSRF Defense with IP Pinning & No Auto-Redirects:** Whenever the backend fetches user-provided URLs (webhooks, link previews, asset fetchers):
   - Restrict protocols strictly to `https://` (`http://` dev-only) and disallow embedded userinfo (`https://user@host`).
   - Resolve hostname DNS (`A` and `AAAA`) BEFORE connecting, rejecting IPv4 private/reserved ranges (`127.0.0.0/8`, `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `169.254.0.0/16`, `0.0.0.0/8`) AND IPv6 loopback/private/mapped ranges (`::1`, `fc00::/7`, `fe80::/10`, `::ffff:0:0/96`).
   - Disable automatic HTTP redirects (or re-run validation per hop) and connect directly to the validated resolved IP while preserving TLS SNI and the `Host` header to defeat DNS-rebinding TOCTOU attacks.
4. **XSS-Safe Rendering:** Escape dynamic strings (`textContent`, safe JSX bindings, explicit escaping helpers) rather than writing raw HTML or calling `eval` on untrusted strings.

## 4. Secrets, Logging Hygiene & Edge Limits

- **Secrets Outside Git & Bundles:** Keep keys, tokens, and DSNs in environment variables excluded from client bundles and committed code. Ship `.env.example` documenting placeholder variable names only, and validate required env keys at server startup.
- **PII Redaction in Logs:** Mask emails (`m***@domain.com`), tokens, passwords, and payment secrets before passing payloads to structured loggers or OTel span attributes. Never dump raw `req.headers` (Authorization/Cookie) or full `req.body` blindly in error handlers. Product analytics follow the stricter allowlist in Pillar 07: no phone numbers, full names, or addresses.
- **Rate Limiting & Edge Guardrails:** Throttle authentication attempts, password resets, and high-entropy public token routes (`HTTP 429` + `Retry-After`) at API middleware or edge proxy layers.
- **Subresource Hygiene:** Enforce `HTTPS` across all asset loads (zero mixed content), add `rel="noopener noreferrer"` on external `target="_blank"` anchors, and pin any external CDN dependency scripts with Subresource Integrity (`integrity="..."`).

## Completion Criteria

- [ ] Every authenticated query enforces owner/tenant scoping. On PostgreSQL, runtime roles lack `BYPASSRLS` and RLS policies use transaction-local `SET LOCAL` + `NULLIF(...)`. On D1/SQLite/Turso, all queries pass through the single tenant-scoped seam, `tenant_id NOT NULL` is enforced in schema, route handlers hold no SQL, and cross-tenant negative tests pass per table.
- [ ] Passwords use `Argon2id`, cookies set `HttpOnly`/`Secure`/`SameSite`, CSRF/CORS/CSP headers are verified, file uploads inspect magic bytes, and webhook HMAC + timestamp replay checks are wired.
- [ ] Outbound user URL fetchers pin resolved IPv4/IPv6 addresses with private ranges blocked and auto-redirects disabled.
- [ ] Logs redact PII/auth headers, `.env.example` holds placeholder names only, and auth/public capability endpoints enforce rate limits.
