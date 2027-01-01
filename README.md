# InternSphere

**One centralized workspace. Complete internship visibility.**

InternSphere is an internship management and workspace platform for administrators and interns. It brings daily assignments, attendance, productive work-hour tracking, assessment scheduling, project submissions, and performance analytics into a single workspace.

## Technology stack

- Frontend: React, Vite, Tailwind CSS, Lucide icons, Recharts (lazy-loaded analytics)
- Backend: Python, FastAPI
- Database: PostgreSQL, SQLAlchemy, Alembic
- Authentication: JWT with secure password hashing and role-based access
- Testing: pytest, Node test runner, Playwright, GitHub Actions
- Version control: Git and GitHub
- Local evaluator deployment: Docker Compose, Nginx reverse proxy, persistent PostgreSQL and private files

## Quick start for the evaluator (local, complete stack)

Install Docker Desktop (macOS/Windows) or Docker Engine + Compose v2 (Linux),
Git and OpenSSL. On macOS use Terminal; on Windows use Git Bash or WSL.
Clone the repository and run from its root:

```bash
git clone https://github.com/Mole1614x/InternSphere.git
cd InternSphere
./scripts/start-demo.sh
```

Open **http://localhost:5173**. Two fictional test accounts are created once:

| Role | Email | Initial password |
|---|---|---|
| Administrator | admin@intersphere.example.com | DEMO_ADMIN_PASSWORD in local .env.demo |
| Intern | intern@intersphere.example.com | DEMO_INTERN_PASSWORD in local .env.demo |

Read your private `.env.demo` locally; change the password at first login. No
shared password or cloud secret is committed. Keep the file private. Six sample
interns, two tasks per intern, automatic 15-day milestones and six department
question banks are generated from the local installation date. Assessment
scores are earned from actual attempts. The local demo accepts only fictional
files; it deliberately does not claim malware-scanner clearance.

Stop and retain data: `docker compose --env-file .env.demo -f compose.demo.yaml down`.
Restart with the same script. To intentionally destroy **only this disposable
demo** and all its data, use `docker compose --env-file .env.demo -f compose.demo.yaml down -v`
then remove `.env.demo` and rerun the script. Never run that reset against a
production database. The legacy DB-only `compose.yaml` remains for developers.

See [Phase 8.10](phases/Phase-8.10.md), [submission checklist and walkthrough](docs/submission.md),
[requirement traceability](docs/traceability.md) and [database schema](docs/database.md) and [module screenshots](docs/screenshots/README.md).
The hosted site is independent of this evaluator setup and may run an older release.

## Hosted application and handover

[InternSphere](https://internsphere-rho.vercel.app) · [Phase 8](phases/Phase-8.md) · [Client requirements](docs/client-requirements.md) · [User guide](docs/user-guide.md) · [Deployment](docs/deployment.md) · [Security](docs/security.md) · [API](docs/api-documentation.md) · [Testing](docs/testing.md) · [Changelog](CHANGELOG.md)

Repository: frontend/ React app, backend/ FastAPI and Alembic migrations, docs/ architecture and handover, phases/ implementation history, scripts/ isolated verification, .github/workflows/ CI.

## Design direction

Ocean Glass: cool icy-blue surfaces, teal accents, subtle glass ribbons, an expandable top-centered internship progress capsule, and restrained comet-style completion indicators. Admin and intern workspaces share this design system.

## Development

For the implementation history, technology choices, diagrams and next-phase roadmap, see [Phase 1 documentation](phases/Phase-1.md) and the [advanced Dynamic Island architecture](docs/dynamic-island.md).

The application is being implemented incrementally. The FastAPI service and PostgreSQL connectivity are implemented. The initial identity and organization models and Alembic migration are implemented. The React/Vite/Tailwind foundation, real API connection check and interactive Ocean Glass workspace design previews are implemented. The backend now includes JWT login, Argon2id passwords, role and ownership dependencies, first-login password change, token revocation, and administrator password reset. The browser login, mandatory first-login password change, logout and protected role-specific workspaces are implemented. Phases 2–7 connect the business modules; Phase 8 strengthens production readiness. The current release uses the client-permitted timed demonstration assessment provider; the genuine Meriton connection is deferred. Production storage, a trusted malware scanner and safe promotion remain release gates.

### Start PostgreSQL (Docker Desktop / Compose)

From the repository root:

```bash
cp .env.example .env
# Set POSTGRES_PASSWORD in .env to a unique random password.
# Generate one locally with: openssl rand -hex 24
# Also set JWT_SECRET_KEY to a separate random key (openssl rand -hex 32).
docker compose up -d db
docker compose ps
```

The database uses a persistent named volume and listens on the local machine only.
Alternatively, create a PostgreSQL database and user locally, and set the
matching `POSTGRES_*` values in the root `.env`. Do not reuse production
credentials. The Compose database user and password apply when its volume is
first initialized; changing the environment later does not rotate an existing
database user's password.

### Run the backend locally (macOS/Linux)

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt -r requirements-dev.txt
python -m alembic upgrade head
# Interactive setup: create your first administrator (no default credentials).
python -m app.cli.create_admin --email admin@example.com --name "Administrator"
python -m uvicorn app.main:app --reload --port 8000
```

- API liveness: http://localhost:8000/health
- Database readiness: http://localhost:8000/ready (200 when connected, otherwise 503)
- Swagger UI: http://localhost:8000/docs
- OpenAPI schema: http://localhost:8000/openapi.json

In another terminal, from `backend/` with the virtual environment activated, run `python -m pytest -q` to verify the API and authentication contracts.

To run the opt-in integration checks against the configured PostgreSQL instance:

```bash
RUN_DB_INTEGRATION=1 python -m pytest -q
```

GitHub Actions also runs the backend tests using an isolated PostgreSQL service
on pull requests and pushes to `develop` or `main`. Its test-only credentials
are confined to the temporary CI database.

The integration checks verify both connectivity and migrated database constraints.
Schema tests insert synthetic records inside rolled-back transactions. Authentication integration tests also create and delete uniquely identified synthetic accounts; run these only against a disposable test database.
Run them only against a development or test database. Stop the local database with `docker compose down`
(data persists in the volume).

### Run the frontend

In a separate terminal, with the backend running:

```bash
cd frontend
npm ci
npm run dev
```

Open http://127.0.0.1:5173 to sign in using the administrator created by the CLI. For local HTTP development set AUTH_COOKIE_SECURE=false in your root .env (use true for HTTPS deployment). The explicit /preview/intern and /preview/admin routes are enabled only in development or a dedicated design-preview build. The backend/database connection check remains at http://127.0.0.1:5173/connection. Preview data is fictional; authenticated dashboards never substitute it for actual records. Use Node.js 24 LTS. Run `npm test` and `npm run build` to validate
the frontend. Browser tests: see the frontend README for the separate production-auth and design-preview test builds. See [frontend instructions](frontend/README.md) for details.

See [authentication](docs/authentication.md), [architecture notes](docs/architecture.md) and [database design](docs/database.md) for module boundaries, the ER diagram and migration workflow.

Only synthetic demonstration data will be committed. Keep secrets, real intern records, private project files and credentials out of the repository.

## Phase 2 — Department and internship management

The authenticated admin workspace now provides Department and Intern management,
secure onboarding, account lifecycle, backend-calculated internship dates and
the generated assessment calendar. The intern workspace displays its own
timeline and calendar. The Dynamic Island receives supported organization
events; time stays in the compact pill and the hero displays calendar date.

Run the **existing** installation instructions with `alembic upgrade head` to
apply migrations 0003 and 0004. Create the first admin using the existing CLI;
use the Admin → Departments / Interns pages to register an intern with a
temporary password. Sign in as that intern and change the temporary password.
Calendar milestones appear automatically, independently of Meriton AI.
Assessment execution and audited exceptions are now covered in Phase 5; attendance and work tracking were implemented in Phase 4.

See [Phase 2 documentation](phases/Phase-2.md) for architecture, business rules,
API endpoints, migration details, tests and limitations.

## Phase 3 — Daily task and activity management

Apply migration 0005 with `alembic upgrade head`. Sign in as admin, open Tasks,
choose an active department and eligible intern, and assign morning/evening work.
Interns can view My Tasks, start, block with reason, resume, complete and add
remarks. The dashboard and Dynamic Island use authenticated task summaries.
Completed/cancelled assignments are retained; amendments are audited.

See [Phase 3 documentation](phases/Phase-3.md) for schema, API, rules, diagrams,
test evidence and Phase 4 roadmap. Run the database tests only against a
disposable PostgreSQL database. Attendance and time tracking are covered by Phase 4 below.


## Phase 4 — Attendance and productive work sessions

Apply migration `0006_work_attendance` using `alembic upgrade head`. Eligible
interns check in, pause for breaks, resume and check out. Backend records and
integer-second calculations persist across refreshes; the Today card, Work
Hours, Attendance and Dynamic Island share server-derived session data. Admins
can monitor sessions, mark attendance and leave, adjust work policy and correct
closed durations with documented reasons. Attendance is independent of the
eight-hour working target. Read [Phase 4 documentation](phases/Phase-4.md) for
database diagrams, APIs, date policy, verification, and limitations.

## Phase 5 — Assessment execution and evaluation

Apply migration `0007_assessment_execution` with `alembic upgrade head`.
Interns can review mandatory 15-day milestones, launch an eligible assessment
through the configured provider, track evaluation and review results.
Admins can filter schedules, reschedule or bypass unattempted milestones with
confirmed reasons, view audit history and retry supported synchronisation.
The dashboard and Dynamic Island use backend-derived assessment state.

**Current release:** `ASSESSMENT_PROVIDER=demo` enables the fully functional
department MCQ engine after migrations and deployment approval. No official Meriton AI
API is required for this client-permitted release. Actual answers are saved and
evaluated on the server; results are explicitly demonstration records. The future
Meriton provider remains reserved and unavailable until authorized integration.
See [assessment provider](docs/assessment-provider.md) and [Phase 5](phases/Phase-5.md).

## Phase 6 — Projects and versioned submissions

Apply migration `0008_project_management`. Admins can create, allocate and
archive department projects; interns maintain drafts, attach files and submit
versions. Reviewers can provide feedback, request revisions and approve exact
versions. Database-derived summaries and activity events feed both workspaces
and the Dynamic Island.

Production storage defaults to disabled. Configure a **private** Supabase bucket
server-side; production attachments stay quarantined pending an authorized
malware-scanning integration. Isolated test-storage configuration, complete
architecture, route reference and verification are in
[Phase 6 documentation](phases/Phase-6.md).

## Phase 7 — Analytics, reports, notifications and bulk tasks

Apply migration `0009_analytics_notifications`. Dedicated My Performance and
Analytics pages read the same backend reporting service as protected CSV,
Excel and PDF exports. Missing attendance remains unresolved and coverage is
reported separately; no fictional results are counted in production.
Persistent in-app notifications support unread state, preferences and deadline
reminders on polling. Admins can process confirmed, atomic, idempotent task batches.
Set `NOTIFICATION_REMINDER_DAYS` in the backend environment if needed. Browser
push is not configured. See [Phase 7 documentation](phases/Phase-7.md) for
calculation rules, architecture, endpoints, tests and known limitations.

## Master roadmap

| Phase | Scope |
|---|---|
| 1 | Foundation, authentication, role workspaces and Ocean Glass |
| 2 | Department/intern management, internship timeline and assessment calendar |
| 3 | Daily task assignments and lifecycle |
| 4 | Attendance, productive hours and administrative activity tracking |
| 5 | Meriton AI assessment execution, results, rescheduling and bypass |
| 6 | Project workspace, secure uploads, versions and administrative reviews |
| 7 | Individual and organization analytics, reporting, persistent notifications and push |
| 8 | Deployment, security hardening, optimization and submission documentation |

## Final closure candidate

See [Phase 8.9](phases/Phase-8.9.md) for the client traceability, demonstration walkthrough, release gates and operator configuration. This remains a release candidate; production private storage/scanning and recovery acceptance are not verified. Genuine Meriton integration is out of current scope.

The owner-approved current assessment solution is the operational, timed MCQ demonstration provider. See [assessment provider](docs/assessment-provider.md) for configuration, admin/ intern workflow, provenance and future Meriton contract boundary.

Final operator setup, backup procedure, scope and release classification: [Phase 8.9 release acceptance](docs/release-acceptance.md).
