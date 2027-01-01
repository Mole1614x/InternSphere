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
Physical-device testing (macOS/Windows, iOS/Android), native Safari,
network throttling and real-provider integration remain unverified. Firefox and
WebKit engine smoke tests passed in Linux CI; this does not establish physical-device coverage. Chromium viewport emulation is not a physical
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
certification. Distinct account concurrency and CPU/memory utilization were not measured.

### Capacity defect found in Phase 8
At 100 simultaneous reads on the disposable CI database (run 52950007389),
35 of 100 requests failed with SQLAlchemy pool timeouts; mean 4,669.03 ms,
median 5,412.4 ms, p95 5,770.54 ms, 17.20 req/s. This is a genuine saturation
finding rather than a production benchmark. The correction adds an asynchronous
admission queue (12 concurrent API requests per worker, 128 waiting maximum,
10-second wait), retaining the 5+10 SQL connection pool and returning a
correlated HTTP 503 on overload. Health probes are outside admission. The corrected implementation was rerun at all four concurrency levels as follows.

| Concurrent requests | Mean ms | Median ms | p95 ms | Errors | req/s |
|---:|---:|---:|---:|---:|---:|
| 10 | 137.09 | 146.92 | 182.49 | 0 | 53.79 |
| 25 | 284.66 | 315.15 | 419.47 | 0 | 57.90 |
| 50 | 500.70 | 527.14 | 814.57 | 0 | 58.52 |
| 100 | 924.87 | 952.14 | 1591.82 | 0 | 59.76 |

The 100-request p95 improved 72.4% and failed requests fell from 35 to zero.
Small-batch overhead increased; isolated CI runner variation also affects these
numbers. These are not production measurements or 100 different accounts.

CI evidence at implementation commit 75b167b9a4d61cff00937af7bb33a4e47782d351:
backend run 52950588338 (120 passed, 1 warning), frontend run 52950588279
(33 unit, 12 real-API Chromium + 36 preview Chromium passed, build, disposable
PostgreSQL restore and load passed), cross-browser run 52950588295 (7 Firefox
and 7 WebKit passed), dependency review 52950588300 passed with documented
single Pillow CVE exception. No test failures in these final runs. Physical
devices, provider recovery and sustained production load remain unverified.

## Phase 8.9 regression and screenshots

CI covers exact Pending vs open, owner-scoped preview, quarantine and admin retry, ClamAV protocol replies, frontend flows and migration 0010. The frontend job uploads fictional captures as a phase89-screenshots artifact. No real production credentials or fixture writes. See [acceptance gates](../phases/Phase-8.9.md).

The revised assessment suite covers department defaults, milestone overrides, owner/admin scope, immutable configuration after launch, partial answers, timeout recovery, score correctness and provider modes. See [assessment provider](assessment-provider.md).

## Phase 8.9 release-gate additions

The backend workflow simulates Supabase direct API role grants, tests migration 0012 restrictions, private scanner destination validation and required production remote database encryption. The dedicated loopback real ClamAV signature fixture runs after the standard suite; it intentionally skips in ordinary runs. This checks actual scanner detection using harmless synthetic text and an isolated single-test signature, not production scanning. CI remains separate from live Supabase backup, production file object integrity and production host responsiveness.

## Phase 8.10

GitHub Actions adds the clean Compose evaluator smoke, including a generated
seed, mandatory password changes, RBAC, same-origin proxy, department-specific
assessment milestones and project creation. The backend suite adds format
round trips and independent/combined analytics dimensions; the existing full
suite continues to verify migration drift, restore, scanner, authentication,
timed assessments and file review. Browser screenshots use fictional preview
data. Linux CI does not substitute for physical macOS/Windows device tests.
