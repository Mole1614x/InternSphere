# Phase 7 — Analytics, reporting, historical attendance and notifications

## Objective and baseline

Phase 7 extends the verified Phase 6 project management baseline without changing the existing auth boundary, internship calendar, 8-hour time engine, Ocean Glass design, or Dynamic Island priority system. The production data source is PostgreSQL, not visual fixtures. Phase 8 is reserved for final security, deployment, optimization, and submission verification.

| Subphase | Implementation |
|---|---|
| 7.1 | Shared bounded analytics service, authoritative daily attendance, working hours, task, assessment, project and internship cohorts |
| 7.2 | Intern My Performance, daily attendance drill-down, periods, accessible data table and historical bar charts |
| 7.3 | Admin Analytics, department and individual scopes, duration/status/period filters and attention indicators |
| 7.4 | Protected CSV, XLSX and PDF exports using the same filter service |
| 7.5 | Persistent in-app notification center, unread count, read/read-all, preferences, replayable event materialization, cross-tab refresh |
| 7.6 | Admin bulk allocation, deadline change/cancel, explicit recipients, idempotent receipt, version checks and histories |
| 7.7 | Compact dashboard links, Ocean Glass light/dark and responsive tables, existing island event prioritization |
| 7.8 | Tests, migration, CI integration, documentation and release verification; see PR for live release evidence |

## Architecture

```mermaid
flowchart LR
  UI[React role workspace] -->|Session cookie + REST| API[FastAPI + role guard]
  API --> A[Analytics service]
  API --> B[Bulk commands]
  API --> N[Notification materializer]
  A --> DB[(PostgreSQL records)]
  A --> R[CSV XLSX PDF renderer]
  B -->|One transaction| DB
  N -->|Read committed domain history| DB
  DB -->|Recipient records| N
  N --> UI
  UI --> I[Dynamic Island priority controller]
  R -->|Authorized file response| UI
```

### Metric and cohort definitions

- **Period:** Inclusive organization calendar date range, grouped by calendar day, Monday-start week or calendar month. Task cohort = scheduled date, assessment cohort = effective assessment date, project cohort = assignment deadline. Counts are the current status of those period cohorts, not reconstructed point-in-time snapshots. All results remain individual records, never a weighted rating.
- **Population:** Current profile department, account and internship status; filter by department, intern and duration. Dates clipped to the intern's recorded internship. Department changes are not reconstructed historically. No cohort/batch entity currently exists.
- **Attendance:** Present / applicable working days only when every applicable historical date is resolved. Missing records are explicitly unmarked, not absent. Coverage = resolved present+absent / applicable days. A separate resolved-day rate = present / resolved days, clearly labelled. Leave, non-working days and future dates excluded; current and partial sessions distinguished. No holiday registry exists; existing effective weekday policy and explicitly recorded non-working/leave records apply. The preexisting attendance calendar shows present/(present+absent), labelled as a resolved-day rate.
- **Time:** Productive time sums backend work sessions minus breaks, honoring cutoff and authorized corrections. Target = policy-derived seconds for applicable days; average daily productive time uses recorded historical days; completion = productive/target. Targets may exceed 100% due to overtime; empty denominator is unavailable. Partial day figures are not final.
- **Tasks:** Current completed / non-cancelled assignments in scheduled-date period, pending = total minus completed, blocked and overdue detected from canonical status and deadline. 
- **Assessments:** Completed / non-bypassed, non-cancelled milestones. Actual confirmed evaluated result only, never inferred. Demo attempts excluded from production obligation and score counts; score source indicated; average and highest only from evaluated results. Real Meriton API blocked until authorized official contract and credentials.
- **Projects:** Approved assignments / applicable non-archived assignments, once per assignment; submission versions are separate facts, not extra approvals. Pending review and revision are statuses.
- **Internship duration:** Inclusive calendar days; elapsed progress and days remaining from existing timeline. Account inactive is distinct from completed internship. Approaching completion = active internship ending within seven days.

## Data model

```mermaid
erDiagram
  USERS ||--o| INTERN_PROFILES : owns
  USERS ||--o{ NOTIFICATIONS : receives
  USERS ||--o{ NOTIFICATION_PREFERENCES : configures
  USERS ||--o{ BULK_TASK_OPERATIONS : executes
  DEPARTMENTS ||--o{ BULK_TASK_OPERATIONS : scopes
  USERS ||--o{ TASK_ASSIGNMENTS : owns
  TASK_ASSIGNMENTS ||--o{ TASK_HISTORY : records
  INTERN_PROFILES ||--o{ ASSESSMENT_SCHEDULES : schedules
  INTERN_PROFILES ||--o{ PROJECT_ASSIGNMENTS : owns
  USERS ||--o{ ATTENDANCE : records
```

Migration `0009_analytics_notifications` creates notifications (unique recipient+event key, recipient/time and unread indexes), notification preferences (user+category key), bulk task operation receipts (actor+request UUID unique, department FK, affected task ID array). Actual task and work history remain authoritative. Bulk IDs in receipts are durable historical identifiers rather than independently editable entities.

## Notifications and bulk workflow

```mermaid
flowchart TD
  E[Committed task work assessment project audit] --> P[Authenticated poll]
  P --> F[Resolve recipient and optional category preference]
  F --> U[Insert unique recipient event key]
  U --> C[Notification center and unread count]
  C --> D[Read or read all]
  P --> T[Evaluate effective deadlines]
  T --> F
  C --> I[New eligible event to existing island]
```

The user-scoped endpoint rebuilds missing recent notifications from committed history up to 30 days; unique keys and PostgreSQL upsert make repeated polling safe. The poll occurs every 20 seconds while the page is visible and on focus/online/synchronization; no continuous real-time guarantee or independent background scheduler. Deadline notifications are generated on access (approaching/due/overdue, default three calendar days) and respect preferences, active internship, and open work. Historical persistent rows remain after read. A prior notification is a historical notice, not a claim that its deadline remains current. Account/profile change notifications and events older than the recovery lookback are not fully covered. Browser push is intentionally unavailable: no VAPID configuration, secure subscription/service worker delivery or scheduled worker exists. No email/SMS.

```mermaid
flowchart TD
  S[Select department and recipients] --> V[Review dates and confirm]
  V --> L[Lock request key and recipients or tasks]
  L --> Q{All valid and versions current?}
  Q -->|No| X[Reject entire transaction]
  Q -->|Yes| W[Insert/update tasks and audit histories]
  W --> R[Commit receipt and tasks together]
  R --> P[Refresh counts and notification poll]
```

At most 100 selected records. Explicit confirmation; repeat same UUID and payload returns same receipt; reused key with another payload conflicts. Admin-only, department- and date-scoped eligibility and stale version checks; no completed or cancelled task changes. Latest 100 receipts report affected/completed/cancelled counts. Frontend selection page is first 100 tasks; use individual workflow for larger cohorts/other pages.

## REST API

All paths under `/api/v1`. Authenticated role and first-login password gates enforced server-side.
| Method/path | Scope |
|---|---|
| GET /intern/analytics, /admin/analytics | Self / organization; start, end, period, duration_id, status filters; admin dept and intern |
| GET /intern/analytics/attendance/{day}, /admin/analytics/attendance/{intern_id}/{day} | Self / admin daily record |
| GET /intern/analytics/report, /admin/analytics/report | Same scope/filter; kind, format; department only admin |
| GET /notifications | Recipient only; category, unread, page |
| POST /notifications/{id}/read, /notifications/read-all | Recipient only |
| GET /notifications/preferences, PUT /notifications/preferences/{category} | Recipient preferences |
| GET /admin/task-batches/eligible/{department_id} | Eligible active recipients |
| POST /admin/task-batches | Confirmed assignment |
| POST /admin/task-batches/modify | Confirmed deadline/cancel |
| GET /admin/task-batches | Recent batch receipts |

Reports generated entirely server-side, no public file URLs. Formulas escaped in spreadsheets, authenticated download, no-store headers; 6 exports/min/account per process, up to 92 days/300 scoped interns, 30,000 records per source; narrow scope for 10,000 CSV/XLSX records or 1,000 PDF. XLSX Summary sheet, PDF period/provenance/footer. CSV is raw structured records. PDF standard fonts may not render every writing system. In-memory export and process-local rate limiter are intentionally bounded; distributed job queue/rate limit deferred.

## Technology additions

- openpyxl: XLSX workbook generation, typed cells, headers/filter/freeze panes.
- ReportLab: server-side paginated PDF reports.
- Native React and CSS chart bars: no fabricated data, tabular equivalents, no extra visualization library needed.
- SQLAlchemy + Alembic: parameterized role-scoped data access, transactional events/receipts, stable schema.
- Existing Playwright, pytest, Vite, PostgreSQL, and GitHub Actions retained.

## Migration and environment

```bash
cd backend
pip install -r requirements.txt
alembic upgrade head
alembic check
```

Set `NOTIFICATION_REMINDER_DAYS=3` (configurable in example environment). No new secrets are needed for in-app functionality. Never commit secret keys, private storage credentials, or real user credentials. In disposable PostgreSQL only, verify downgrade to `0008_project_management`, re-upgrade, full replay, and schema drift. Do not roll back a production schema automatically.

## Verification

Initial integrated local verification: 115 pytest tests passed (including four Phase 7 cases), 30 Node frontend unit tests passed, 39 Playwright tests passed (12 live/mocked production workflows + 27 design-preview tests). Migration upgrade, rollback/re-upgrade, base replay and drift checks passed. Both Vite build modes passed. The preview bundle reports a size warning; no build failed. Live browser tests use a disposable PostgreSQL database, fictional test identities, isolated demo assessments and local storage. The private preview remains explicitly fictional, reset on refresh; its reports are CSV sample exports only. Track the final commit's checks and deployment in the PR; local results do not establish that hosted release succeeded.

## Client requirements and Phase 8 readiness

| Original module | Evidence and limits |
|---|---|
| Authentication / intern registration | Role guard, hashed credentials, first login, CRUD profile and activation |
| Departments | Database-driven management, filter and aggregate |
| Tasks | Assignment, lifecycle, histories, priority, blocked/pending; Phase 7 bulk operations |
| Working time / status | Server-authoritative sessions, multiple breaks, corrections, admin close, durable history |
| Attendance | Admin status/correction, history and coverage; holiday policy absent |
| Meriton assessment | 15-day calendar, audited exception and demo execution; real provider integration blocked |
| Project workspace | Assignment, drafts, revision, reviews and secured file workflow; production private bucket and scanner configuration blocked |
| Intern analytics | Measured own data, reports, activity and attendance detail |
| Admin analytics | Scoped period/department/individual metrics and reports, actionable attention indicators |
| Persistent notifications | In-app center and optional preferences; external push and independent scheduler not configured |

Phase 8 should verify all production integrations and configuration, mobile/browser accessibility and performance, real-user authorization checks without destructive operations, documentation/screenshots and submission readiness. Phase 8 must not begin until Phase 7 is reviewed and accepted.
