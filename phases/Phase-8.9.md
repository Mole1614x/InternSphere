# Phase 8.9 — Final client closure (release candidate)

This phase closes application-controlled gaps against Object Automation's ten modules without starting Phase 9. The Ocean Glass appearance, OnePlus-inspired clock, responsive island and established FastAPI/PostgreSQL + Vite architecture remain intact.

| Workstream | Implementation / remaining gate |
|---|---|
| 8.9.1 Provider | Client-permitted DemoAssessmentProvider selected for current release; reserved MeritonAssessmentProvider remains unavailable, no fabricated endpoints. |
| 8.9.2 Demonstration | Six department banks, admin question definitions, timed persistent attempts, actual auto-scoring, reminders, analytics. Separate demo provenance; no real Meriton claims. |
| 8.9.3 Storage | Existing private Supabase adapter, opaque keys, validation, request limits, storage reconciliation. Live bucket and server-only credential pending. |
| 8.9.4 Previews | Owner/admin authorization; admin cannot see drafts; SHA-256 and size checked. Static raster/PDF/video and escaped code/text, bounded reads, no-store, object URL cleanup. Office and ZIP use download only. |
| 8.9.5 Scanning | ClamAV INSTREAM real protocol, private daemon only, explicit clean verdict and timestamp, reject or quarantine errors. Admin retries submitted quarantine with original hash verified; no manual override. Deployment and real antivirus signature test pending. |
| 8.9.6 Task status | Pending is now an actual persisted/audited status, separate from aggregate open work. Migration preserves history. |
| 8.9.7 Analytics | Explicit pending counts, account vs internship activity, recorded-day and scheduled-day averages and period total per overlapping intern. Export follows applied filters; missing attendance remains unknown. |
| 8.9.8 Security/database | 17 covering foreign-key indexes from project advisor; new migration, role-scoped previews, file integrity, scan evidence. Unused-index notices not grounds for dropping indexes. |
| 8.9.9 UI | Existing light/dark Ocean Glass; compact details for additional metrics; inline safe preview and retry, no crowded redesign. |
| 8.9.10 Testing | Protocol tests, live PostgreSQL role/state/preview/rescan checks, browser task and file flows. CI screenshot collection uses fictional data and no visible passwords. Actual CI outcome must be verified on this branch. |
| 8.9.11 Hosted | Deploy only after CI approval; observe readiness and revision, avoid production mutations. |
| 8.9.12 Handover | Requirements matrix, docs, screenshot workflow, operator checklist and demo walkthrough below. |

## Change and data flow

```mermaid
flowchart TD
    A[Authenticated upload] --> B[Validate allowlist, content, size and digest]
    B --> C[ClamAV private INSTREAM]
    C -->|Clean| D[Private bucket: cleared + scan evidence]
    C -->|Found or unavailable| E[Private bucket: rejected or quarantined]
    E -->|Admin retries quarantine| C
    D --> F[Role and owner check]
    F --> G[Bounded integrity-checked preview or attachment download]
    E --> H[No preview, download or approval]
```

Migration `0010_final_client_closure` extends task and file constraints, adds scan metadata and 17 indexes. The previous revision is `0009_analytics_notifications`. Do not downgrade over new status/audit data; the migration explicitly refuses a lossy downgrade. Keep the prior app deployment available and take an authorized backup before changing live schema.

## Operator acceptance gates

- **Meriton AI:** [Object Automation's Meriton product page](https://object-automation.com/meriton) describes the platform, not a developer API. Obtain authorized documentation for API base and trusted origins, tenant/sandbox, authentication and scopes, candidate/schedule identifiers, launch/create attempt, retrieval of results, result status/score normalization, signed webhook and replay policy (if offered), limits/idempotency, error handling and authorized test records. The owner confirmed no contract this cycle; explicitly set `ASSESSMENT_PROVIDER=demo` after the new migration and safe deployment. The reserved Meriton provider remains disabled/unavailable. Never enter credentials in Git or chat.
- **Supabase:** Create a private bucket named `intersphere-projects` in the existing project dashboard (not via direct storage schema SQL). Set per-object limit consistent with 8 MiB; no public read/write policy. In Render set `PROJECT_STORAGE=supabase`, `PROJECT_SUPABASE_URL` to the project URL, `PROJECT_SUPABASE_BUCKET=intersphere-projects`, and `PROJECT_SUPABASE_SERVICE_KEY` to the server-only authorized legacy service-role key. Never use a publishable key or expose it to Vite. Check a dedicated fictional upload/download from an authorized test account after approval.
- **Antivirus:** Deploy an approved, signature-updated ClamAV daemon reachable only from the backend on a private network; never publish clamd TCP to the internet. Set `PROJECT_SCANNER=clamd`, `PROJECT_CLAMD_HOST`, `PROJECT_CLAMD_PORT=3310`, `PROJECT_SCAN_TIMEOUT_SECONDS=15`. Verify benign and approved standard test-signature checks in isolation, outage, retries and private storage. If unavailable, keep quarantine. No paid service without approval.
- **Recovery:** Verify plan-specific backup retention and RPO/RTO; authorize encrypted object and database backup, restore into separate environment, confirm row/constraint/digest parity. CI backup is disposable, not proof of production recovery.
- **QA:** Headless Chromium, Firefox, WebKit and viewport emulation do not replace physical Windows/macOS/Android/iOS testing. Browser PDF embedding varies; download remains available. End-to-end production upload size and gateway limit remain to verify. The previously documented narrow Pillow dependency exception is not a clean bill of health.

## Demonstration walkthrough

Use the documented isolated test environment or private fictional design preview. Never give a permanent admin credential to reviewers.
1. Login as admin and register an intern (joining date, department, duration and initial password); change password on first login.
2. Explore the six departments; filter and view interns.
3. Assign morning/evening tasks, set Pending, resume, report blocker, complete, inspect history.
4. Start work, lunch pause/resume, sign out; verify productive time and refresh persistence.
5. Inspect real work vs account status; use force-close with audit.
6. Record present/absent/leave and review attendance coverage.
7. Review automatic day-15 milestones; reschedule/bypass with reason; run the clearly labeled timed demonstration assessment, save answers, auto-evaluate and review results. Use synthetic records only in authorized isolated demo testing.
8. Allocate project, upload fictional file, preview/download (isolated or clean scan only), submit, request revision and approve next version; review version history.
9. Inspect intern attendance/work/task progress and results with filters.
10. Review admin metrics, department comparison, exports, notifications and mobile island.

## Evidence and release decision

Before merge, require backend PostgreSQL migration upgrade/check, regression suite and disposable downgrade/upgrade, frontend build/unit and authenticated browser tests, dependency checks and cross-browser smoke. The screenshot workflow archives actual captures in the CI artifact, with separate live-isolated demo execution/result and file preview/review captures. Branch results and provider deployment links belong to the PR evidence; no test count or production result is asserted before observed. Production records are not used for fixtures.

**Classification:** release candidate, not a stable v1.0.0. Core workflows and demonstration are implemented, but production enablement of the client-permitted assessment provider, production storage/scanning, production backup restoration and physical-device acceptance are gates; real Meriton integration is deferred by the owner, not a current-release requirement. No stable tag or 10/10 assertion until those pass.


## Revised assessment acceptance (owner-approved)

See [Assessment provider documentation](../docs/assessment-provider.md). Migration 0011 adds 30 department-specific starter MCQs, admin-controlled templates with audit, immutable snapshots, a backend deadline with periodic reconciliation and resume, automatic deterministic evaluation/scoring and provider-separated analytics. The existing private preview remains fictional. The original 0010 safety gates still apply. Real Meriton access is explicitly out of scope for this release.

## Final release-gate review

31 December: verified production remains at 0009 on Free Supabase and Free Render; no project bucket, private scanner or production assessment environment variable is configured. Migration 0012 removes direct client-role application grants. Remote production TLS encryption and private-only clamd addressing are enforced in code. See [operator release acceptance](../docs/release-acceptance.md) for exact prerequisites and the evidence ledger. No stable release is implied by CI.
