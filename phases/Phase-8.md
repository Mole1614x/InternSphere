# Phase 8 — Production readiness and handover

**Release classification: v1.0.0-rc.1 candidate (version label, not a Git tag).** Not a certified
production-ready v1.0.0. Baseline is main/develop commit 33bfd899fe6dcc4e119f2fcd76bcbd819682bf85.
No production records, provider secrets or schema were modified.

| Phase | Implemented / verification status |
|---|---|
| 8.1 | [Client matrix](../docs/client-requirements.md), previous-phase review and external blockers |
| 8.2 | API bounds, security headers, safe request logs, SQL parameter hiding, CSP, dependency audit CI; external storage and scanner still blocked |
| 8.3 | Existing analytics optimization retained; lazy routes, bounded reads and independent section loading. Main entry 473.56 → 275.10 kB, 42% reduction; not a hosted latency promise |
| 8.4 | Existing 0009 migration head; disposable PostgreSQL restore workflow; request correlation and timing. Actual Supabase backup, alerting and object restore unverified |
| 8.5 | Password reveal and caret treatment, existing layout, themes, clock and island preserved; responsive test additions. Physical devices unverified |
| 8.6 | Local 33 frontend tests passed and production build passed. 120 backend tests, 33 frontend tests, 48 Chromium, 7 Firefox and 7 WebKit browser tests passed; disposable backup/restore and 100-request load verified. See [testing](../docs/testing.md) |
| 8.7 | Dedicated feature branch and PR #29; all four implementation CI workflows passed; hosted deployment must be verified separately; no stable tag |
| 8.8 | README, architecture, [security](../docs/security.md), [deployment](../docs/deployment.md), [API](../docs/api-documentation.md), [user guide](../docs/user-guide.md), changelog and client matrix |

## Verification gate
- Baseline main/develop backend and frontend workflows successful.
- Phase 8 implementation commit 75b167b9a4d61cff00937af7bb33a4e47782d351: [backend](https://github.com/Mole1614x/InternSphere/actions/runs/52950588338), [frontend](https://github.com/Mole1614x/InternSphere/actions/runs/52950588279), [cross-browser](https://github.com/Mole1614x/InternSphere/actions/runs/52950588295), and [security](https://github.com/Mole1614x/InternSphere/actions/runs/52950588300) all succeeded. Verify the exact production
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

## Measured results and remaining gates

- Initial JavaScript entry: 473.56 to 275.10 kB (41.9% smaller); gzip 136.78 to 88.10 kB (35.6% smaller). This is not a production page-load latency measurement.
- Isolated PostgreSQL load, 100 simultaneous reads: 35 errors to zero; p95 5,770.54 to 1,591.82 ms (72.4% lower). Smaller concurrency levels incurred queuing overhead; see testing for full conditions and values.
- 48 Chromium browser tests (12 real-API isolated flows plus 36 preview cases), 7 Firefox and 7 WebKit smoke tests passed, alongside 120 backend tests and 33 frontend unit tests. Responsive viewport emulation covered 360–1920 px; physical devices not tested.
- The disposable database dump/restore matched row counts, SHA-256 row digests and validated constraints, with a restored unique-email constraint rejection; migrations upgraded, checked, downgraded and re-upgraded in CI.
- npm audit reported zero vulnerabilities. Python CI explicitly permits the single documented moderate Pillow CVE-2026-137940 pending a patched release; not a clean audit. Stable promotion requires risk resolution/approval. No untrusted image calculation is exposed by the text-only PDF reports.
- The live Supabase connector was authorized but its tools were not exposed in this session; the browser fallback requires sign-in. Provider migration head, bucket privacy, live backup and recovery, and actual scanner configuration remain unverified. No live records were altered.
- Hosted production timing, cold-start behavior and physical device animation/frame rate are not certified. An isolated preview test observed zero hero displacement but frame gaps; no guaranteed refresh rate.

## Follow-up

[Phase 8.9](Phase-8.9.md) addresses the remaining application-controlled client gaps; external authorization and production acceptance gates remain explicit.
