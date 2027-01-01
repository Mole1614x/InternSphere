# Client requirement traceability (Phase 8.10)

| Module | Main implementation | Acceptance evidence |
|---|---|---|
| 1 Identity and registration | auth, interns, JWT + Argon2, RBAC, password gate | test_auth_postgresql, test_organization_postgresql, auth-live |
| 2 Departments | departments API and UI, normalized FK | organization tests |
| 3 Assignments | tasks and immutable task history | test_tasks_postgresql, tasks-live |
| 4 Work timer | work service, intervals and break durations, server timestamp | test_work_postgresql, work-live |
| 5 Admin status | admin work status commands with reason, confirmation, version | test_administrator_status_commands_audited |
| 6 Attendance | attendance, date uniqueness, policy, historical corrections | work tests/attendance UI |
| 7 Assessment provider | schedule, exceptions, attempts, demo question banks, true MCQ score | test_assessments_postgresql, assessment-live |
| 8 Projects | assigned/personal project, versioned submissions, scoped storage/review | test_personal_project_submission_and_scope, test_supported_format_api_round_trip, project-live |
| 9 Intern analytics | measured scoped aggregates and reports | test_analytics_scope_and_reports, phase7-live |
| 10 Admin analytics | dimensions, elapsed hours, status filters, lazy Recharts | test_all_client_analytics_filter_dimensions, phase7-live |
| Database | PostgreSQL SQLAlchemy models, migrations, constraints | alembic check, downgrade/upgrade and restore CI |
| Security | role and owner gates, upload validation, ClamAV fail-closed, backend-only database grants | request security, auth, storage and scanner CI |
| UX | Ocean Glass, Dynamic Island, responsive and keyboard controls | preview screenshots, cross-browser CI |
| Deliverables | README, ER and architecture, installation, user guide, phase report, GitHub | docs/submission.md, CI evidence |
| Deployment (optional) | Docker demo, separate hosting | Docker evaluator smoke CI; hosted promotion is not part of this submission |

Test names identify executable checks, not assertions that the latest runs
have passed. See the exact commit's Actions results. Supported attachment
formats are listed in project storage; office ZIP structure and media headers
are checked rather than decoding hostile documents or videos on the server.
