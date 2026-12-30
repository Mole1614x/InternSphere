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
