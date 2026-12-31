# Client requirements traceability

Scope: original Object Automation Open Challenge and subsequent Phases 1–8.9.
“Implemented” means a code path exists and prior isolated CI exercised the module;
it does not mean production accounts, vendor credentials or devices have been tested.
See the individual phase reports and [test plan](testing.md). The [Phase 8.9 release candidate](../phases/Phase-8.9.md) must pass its own checks before deployment.

| Client requirement | Implementation / evidence | Status and limitation |
|---|---|---|
| 1. Admin and intern registration, login, RBAC, password changes, activation/reset | identity, auth, interns; migrations 0001–0003; auth and organization PostgreSQL/browser suites | Implemented; no public default passwords |
| 2. Six initial departments, add/edit/assign/filter | departments and interns; organization PostgreSQL/live tests | Implemented; archived/in-use department constraints preserve history |
| 3. Daily task assignment, morning/evening, progress, priority, deadline and blockers/history | tasks, bulk_tasks; 0005, 0009; task tests | Implemented; distinct Pending state and exact filters added in 0010; Cancelled retained for admin audit |
| 4. Eight productive hours, multiple breaks, refresh persistence, authoritative timestamps | work API and server snapshots; 0006; work tests | Implemented; configured organization date/cutoff; no client-supplied productive time |
| 5. Separate account, work and task status; administrative termination and audit | identity, work, task models; force-close API | Implemented; “Launched” is represented by explicit force-close, not an ambiguous account state |
| 6. Date-wise present, absent, leave, monthly summaries and filters | attendance and work records; analytics | Implemented; non-working/unmarked days distinguished |
| 7. Duration, inclusive end date, 15-day milestones, reschedule/bypass history, reminders, results | 0004, 0007; timeline, assessment validation and PostgreSQL tests | Client-approved demonstration engine: timed department MCQs, persistent scoring and admin banks; production explicit provider configuration/verification pending. Meriton real access deferred. |
| 8. Project workspace, assignments, drafts, versioned uploads, reviews and revisions | project models, private storage adapter and quarantine; 0008; project tests | Core implemented; bounded authorized previews and real ClamAV protocol implemented; live bucket/scanner not configured or verified; quarantine/rejection blocks access |
| 9. Intern analytics, work/attendance/tasks/assessment/project summaries | intern analytics and performance; phase 7 tests | Implemented; data scoped to authenticated identity |
| 10. Admin organization analytics, filtering, comparisons and reports | admin analytics, scope and range validation; 0009; phase 7 tests | Implemented; exact filters depend on metric and API; no blanket claim of all cross-filter combinations |
| Security and performance | Argon2id, JWT, DB constraints, ownership, CSRF, bounded queries, phase 7 analytics optimization, Phase 8 guard and split bundles | Implemented controls; provider/config/dependency verification and independent penetration testing remain gates |
| Deliverables | repository, migrations, OpenAPI, README, architecture/ER, phases, CI fixtures and hosted app | Source and docs available; final release and production smoke evidence require verification |

## External prerequisites

- Future Meriton integration only: authorized API specification, credentials and result contract. Current release uses the owner-approved demonstration provider.
- Private storage bucket/service-role configuration and an approved malware scanner with a reliable quarantine/release workflow.
- Provider backup plan, encrypted backup of project objects, RPO/RTO approval and authorized isolated restoration exercise.
- Physical macOS/Windows/iOS/Android browser verification; optional push delivery service not configured.
- Independent review of client-specific attendance policy, data retention, accessibility and exact filter/status vocabulary.

No production records should be created, reset, reseeded or rewritten to obtain a passing demonstration.
