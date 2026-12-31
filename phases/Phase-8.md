# Phase 8 — Production readiness and handover

**Release classification: candidate under verification.** Not a certified
production-ready v1.0.0. Baseline is main/develop commit 33bfd899fe6dcc4e119f2fcd76bcbd819682bf85.
No production records, provider secrets or schema were modified.

| Phase | Implemented / verification status |
|---|---|
| 8.1 | [Client matrix](../docs/client-requirements.md), previous-phase review and external blockers |
| 8.2 | API bounds, security headers, safe request logs, SQL parameter hiding, CSP, dependency audit CI; external storage and scanner still blocked |
| 8.3 | Existing analytics optimization retained; lazy routes, bounded reads and independent section loading. Main entry 473.56 → 274.94 kB, 42% reduction; not a hosted latency promise |
| 8.4 | Existing 0009 migration head; disposable PostgreSQL restore workflow; request correlation and timing. Actual Supabase backup, alerting and object restore unverified |
| 8.5 | Password reveal and caret treatment, existing layout, themes, clock and island preserved; responsive test additions. Physical devices unverified |
| 8.6 | Local 33 frontend tests passed and production build passed. New backend/browser and restore tests require CI results. See [testing](../docs/testing.md) |
| 8.7 | Dedicated feature branch; release and hosted deployment contingent on CI; no stable tag |
| 8.8 | README, architecture, [security](../docs/security.md), [deployment](../docs/deployment.md), [API](../docs/api-documentation.md), [user guide](../docs/user-guide.md), changelog and client matrix |

## Verification gate
- Baseline main/develop backend and frontend workflows successful.
- Phase 8: do not merge until PR checks resolve. Verify the exact production
  deploy commit on Vercel and Render, read-only /health and /ready, and private
  preview separately.
- Meriton API and real malware scanning require authorized external resources.
- No production data writes, production backup restoration, synthetic load on
  production, or paid service upgrades.
- Do not declare stable release or sign off untested physical devices, real
  provider backups, or unverified analytics latency.

## Operational flow
```mermaid
flowchart LR
  U[Browser] --> V[Vercel same-origin proxy]
  V --> G[Request guard and correlation]
  G --> A[FastAPI role and ownership]
  A --> S[Domain services]
  S --> D[(PostgreSQL)]
  S --> O[Private storage quarantine]
  S --> M[Meriton adapter]
  G --> L[Redacted request logs]
```

See [architecture](../docs/architecture.md), [database diagram](../docs/database.md)
and [testing](../docs/testing.md) for detailed implementation and limitations.
