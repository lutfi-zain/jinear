# Pillar 08: Infrastructure, Deployment, Rollback & Living Docs

Ship the greenfield app safely with reproducible runtime packaging, encrypted DNS/TLS termination, reversible releases, defined process or request lifecycle handling, observability wired to the selected backend, and concise repository instructions synced with shipped reality.

## 1. Deployment Topology, Runtime Signals & TLS Baseline

Select an infrastructure path aligned with Pillar 03 complexity. Keep only the path the product uses, and record it in `docs/DEPLOYMENT.md`.

### 1.1 Containerized VPS / Cloud VM

`Docker Compose` + reverse proxy + `HTTPS` edge (for example Cloudflare in front of Caddy or Nginx):
- Pin exact base image digests and versions, configure non-root container users, and isolate PostgreSQL on private Docker networks.
- Terminate TLS at the edge or proxy and explicitly pin trusted reverse-proxy IPs (`trust proxy`) so client `X-Forwarded-For` headers cannot be spoofed to bypass rate limiters or audit IP logging.
- Graceful `SIGTERM` drain: on startup, intercept `SIGTERM`, stop accepting new connections immediately, mark readiness failing, wait for in-flight requests and queue workers to drain within a bounded grace period, then close database pools deterministically. Backups stay on this path as `pg_dump` encrypted offsite plus WAL archiving or PITR where supported.

### 1.2 Cloudflare Workers / Pages (edge track)

The runtime is isolate-based and request-scoped. The Docker shape (long-lived process, `SIGTERM` drain, `pg_dump`) does not exist here; keep 1.1 if the product needs a persistent process, raw TCP to PostgreSQL without a pooler, or long background daemons.

**`wrangler.jsonc` is the source of truth** and must declare:

```jsonc
{
  "$schema": "./node_modules/wrangler/config-schema.json",
  "name": "<worker-name>",
  "main": "src/index.ts",
  "compatibility_date": "<today, yyyy-mm-dd>",
  "upload_source_maps": true,
  "observability": {
    "enabled": true,
    "logs": { "enabled": true, "head_sampling_rate": 1 },
    "traces": { "enabled": true, "head_sampling_rate": 0.05 }
  },
  "secrets": {
    "required": ["<SECRET_KEY>"]
  },
  "d1_databases": [
    { "binding": "DB", "database_name": "<db>", "database_id": "<id>", "migrations_dir": "migrations" }
  ],
  "r2_buckets": [{ "binding": "FILES", "bucket_name": "<bucket>" }],
  "kv_namespaces": [{ "binding": "CACHE", "id": "<kv-id>" }],
  "hyperdrive": [{ "binding": "PG", "id": "<hyperdrive-id>" }],
  "queues": {
    "producers": [{ "binding": "JOBS", "queue": "<queue>" }],
    "consumers": [{ "queue": "<queue>", "max_retries": 5, "dead_letter_queue": "<queue-dlq>" }]
  },
  "previews": {
    "vars": { "ENVIRONMENT": "preview" },
    "d1_databases": [
      { "binding": "DB", "database_name": "<preview-db>", "database_id": "<preview-id>", "migrations_dir": "migrations" }
    ],
    "r2_buckets": [{ "binding": "FILES", "bucket_name": "<preview-bucket>" }],
    "kv_namespaces": [{ "binding": "CACHE", "id": "<preview-kv-id>" }]
  },
  "env": {
    "staging": {
      "vars": { "ENVIRONMENT": "staging" },
      "d1_databases": [
        { "binding": "DB", "database_name": "<staging-db>", "database_id": "<staging-id>", "migrations_dir": "migrations" }
      ],
      "r2_buckets": [{ "binding": "FILES", "bucket_name": "<staging-bucket>" }],
      "kv_namespaces": [{ "binding": "CACHE", "id": "<staging-kv-id>" }]
    }
  }
}
```

- **Bindings, not connection strings.** D1 (SQL), R2 (objects), KV (low-latency reads), Hyperdrive (pooled PostgreSQL/MySQL access, needs a driver compatibility flag), and Queues (async work with a dead-letter queue) are declared as bindings. Each is per environment and is not inherited, so a staging block lists its own resources.
- **Observability block.** `observability.enabled` controls Workers Logs. Tracing is controlled separately by `observability.traces.enabled`, with its own `head_sampling_rate`; sampling is head-based and the default traces 100 percent of requests, so set a rate before launch. Traces export over OTLP to any supported destination (Honeycomb, Grafana Cloud, Axiom, Sentry, and others) through an account-level destination; Cloudflare does not accept the binary OTLP format, so the receiver must accept OTLP over HTTP with JSON.
- **Secrets.** Use `wrangler secret put <KEY>` (or `wrangler deploy --secrets-file`) and never commit values. Declare required secret names under the `secrets.required` configuration key so a deploy without them fails fast. Plain `vars` stay for non-sensitive configuration only.
- **Preview environment.** `npx wrangler preview` creates or updates a Preview for the current branch with its own `previews` block, Preview URL, and Deployment URL. Previews do not inherit production settings, and they need their own secrets and isolated D1/R2/KV resources. Preview URLs are public by default; protect them with Cloudflare Access when the product is not public.
- **Rollback.** `wrangler rollback [<VERSION_ID>]` creates a new deployment from an older version and routes all domains to it. Database state is not rolled back with code, so Expand-Contract migrations (Section 2) still apply, and D1 Time Travel windows bound how far data can be restored.
- **Limits that change the architecture.** Read these from the official limits page during the Step 2 gate, do not assume: Workers CPU (Free 10 ms, Paid 5 minutes with a 30 second default per HTTP request), memory 128 MB per isolate, Worker size 64 MiB, subrequests per request, wall time for Cron, Queue, and alarm invocations, and D1 storage per database (10 GB on Paid, 500 MB on Free), SQL statement length, bound parameters per query, and per-invocation query count. D1 is single-threaded per database and throughput follows query duration, so use `batch()` for dependent writes and prefer per-tenant databases when a single D1 database is too small.

### 1.3 Managed PaaS

For example Fly.io, Render, or Railway: lock build and start commands, separate `/health` (liveness) and `/ready` (database readiness) checks, sync secrets through the platform, and gate rollout on health.

### 1.4 Documentation required for every path

`docs/DEPLOYMENT.md` covers environment variables (names only, pointing to `.env.example`), automated daily DB backup retention (PostgreSQL `pg_dump` encrypted offsite plus WAL archiving or PITR; D1 Time Travel plus scheduled export for the edge track), **periodic restore drills** verified on a staging instance before launch, the observability destinations from Pillar 07, and post-rollout health checks.

## 2. Safe Rollout & Rollback Checklists

- **Expand-Contract Database Changes:** When evolving live tables, deploy backward-compatible additive migrations (`Expand`), release application code writing both old and new shapes, migrate existing rows in bounded batches, and remove retired columns (`Contract`) in a later release so code rollbacks never fail against missing columns. On D1 the same ordering applies; run large updates in chunks and apply migrations with `wrangler d1 migrations apply` per environment.
- **Rollback Runbook:** Record exact rollback commands per path: previous container image digest or git release tag on VPS, `wrangler rollback <VERSION_ID>` on Workers, and the platform's release rollback on managed PaaS. Pair each with the database restore command (PITR, snapshot, or D1 Time Travel bookmark) so recovery finishes in minutes under incident pressure.
- **Observability during rollout:** watch error rate per `service.name` and `http.response.status_code` and the frontend error stream, not just uptime. A rollout that raises error spans is a failed rollout even when health checks pass.

## 3. Living Documentation & Project `AGENTS.md`

Finish every greenfield milestone by aligning documentation with verified reality:
1. **Sync Specs & ADRs:** Move completed work notes out of temporary drafts, ensure every shipped endpoint, table, and binding matches `docs/ARCHITECTURE.md` and `GLOSSARY.md`, and verify accepted ADRs in `docs/adr/` reflect actual code seams.
2. **Generate Compact `AGENTS.md`:** Capture only knowledge an agent cannot infer by reading `package.json` or `wrangler.jsonc`: exact verified test and build commands, the deploy command per environment, canonical domain entities from `GLOSSARY.md`, `2-3` canonical reference files demonstrating preferred module structure, and non-negotiable security, data, and telemetry invariants.
3. **Human-Readable Docs Audit:** Strip inflated marketing adjectives, filler openings, unverified numbers, and em/en-dashes from `README.md` and guides; confirm every code snippet and CLI flag matches current repository source.

## Completion Criteria

- [ ] `docs/DEPLOYMENT.md` includes a `Research log` line linking `.factory/research/08.md` with verified runtime limits, rollout/rollback commands, and any `Gap:` note.
- [ ] `docs/DEPLOYMENT.md` names the chosen path and records pinned topology, trusted reverse proxy IP config or the Worker `compatibility_date`, process or request lifecycle behavior (`SIGTERM` drain on VPS; per-request limits and Queue retries on Workers), env var and secret names only, backup plus restore drill, observability destinations, and step-by-step rollback commands.
- [ ] On the edge track, `wrangler.jsonc` declares bindings, `observability` with logs and traces sampling, `upload_source_maps`, required secrets, and a Preview configuration with isolated resources.
- [ ] Every schema evolution follows Expand-Contract ordering so rolling back application binaries or Worker versions does not break live queries.
- [ ] `docs/ARCHITECTURE.md`, `GLOSSARY.md`, `docs/adr/`, `README.md`, and `AGENTS.md` match current tested commands, schemas, bindings, and canonical reference files.
