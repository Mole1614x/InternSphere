# Phase 5 — Assessment and evaluation management

## What was implemented and why
Phase 5 extends the existing authenticated FastAPI/React workspace, rather than
replacing the scheduling calendar. The company requires mandatory assessments
every 15 internship days, completion tracking, results where available, and
auditable administrative exceptions. The existing 15-day rule, IDs, membership,
JWT/RBAC, Ocean Glass and phase 4 numerical styling are preserved.

| Phase | Work |
| --- | --- |
| 5.1 | SQLAlchemy models and Alembic 0007; expand schedules, add attempts, results, history and exceptions |
| 5.2 | Server-authoritative eligibility, transitions, safe launch/resume, submission and sync |
| 5.3 | Provider adapter; opt-in fictional demo; external live integration blocked |
| 5.4 | Intern calendar, contextual actions, result/attempt detail and history |
| 5.5 | Admin monitoring, scoped search/filters, exceptions, confirmation and audit |
| 5.6 | Decimal score validation, provenance, applicable completion and evaluated-score summaries |
| 5.7 | Next Up, Needs Attention and shared priority-ordered Dynamic Island |
| 5.8 | Regression tests, documentation, feature branch and private design-preview build |

## Architecture
- **React/Vite:** reusable UI and route-level role guards; only render authoritative
  backend records in authenticated workspaces. Dedicated preview memory fixtures
  are clearly marked and do not reach the database.
- **FastAPI/Pydantic:** explicit role/ownership checks, request schemas, REST/OpenAPI.
- **PostgreSQL/SQLAlchemy:** atomic row locks, relational constraints, immutable
  lifecycle records, indexed filtering and authoritative score storage.
- **Alembic:** reproducible schema upgrade, preserving existing schedule IDs and dates.
- **JWT:** existing authenticated identity and token revocation. Provider secrets
  remain server-side; none are implemented or required for the fictional provider.
- **pytest/Playwright/Node/GitHub Actions:** disposable DB verification, UI and
  browser regressions; no production records in tests.

```mermaid
flowchart TD
  U[Intern or admin] --> UI[React Ocean Glass workspace]
  UI --> API[FastAPI role-scoped assessment API]
  API --> S[Assessment lifecycle service]
  S --> PG[(PostgreSQL schedules, attempts, results and audit)]
  S --> P{Configured provider}
  P -->|Explicit demo opt-in| D[Fictional deterministic provider]
  P -->|No authorized contract| X[Unavailable: fail safely]
  PG --> UI
  UI --> I[Shared Dynamic Island queue]
```

```mermaid
erDiagram
  INTERN_PROFILES ||--o{ ASSESSMENT_SCHEDULES : owns
  ASSESSMENT_SCHEDULES ||--o{ ASSESSMENT_ATTEMPTS : records
  ASSESSMENT_ATTEMPTS ||--o| ASSESSMENT_RESULTS : evaluates
  ASSESSMENT_SCHEDULES ||--o{ ASSESSMENT_HISTORY : audits
  ASSESSMENT_SCHEDULES ||--o{ ASSESSMENT_EXCEPTIONS : documents
  USERS ||--o{ ASSESSMENT_HISTORY : actor
  USERS ||--o{ ASSESSMENT_EXCEPTIONS : administrator
```

## Lifecycle and policy
```mermaid
stateDiagram-v2
    [*] --> Scheduled
    Scheduled --> Due: effective date reached
    Due --> Overdue: date passes
    Due --> InProgress: eligible launch
    Overdue --> InProgress: eligible launch
    InProgress --> InProgress: resume same attempt
    InProgress --> Submitted: demo provider confirms answers
    Submitted --> EvaluationPending: result not ready
    EvaluationPending --> Completed: validated result
    Submitted --> Completed: validated result
    Scheduled --> Bypassed: confirmed admin waiver
    Due --> Bypassed: confirmed admin waiver
    Overdue --> Bypassed: confirmed admin waiver
```
Scheduled/upcoming/due/overdue are date-derived, not separate stored states.
Rescheduling changes the effective date only, retaining original and previous dates.
Only unattempted scheduled milestones can be excepted. New dates must be within
the internship, today or later, and differ from the current date. Bypass requires
an explicit confirmation and reason (5–1000 characters), never produces a score
or completion timestamp. In-progress and evaluated attempts cannot be excepted
or overwritten. New attempts/retakes are not authorized by the supplied policy:
repeated launch resumes the same attempt. Future profile changes can reconcile
unattempted future dates, but cannot change completed, ongoing or excepted records.
Unused shortened milestones are cancelled with audit instead of destroyed.
Open attempts, results and provider references have uniqueness constraints.
Invalid transitions return 409; unauthorized roles 403, unowned records 404,
invalid input 422, unavailable provider 503. No overdue assessment blocks unrelated
features.

## Database migration
Run `alembic upgrade head` from backend. Migration
`0007_assessment_execution_assessment_lifecycle_and_results.py` extends
assessment_schedules (original effective date backfill, lifecycle, version,
composite owner uniqueness), adds assessment_attempts, assessment_results,
assessment_exceptions and assessment_history. Historic schedule completion
is preserved; legacy completed schedules without results remain unscored.
Downgrade is for a disposable database: it necessarily drops Phase 5 records.
Never downgrade a populated production DB without backup and migration plan.

## Provider readiness
Real Meriton AI integration is **blocked**: no authorized credentials, launch
contract, results endpoint or webhook documentation has been supplied.
No API endpoints are invented. Disabled/real mode fails safely. Demo mode uses
three fictional questions; server validates answers and grades deterministically.
The first sync moves submitted to evaluation pending; the subsequent sync receives
the verified local demo result. Invalid result payloads generate an audited
failure; retry never duplicates results. Do not enable demo on production or
share a database between real and demo modes. Demo results are permanently labeled
and score metrics are separated by provider provenance. To test, create a separate
disposable PostgreSQL database and set:
```dotenv
MERITON_MODE=demo
MERITON_DEMO_ENABLED=true
```
Default is disabled. No live webhooks or network retries are implemented without
the provider contract. The adapter's destination validator rejects untrusted
origins, malformed URLs and credential-bearing URLs.

## REST API
All under /api/v1; authentication and ownership required.
| Method | Endpoint |
| --- | --- |
| GET | /intern/assessments and /admin/assessments (admin paginated) |
| GET | /{role}/assessments/dashboard |
| GET | /{role}/assessments/{id} |
| POST | /intern/assessments/{id}/launch |
| POST | /intern/assessments/{id}/demo-submit (only when demo enabled) |
| POST | /{role}/assessments/{id}/sync |
| POST | /admin/assessments/{id}/reschedule |
| POST | /admin/assessments/{id}/bypass |

Scores use decimal arithmetic; percentage = obtained / maximum × 100, rounded
half-up to two decimals. Nonfinite, negative, inconsistent or out-of-range
scores are rejected. Missing results are null, not zero; waived schedules are
excluded from applicable milestones. Completed / applicable determines completion
progress; overdue/pending remain applicable. Average and highest consider only
evaluated percentages for the configured provenance. No invented pass threshold.

## Phase 4 corrections
Deactivation holds the intern row lock and closes an open work session at the
earlier of authoritative now/cutoff, closes an open break, records actor, actual
effective end and reason, revokes tokens and commits all changes together.
Abandoned sessions are counted once in the monitored union (eligible today or
open session); they are never added again to idle/working counts. The admin
summary exposes monitored separately from eligible.

## Interface and activity
The existing light/dark Ocean Glass surfaces, compact 12-hour clock with a
single red digit and the Today metrics remain unchanged. Assessment cards,
filters, details and score history exist on the existing navigation page.
Next Up/Needs Attention and the existing island consume role-scoped snapshots.
Priority 0 connection; 1 due/overdue/provider/exception alerts; 2 confirmations
and results; 3 ongoing work and assessment context; 4 ordinary progress/day
count. Polling, focus refresh, cross-tab invalidation and stable event IDs avoid
duplicate alerts. Persistent notifications and push infrastructure are Phase 7.

## Verification and remaining work
Local disposable PostgreSQL: 95 tests passed, including fresh migration,
schema drift check, downgrade/upgrade, ownership, concurrent launch,
score validation, failures, bypass/reschedule and Phase 4 regressions.
Node: 28 tests passed. Production and design-preview builds passed.
Preview Chromium: 24 of 25 on the first suite; the remaining accessible filter
label was corrected and both assessment preview tests then passed (all 25
distinct tests passed across the runs). Real-browser auth suite 6 passed and
assessment persistence/bypass test passed. GitHub CI separately gates merging;
do not treat a local pass as remote CI completion.
Private preview uses fictional in-memory records and resets on reload; it is
not the authenticated PostgreSQL environment. Existing URL and audience retained.
The hosted publication status and remote CI are tracked in the PR.

## Next: Phase 6
Secure versioned project uploads, protected downloads, project submission status,
admin review, feedback, approvals/revision requests. Phase 7 remains analytics,
durable notifications, reporting, historical attendance and bulk task work.
Phase 8 remains production security, performance, backup, physical-device and
cross-browser verification and final deployment. No Phase 6–8 work was started.
