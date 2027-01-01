# Phase 8.10 — Client requirement closure and submission hardening

**Scope:** finish remaining functional, documentation, evaluator and verification
gaps from the Phase 8.9 audit; preserve Ocean Glass, Dynamic Island and existing
security architecture. No official Meriton integration is claimed.

| Work item | Implementation |
|---|---|
| Admin work status | Active starts/resumes, Sign Out closes normally, Launched administratively closes; auditable actor/reason/version |
| Personal submission | Intern creates a personal project with title, description, deadline and derived department; no cross-intern allocation |
| Assessment terminology | Pending (due today), Rescheduled as an exception/filter; original lifecycle preserved |
| Analytics | All requested dimensions, status combinations, Recharts progressive lazy loading and accessible table |
| Attachment coverage | Round-trip tests across allowed extensions, unsafe archive name rejection, owner-scoped previews/download |
| Evaluator setup | Docker builds frontend/backend, isolated PostgreSQL and private file volume, generated account credentials, idempotent guarded seed |
| Handover | Current README and traceability, screenshots, walkthrough and test workflow |

```mermaid
flowchart TD
    U[Evaluator] --> F[React on local Nginx]
    F --> A[FastAPI REST and RBAC]
    A --> W[Work status and audit]
    A --> P[Project submission and review]
    A --> S[Assessment provider interface]
    S --> D[Demo MCQ engine]
    S -. Future authorized contract .-> M[Reserved Meriton provider]
    W --> DB[(PostgreSQL)]
    P --> DB
    P --> FS[Private local file volume]
    D --> DB
    A --> R[Measured analytics and exports]
    R --> DB
```

## Verification gates

Do not infer a passing test from its presence. See GitHub Actions for the
exact Phase 8.10 commit. The Docker demo binds only to loopback and cannot
seed a production or remote database. Real file scanner and private hosted
bucket configuration, authorized hosted acceptance, and a safe backup/promotion
remain distinct operator obligations. Actual macOS installation requires Docker
Desktop on a Mac; CI is Linux and does not certify physical Apple hardware.
The existing Pillow advisory remains until a supported patched release is available.

Initial PR #31 verification: Docker migration/seed/API smoke, security and
cross-browser checks passed. The first PostgreSQL run found a test expectation
mismatch: disallowed personal-project allocation returns HTTP 422 with an
explicit ownership restriction, not HTTP 409. The regression now verifies
the exact rejection and message without weakening authorization.

Additional local PostgreSQL 17 testing used an Asia/Kolkata session timezone,
which exposed differing string offsets for the same assessment expiration
instant. Assessment attempt and result timestamps now serialize consistently
in UTC. Rescheduled filter logic follows explicit audit records rather than
ordinary joining-date recalculation. This preserves accurate analytics.
