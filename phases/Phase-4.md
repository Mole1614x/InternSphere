# Phase 4 — Attendance, working hours & work session management

## 1. Objective and scope

Connect the approved InternSphere intern and administrator workspaces to a persistent,
server-authoritative attendance and time-tracking engine. Existing Phase 1–3 login,
RBAC, department, onboarding, assessment-calendar, task and Dynamic Island code is
extended, not replaced.

| Subphase | Implementation |
|---|---|
| 4.1 | PostgreSQL attendance, work session, break interval, versioned work policy and history schema; Alembic 0006 |
| 4.2 | Transactional check-in, take break, resume, check-out, validated state transitions and replay-safe commands |
| 4.3 | UTC integer-second duration calculation, daily totals, target, remaining, overtime, midnight handling |
| 4.4 | Existing Today card, live timer, contextual controls, Work Hours and weekly/range history |
| 4.5 | Admin activity overview, date/department/name/status/target filters, record detail and audited closure/corrections |
| 4.6 | Intern attendance calendar and monthly percentage; admin attendance filters and correction history |
| 4.7 | Shared work snapshot, existing P0–P4 island queue, automatic confirmations, active/break context and target events |
| 4.8 | PostgreSQL, frontend, browser and regression checks; GitHub review, preview deployment and documented limitations |

## 2. Technology decisions

| Technology | Why used in this phase |
|---|---|
| FastAPI & Pydantic | Strict command schemas; JSON REST endpoints; existing role dependencies, cookie/CSRF and JWT authorization; Swagger/OpenAPI |
| PostgreSQL & SQLAlchemy | Foreign keys, unique daily attendance, partial unique open-session/open-break indexes, transactions and row-level locks |
| Alembic | Incremental reversible migration with initial 480-minute policy; existing Phase 1–3 records left unchanged |
| Python datetime & zoneinfo | Authoritative UTC timestamps, IANA organization timezone, local calendar-day cutoffs, integer arithmetic |
| React / JavaScript / Vite | Extend the existing JavaScript/JSX codebase and shared components (no unrelated TypeScript migration) |
| Browser monotonic performance clock | Interpolate display only, one shared ticker, no API call each second; focus, reconnection and invalidation reconcile with server |
| Existing Ocean Glass CSS, Lucide, Dynamic Island | Keep existing design, red first digit, responsive shell, comet and interruptible island motion; no separate notification engine |
| pytest / Node / Playwright / GitHub Actions | Integration verification against disposable PostgreSQL, pure timer tests, live authenticated and explicit fixture-preview workflows |

## 3. Database architecture

```mermaid
erDiagram
  INTERN_PROFILES ||--o{ ATTENDANCE : records
  WORK_POLICIES ||--o{ ATTENDANCE : snapshots
  ATTENDANCE ||--o{ WORK_SESSIONS : groups
  WORK_SESSIONS ||--o{ WORK_BREAKS : pauses
  ATTENDANCE ||--o{ WORK_STATUS_HISTORY : audits
  WORK_SESSIONS |o--o{ WORK_STATUS_HISTORY : transitions
  USERS ||--o{ WORK_STATUS_HISTORY : actor
  USERS |o--o{ WORK_POLICIES : revises
```

Migration `0006_work_attendance` revises `0005_daily_tasks`. It creates:

- **work_policies**: immutable revisions with effective date, weekday mask, minute target,
  author and reason. Initial eight-hour Monday–Friday policy. Admin revisions apply to new records.
- **attendance**: unique intern + organization date; attendance category, target seconds,
  policy/zone snapshot, version, optional additive correction (effective replacement totals),
  correction author/reason/timestamp. Raw work durations are derived from intervals, never
  duplicated as independently mutable counters.
- **work_sessions**: server check-in/out, state, version, end-of-day cutoff and closure reason.
  Composite foreign key enforces session ownership of attendance. Partial unique index
  prevents two open sessions per intern.
- **work_breaks**: arbitrary number of server-timestamped intervals per session; partial
  unique index prevents multiple open breaks.
- **work_status_history**: append-only through the application. Records actor, intern,
  attendance, session, prior/new state, UTC timestamp, reason, before/after correction
  values and unique actor + request UUID/fingerprint.

User rows serialize every state transition and correction, including concurrent
account management. Version checks reject stale session or attendance commands.
Server timestamps and latest checkout validation prevent overlapping sequential sessions;
breaks can only start from Active and end from On break. The database constraints
independently reject simultaneous open intervals. This is an application audit trail,
not an externally tamper-proof ledger.

## 4. Session state machine

```mermaid
stateDiagram-v2
  [*] --> NotCheckedIn
  NotCheckedIn --> Active: Check in (eligible)
  Active --> OnBreak: Take break (Lunch Time)
  OnBreak --> Active: Resume
  Active --> CheckedOut: Check out (Sign Out)
  OnBreak --> CheckedOut: Close break and check out
  Active --> CheckedOut: Admin closure (Launched)
  OnBreak --> CheckedOut: Admin closure (Launched)
  CheckedOut --> Active: Additional eligible same-day session
```

- An intern cannot supply arbitrary timestamps or work for another intern.
- An identical request UUID and fingerprint returns current authoritative state without
  applying the command twice; a different operation with the UUID is rejected.
- Check-out requires confirmation; logout or browser closure does not end work.
- Additional sessions on the same day are allowed until local midnight, except on a
  corrected day or one classified absent, leave or non-working.
- **Overnight decision:** daily sessions cannot accrue beyond their organization-local
  midnight. A session not closed before cutoff stays open, flagged for attention, with
  accrual capped and break/resume disabled. Intern check-out or administrator closure
  records the capped endpoint with an audit entry; another session cannot start until
  closure. This avoids incorrectly crediting abandoned overnight sessions. Actual
  overnight shift work is not supported in Phase 4.
- Admin closure requires a reason. Inaccurate closed hours can be corrected using
  explicit replacement totals without editing raw intervals. Both before/after values
  and the responsible actor are retained. Additional check-in on that corrected date
  is blocked, preventing conflicting effective totals.

## 5. Time and attendance rules

All times originate on the server in UTC to whole seconds. For each session:

```text
effective_end = min(checkout or server_now, local_midnight_cutoff)
gross_seconds = max(0, effective_end - checkin)
break_seconds = sum(valid, clipped break intervals)
productive_seconds = gross_seconds - break_seconds
daily_productive = sum(eligible session productive seconds) or audited corrected total
remaining = max(0, target - daily_productive)
completion = daily_productive / target * 100 (if target > 0)
overtime = max(0, daily_productive - target) (if target > 0)
```

No break is counted as productive work. A 09:00–13:00 active period followed by
14:00–18:00 active work represents 8 productive hours and one hour of break.
All daily records keep the target and timezone used when created. The organization
timezone is the existing deployment setting `ORGANIZATION_TIMEZONE` (default
`Asia/Kolkata`); changes require an intentional deployment configuration update.

- Only enabled interns within their inclusive internship dates and configured working
  days can check in. A valid check-in marks Present independently of goal completion.
- An administrator can mark Present, Absent or On Leave, with a reason. Approved leave
  is represented by an audited On Leave record, including eligible future working
  dates. Current unmarked days are not automatically absent; future days never become
  absent. Valid sessions cannot be reclassified absent/leave without removing their
  meaning; corrections do not erase work history.
- A past, unrecorded eligible working day for an enabled intern is **derived Absent**
  using its effective policy; non-working days are shown separately. Current unmarked
  dates remain unmarked; dates outside the internship are excluded. Derived rows do
  not create database records on GET. Explicit correction materializes a daily record.
- Monthly attendance percentage is Present / (Present + Absent), excluding leave,
  non-working, future and unmarked days. No denominator returns unavailable.
  Attendance is distinct from working state, account activation and task status.
- Recorded daily totals and policies remain stable. Unrecorded past days are based
  on the current profile/activation and historical policy revision; Phase 4 does
  not have historical activation or profile date revision snapshots. For precise
  treatment of legacy/transferred interns, admins should mark/correct records.

## 6. API reference

All paths below are under `/api/v1`, protected by the existing authentication and
first-login password gate. Intern routes derive ownership from the authenticated
identity. Admin routes require admin access. Mutation bodies reject extra fields.

| Method | Path | Purpose |
|---|---|---|
| GET | /intern/work/current | Current session, today totals, target, server time, eligibility, recent events |
| POST | /intern/work/check-in | Start server-timestamped session |
| POST | /intern/work/take-break | Pause productive time |
| POST | /intern/work/resume | Close break, resume work |
| POST | /intern/work/check-out | End session and any open break |
| GET | /intern/work/history | Paginated date range with sessions/breaks and period aggregate |
| GET | /intern/attendance | Monthly calendar and summary |
| GET | /admin/work/summary | Organization work monitor, attendance and event snapshot |
| GET | /admin/work/records | Paginated day/date range, department, intern, search, status, attendance, target and attention filters |
| GET | /admin/work/records/{intern_id}/{day} | Detailed sessions, breaks and latest 200 audit entries |
| POST | /admin/work/{intern_id}/force-close | Reasoned versioned administrative closure |
| PUT | /admin/attendance | Mark/correct attendance, actor and reason audited |
| PUT | /admin/work/hours | Correct closed productive/break totals, originals preserved |
| GET / POST | /admin/work/policy | Read current/history or append new policy revision |

Example check-in body: `{"request_id":"<new UUID>"}`.
Other transitions require `session_id`, `version`, and new request UUID. Admin
corrections require record version, reason, intern ID and date; check current
OpenAPI documentation at `/docs` for exact contracts.

## 7. Frontend & Dynamic Island

```mermaid
flowchart LR
  A[Work controls] --> B[Shared work snapshot]
  B --> C[Role-scoped REST API]
  C --> D[Locked SQL transaction]
  D --> E[(PostgreSQL)]
  D --> B
  B --> F[Today card and Work Hours]
  B --> G[Attendance and admin monitor]
  B --> H[Existing Island priority queue]
  H --> A
```

The existing dashboard keeps the greeting, date, internship week, department,
Today and Next Up layout. The work timer and contextual controls are inside Today,
with details on Work Hours and an Attendance sidebar entry. The administrator
dashboard adds work context to Needs Attention instead of extra metric cards.

The shared snapshot refreshes every 30 seconds, on focus, visibility, reconnect,
mutations and BroadcastChannel invalidation. Only timer display components subscribe
to a singleton monotonic ticker. Optimistic clocks freeze on stale state and
reconcile to the server. Buttons are disabled during mutations and stale state.
The existing P0–P4 queue accepts check-in, break, resume, checkout, target and
exception events; stable IDs and previous snapshots prevent recurring event floods.
Admin routine events are grouped. The island shows context without relocating
the pill or restoring a large wall clock. The red leading digit, tabular numerals,
comet progress, theme, satellite limit and reduced-motion support are preserved.
These updates use polling/invalidation, not push networking.

## 8. Setup and verification

Run installation as documented in README. Apply `alembic upgrade head` from
`backend/`; start FastAPI and React. Register an eligible intern; change the
temporary password; check in, take multiple breaks, resume and check out.
Use Work Hours and Attendance to inspect history, and admin Work Hours to
filter, close or correct records and adjust working policy.

Run tests against **disposable** PostgreSQL only:

```bash
cd backend
python -m alembic upgrade head
python -m alembic check
RUN_DB_INTEGRATION=1 python -m pytest -q
cd ../frontend
npm ci
npm test
npm run build
```

The existing CI test workflow seeds a disposable PostgreSQL database for live
browser flows; it runs auth, organization, tasks, and work tests against FastAPI,
then builds the explicit design-preview mode and checks both role previews.

### Release verification (30 December 2026)

- PostgreSQL: **81 backend tests passed** (71 prior tests plus 10 Phase 4 tests);
  schema upgrade, downgrade to base, re-upgrade, and Alembic consistency check passed.
- Frontend: **27 unit tests passed**; production and design-preview builds compiled.
- Chromium: **31 browser tests passed** (6 auth, 1 organization, 1 tasks,
  1 live work workflow, 20 prior preview regressions, 2 new work preview workflows).
  Live workflow uses real FastAPI/PostgreSQL; covers check-in, refresh, cross-tab
  reconciliation, break/resume, network recovery, check-out and audited admin correction.
- Both GitHub Actions workflows passed on the implementation head
  [6c81b8c](https://github.com/Mole1614x/InternSphere/commit/6c81b8c1df5edd0732cd54b57e5eafab7a0c8b9c)
  in [PR #23](https://github.com/Mole1614x/InternSphere/pull/23).
  The release-documentation commit reruns those checks; see the PR for final status.
- Updated existing owner-only Site preview, version 12, with unchanged audience:
  [intern](https://intersphere-phase-110-preview.coatedcake8.chatgpt.site/#/preview/intern)
  and [admin](https://intersphere-phase-110-preview.coatedcake8.chatgpt.site/#/preview/admin).
  The staged Site build was exercised in a browser (check-in, break, admin activity
  and attendance), and publication was confirmed by Sites. The published URL
  requires authenticated access, so a second browser smoke check against the
  deployed URL could not be performed. The demonstration is fictional and
  non-persistent, not a hosted production backend; its sample policy uses all days
  to facilitate the demo, whereas PostgreSQL defaults to Monday–Friday.

## 9. Limitations and future work

- No overnight shifts, payroll, external tamper-proof auditing, or surveillance.
  Abandoned sessions require an explicit checkout or admin closure.
- Approved leave is an admin attendance classification; separate leave application
  workflow and holidays/exceptions beyond weekly working days are future policy extensions.
- Date ranges are bounded to 31 days, UI pages to 100 records. Admin aggregation
  bulk-loads scoped records and filters before server-side pagination; high-volume
  reporting and database-native long-range analytics belong to Phase 7.
- Recent island events are not persistent user notifications. Admin target events
  reflect snapshot count changes; exact instantaneous target transitions are not
  push-delivered. Audit detail currently shows the latest 200 events for a day;
  raw history remains in PostgreSQL.
- The hosted Site is a labeled, fictional, non-persistent demonstration. Production
  authentication, intervals, attendance and file access are not simulated; actual
  FastAPI/PostgreSQL deployment remains Phase 8.

## 10. Next: Phase 5

Implement Meriton AI assessment execution, actual launch or documented mock
provider, score/result tracking, admin rescheduling/bypass with reasons and audit,
and assessment notifications. Leave project submissions for Phase 6, advanced
analytics/persistent notifications/push for Phase 7, and deployment/final security
hardening for Phase 8. Retain Phase 3 bulk task assignment, controlled reopening
and durable notification history as backlog.
