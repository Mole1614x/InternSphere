# Deployment and recovery

Production frontend: https://internsphere-rho.vercel.app ; backend: https://internsphere-6934.onrender.com .
The frontend is a same-origin proxy for /api, /health and /ready (frontend/vercel.json).
Use Vercel root frontend, Vite preset, npm ci, npm run build, output dist. Do not
deploy design-preview mode publicly. Render runs the Python backend from backend;
install requirements.txt and upgrade Alembic to head before launching Uvicorn on
the provider's PORT (bind 0.0.0.0; use --no-access-log for privacy).
See existing Render deployment configuration before changing it.

Set secrets in the respective provider dashboard, never Git:
- APP_ENV=production, AUTH_COOKIE_SECURE=true, JWT_SECRET_KEY (unique random ≥32 characters), JWT_ACCESS_TOKEN_MINUTES, ORGANIZATION_TIMEZONE.
- PostgreSQL connection: POSTGRES_HOST, POSTGRES_PORT, POSTGRES_DB, POSTGRES_USER, POSTGRES_PASSWORD. Confirm Supabase connection/pooler hostname and credentials with the provider. Remote production PostgreSQL now requires encryption by default; prefer POSTGRES_SSLMODE=verify-full with the provider CA (PGSSLROOTCERT) when verified. require encrypts but does not necessarily verify server identity.
- ASSESSMENT_PROVIDER=demo explicitly enables the client-permitted timed MCQ engine and labels all results as demonstration. Use only authorized accounts; never seed production. ASSESSMENT_PROVIDER=meriton is reserved/unavailable. See [provider guide](assessment-provider.md).
- PROJECT_STORAGE disabled until authorized private bucket provisioning; PROJECT_SUPABASE_URL, PROJECT_SUPABASE_SERVICE_KEY, PROJECT_SUPABASE_BUCKET server-side only. PROJECT_ALLOW_ISOLATED_UNSCANNED=false. Configure size/rate limits from .env.example.
- NOTIFICATION_REMINDER_DAYS according to organizational policy.

## Promotion
PR → GitHub backend, frontend, dependency checks → approved merge → Vercel and Render build → read-only health/ready, correct commit and login smoke → release decision. Keep branch history and previous deploy ID. Phase 8.9 adds 0010_final_client_closure, 0011_demo_assessment_engine and 0012_backend_only_grants. Review the non-lossy rollback guard and [operator gates](../phases/Phase-8.9.md).

## Monitoring and recovery
Check /health (liveness, not DB) and /ready (database connection, 503 on outage).
Correlate X-Request-ID with structured backend operational logs and Server-Timing.
Monitor 5xx rates, 429, latency and database connection errors; alert thresholds
and on-call destination need operator configuration. Never implement artificial
keepalive traffic to evade free-host sleep. First request can be delayed by a
Render cold start even when subsequent navigation is fast.

If an app deployment fails, use provider deploy history to roll back to the
last known verified commit; verify health, readiness and protected routes again.
Do not downgrade database migrations in production without a reviewed backup,
compatibility plan and explicit approval. Application rollback alone is preferred
when schema remains backward compatible.

## Backup and restoration
Before production release, verify the Supabase project's actual plan, backup
retention, point-in-time recovery availability, and recovery objectives with the
owner. Provider features vary; none is assumed. An authorized operator can export
an encrypted-at-rest, access-restricted PostgreSQL custom-format backup with
pg_dump --format=custom --no-owner --no-acl; use a protected connection config,
not a password in the shell history. Store outside Git with retention, checksum
and key rotation. Back up private project objects separately with checksums and
their database metadata; database dumps alone do not contain uploaded files.
Restore into a new isolated DB using pg_restore --exit-on-error; compare schema,
constraints, row counts, sample synthetic lifecycle and file metadata, then
record restore duration and RPO/RTO. Do not restore over live data.
CI exercises a disposable browser DB dump and restore with
scripts/verify_restore_ci.sh, comparing table counts, row SHA-256 digests and constraints. It does not
test a live Supabase backup or production object restore.

See [release acceptance](release-acceptance.md) for the exact manual backup and storage configuration steps and current verified infrastructure boundaries.
