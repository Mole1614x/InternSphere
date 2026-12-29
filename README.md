# InternSphere

**One centralized workspace. Complete internship visibility.**

InternSphere is an internship management and workspace platform for administrators and interns. It brings daily assignments, attendance, productive work-hour tracking, assessment scheduling, project submissions, and performance analytics into a single workspace.

## Planned stack

- Frontend: React, Vite, Tailwind CSS, Recharts
- Backend: Python, FastAPI
- Database: PostgreSQL, SQLAlchemy, Alembic
- Authentication: JWT with secure password hashing and role-based access
- Testing: pytest
- Version control: Git and GitHub

## Design direction

Ocean Glass: cool icy-blue surfaces, teal accents, subtle glass ribbons, an expandable top-centered internship progress capsule, and restrained comet-style completion indicators. Admin and intern workspaces share this design system.

## Development

The application is being implemented incrementally. The FastAPI service and PostgreSQL connectivity are implemented. Relational models, migrations, authentication and the React workspace will be added in later phases.

### Start PostgreSQL (Docker Desktop / Compose)

From the repository root:

```bash
cp .env.example .env
# Set POSTGRES_PASSWORD in .env to a unique random password.
# Generate one locally with: openssl rand -hex 24
docker compose up -d db
docker compose ps
```

The database uses a persistent named volume and listens on the local machine only.
Alternatively, create a PostgreSQL database and user locally, and set the
matching `POSTGRES_*` values in the root `.env`. Do not reuse production
credentials. The Compose database user and password apply when its volume is
first initialized; changing the environment later does not rotate an existing
database user's password.

### Run the backend locally (macOS/Linux)

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt -r requirements-dev.txt
python -m uvicorn app.main:app --reload --port 8000
```

- API liveness: http://localhost:8000/health
- Database readiness: http://localhost:8000/ready (200 when connected, otherwise 503)
- Swagger UI: http://localhost:8000/docs
- OpenAPI schema: http://localhost:8000/openapi.json

In another terminal, from `backend/` with the virtual environment activated, run `python -m unittest discover -s tests -v` to verify the initial API. The same tests can also run with pytest.

To run the opt-in integration checks against the configured PostgreSQL instance:

```bash
RUN_DB_INTEGRATION=1 python -m unittest discover -s tests -v
```

GitHub Actions also runs the backend tests using an isolated PostgreSQL service
on pull requests and pushes to `develop` or `main`. Its test-only credentials
are confined to the temporary CI database.

These smoke tests issue harmless SELECT queries. They do not create tables,
delete data or write records. Stop the local database with `docker compose down`
(data persists in the volume).

See [architecture notes](docs/architecture.md) for the planned module boundaries.

Only synthetic demonstration data will be committed. Keep secrets, real intern records, private project files and credentials out of the repository.
