# Architecture

## Planned modular monolith

The React frontend communicates with a single FastAPI REST backend over JSON. PostgreSQL is the primary database, with SQLAlchemy mappings and Alembic migrations. The backend owns permissions, business rules and authoritative work-hour calculations.

```mermaid
flowchart LR
  UI[React admin and intern workspaces] -->|REST / JSON| API[FastAPI]
  API -->|SQLAlchemy| DB[(PostgreSQL)]
  API --> FILES[Protected file storage]
  API --> MERITON[Meriton AI adapter]
```

## Backend boundaries

- `app/main.py`: FastAPI entry point and API wiring.
- `app/api/`: routes and HTTP contracts. Business routes are versioned under `app/api/v1/`; reusable authorization dependencies live in `app/api/dependencies.py`.
- `app/core/`: environment-based configuration, Argon2id password hashing, JWT signing/validation, bounded login throttling.
- `app/db/`: lazy PostgreSQL engine, connection pool and request-scoped session factory; shared declarative ORM metadata.
- `app/models/`: relational foundation models; additional domain entities will be added incrementally.
- `app/schemas/`: explicit request and response validation, safe authentication contracts.
- `app/services/`: authentication services; future time tracking, scheduling, uploads and analytics.
- `tests/`: automated checks.

Directories marked future are architectural boundaries, not implemented modules. They will be introduced alongside their first real implementations.

## Frontend boundaries

The React foundation separates its route tree, feature pages and centralized JSON API client. Vite proxies API requests to FastAPI in development so the browser uses a same-origin REST contract. Tailwind provides the styling foundation. Reusable Ocean Glass components and a shared workspace layout power clearly labelled fictional design previews. The real connection checker remains available at /connection. Authentication state is restored with /api/v1/auth/me using an HttpOnly same-origin JWT cookie. React Router protects admin and intern workspaces, while FastAPI remains the authority for roles and ownership. UI timers will display backend-derived time, not submit arbitrary totals.

## Security and data

JWT authentication, forced first-password change, account status, token revocation and role/ownership checks are enforced by backend dependencies. Passwords are hashed using Argon2id. Project files will be kept outside public web paths. See [authentication](authentication.md) for specific API and deployment boundaries. No genuine intern data or secrets belong in Git. Meriton integration will use an explicitly identified mock if no supported API is provided.

## Service probes

`GET /health` checks API liveness independently of the database. `GET /ready` executes `SELECT 1` against PostgreSQL and returns HTTP 503 with a generic response if the connection cannot be established. Secrets are loaded from the environment and never included in diagnostic responses. Database readiness does not imply the schema is migrated.

## Phase 3 — Tasks and events

`app/models/task.py`, `app/schemas/tasks.py`, `app/services/tasks.py` and
`app/api/v1/tasks.py` implement task assignment, guarded status transitions,
append-only history, pagination and SQL summary counts. The backend locks a task
row and checks the supplied version before mutation; idempotent create uses a
unique request UUID per administrator. React's shared task snapshot provider
polls role-specific dashboard endpoints, reconciles on focus and reconnect, and
broadcasts invalidation only within the same role/user scope. The existing
activity manager presents concise authorized task events and completion progress.
See [Phase 3](../phases/Phase-3.md) for the task ER and lifecycle diagrams.
