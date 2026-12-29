# InternSphere frontend

React, Vite, Tailwind CSS and React Router power the upcoming Ocean Glass workspaces.

## Run locally

Use Node.js 24 LTS (or a compatible Node 22 installation, 22.12+).
Start PostgreSQL and FastAPI using the root README, then from this directory:

```bash
npm ci
npm run dev
```

Open http://127.0.0.1:5173. The temporary development landing page checks the real
FastAPI liveness and PostgreSQL readiness endpoints. It does not use seeded or
fabricated metrics. The two checks are distinct: the API can be online while the
database is unavailable. Readiness only checks connectivity, not migration state.

The Vite server proxies `/health`, `/ready` and `/api/...` to
`http://127.0.0.1:8000` by default. An optional frontend-local `.env` can override
`API_PROXY_TARGET` (see `.env.example`). The proxy URL is server-side, not a client
secret. Never put credentials in variables with the `VITE_` prefix.

```bash
npm test
npm run build
npm run preview
```

The build creates `dist/` (ignored by Git). Deploy it via a static web server with
SPA route fallback, forwarding the API and probe routes to FastAPI at the same
origin. Vite preview is only for local smoke testing, not production hosting.

## Layout

- `src/main.jsx`: React entry point and client routing provider.
- `src/App.jsx`: route tree.
- `src/api/client.js`: centralized JSON requests and HTTP error handling.
- `src/api/connection.js`: real service health checks.
- `src/pages/ConnectionPage.jsx`: temporary development diagnostic page.
- `src/index.css`: Tailwind import and baseline styling; the shared Ocean Glass
  design system will be implemented in the next phase.
- `tests/`: Node test runner unit tests for network and response behavior.

Authentication, role-protected workspaces, working-hour tracking, and all actual
intern dashboard features are intentionally deferred to their own implementation
phases.
