# Database design: initial foundation

The first Alembic revision creates five business tables plus Alembic's own
revision tracking table. PostgreSQL is the production and CI database.

```mermaid
erDiagram
    ROLES ||--o{ USERS : assigns
    USERS ||--o| INTERN_PROFILES : has
    DEPARTMENTS ||--o{ INTERN_PROFILES : contains
    INTERNSHIP_DURATIONS ||--o{ INTERN_PROFILES : defines
```

| Table | Purpose | Important constraints |
|---|---|---|
| roles | Administrator and intern role lookup | Unique role code |
| users | Login identity and account status | Unique normalized email, required role and password hash, positive token revocation version |
| departments | Expandable department directory | Unique name and code, active flag |
| internship_durations | Standard duration choices | Positive days/months, or custom with no preset amount |
| intern_profiles | Intern-specific internship information | Unique user, required department and duration, valid date range |

The profile stores calendar start/end dates. Day-based and calendar-month based
durations are distinct. Custom duration days, role suitability, and recalculation of
end dates and assessments will be enforced in the registration service. A
simple cross-table CHECK cannot enforce these application-specific rules.

Passwords are hashed by the authentication service; the initial schema does not create any accounts. Revision 0002 adds a positive, default-1 `auth_version` to the user record. Authentication uses this revision for token revocation. Lookup data is inserted by the migration: two roles,
six departments and seven duration choices. Additional business tables will
be introduced alongside their respective functional modules.

Foreign keys use restrictive deletion; accounts and departments should normally
be deactivated rather than deleted. ORM writes update timestamp fields, but the
current schema does not use database triggers for arbitrary direct-SQL updates.

## Migration workflow

From `backend/`, run `python -m alembic upgrade head` against your configured
PostgreSQL instance. Use `python -m alembic current` to see the current revision.
After editing ORM models, generate a revision, review the generated operations,
then apply the migration. `python -m alembic check` detects model/schema drift.

Destructive downgrade commands are for disposable development databases or
carefully planned rollbacks with backups, never routine production setup.

## Daily task schema (migration 0005)

Assignments reference the intern profile's unique user_id, administrator user
and historical department. Each task has scheduled and due dates, priority,
period, state, remarks, server completion timestamp and optimistic version.
Task history references the assignment, actor and historical owner and records
status/field changes. All mutations and history writes share one transaction.
See [Phase 3 schema and ER diagram](../phases/Phase-3.md).


## Core domain relationships (through 0009)

The original identity ER diagram above is retained as the foundation. This
domain-level diagram supplements it with the principal foreign-key relations;
see the SQLAlchemy models and Alembic revisions for the complete columns,
composite keys, indices, and constraints.

```mermaid
erDiagram
    USERS ||--o| INTERN_PROFILES : identity
    DEPARTMENTS ||--o{ INTERN_PROFILES : membership
    INTERNSHIP_DURATIONS ||--o{ INTERN_PROFILES : duration
    INTERN_PROFILES ||--o{ TASK_ASSIGNMENTS : assigned
    TASK_ASSIGNMENTS ||--o{ TASK_HISTORY : changes
    INTERN_PROFILES ||--o{ ATTENDANCE : daily
    WORK_POLICIES ||--o{ ATTENDANCE : policy
    ATTENDANCE ||--o{ WORK_SESSIONS : sessions
    WORK_SESSIONS ||--o{ WORK_BREAKS : pauses
    ATTENDANCE ||--o{ WORK_STATUS_HISTORY : audit
    INTERN_PROFILES ||--o{ ASSESSMENT_SCHEDULES : milestones
    ASSESSMENT_SCHEDULES ||--o{ ASSESSMENT_ATTEMPTS : attempts
    ASSESSMENT_ATTEMPTS ||--o| ASSESSMENT_RESULTS : result
    ASSESSMENT_SCHEDULES ||--o{ ASSESSMENT_HISTORY : audit
    ASSESSMENT_SCHEDULES ||--o{ ASSESSMENT_EXCEPTIONS : overrides
    DEPARTMENTS ||--o{ PROJECTS : owns
    PROJECTS ||--o{ PROJECT_ASSIGNMENTS : allocated
    INTERN_PROFILES ||--o{ PROJECT_ASSIGNMENTS : contributes
    PROJECT_ASSIGNMENTS ||--o{ PROJECT_SUBMISSIONS : versions
    PROJECT_SUBMISSIONS ||--o{ PROJECT_FILES : metadata
    PROJECT_SUBMISSIONS ||--o{ PROJECT_REVIEWS : reviewed
    PROJECTS ||--o{ PROJECT_HISTORY : audit
    USERS ||--o{ NOTIFICATIONS : recipient
    USERS ||--o{ NOTIFICATION_PREFERENCES : category
    USERS ||--o{ BULK_TASK_OPERATIONS : actor
```

| Migration | Data domain and integrity |
|---|---|
| 0001–0003 | Users, roles, departments, intern profiles, durations, auth version and department constraints |
| 0004 | Assessment schedules: unique intern/sequence, calendar bounds |
| 0005 | Task assignments and append-only history: status, version, unique creation receipt |
| 0006 | Work policies, per-day attendance, sessions, breaks, history: open-session and open-break uniqueness; server timestamps |
| 0007 | Assessment attempts/results and exceptions/history: owner consistency, version, results per attempt |
| 0008 | Project allocation, submissions, files/reviews, history and storage cleanup: unique versions and private object identifiers |
| 0009 | Notifications, preferences and bulk-task receipts: recipient/event identity and replay safety |

Analytics relies on the source records; charts are derived, not separately
edited totals. The Phase 8 changes require no new migration. CI upgrades,
checks model drift and exercises downgrade/re-upgrade only against disposable
databases. The CI backup check compares restored row counts and schema
constraints; actual provider recovery and storage backup are separate gates.

## Phase 8.9 migration

0010_final_client_closure adds Pending constraints and immutable historical vocabulary, nullable scan engine/time, rejected status and 17 foreign-key covering indexes. Downgrade intentionally fails if it would lose newer task history or scan evidence.

Migration 0011 adds department/milestone templates, question rows, administrative change history and timed snapshot fields on existing attempts. Existing result provenance is unchanged; guarded rollback prevents erasing real attempts.

### Phase 8.9 release hardening

0012_backend_only_grants enables RLS on the existing explicitly named application tables and revokes only direct PUBLIC, anon/authenticated grants on those tables and associated sequences. Storage/auth-provider objects and application data are untouched. The owner-role SQLAlchemy path remains available. A rollback does not re-open access.

## Phase 8.10 schema status

The final schema is defined by the entire Alembic chain through 0012 and all
models in backend/app/models. The additional demonstration assessment tables
are connected as follows; Phase 8.10 uses existing columns and audits and does
not introduce destructive migrations.

```mermaid
erDiagram
  DEPARTMENTS ||--o{ DEMO_ASSESSMENT_TEMPLATES : defines
  DEMO_ASSESSMENT_TEMPLATES ||--o{ DEMO_ASSESSMENT_QUESTIONS : contains
  DEMO_ASSESSMENT_TEMPLATES ||--o{ DEMO_ASSESSMENT_CHANGES : tracks
  ASSESSMENT_SCHEDULES ||--o{ ASSESSMENT_ATTEMPTS : attempted
  DEMO_ASSESSMENT_TEMPLATES ||--o{ ASSESSMENT_ATTEMPTS : snapshot
  ASSESSMENT_ATTEMPTS ||--o| ASSESSMENT_RESULTS : evaluates
  USERS ||--o{ PROJECTS : creates
  PROJECTS ||--o{ PROJECT_ASSIGNMENTS : assigns
  INTERN_PROFILES ||--o{ PROJECT_ASSIGNMENTS : owns
  PROJECT_ASSIGNMENTS ||--o{ PROJECT_SUBMISSIONS : versions
  PROJECT_SUBMISSIONS ||--o{ PROJECT_FILES : contains
  PROJECT_SUBMISSIONS ||--o{ PROJECT_REVIEWS : reviewed
```

A personal project remains in the same normalized project/assignment schema;
its creator's role determines personal ownership. Administrative work changes
are written to the existing timestamped WorkStatusHistory with actor/reason.
