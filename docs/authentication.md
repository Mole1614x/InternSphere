# Authentication and authorization

InternSphere uses signed, short-lived JWT access tokens and server-side role
checks. Passwords are hashed with Argon2id (random salt, memory cost 64 MiB,
time cost 3, parallelism 4), never stored in plaintext. The current password
policy is 12–128 characters for new passwords. Login accepts existing
passwords up to 128 characters; email is normalized before database lookup.
Passwords, including leading/trailing spaces, are not normalized.

## Configure and bootstrap

Copy the root `.env.example` to `.env` if needed. Set
`POSTGRES_PASSWORD` and generate a **different** random JWT key:

```bash
openssl rand -hex 32
```

Paste the generated value into `JWT_SECRET_KEY` in your local `.env`.
Never commit this file or share the secret. The default token lifetime is
30 minutes, configurable from 5–60 minutes. Missing/short signing keys disable
auth endpoints rather than falling back to an insecure default. The public
health checks remain independent.

After starting PostgreSQL, from `backend/` (virtual environment active):

```bash
python -m pip install -r requirements.txt -r requirements-dev.txt
python -m alembic upgrade head
python -m app.cli.create_admin --email admin@example.com --name "Administrator"
python -m uvicorn app.main:app --reload --port 8000
```

Replace the example email/name as appropriate. The CLI prompts for a password
twice without echoing it. No default account, password or public administrator
registration API is provided. The administrator chooses their own password;
interns created later receive a temporary one. Intern registration and
department assignment are separate upcoming modules.

## REST API

Use Swagger at http://localhost:8000/docs. Submit email and password via
`POST /api/v1/auth/login`, copy the returned access token to Swagger's Authorize
dialog as a bearer value. Tokens must be kept private.

| Method | Path | Authorization |
|---|---|---|
| POST | /api/v1/auth/login | Email and password JSON |
| POST | /api/v1/auth/browser/login | Same-origin browser login; sets HttpOnly cookie |
| GET | /api/v1/auth/me | Active bearer or browser identity, including first login |
| POST | /api/v1/auth/change-password | Active bearer identity, current_password and new_password |
| POST | /api/v1/auth/browser/change-password | Browser session and current/new password; rotates cookie |
| POST | /api/v1/auth/logout | Active bearer or browser identity; clears browser cookie |
| GET | /api/v1/admin/summary | Administrator, password changed |
| GET | /api/v1/intern/profile | Intern, password changed; authenticated ownership |
| POST | /api/v1/admin/interns/{user_id}/reset-password | Administrator, password changed; new_password JSON |

Bearer login and change-password return `access_token`, `token_type`, `expires_in`,
and sanitized `user` data. The user contains role, first-login password flag
and (where configured) the person's actual internship profile, department and
calendar dates. No hash or token revision is exposed. Reset and logout return
HTTP 204 on success. The admin summary currently returns real total/active/
inactive intern counts; full analytics will be built later.

## Authorization flow

```mermaid
flowchart TD
    A[Login email and password] --> B[Find normalized email in PostgreSQL]
    B --> C[Verify Argon2id password and active account]
    C --> D[Issue signed JWT]
    D --> E[Protected REST request]
    E --> F[Validate signature, issuer, audience and expiry]
    F --> G[Load current user, account status, role, auth version]
    G --> H{Initial password change required?}
    H -->|Yes| I[Only self identity, change password and logout]
    H -->|No| J[Check role and resource ownership]
    J --> K[Authorized operation]
```

- An unauthenticated, expired, modified or revoked token returns 401.
- A valid identity with insufficient permissions returns 403. First-login
  restriction also returns 403 with code `password_change_required`.
- User role, active flag and the revocation revision are checked against the
  database on each protected request: a client cannot choose its own role.
- Unknown, wrong-password and disabled accounts share a generic login error.
- The first-login password change is mandatory rather than only suggested.
  It returns a replacement token; the earlier token becomes invalid.
- Password reset is restricted to administrators resetting an **intern user
  ID**, not an admin or a profile ID. It forces another password change and
  does not reactivate a disabled user.
- Sensitive writes lock the user row, and increment `users.auth_version`.
  This revokes all previous access tokens for that user. Logout intentionally
  revokes all authentication sessions, **not** productive work sessions.
  Use the same helper when deactivating or changing roles in future modules.
- Initial and reset passwords are not generated or returned by the API; a
  temporary password should be shared through an appropriate secure channel.

## Deployment boundaries

The React login uses the browser endpoints; their JSON response contains only
the user and expires_in, never the token. A host-only HttpOnly, SameSite=Strict
cookie scoped to /api/v1 carries the JWT. Secure defaults to true; set
AUTH_COOKIE_SECURE=false only on local HTTP. Use HTTPS and same-origin API
proxying in production. Unsafe cookie-authenticated requests (and browser login)
require X-InternSphere-Request: 1 and reject cross-site/same-site Fetch Metadata.
Do not enable permissive cross-origin credentialed CORS. Bearer API requests
continue to work independently for Swagger and non-browser clients.

The login state is restored via /auth/me on refresh and checked periodically
while signed in. A 401 on a protected API request returns the user to login;
the default session expires after 30 minutes and has no refresh-token flow.
No credentials or JWTs are persisted in JavaScript storage. The server derives
calendar-day progress from the joining/end dates using ORGANIZATION_TIMEZONE
(default Asia/Kolkata). Completed days exclude the current day until it ends.
Calendar days are not attendance or productive working days. Design previews
are opt-in in production builds and do not access real records.

A bounded in-process login limiter permits 20 attempts per ASGI client address
per 60 seconds. This is a basic single-process safeguard, not a distributed
rate limiter. Multi-worker deployment should add shared rate limits and properly
configured reverse-proxy trusted addresses, HTTPS/TLS, monitoring and audit
logging. Avoid logging Authorization headers or request credentials. The API
uses no-store caching and sanitized validation errors. Rotate the signing key
if compromised or if a database rollback/restore resets token revisions.
