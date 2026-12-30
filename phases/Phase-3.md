# Phase 3 — Daily task and activity management

## 1. Overview

InternSphere now connects daily assignments to the existing PostgreSQL-backed identity, department, internship and assessment services. Admins assign and monitor work; interns manage only their own assignments. The Ocean Glass shell, sidebar, OnePlus date and clock accent, existing Dynamic Island and assessment calendar are retained. Work hours and attendance remain separate, reserved for Phase 4.

## 2. Technology decisions

| Technology | Purpose and rationale |
|---|---|
| FastAPI / Pydantic | Typed REST contracts, input validation, existing JWT/cookie role dependencies, OpenAPI docs |
| PostgreSQL / SQLAlchemy / Psycopg | Relational assignments, verified foreign keys, transactional writes, row-level locking and aggregate queries |
| Alembic | Incremental, reviewable migration 0005; existing records remain unchanged |
| React / Vite / React Router | Reuse existing responsive shell, separate role workspaces, server-backed forms and navigation |
| Ocean Glass CSS / Lucide | Preserve approved theme and familiar interaction components with minimal new styling |
| Existing ActivityProvider / CSS motion | One activity queue, priorities, satellite, comet progress and browser-paced transitions; no new animation dependency |
| pytest / Playwright / Node test runner / GitHub Actions | Verify real SQL behavior, authorization, concurrency, UI journeys and regression |

## 3. Subphase delivery

| Subphase | Implementation |
|---|---|
| 3.1 | Task assignment and history models; migration 0005 with constraints and indexes |
| 3.2 | Admin assignment CRUD, cancellation, history, scoped filters and aggregate metrics |
| 3.3 | Admin Tasks workspace with form, searchable choices, overview, filters, details, history and cancellation |
| 3.4 | Intern-only list, today, summary, history and validated status/remark changes |
| 3.5 | My Tasks views, morning and evening groups, status controls, blocker explanation and progress |
| 3.6 | Actual Today and Needs Attention assignment data; independent work-hour placeholder |
| 3.7 | Server-confirmed task success, reminders, assignment events, blocker alerts and daily completion with existing island |
| 3.8 | PostgreSQL tests, Node/browser tests, migration validation, preview, CI and documentation |

## 4. Database design

An assignment is an independently tracked task for one intern. The task definition and assignment live in one normalized row because multiple-person template/batch assignment is optional, not required; no shared mutable status or duplicated identity records. A future batch may create independent assignment rows. Historical department ID is fixed when assigned (changed only on permitted reassignment). Existing referenced user/department/profile rows cannot be deleted while tasks refer to them.

```mermaid
erDiagram
  USERS ||--o{ TASK_ASSIGNMENTS : assigns
  INTERN_PROFILES ||--o{ TASK_ASSIGNMENTS : receives
  DEPARTMENTS ||--o{ TASK_ASSIGNMENTS : historical_department
  TASK_ASSIGNMENTS ||--o{ TASK_HISTORY : records
  USERS ||--o{ TASK_HISTORY : acts
  INTERN_PROFILES ||--o{ TASK_HISTORY : owner_at_event
  TASK_ASSIGNMENTS {
    int id PK
    int intern_user_id FK
    int assigned_by_id FK
    int department_id FK
    string title
    text description
    date assigned_date
    date scheduled_date
    date due_date
    string period
    string priority
    string status
    text remarks
    text blocker_reason
    timestamptz completed_at
    int version
    uuid request_id
    string request_hash
  }
  TASK_HISTORY {
    int id PK
    int task_id FK
    int actor_id FK
    int intern_user_id FK
    string action
    string previous_status
    string new_status
    text remarks
    text blocker_reason
    jsonb changes
    timestamptz created_at
  }
```

The migration enforces allowed status, priority, period, non-empty content, ordered dates, completion timestamp and blocker consistency, positive version, unique administrator/request ID, and foreign keys. Composite indexes support intern/schedule, department/status, status/due-date and history lookups. History is append-only through the application; the database is not a tamper-proof external ledger. Date and actor constraints across the internship/profile are enforced in the service transaction.

## 5. Lifecycle and date policy

```mermaid
stateDiagram-v2
  [*] --> NotStarted: Admin assigns
  NotStarted --> InProgress: Intern starts
  NotStarted --> Completed: Intern completes simple task
  InProgress --> Blocked: Reason required
  Blocked --> InProgress: Resume
  InProgress --> Completed: Complete
  NotStarted --> Cancelled: Admin cancels
  InProgress --> Cancelled: Admin cancels
  Blocked --> Cancelled: Admin cancels
  Completed --> [*]
  Cancelled --> [*]
```

- Completed and cancelled assignments are terminal; no reopening or destructive removal.
- Admin can edit open tasks; reassignment is limited to not-started tasks and an eligible intern in an active department. Historical assignment department remains intact after profile transfer. Previous-owner history is admin-only.
- Interns can add remarks while a task is open, directly complete a not-started simple task, block in-progress work with a reason of at least five characters, and resume before completing blocked work. Server sets completion timestamp in UTC. Admin edits cannot replace intern remarks.
- Assignment date must be today or earlier, then scheduled date and deadline in ascending order, with work date/deadline within internship dates. Organization date uses configurable timezone (Asia/Kolkata default). Deadline is inclusive: overdue means deadline before organization date and task open. No contradictory persisted "overdue" state.
- Pending = not started + in progress + blocked. Completion % = completed / (total − cancelled), or zero when denominator is zero. Today's statistics refer to scheduled calendar date, not productive work time.

## 6. Workflow

```mermaid
flowchart TD
  A["Admin authenticates"] --> B["Select active department and eligible intern"]
  B --> C["Enter title, description, assignment/work date, period, priority, deadline"]
  C --> D["Validate role, target and dates"]
  D --> E["Lock target; idempotency token"]
  E --> F["Insert assignment + history in one transaction"]
  F --> G["Admin and intern role-scoped lists"]
  G --> H["Intern selects status and notes"]
  H --> I["Lock task, verify owner/version and transition"]
  I --> J["Update task + history atomically"]
  J --> K["Refresh authoritative summary and island event"]
```

## 7. API reference

All paths begin with /api/v1; role and first-password-change dependencies apply. List/history endpoints return page envelopes; 401 invalid session, 403 role/password gate, 404 inaccessible task, 409 conflicting or invalid state, 422 invalid fields. Existing OpenAPI UI at /docs.

| Method | Admin route | Intern route |
|---|---|---|
| GET | /admin/tasks | /intern/tasks |
| POST | /admin/tasks | — |
| GET | /admin/tasks/{id} | /intern/tasks/{id} |
| PATCH | /admin/tasks/{id} | /intern/tasks/{id}/status |
| GET | /admin/tasks/{id}/history | /intern/tasks/{id}/history |
| GET | /admin/tasks/summary | /intern/tasks/summary |
| GET | /admin/tasks/dashboard | /intern/tasks/dashboard |
| GET | — | /intern/tasks/today |

Filters: q/title, status (including derived pending), priority, period, assigned, scheduled and due date, due range, overdue Boolean and Today/Upcoming view. Admin additionally filters intern and historical department. Stable date/period/id ordering, bounded page sizes. POST request UUID and payload hash protect retries; PATCH uses current version and row lock; no client-controlled identity, completion timestamp or admin fields on intern status route. Compact dashboard history events contain identifiers, action, status and timestamp, not remarks or details.

## 8. Dashboard and Dynamic Island

```mermaid
flowchart LR
  DB["PostgreSQL task + history"] --> API["Role-scoped summary / dashboard"]
  API --> P["Task snapshot provider"]
  P --> UI["Today / Needs attention / My Tasks"]
  P --> D["New event detection + deadline dedup"]
  M["Confirmed mutation"] --> P
  M --> D
  D --> Q["Existing P0–P4 activity queue"]
  Q --> I["Main island + at most one satellite"]
  I --> X["Temporary reveal → compact / manual details"]
```

Task progress stays at P4 as secondary activity (baseline internship/account status remains primary). Deadline/overdue and blocker alerts are P1, success is P2, routine assignment updates P3. Existing critical P0 events retain precedence. Routine notices reveal briefly for 2.5s; existing warning/success times and manual expand/outside/Escape behavior remain. The snapshot refreshes after mutation, on focus/reconnection and every 45 seconds when visible; same-scope tabs receive only an invalidation signal, not personal records. Snapshot revision changes only when data changes. New history events are consolidated and deduplicated; initial snapshot is a baseline, avoiding replay on refresh. Latest 30 events is a bounded lookback, not a durable notification inbox. The expanded view provides task progress and a navigation link. All daily tasks completed produces a server-derived success event.

Motion uses existing spring-like measured-width CSS, short opacity/transform fades, reduced-motion accommodations and browser-paced comet progress. No fixed FPS, no guarantee of specific physical refresh rate.

## 9. Verification and deployment

The Phase 3 implementation checkpoint was verified using synthetic records and disposable test databases.

- **71 backend pytest tests passed** in GitHub Actions (PostgreSQL 17; one upstream Starlette deprecation warning). All migrations upgraded, Alembic consistency check passed, downgrade to base and re-upgrade succeeded, and the final consistency check passed. Local PostgreSQL 16.2 passed the 70-test suite before the additional timezone-boundary test; local browser setup also performed downgrade and re-upgrade.
- **24 frontend Node tests passed**, production and design-preview Vite builds succeeded.
- **28 browser tests passed**: 6 authentication, 1 live organization journey, 1 live task journey, 20 workspace/preview tests. The live task test covers morning/evening assignment, intern start/block/resume/complete, administrator review and real blocker alert, history, dashboard completion, refresh persistence, cancellation. Preview tests cover mobile and role-switch fixture assignment/editing. GitHub Actions also verified real FastAPI liveness/readiness through the Vite proxy.
- Total: **123 passing tests** across the three suites. Local browser tests also passed in the corresponding runs.
- CI 4× CPU-throttled diagnostic: 49 frame samples, p95 83.3 ms, maximum 83.4 ms, eight gaps over 50 ms, zero-pixel hero displacement, 0.1198 s task time, 0 s layout, 0.0266 s style recalculation. Local diagnostic: 25 samples, p95 150 ms, max 249.91 ms, nine gaps over 50 ms, zero-pixel hero displacement. These are stress observations, not hardware refresh-rate guarantees; frame pacing slowed under CPU throttling.
- CI references: [Backend workflow](https://github.com/Mole1614x/InternSphere/actions/runs/52696118240), [Frontend workflow](https://github.com/Mole1614x/InternSphere/actions/runs/52696118236).
- [Phase 3 pull request #22](https://github.com/Mole1614x/InternSphere/pull/22), [3.1 schema checkpoint](https://github.com/Mole1614x/InternSphere/commit/be3f602890d5733f2349984efe2a0d1e5de3dfbb), [3.2 admin/API checkpoint](https://github.com/Mole1614x/InternSphere/commit/4d1d10504150afb5792698d2c2f36ce3d79b6f26), [3.3–3.7 connected workspaces checkpoint](https://github.com/Mole1614x/InternSphere/commit/db7f73a9d2f574d6ac10aa40517ab5efe655372d), [verified 3.8 implementation checkpoint](https://github.com/Mole1614x/InternSphere/commit/5f4251312d335365dfe9b46af0e11e923f21fd9a).

The existing owner-private **Phase 3 preview** was successfully published with the same URL and unchanged audience, version 11. It is a design demonstration using fictional in-memory records, intentionally reset on refresh. Real FastAPI/PostgreSQL persistence is verified separately by the live browser and backend tests. No secrets or real intern data in preview.

- [Admin workspace](https://intersphere-phase-110-preview.coatedcake8.chatgpt.site/#/preview/admin) → Tasks → Assign Task.
- [Intern workspace](https://intersphere-phase-110-preview.coatedcake8.chatgpt.site/#/preview/intern) → My Tasks. To test the same simulated record, switch roles using the sidebar without reloading.
- Feature branch: `feature/phase-3-task-activity-management`.

## 10. Known limitations / remaining work

No optional batch assignment, terminal task reopening or durable push notification queue; the role-scoped periodic snapshot is not instant push. Preview changes are not persistent. The backend stores assignments and history in PostgreSQL, not browser storage. Physical 90/120 Hz performance has not been verified on hardware. Assessment scheduling is already implemented; Meriton launch, rescheduling, bypass and results are Phase 5. Project workspace and reviews Phase 6; analytics and broader notifications Phase 7; security hardening and final deployment Phase 8.

## 11. Next phase — Phase 4: Attendance and productive work hours

1. 4.1: Attendance, work sessions, intervals and status history migration; timezone and daily policy.
2. 4.2: Server-authoritative check-in, Active, Lunch Time/pause, resume, Sign Out, admin Launched; transaction locks, no overlapping sessions, timestamps.
3. 4.3: Backend daily productive totals, multiple breaks, configurable default eight-hour target; overnight and date rollover policies.
4. 4.4: Intern timer and controls, refresh/resumption, remaining target, history, no client manipulation.
5. 4.5: Admin work status monitoring, correction/close actions and actor-aware audit.
6. 4.6: Attendance date-wise Present/Absent/On Leave, reporting, filters, monthly summary and personal history.
7. 4.7: Dashboard + Dynamic Island session/timer/break states from actual server records; comet target.
8. 4.8: PostgreSQL concurrency/security, browser/motion regressions, docs and verified preview/merge.

Do not begin until Phase 3 is verified.
