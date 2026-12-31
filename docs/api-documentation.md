# REST API guide

Use the generated FastAPI /docs and /openapi.json for authoritative field schemas,
enums, request/response bodies and endpoint-specific parameters. API prefix:
`/api/v1`. All protected browser routes use an HttpOnly session cookie;
programmatic clients use the bearer token from the token login endpoint where
appropriate. Browser writes include X-InternSphere-Request: 1. No secrets in URLs.

| Route family | Role / action |
|---|---|
| /health, /ready, /openapi.json | Public health and contract; readiness 503 if DB unavailable |
| /auth/browser/login, /auth/me, /auth/browser/change-password, /auth/logout | Session login, current identity, password change, revoke |
| /admin/departments, /admin/interns, /admin/internship-durations, /admin/internship-date-preview | Admin organization and registration |
| /admin/tasks, /admin/task-batches, /intern/tasks | Admin assignment/history, own tasks and updates |
| /intern/work/current, /intern/work/check-in, /take-break, /resume, /check-out under /intern/work | Own authoritative time session |
| /admin/work/records, /admin/work/{intern_id}/force-close, /admin/attendance, /intern/attendance | Admin monitoring/adjustments and own attendance |
| /admin/assessments, /intern/assessments | Schedules, exceptions, launch, result status; external API optional |
| /admin/projects, /intern/projects | Assignments, drafts, versioned review and controlled uploads/downloads |
| /admin/analytics, /intern/analytics (and /report) | Scoped analytics and report export |
| /notifications, /notifications/preferences | Current user's notifications and preferences |

Example JSON success: GET /health ⇒ {"status":"ok","service":"InternSphere"}.
POST /intern/work/check-in uses the authenticated identity; the client cannot
declare its own timestamp or cumulative hours. Follow OpenAPI for payload
requirements. Lists have endpoint-specific pagination (page, page_size) and
date/department/status filters; analytics ranges and report exports are bounded.
HTTP 400 invalid operation; 401 missing/expired session; 403 role/permission;
404 unavailable resource; 409 state conflict; 413 request too large; 422
validation; 429 rate-limited; 500 generic internal error; 503 unavailable.
Read X-Request-ID for support; never paste passwords or tokens into tickets.

## Phase 8.9 additions

Task GET filters: status=pending means exact Pending; status=open includes every unfinished status. Summary pending remains aggregate for compatibility; pending_status is exact. Project file GET /api/v1/{role}/projects/assignments/{id}/files/{file_id}/preview is owner/role guarded; 415 unsupported, 423 quarantined/rejected, 413 over preview limit, 503 unavailable/integrity failure. Admin POST /api/v1/admin/projects/assignments/{id}/files/{file_id}/rescan accepts only the assignment version and requires configured scanner; no caller-supplied verdict. Analytics adds average_scheduled_day_seconds, average_recorded_day_seconds, average_per_intern_seconds.

The [assessment provider API guide](assessment-provider.md#api) specifies the admin template CRUD and intern launch/save/submit contracts, including timeout handling and legacy sync.
