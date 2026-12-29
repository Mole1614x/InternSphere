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

The application is being implemented incrementally. The first milestone is a minimal FastAPI service; PostgreSQL, authentication, and the React workspace will be added in later phases.

### Run the backend locally (macOS/Linux)

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt -r requirements-dev.txt
python -m uvicorn app.main:app --reload --port 8000
```

- Health check: http://localhost:8000/health
- Swagger UI: http://localhost:8000/docs
- OpenAPI schema: http://localhost:8000/openapi.json

In another terminal, from `backend/` with the virtual environment activated, run `python -m unittest discover -s tests -v` to verify the initial API. The same tests can also run with pytest.

See [architecture notes](docs/architecture.md) for the planned module boundaries.

Only synthetic demonstration data will be committed. Keep secrets, real intern records, private project files and credentials out of the repository.
