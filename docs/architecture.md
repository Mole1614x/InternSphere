# Architecture

## Implemented modular monolith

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
- `app/models/`: relational identity, tasks, work, assessments, projects and notification entities.
- `app/schemas/`: explicit request and response validation, safe authentication contracts.
- `app/services/`: business services for authentication, tasks, time tracking, scheduling, assessments, private uploads, analytics, reports and notifications.
- `tests/`: automated checks.

The backend is a modular monolith: enforce authorization and transactional business rules server-side without duplicating them in the browser.

## Frontend boundaries

The React foundation separates its route tree, feature pages and centralized JSON API client. Vite proxies API requests to FastAPI in development so the browser uses a same-origin REST contract. Tailwind provides the styling foundation. Reusable Ocean Glass components and a shared workspace layout power clearly labelled fictional design previews. The real connection checker remains available at /connection. Authentication state is restored with /api/v1/auth/me using an HttpOnly same-origin JWT cookie. React Router protects admin and intern workspaces, while FastAPI remains the authority for roles and ownership. UI timers display interpolated backend-derived time, never submit arbitrary totals.

## Security and data

JWT authentication, forced first-password change, account status, token revocation and role/ownership checks are enforced by backend dependencies. Passwords are hashed using Argon2id. Project files use a private storage adapter and fail-closed quarantine. See [authentication](authentication.md) for specific API and deployment boundaries. No genuine intern data or secrets belong in Git. The Meriton adapter is unavailable until an official API is provided; the explicitly isolated test demo never alters production assessment results.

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


## Phase 8 runtime architecture

```mermaid
flowchart TD
  B[Browser React role workspace] -->|Same-origin JSON or file request| V[Vercel frontend and proxy]
  V --> R[Render FastAPI request guard]
  R --> AUTH[JWT role and ownership dependency]
  AUTH --> DOMAIN[Domain services]
  DOMAIN --> PG[(Supabase PostgreSQL)]
  DOMAIN --> STORE[Private project storage adapter]
  STORE --> Q[Quarantine and scan eligibility]
  DOMAIN --> M[Meriton adapter: unavailable or authorized isolated demo]
  DOMAIN --> N[Notification recipient and event records]
  N --> B
  R --> LOG[Redacted request IDs and latency]
```

Authentication is a signed JWT with a server-side account version check; password
reset/deactivation revokes prior tokens. Mutating browser requests use
same-origin protections, and per-resource owner filters are server-enforced.
Role routes are split into lazy chunks; their loading state leaves the Ocean
Glass workspace navigation and Dynamic Island mounted. Read requests have
portable abort and timeout behavior; mutation retries are never automatic.
The notification feed is read for the authenticated recipient and de-duplicates
events using event keys; reminders and preferences are implemented in service
logic, not a promised external push service. Project blobs belong in private
object storage, not in PostgreSQL; metadata and reviews are transactional, and
download requires cleared scan status. See [security](security.md) and
[deployment](deployment.md) for remaining integration gates.

## Phase 8.9 closure

Task state, audit and scan evidence persist in PostgreSQL. The project service validates bytes and consults a private ClamAV daemon before release. Preview checks authorization and original digest; the frontend creates only bounded typed blob URLs. See the [data flow and gates](../phases/Phase-8.9.md).

The interchangeable assessment provider boundary selects an explicit backend environment setting. Department template snapshots and deadline processing preserve the established schedules/attempts/results/history architecture. [Flow and provider guide](assessment-provider.md).
