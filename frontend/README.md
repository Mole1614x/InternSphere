# InternSphere frontend

React, Vite, Tailwind CSS and React Router power the upcoming Ocean Glass workspaces.

## Run locally

Use Node.js 24 LTS (or a compatible Node 22 installation, 22.12+).
Start PostgreSQL and FastAPI using the root README, then from this directory:

```bash
npm ci
npm run dev
```

Open http://127.0.0.1:5173 for the intern design preview.
Switch to the admin design via the sidebar or visit /preview/admin. These
explicit preview routes use fictional, non-persistent UI fixtures. They are not
authenticated workspaces. Visit /connection for the real FastAPI liveness and
PostgreSQL readiness endpoints (no fabricated metrics). The two checks are distinct: the API can be online while the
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

Browser checks (after the production build):

```bash
npx playwright install chromium --only-shell
npm run test:e2e
```

If Chromium is already installed, an optional `PLAYWRIGHT_CHROMIUM_PATH` can point to its executable for local testing. CI installs Chromium itself.

## Layout

- `src/main.jsx`: React entry point and client routing provider.
- `src/App.jsx`: route tree.
- `src/api/client.js`: centralized JSON requests and HTTP error handling.
- `src/api/connection.js`: real service health checks.
- `src/pages/ConnectionPage.jsx`: temporary development diagnostic page.
- `src/index.css`: Ocean Glass theme, responsive layout, glass ribbons and reduced-motion styles.
- `src/components/ocean/`: shared glass cards, progress bars, clock, Dynamic Island, workspace layout.
- `src/features/workspace/`: pure progress calculations, role navigation and clearly labelled fictional preview fixtures.
- `src/pages/preview/`: intern and administrator dashboard designs and secondary navigation previews.
- `tests/`: Node test runner unit tests.
- `e2e/`: Playwright desktop/mobile browser checks.

Read [design system notes](../docs/ocean-glass.md) for visual decisions and integration boundaries.
Authentication, role-protected workspaces, backend-authoritative work-hour tracking, and actual
intern-specific data are intentionally deferred to their own implementation phases. The previews
do not grant any real permissions or modify any records.
