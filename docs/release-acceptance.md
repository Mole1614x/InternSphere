# Phase 8.9 release acceptance and operator handover

**Release candidate — not v1.0.0.** No new phase or module. Source and preview
work independently of production infrastructure. Never reset or reseed production.

## Verified baseline (31 December 2026)

- PR #30 is open; no submitted review or unresolved inline review threads.
- Previous fully tested assessment-engine commit
  [d38d76c](https://github.com/Mole1614x/InternSphere/commit/d38d76c866aaf5447b47ce5a4e471751a9f51c2e):
  133 backend, 33 frontend unit, 50 Chromium, 7 Firefox and 7 WebKit executions
  passed (230 total). [CI screenshot artifact](https://github.com/Mole1614x/InternSphere/actions/runs/53007277778/artifacts/18346992446).
  See the PR for new run evidence, failures, corrections and counts.
- Render's live main deploy is Phase 8 commit ba3d581728937840e26396ddadb78463391c258d;
  its start command upgrades Alembic automatically. Do not merge into main before backup/configuration approval.
- Supabase PostgreSQL 17 reported ACTIVE_HEALTHY and revision 0009_analytics_notifications;
  plan Free. All 28 production public tables currently have RLS with no client
  policies (intentional, server-only), but existing anon and authenticated direct
  grants were confirmed. 0012 removes those grants for the app tables.
- Storage bucket listing empty; project-file and object counts zero at the
  time of the read-only audit. No private ClamAV service in Render workspace.
  Render backend is Free; no storage/scanner/demo-provider variables were present.
- Production browser smoke reached Render Application loading, timed out the initial session check, then recovered to the login form and same-origin /ready returned database connected after retry. This is cold-start evidence, not authenticated analytics timing.
- Private design preview was published using fictional, ephemeral data. A
  browser reached its owner sign-in wall; hosted authenticated QA needs authorized
  access. The real backend and disposable database were tested by CI.
- Real Meriton integration is explicitly deferred. The client permits the functional
  internally evaluated demonstration solution.

## Operator steps (no paid resources, no secrets in chat)

### A. Private backup first

Supabase Free has no guaranteed downloadable scheduled backup. See
[Supabase backups](https://supabase.com/docs/guides/platform/backups) and
[backup/restore CLI guide](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore).
Use the existing session-pooler connection from Supabase **Connect** (port 5432),
or direct connection if IPv6 is supported. Do not reset a database password
solely for backup; that can break the live backend. On your trusted Mac,
with PostgreSQL 17+ client tools installed and FileVault or another encrypted
volume, create a private application-schema backup before migration:

```bash
umask 077
mkdir -p "$HOME/InternSphere-private-backups"
cd "$HOME/InternSphere-private-backups"
# Enter the actual host and user copied from Connect -> Session pooler.
# No password in the command: pg_dump prompts for it privately.
read -r "PGHOST?Supabase session pooler host: "
read -r "PGUSER?Supabase session pooler user: "
export PGHOST PGUSER PGPORT=5432 PGDATABASE=postgres PGSSLMODE=require
pg_dump -W --schema=public --format=custom --no-owner --no-acl \
  --file=intersphere-before-89.dump
pg_restore --list intersphere-before-89.dump > intersphere-before-89.toc
shasum -a 256 intersphere-before-89.dump > intersphere-before-89.sha256
unset PGHOST PGUSER PGPORT PGDATABASE PGSSLMODE
```

This is a restore-capable application-schema snapshot, not Supabase platform
auth/storage roles/settings or files. Verify file nonempty, TOC and checksum.
Use Supabase's official full roles/schema/data export if platform-level recovery
is needed. Keep the backup outside Git, encrypted, and private. Restore to a
disposable PostgreSQL 17 database; compare table counts, row digests and
constraints, and verify migrations and authorized login. Do not restore on
production. Set retention and RPO/RTO with the organization. Store object
copies separately with SHA-256 and metadata manifests once uploads exist.
Capture config key names and secure provider secret recovery procedures,
never plaintext keys in a repository. Git history and CI build/screenshot
artifacts are separate release evidence, not database backups.

### B. Private storage

Open the existing Supabase project's **Storage → New bucket**. Name:
`intersphere-projects`. **Public bucket OFF**; max object size **8 MiB (8,388,608 bytes)**.
Backend sends opaque validated object bytes as `application/octet-stream` (not
original MIME), so allow that transport MIME if requiring a bucket MIME rule.
The server validates the original extension, provided content type, signatures,
UTF-8/JSON and archive structure. No anonymous or authenticated bucket/object
policies; only the backend uses a server-held privileged key. Use Storage
Dashboard/API, not direct SQL edits to provider-managed object metadata.

In Render **internsphere → Environment**, set the exact keys only (do not put
them into Vercel):
```dotenv
PROJECT_STORAGE=supabase
PROJECT_SUPABASE_URL=https://dhnrctpoujbcrdcdkiil.supabase.co
PROJECT_SUPABASE_BUCKET=intersphere-projects
PROJECT_SUPABASE_SERVICE_KEY=<legacy server-only service_role JWT from Supabase Settings/API Keys>
PROJECT_MAX_FILE_BYTES=8388608
PROJECT_MAX_FILES=8
PROJECT_MAX_TOTAL_BYTES=26214400
PROJECT_ALLOW_ISOLATED_UNSCANNED=false
```
The adapter expects a legacy service-role JWT for the Bearer and apikey
headers; do not use the publishable/anon key. Save secrets only in Render.
Stage changes using the provider's save-only option if available; do not
prematurely redeploy with incomplete settings. 8 MiB supports small PDFs,
text/code, images and short compressed demos; larger videos may need future
bounded chunked upload and operator-reviewed gateway/scanner/storage capacity.

Verify via SQL metadata only and a dedicated authorized synthetic upload using
the app. Verify private access and rejection of direct anonymous downloads.
No private bucket alone establishes an end-to-end upload success.

### C. Scanner

Render Free web services cannot receive private-network traffic, and a new
private worker/service is not supplied by the Free plan. An actual ClamAV engine
needs adequate RAM and regularly updated signatures; do not colocate it blindly
on the free Python instance. **Do not expose clamd on an internet-facing port.**
If a trusted private same-region scanner is available, provision an isolated
daemon on the private network with signature updates, restricted peers, bounded
stream size, health monitoring, and known endpoint. An authorized TLS/mTLS scan
gateway would require a separately reviewed adapter and hosting. Keep disabled
scanner/fail-closed quarantine until this is available. No paid plan purchased.

```dotenv
PROJECT_SCANNER=clamd
PROJECT_CLAMD_HOST=<trusted private DNS hostname>
PROJECT_CLAMD_PORT=3310
PROJECT_SCAN_TIMEOUT_SECONDS=15
```

Verify against a benign synthetic document and a standard approved harmless
signature test in isolation. Unavailable scanner must quarantine; detection
must reject. Retry only authorized quarantined submissions; never manually
override a scan. The CI clamd signature fixture only validates engine and
protocol compatibility, not the live daemon, signatures or network.

### D. Enable assessments and deploy

After the backup is confirmed and migration authorized, promote the existing
PR through develop then main. In Render configure:
```dotenv
ASSESSMENT_PROVIDER=demo
ASSESSMENT_EXPIRY_POLL_SECONDS=15
APP_ENV=production
POSTGRES_SSLMODE=require
```
Use verify-full with the host's CA when available; require provides encryption
but not full certificate hostname verification. Verify the existing bootstrap
admin exists; remove all three BOOTSTRAP_ADMIN_* temporary fields after setup
(operator action, no reset). Preserve database and JWT secrets. No actual
Meriton API key or external credentials are needed. Deployments must use the
same approved commit; verify health/ready, schema (new head 0012), RLS/ACLs,
existing record counts, all six banks/30 starter questions and provider
provenance without creating production fixtures by default.

### E. Acceptance and handover

See [client traceability](client-requirements.md), [architecture and ER](architecture.md),
[database](database.md), [API](api-documentation.md), [security](security.md),
[testing and performance](testing.md), [user guide](user-guide.md) and
[assessment service](assessment-provider.md). Live site:
https://internsphere-rho.vercel.app; private fictional design preview:
https://intersphere-phase-110-preview.coatedcake8.chatgpt.site.

Use explicitly authorized synthetic admin/intern test records, ideally isolated
from production. Execute the admin and intern user-guide sequences, file version
history/preview lifecycle, timed MCQs, notifications and analytics. Confirm
keyboard/touch, reduced motion, physical devices as available, warm/cold API
timing and production commit. Report each failed or inaccessible check, not only
passes. No real-user password sharing or production reseeding. Deactivate
temporary accounts after the accepted demonstration according to retention policy.

## Decision

Only release v1.0.0 after latest CI passes, recoverable private backup and
isolated restore are verified, secure storage and real scanner are operating
or a separately authorized limitation is explicitly accepted, controlled hosted
assessment and end-to-end workflows are tested, unresolved CVEs are remediated
or approved with risk review, and owner authorizes the stable tag. A code-level
release candidate is not proof of stable production readiness.

The release candidate now includes a single bounded initial-session wake retry with visible feedback, rather than an automatic mutation retry or keepalive. The existing design is unchanged. Confirm its behavior after the latest production deploy.
