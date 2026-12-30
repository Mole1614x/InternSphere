# Phase 2 — Organization, onboarding, timeline & assessment calendar

**Project:** InternSphere · Internship Management & Workspace Platform
**Tagline:** One centralized workspace. Complete internship visibility.
**Client:** Object Automation Round 2 Open Challenge
**Scope:** Phase 2.1–2.8, building on the verified Phase 1 foundation.

## 1. Technologies and reasons

| Technology | Responsibility / why retained |
|---|---|
| Python, FastAPI, Uvicorn | Typed, documented REST APIs and server-authoritative business rules. |
| PostgreSQL, SQLAlchemy, Psycopg | Normalized records, transactions, foreign keys, uniqueness and row locking. |
| Alembic | Repeatable non-destructive upgrades and explicit reversible schema changes. |
| Pydantic | Request contracts, bounded custom durations, safe output serialization. |
| JWT, Argon2id, HttpOnly SameSite cookies | Existing secure user identity, password hashing, CSRF request guard and session revocation. |
| React, Vite, React Router | Reusable, role-protected feature pages and same-origin API proxy. |
| Ocean Glass CSS, Tailwind, Lucide | Retain approved responsive surfaces and visual vocabulary; reusable forms/cards/controls. |
| CSS spring easing, ResizeObserver | Interruptible island morphs without a continuous JS animation loop. |
| pytest, Node test runner, Playwright, GitHub Actions | Logic, PostgreSQL integration, real browser journey and automated regression checks. |

No new production dependency was required. A disposable local PostgreSQL 16.2 instance and separately installed Chromium were used for development verification; CI continues to target PostgreSQL 17.

## 2. Subphases and client coverage

| Subphase | Delivered |
|---|---|
| 2.1 | Department CRUD without destructive deletion, normalized uniqueness, active/inactive filtering, pagination, real account counts. [Checkpoint](https://github.com/Mole1614x/InternSphere/commit/cf0cd5644c7bb28a9458321d03bf75648cc75dee) |
| 2.2 | Department cards, management forms, filters, status confirmation and link to assigned interns. [Checkpoint](https://github.com/Mole1614x/InternSphere/commit/d24cf8a6b16745685f4b36849463fda963a04a31) |
| 2.3–2.4 | Atomic account/profile onboarding, hashed initial password, inclusive calendar-day and calendar-month timeline, server-calculated end-date preview. [Checkpoint](https://github.com/Mole1614x/InternSphere/commit/971312736338e35bd0d5569bd163d65b3e3b957b) |
| 2.5 | Intern listing, registration, editing, status lifecycle, reset password, personalized profile and assignment filters. [Checkpoint](https://github.com/Mole1614x/InternSphere/commit/4def2a136b1d3358e038420b41b8edd082972353) |
| 2.6 | Persistent 15-day assessment schedules; admin and own-intern calendar; future reconciliation with history protection. [Checkpoint](https://github.com/Mole1614x/InternSphere/commit/92d09fde2027a02b4dc859b410aae7271e4751c3) |
| 2.7 | Real profile and assessment information in the island; mutation success/error notices; date header instead of duplicate clock; preview samples explicitly isolated. |
| 2.8 | Automated backend/frontend/browser tests, migration checks, profiling and this documentation. |

Client modules addressed: 1 (registration and lifecycle), 2 (department management), 7 (duration and automatic schedules, **not assessment execution or exceptions**), and the Phase 2 portions of 9–10 (intern/organization analytics). Account enablement is never treated as attendance or work activity.

## 3. Architecture

```mermaid
flowchart LR
  UI["React Admin / Intern"] -->|"Cookie + same-origin JSON"| RBAC["FastAPI RBAC / first-login gate"]
  RBAC --> VAL["Pydantic contracts"]
  VAL --> API["Department + intern + calendar routes"]
  API --> CAL["Timeline and milestone services"]
  API --> TX["SQLAlchemy transaction"]
  CAL --> TX
  TX --> PG[("PostgreSQL")]
  PG --> SAFE["Safe response contracts"]
  SAFE --> UI
  SAFE --> ISLAND["Activity provider → priority queue → presentation controller"]
  MIG["Alembic 0003/0004"] --> PG
```

The frontend manages input and presentation; the server is authoritative for identity, department eligibility, dates and schedules. A successful mutation invalidates the account overview, broadcasts only an invalidation event across authorized tabs, and publishes a role-scoped confirmation. The current user is periodically refreshed on focus and by the existing session polling, with no real-time WebSocket claim.

## 4. Database and migrations

```mermaid
erDiagram
  ROLES ||--o{ USERS : assigns
  USERS ||--o| INTERN_PROFILES : owns
  DEPARTMENTS ||--o{ INTERN_PROFILES : groups
  INTERNSHIP_DURATIONS ||--o{ INTERN_PROFILES : configures
  INTERN_PROFILES ||--o{ ASSESSMENT_SCHEDULES : schedules
  ASSESSMENT_SCHEDULES {
    int id PK
    int intern_profile_id FK
    int sequence
    int milestone_day
    date scheduled_date
    string status
    string external_reference
    datetime created_at
    datetime updated_at
  }
```

- `0003_department_constraints` enforces normalized nonempty names and a unique functional index on lower-case names. Conflicting existing names cause an explicit migration error rather than merging/deleting records.
- `0004_assessment_calendar` adds schedule rows, foreign keys, unique profile + sequence, milestone-day check, status check and status/date index; backfills pre-existing profiles using PostgreSQL `generate_series`.
- Department records with assigned interns remain intact on deactivation. Existing assignments remain valid; new assignments to inactive departments are prohibited, with row locking serializing deactivation and assignment.
- Account activation/deactivation and email changes increment the session version. Password reset uses the Phase 1 implementation and requires password change.
- Future schedule rows may be removed or updated when an authorized date change makes them obsolete. Completed and due/overdue rows cannot be moved or removed by an ordinary profile edit. A conflicting edit returns 409; audited exceptions are reserved for Phase 5.

## 5. REST API

All paths are under `/api/v1`. Swagger: `/docs`. Mutation cookies require the existing CSRF request guard. Intern requests never accept a separate user ID for their own records.

| Method/path | Authorization / output |
|---|---|
| GET /admin/departments | Admin · q, is_active, page, page_size → paginated counts and records |
| POST /admin/departments | Admin · create validated record, 201 |
| GET /admin/departments/{id} | Admin · department detail |
| PATCH /admin/departments/{id} | Admin · edit or active/inactive |
| GET /admin/internship-durations | Admin · seeded duration options |
| POST /admin/internship-date-preview | Admin · calculated end date and timeline (no writes) |
| GET /admin/interns | Admin · q, department_id, is_active, internship_status, page, page_size |
| POST /admin/interns | Admin · atomically register user, profile and schedules, 201 |
| GET /admin/interns/{user_id} | Admin · safe user and profile |
| PATCH /admin/interns/{user_id} | Admin · validated profile/department/dates/account status |
| POST /admin/interns/{user_id}/reset-password | Admin · existing Argon2id password reset, session revocation |
| GET /admin/assessments | Admin · department_id, intern_user_id, date_from/date_to, status, page/page_size |
| GET /intern/assessments | Intern · own schedule only |
| GET /intern/profile | Intern · own profile, timeline and next outstanding assessment |
| GET /admin/summary | Admin · actual account totals, department counts, internship lifecycle and assessment counts |
| GET /auth/me | Authenticated · identity/timeline restored at refresh |

Typical errors: 401 invalid session, 403 forbidden or initial password gate, 404 missing record, 409 duplicates/conflict, 422 invalid data. Password fields are never echoed.

## 6. Business workflows

```mermaid
flowchart TD
  A["Admin: Add intern"] --> V["Validate identity, duration and active department"]
  V --> H["Argon2id hash temporary password"]
  H --> P["New user + intern profile"]
  P --> M["Generate 15-day milestones"]
  M --> T{"Transaction succeeds?"}
  T -->|No| R["Rollback entire operation"]
  T -->|Yes| S["Commit and return safe profile"]
  S --> L["Intern signs in"]
  L --> C["Mandatory password change"]
  C --> W["Personal dashboard, timeline, calendar"]
```

```mermaid
flowchart TD
  D["Department management"] --> N["Normalize name and code"]
  N --> U{"Unique?"}
  U -->|No| E["409 conflict"]
  U -->|Yes| C["Commit"]
  C --> F["Update count + publish confirmation"]
  F --> S["Deactivate when needed; retain references"]
```

### Calendar rules

Joining and end dates are inclusive. The organization timezone defaults to Asia/Kolkata (configurable). Day-based durations use joining + duration − 1. Month-based durations use the calendar-month anniversary, clamped to the destination month's last day if necessary, then subtract one day (e.g. 31 Jan 2024 + 1 month ends on 28 Feb 2024; 31 Jan 2025 ends on 27 Feb 2025). Custom durations are policy-bounded to 1–3660 days to bound schedule generation. The date estimate is calculated by the same backend service as registration.

At day 21 of 60, current day = 21, fully completed calendar days = 20, remaining including today = 40, progress = 33.33%. Before joining: 0 elapsed; after the inclusive end date: all complete. Week number = ceil(current day / 7); total weeks = ceil(total days / 7). These are calendar metrics, not attendance or productive hours.

```mermaid
flowchart TD
  A["Joining date + inclusive duration"] --> B["Compute end date"]
  B --> C["For day 15, 30, 45 ... <= total days"]
  C --> D["Date = joining + milestone - 1"]
  D --> E["Persist one row per profile + sequence"]
  E --> F["Derive upcoming / due / overdue from org date"]
  F --> G["Completed is a persisted outcome"]
```

No extra final assessment is invented when the internship ends between milestones. Next Up prefers the nearest due/upcoming assessment, then an overdue outstanding one when no future assessment remains; the dashboard separately displays overdue count. Meriton AI integration is an interface boundary in `services/meriton.py`; no real endpoint or credential has been invented.

## 7. Dynamic Island and dashboard

```mermaid
stateDiagram-v2
  [*] --> Compact
  Compact --> Notification: relevant event
  Notification --> Notification: higher priority
  Notification --> Compact: timer / dismissal
  Compact --> Details: click / keyboard
  Notification --> Details: activate
  Details --> Compact: outside / Escape / toggle
  Compact --> Compact: repeated progress updates
```

The Phase 1 provider, activity queue, priority manager, presentation reducer and satellite remain reusable. Intern: timeline, next assessment, near-deadline reminder and changed profile confirmation. Admin: real active-account totals, calendar counts, mutation confirmations and warnings. Priority P0 security/connectivity, P1 urgent, P2 persistent activity or success, P3 routine, P4 baseline. Stable event IDs prevent duplicate notifications, up to two bubbles visible, and expiring reveals restore prior content. Existing 6.5s critical, 4.5s urgent and 3s success windows remain. CSS uses measured widths, 360ms sampled damped spring, 160–200ms fades, transform-based progress and reduced-motion respect. The large hero clock is replaced with weekday, day/month, year and intern week; only the compact 12-hour clock retains the iconic first red digit. No new dashboard panel.

Preview is separate from production. Fictional management records (no real credentials or real backend) are created in browser memory and reset on reload; production routes only use authorized REST APIs.

## 8. Verification

All results below were observed on the Phase 2 implementation, with synthetic data and disposable databases.

- PostgreSQL 16.2 local and PostgreSQL 17 CI: **65 backend tests passed**, one upstream Starlette deprecation warning. Alembic upgrade, consistency check, downgrade to base, re-upgrade and consistency check succeeded on both disposable test databases.
- **23 frontend Node tests passed**, production and design-preview Vite builds succeeded.
- **6 authentication browser tests passed** (4 mocked, 2 real API/database), **1 live organization browser journey passed**, **17 workspace browser tests passed**. Live journey covers department creation/edit, intern registration, persistence, calendar, first-login password rotation, refreshed profile and deactivation. Total across test suites: 112 passing tests.
- GitHub Actions also verified live FastAPI liveness/readiness through the Vite proxy.
- CPU-throttled diagnostic (4×) in CI: 50 frame samples, p95 66.7 ms, maximum 83.4 ms, seven gaps over 50 ms, zero-pixel hero displacement, 0.1591 s task time, 0.0065 s layout, 0.0199 s style recalculation. Local diagnostic: 48 samples, p95 83.4 ms, maximum 250 ms, four gaps over 50 ms, zero-pixel hero displacement. Stress observations only; frame pacing slowed under throttling. No guarantee of physical refresh rate.

**GitHub:** [Phase 2 pull request #20](https://github.com/Mole1614x/InternSphere/pull/20), [2.7 checkpoint](https://github.com/Mole1614x/InternSphere/commit/c9d1a425432c5c9e8a3ba378d90467c9db3d99a8), [2.8 implementation checkpoint](https://github.com/Mole1614x/InternSphere/commit/43a929b40b5184b8383ee17944fb2f4ded83afdb). Successful workflows for the implementation checkpoint: [backend](https://github.com/Mole1614x/InternSphere/actions/runs/52687386527) and [frontend](https://github.com/Mole1614x/InternSphere/actions/runs/52687386403).

The owner-private Phase 2 browser preview is published at the existing [Admin workspace](https://intersphere-phase-110-preview.coatedcake8.chatgpt.site/#/preview/admin) and [Intern workspace](https://intersphere-phase-110-preview.coatedcake8.chatgpt.site/#/preview/intern). It is a fictional, in-memory design preview, not the live FastAPI/PostgreSQL deployment. For actual persistence and authentication, follow the repository README.

## 9. Limitations and next roadmap

- Full task assignment, task status/history and daily activity tracking belong to Phase 3.
- Productive work timer, check-in/break/resume/sign-out and attendance belong to Phase 4; no fake work records in production.
- Assessment launch/results, bypass/reschedule audit and Meriton API credentials/API access belong to Phase 5. No production mock results.
- Project uploads and reviews: Phase 6. Advanced filters, performance analytics and notification persistence: Phase 7. Deployment/security hardening/submission: Phase 8.
- Profile edits are admin-controlled; interns have read-only personal information and the existing password change.
- No permanent removal of departments/accounts is implemented. User/profile/schedule history is retained; password reset/disable revokes sessions.
- Client polling is not a guaranteed instant push channel and physical display refresh rate is not set by any web application.

### Phase 3 — Daily tasks and activity management

1. Task/assignment model and status-history migration.
2. Admin assignment API (intern, priority, morning/evening, description, due date).
3. Admin assignments board, filters and activity history.
4. Intern personal tasks and authorized status updates, blockers, completion remarks.
5. Dashboard Today cards with authoritative assignment data and island event producers.
6. Integrated tests, security, performance and documentation. Do not begin until Phase 2 verification is complete.
