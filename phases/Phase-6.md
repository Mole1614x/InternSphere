# Phase 6 — Project workspace, secure submissions and reviews

## Objective
Give administrators department-scoped project allocation and an auditable review workflow, while interns see only their assigned projects, maintain drafts, attach deliverables, submit them and iterate on revision requests. Working-hours, attendance, assessment and task systems remain separate.

## Implementation by subphase

| Stage | Delivery |
|---|---|
| 6.1 | Relational project, assignment, submission, file, review, history and cleanup records; Alembic migration 0008 |
| 6.2 | Admin projects, allocation to eligible active interns, deadline changes, archive and audit |
| 6.3 | Private storage adapter, bounded multipart uploads, allowlisted file validation, checksum, retry and reconciliation |
| 6.4 | Intern workspace with filters, draft editing, external repository links, attachments and explicit submission |
| 6.5 | Admin review of submitted versions, feedback, revision request and explicit approval |
| 6.6 | Immutable submitted versions, retained file and review metadata, revision timeline, optimistic concurrency |
| 6.7 | Database-derived summaries, next deadline, recent activity and Dynamic Island P1/P2/P3 events |
| 6.8 | Deployment-safe configuration, PostgreSQL and browser tests, documentation and CI |

## Technologies and why

- **React / Vite:** reusable Ocean Glass workspaces, forms, route-based role access and progress feedback. XMLHttpRequest supports upload progress, cancellation and session credentials.
- **FastAPI / Pydantic:** role-scoped REST endpoints, multipart parsing and typed validation. `python-multipart` enables streamed file parsing; `httpx` enables private object-store requests.
- **SQLAlchemy / PostgreSQL / Alembic:** foreign keys, unique constraints, transaction isolation, row-level locks and repeatable migration. Projects are normalized; files are metadata only, not binary database columns.
- **Supabase Storage adapter:** production-ready boundary for off-disk private object storage, but requires real configured private bucket and credentials before use. Local filesystem storage is restricted to an isolated demo/test database and private directory.
- **pytest / Playwright / GitHub Actions:** disposable PostgreSQL integration, file handling, UI workflows and regression checks.
- **JWT cookie authentication:** existing role and account gates apply to every project action; CSRF browser mutation header continues to be required.

## Architecture

```mermaid
flowchart LR
    A["Admin: create / assign / review"] --> API["FastAPI role-scoped REST"]
    I["Intern: draft / attach / submit"] --> API
    API --> S["Project service: validation + concurrency"]
    S --> DB["PostgreSQL: versions + history + metadata"]
    S --> V["File size, signature, SHA-256, quarantine"]
    V --> O["Private storage adapter"]
    DB --> SNAP["Role-filtered dashboard snapshot"]
    SNAP --> UI["Ocean Glass / Dynamic Island"]
    O --> D["Owner-authorized streamed download"]
```

```mermaid
erDiagram
    DEPARTMENTS ||--o{ PROJECTS : groups
    USERS ||--o{ PROJECTS : creates
    PROJECTS ||--o{ PROJECT_ASSIGNMENTS : allocates
    INTERN_PROFILES ||--o{ PROJECT_ASSIGNMENTS : receives
    PROJECT_ASSIGNMENTS ||--o{ PROJECT_SUBMISSIONS : versions
    PROJECT_SUBMISSIONS ||--o{ PROJECT_FILES : attachments
    PROJECT_SUBMISSIONS ||--o{ PROJECT_REVIEWS : reviewed_by
    USERS ||--o{ PROJECT_REVIEWS : authors
    PROJECT_ASSIGNMENTS ||--o{ PROJECT_HISTORY : records
    PROJECTS ||--o{ PROJECT_HISTORY : records
```

```mermaid
stateDiagram-v2
    [*] --> Assigned
    Assigned --> Draft
    Draft --> Submitted : confirmed
    Submitted --> UnderReview
    UnderReview --> RevisionRequired
    Submitted --> RevisionRequired
    RevisionRequired --> Draft : new version
    UnderReview --> Approved
    Submitted --> Approved
    Approved --> [*]
```

Archives close later modifications but retain history. Approved versions are not overwritten. Every new draft after revision receives the next version number; old submission content, requirements and attachments remain unchanged. Review notes and approvals are recorded independently. All deadlines are organization-calendar dates; overdue is derived, not a destructive state transition. Allocation checks account eligibility and date overlap, and can target individuals or all eligible department members with confirmation.

## REST surface

All routes are under `/api/v1`. Admin: `GET/POST /admin/projects`, `GET/PATCH /admin/projects/{project_id}`, `POST .../allocate`, `POST .../archive`, `GET /admin/projects/assignments`, `GET /admin/projects/assignments/{id}`, `POST .../deadline`, `POST .../review`, `GET .../files/{file_id}`, `GET /admin/projects/dashboard`. Intern: `GET /intern/projects`, `GET /intern/projects/dashboard`, `GET /intern/projects/assignments/{id}`, `POST .../draft`, `POST .../submissions/{submission_id}/files`, `DELETE .../submissions/{submission_id}/files/{file_id}`, `POST .../submit`, `GET .../files/{file_id}`. See FastAPI OpenAPI for typed command details.

The storage limit defaults to 8 MiB per file, 8 files, 25 MiB total, and 30 upload attempts per hour per actor (in-process; durable successful-upload audit limit complements it). Content is checked against extension and MIME/signature rules; ZIP/Office structure and safe text decoding are checked without extracting or executing uploads. SVG, HTML and executables are not allowed. Random server keys hide original filenames; authorized downloads use attachment and nosniff headers. No frontend credentials or public bucket URL.

## Configuration and deployment

Production defaults to `APP_ENV=production` and `PROJECT_STORAGE=disabled`. Configure `PROJECT_STORAGE=supabase`, `PROJECT_SUPABASE_URL`, `PROJECT_SUPABASE_SERVICE_KEY` and `PROJECT_SUPABASE_BUCKET` on the backend only after creating a private bucket. Never place the service-role key in Vercel, source code, screenshots, or client bundles. The adapter verifies bucket privacy; exercise the real provider in a separate test bucket before production use. Production files remain quarantined until an authorized malware scanning integration can clear them. The current scanner boundary does not scan malware and never claims to.

For an isolated local test use loopback PostgreSQL named `intersphere_demo`, `intersphere_ci` or `intersphere_browser_ci`, set `APP_ENV=test` or development, `PROJECT_STORAGE=local`, `PROJECT_LOCAL_ROOT` to a dedicated private absolute directory, and `PROJECT_ALLOW_ISOLATED_UNSCANNED=true` only for fictional test documents. Do not use in production. Run `python -m app.cli.reconcile_project_storage` to inspect orphan cleanup intents; review its output before using `--apply`.

Demo Meriton execution is disabled in production regardless of feature flags. Even historical demo completions are excluded from operational assessment completion counts; previous results remain audited. Real Meriton integration still requires official provider documentation and credentials.

Deploy with `cd backend && alembic upgrade head`, then verify `alembic current` and `alembic check`. Do **not** downgrade or test on production data. The private design preview uses in-memory fictional records and files; it is not linked to Supabase.

## Verification and next steps

On 31 December 2026, **111 PostgreSQL/backend tests** and **30 Node tests** passed, the production build passed, and migrations passed from 0007, after downgrade/re-upgrade and from an empty disposable database. **37 browser tests** passed in the complete suite, plus a separately repeated project preview test, including actual authenticated file upload, revision, versioned submission and approval, and existing auth, organization, tasks, work hours, assessments and visual regressions. GitHub Actions and hosted release checks are required before declaring deployment verified.

Phase 7 will build user/admin analytics, date and department filters, performance charts, reporting, persistent notifications and optional push. Production storage credentials and malware clearance remain external deployment dependencies. Phase 8 will address production operations, larger-scale storage lifecycle and security/observability hardening.
