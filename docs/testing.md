# Test and verification plan

| Suite | Command / evidence |
|---|---|
| Backend unit and isolated DB | from backend: python -m pytest -q; RUN_DB_INTEGRATION=1 only against a disposable database |
| Migration | GitHub CI upgrades, checks model drift, tests, downgrades disposable DB and re-upgrades |
| Frontend | npm ci; npm test; npm run build |
| Real API browser workflows | frontend-tests workflow seeds a disposable DB, creates ephemeral secrets, starts FastAPI and runs auth/organization/tasks/work/assessment/project/phase7 suites |
| Isolated design preview | npm run build -- --mode design-preview; npm run test:e2e -- e2e/*preview.spec.js e2e/workspaces.spec.js |
| Phase 8 | request limit, safe errors/logs, response headers, read timeout and caller cancellation, password visibility, reduced-motion and 360–1920 px viewport checks, CI dump/restore |
| Dependency security | security-review workflow (npm audit and pip-audit) |

Baseline before Phase 8: prior main/develop CI passed, 115 backend, 31 frontend unit and 40 Chromium tests.
The Phase 8 local frontend run passed 33; production entry bundle 473.56 →
275.10 kB (gzip 136.78 → 88.10 kB). Local build succeeded in 285 ms.
These are build measurements, not browser speed or production network SLAs.

Prior Phase 7 isolated preview analytics correction: 1,178 synthetic rows,
2,939 → 27 ms calculation; one preview browser navigation ~1.291 s at 48 users
and 1,008 rows. Different fixtures and measurement scope: not production API
or PostgreSQL timings. Record actual warm/cold, p50/p95 and errors separately.
Controlled load testing should use isolated CI/staging, bounded concurrency and
real generated synthetic data; never stress the production free service.
Physical-device testing (macOS/Windows, iOS/Android), native Safari, Firefox,
network throttling, load saturation and real-provider integration remain unverified
unless explicit evidence is added. Chromium viewport emulation is not a physical
device result.

P0: data loss, auth bypass, secret exposure. P1: core flow unavailable, unsafe
upload, invalid counters. P2: non-blocking feature or UX defect. P3: cosmetic.
Block promotion on unresolved P0/P1 or failed mandatory CI. Record each failed
check, fix and rerun. See Phase 8 for branch-specific evidence.


First Phase 8 isolated Analytics concurrency sample (same authenticated test
administrator, disposable PostgreSQL, one warmup and one request per worker):
| Concurrent requests | Mean ms | Median ms | p95 ms | Errors | req/s |
|---:|---:|---:|---:|---:|---:|
| 10 | 134.47 | 141.95 | 170.03 | 0 | 57.64 |
| 25 | 287.51 | 267.48 | 393.87 | 0 | 61.38 |
| 50 | 491.38 | 497.08 | 773.32 | 0 | 62.63 |

Not 50 distinct accounts, not production performance, not a capacity
certification. 100 users, CPU/memory and database pool saturation metrics
were not measured.

### Capacity defect found in Phase 8
At 100 simultaneous reads on the disposable CI database (run 52950007389),
35 of 100 requests failed with SQLAlchemy pool timeouts; mean 4,669.03 ms,
median 5,412.4 ms, p95 5,770.54 ms, 17.20 req/s. This is a genuine saturation
finding rather than a production benchmark. The correction adds an asynchronous
admission queue (12 concurrent API requests per worker, 128 waiting maximum,
10-second wait), retaining the 5+10 SQL connection pool and returning a
correlated HTTP 503 on overload. Health probes are outside admission. Rerun
the four concurrency levels before claiming a capacity improvement.
