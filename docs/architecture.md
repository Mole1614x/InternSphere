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
- `app/api/`: routes and HTTP contracts. Business routes will be versioned under `app/api/v1/`.
- `app/core/`: environment-based configuration; future authentication and authorization.
- `app/db/`: lazy PostgreSQL engine, connection pool and request-scoped session factory; shared declarative ORM metadata.
- `app/models/`: relational foundation models; additional domain entities will be added incrementally.
- `app/schemas/`: future request and response validation.
- `app/services/`: future domain logic (time tracking, scheduling, uploads and analytics).
- `tests/`: automated checks.

Directories marked future are architectural boundaries, not implemented modules. They will be introduced alongside their first real implementations.

## Frontend boundaries

The React foundation separates its route tree, feature pages and centralized JSON API client. Vite proxies API requests to FastAPI in development so the browser uses a same-origin REST contract. Tailwind provides the styling foundation. Reusable Ocean Glass components and a shared workspace layout power clearly labelled fictional design previews. The real connection checker remains available at /connection. Authentication state and protected workspaces will follow. It will support the admin and intern roles through protected routes. UI timers will display backend-derived time, not submit arbitrary totals.

## Security and data

JWT authentication and role/ownership checks will be enforced on the backend. Passwords will be hashed, and project files will be kept outside public web paths. No genuine intern data or secrets belong in Git. Meriton integration will use an explicitly identified mock if no supported API is provided.

## Service probes

`GET /health` checks API liveness independently of the database. `GET /ready` executes `SELECT 1` against PostgreSQL and returns HTTP 503 with a generic response if the connection cannot be established. Secrets are loaded from the environment and never included in diagnostic responses. Database readiness does not imply the schema is migrated.
