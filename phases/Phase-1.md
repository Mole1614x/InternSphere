# Phase 1 — Project foundation, Ocean Glass & authentication

**Project:** InternSphere · Internship Management & Workspace Platform  
**Tagline:** One centralized workspace. Complete internship visibility.  
**Milestone:** Phase 1 (1.1–1.10) completed · Phase 1.11 UI refinement · 29 December 2026

Phase 1 establishes the application architecture, PostgreSQL foundation, responsive interfaces and secure sign-in. It is the base on which the remaining internship-management modules will be developed.

---

## 1. Technology stack — what and why

| Layer | Technology | Why it is used in InternSphere |
| --- | --- | --- |
| Programming language | Python 3.12 | Readable language for server-side validation, scheduling, time calculations and future analytics. |
| Web backend | FastAPI, Uvicorn | FastAPI defines typed REST endpoints and automates OpenAPI documentation; Uvicorn runs the ASGI application. |
| Database | PostgreSQL 17 | Relational constraints, transactions and concurrent access protect connected users, departments and internship records. |
| Database access | SQLAlchemy 2, Psycopg 3 | ORM maps Python models to tables; Psycopg connects to PostgreSQL. Request-scoped sessions and pooling manage connections efficiently. |
| Database migration | Alembic | Versions schema changes so the same database structure can be recreated in development and CI. |
| Validation | Pydantic / Pydantic Settings | Validates incoming requests, typed responses and environment-based settings. |
| Frontend | React, HTML, JavaScript, CSS | Components and state make the shared workspace interactive and reusable across roles. |
| Build and styling | Vite, Tailwind CSS, custom CSS | Fast development, optimized production builds, responsive layouts and the custom Ocean Glass visual system. |
| Motion | Browser-native CSS transitions, keyframes, ResizeObserver | Reuses visual tokens and targets compositor-friendly movement; follows browser refresh cadence and system motion preferences without adding a dependency. |
| Navigation and icons | React Router, Lucide React | Client-side page routing, protected layouts and consistent accessible navigation icons. |
| Authentication | JWT (HS256), PyJWT, Argon2id | Signed, short-lived tokens identify sessions; Argon2id hashes passwords instead of storing plaintext. |
| Browser session | HttpOnly, SameSite cookies | Authenticates same-origin requests while keeping tokens inaccessible to frontend JavaScript. |
| Testing | pytest, Node test runner, Playwright | Tests backend logic, frontend utilities, real browser flows and database integration. |
| Environment / collaboration | Docker Compose, Git, GitHub, GitHub Actions | Reproducible local PostgreSQL setup, source history, reviewed changes and automated checks. |

**Planned for later phases:** Recharts for analytics, protected file storage for project submissions and a Meriton AI integration adapter. These are not presented as implemented in Phase 1.

## 2. Phase-by-phase implementation

| Step | What we implemented | How it works / why it matters |
| --- | --- | --- |
| **1.1 — Repository and project planning** | Initialized InternSphere, README, project scope and GitHub workflow. | Version control records each development milestone. Feature branches keep changes apart from the stable branches. [Initial commit](https://github.com/Mole1614x/InternSphere/commit/120f688276b44c24389cf5bbc1a1d41a705622c5). |
| **1.2 — Project structure** | Established a modular backend directory layout and configuration boundaries. | API routes, core settings, database access, schemas, services and tests have separate responsibilities. New modules can extend the same structure. |
| **1.3 — FastAPI foundation** | Added the Python application, dependency manifests and API entry point. | Uvicorn serves the REST backend; FastAPI generates Swagger UI at `/docs` and the OpenAPI schema. |
| **1.4 — Health and initial testing** | Added a typed `GET /health` endpoint, automated smoke tests and local setup instructions. | A successful health response proves the API process is available, independently of database health. |
| **1.5 — PostgreSQL connectivity** | Configured PostgreSQL, Docker Compose, environment settings, pooled connections and request sessions. | `GET /ready` checks database connectivity using SQL; it returns 503 if the database is unavailable. [PR #3](https://github.com/Mole1614x/InternSphere/pull/3). |
| **1.6 — Database models and migrations** | Created normalized identity and organization tables, lookup seeds, Alembic migration and schema constraints. | Roles and departments are referenced by foreign keys. A unique user profile holds the internship dates and duration. Migration history and constraints keep the schema consistent. [PR #5](https://github.com/Mole1614x/InternSphere/pull/5). |
| **1.7 — React frontend foundation** | Set up React, Vite, Tailwind, routing, centralized API client and connection screen. | Vite forwards local API requests to FastAPI; the frontend validates JSON responses and displays meaningful loading/error states. [PR #6](https://github.com/Mole1614x/InternSphere/pull/6). |
| **1.8 — Ocean Glass workspaces** | Implemented admin/intern layouts, sidebar navigation, live clock, progress bars and interactive capsule using fictional design fixtures. | Reusable responsive components preserve the approved minimalist draft. The capsule expands on click/keyboard activation without covering the greeting. [PR #8](https://github.com/Mole1614x/InternSphere/pull/8). |
| **1.9 — Backend authentication & authorization** | Added Argon2id login, JWT validation, role-based authorization, password reset, token revocation and admin bootstrap. | The backend verifies credentials, role, account status and session version against PostgreSQL. Unauthorized access returns 401 or 403. The initial administrator is created through a CLI without default passwords. [PR #9](https://github.com/Mole1614x/InternSphere/pull/9). |
| **1.10 — Frontend authentication** | Connected login, mandatory first-login password change, refresh-safe session restoration, role-protected workspaces and logout. | React restores the signed-in identity from `/auth/me`. The backend issues a session cookie and remains responsible for permissions. The admin dashboard reads actual account totals; the intern receives actual profile and internship calendar data. [PR #11](https://github.com/Mole1614x/InternSphere/pull/11). |
| **1.11 — Fluid motion & animation** | Centralized motion tokens, smooth island expansion, moving selection highlight, route and auth entrances, synchronized comet/fill, minute-only clock updates and reduced-motion support. | The approved layout stays intact; CSS handles interpolation instead of a JavaScript frame loop. Physical refresh rate is controlled by the device. |

Steps 1.2–1.4 were delivered together in [PR #1](https://github.com/Mole1614x/InternSphere/pull/1); the table separates the three responsibilities for study and review. The complete foundation was released through [PR #12](https://github.com/Mole1614x/InternSphere/pull/12). The clock accent refinement was merged in [PR #13](https://github.com/Mole1614x/InternSphere/pull/13).

## 3. Application architecture and working flow

```mermaid
flowchart LR
    U["Administrator / Intern"] --> UI["React workspace"]
    UI -->|"Same-origin REST / JSON"| API["FastAPI routes"]
    API --> V["Pydantic validation"]
    V --> A["JWT + role and ownership checks"]
    A --> S["Services / business logic"]
    S --> ORM["SQLAlchemy + Psycopg"]
    ORM --> DB[("PostgreSQL")]
    M["Alembic migrations"] --> DB
    DB -->|"Typed response"| API
    API --> UI
```

The **frontend** displays information and submits user actions. The **backend** validates requests and enforces permissions. The **database** stores the authoritative records. Alembic changes the database structure in a controlled way; it is not part of the runtime request path.

### Authentication and role-based routing

```mermaid
flowchart TD
    L["Enter email and password"] --> V{"Active account and valid password?"}
    V -->|No| E["Show generic login error"]
    E --> L
    V -->|Yes| J["Issue signed JWT in HttpOnly cookie"]
    J --> P{"Temporary password?"}
    P -->|Yes| C["Require password change"]
    C --> R["Hash new password; revoke old token; issue replacement"]
    R --> Q{"Database role"}
    P -->|No| Q
    Q -->|Admin| AD["Admin workspace"]
    Q -->|Intern| IN["Intern workspace"]
    AD --> CHECK["Protected requests: validate JWT, role, status and ownership"]
    IN --> CHECK
    CHECK --> OUT["Logout: revoke session version and clear cookie"]
    CHECK --> EX["Expired / invalid session: return to login"]
```

- Passwords are securely hashed; a JWT is a signed session credential, not a password.
- Session restoration uses `GET /api/v1/auth/me` when the page refreshes. Tokens expire after 30 minutes by default; no refresh-token flow is implemented yet.
- Temporary passwords must be changed; reset and logout invalidate earlier tokens.
- The browser's route guard improves UX, but server-side authorization enforces actual access.
- Cookie security defaults to Secure and SameSite=Strict. Local HTTP explicitly permits non-Secure cookies; production requires HTTPS and a same-origin API proxy.

### API and UI connection map

| API | Current purpose |
| --- | --- |
| `GET /health`, `GET /ready` | API liveness and PostgreSQL readiness |
| `POST /api/v1/auth/browser/login` | Login and browser session cookie |
| `GET /api/v1/auth/me` | Restore identity and profile |
| `POST /api/v1/auth/browser/change-password` | Initial or voluntary password update |
| `POST /api/v1/auth/logout` | Revoke session and clear cookie |
| `GET /api/v1/admin/summary` | Actual total, active and inactive intern account counts |
| `GET /api/v1/intern/profile` | Intern's own profile |
| `POST /api/v1/admin/interns/{user_id}/reset-password` | Admin-only reset of an intern password |

Swagger/API clients can also use the bearer-token login and change-password endpoints. See [authentication details](../docs/authentication.md).

## 4. Relational database foundation

```mermaid
erDiagram
    ROLES ||--o{ USERS : assigned_to
    USERS ||--o| INTERN_PROFILES : owns
    DEPARTMENTS ||--o{ INTERN_PROFILES : contains
    INTERNSHIP_DURATIONS ||--o{ INTERN_PROFILES : defines
```

| Table | Stores / purpose |
| --- | --- |
| `roles` | Admin and intern role codes |
| `users` | Identity, unique email, password hash, account status, role and auth version |
| `departments` | Department directory and active state |
| `internship_durations` | Standard day/month choices and custom option |
| `intern_profiles` | One profile per intern, assigned department, duration, joining and ending dates |

The migration seeds two roles, the six required departments and seven duration options. These lookup records are not real intern accounts. Alembic revision 0002 adds the authentication version used for session revocation. Tasks, work sessions, attendance, assessments, project files, reviews and notifications will receive their own normalized tables in the relevant phases.

## 5. Ocean Glass design system

The goal is a calm, readable workspace, not a screen full of tables.

| Design element | Standard | Purpose |
| --- | --- | --- |
| Background | Icy blue `#e5f4fc` with subtle flowing glass ribbons | Light, calm visual identity |
| Primary action | Teal `#087d8a` | Consistent buttons, active navigation and progress |
| Secondary accent | Periwinkle `#8ba9eb` | Subtle complementary accents |
| Text | Dark navy `#102238` | Scannable content and readable contrast |
| Clock | 12-hour local time with AM/PM; first digit vivid red `#e60023`, rest navy | Approved OnePlus-inspired clock treatment; remains active at all hours |
| Cards | Frosted translucent surfaces, restrained shadows | Visually group related information |
| Progress | Teal bar with subtle comet tip | Emphasize the current completion value |

### Workspace layout map

```mermaid
flowchart TB
    subgraph INTERN["Intern home"]
        direction TB
        TOP["Top-center gray Dynamic Island · Internship Day: 21 / 60"]
        HERO["Greeting + department / role    |    Live clock"]
        SIDE["Sidebar: Dashboard · Tasks · Work Hours · Assessments · Projects · Profile · Settings"]
        TODAY["Today: work progress + task preview"]
        NEXT["Next up: assessment preview"]
        TOP ~~~ HERO
        HERO ~~~ SIDE
        HERO ~~~ TODAY
        HERO ~~~ NEXT
    end
    subgraph ADMIN["Admin home"]
        direction TB
        OVER["Organization overview + live clock"]
        STATS["Total / active / inactive intern accounts"]
        NAV["Sidebar: Interns · Departments · Tasks · Work Hours · Attendance · Assessments · Projects · Analytics"]
        PANELS["Department statistics / attention panels"]
        OVER ~~~ STATS
        STATS ~~~ NAV
        STATS ~~~ PANELS
    end
    classDef ocean fill:#e5f4fc,stroke:#8ba9eb,color:#102238
    classDef teal fill:#c6edf0,stroke:#087d8a,color:#102238
    classDef glass fill:#bacbd4,stroke:#8299a7,color:#102238
    class TOP glass
    class HERO,SIDE,NAV,OVER,PANELS ocean
    class TODAY,NEXT,STATS teal
```

### Dynamic Island interaction

```mermaid
flowchart LR
    A["Compact: Internship Day: 21 / 60"] -->|"Click / Enter / Space"| B["Expanded: completed and remaining days; progress; next assessment when available"]
    B -->|"Click again / outside / Esc"| A
```

The backend computes calendar progress from the saved joining and end dates in the organization time zone (India by default). For a 60-day internship on day 21, **20 full calendar days are completed**, 40 remain including today, and progress is about 33%. This is not the same as attendance or productive work time. The example Today card shows 4.5 of 8 productive hours (56%) only on the design preview; real work-hour tracking is not implemented yet.

### Phase 1.11 — animation flow

```mermaid
flowchart LR
    INPUT["User input / data update"] --> STATE["React state or route"]
    STATE --> PREF{"System reduced motion?"}
    PREF -->|Yes| END["Render final state immediately"]
    PREF -->|No| CSS["Shared CSS duration + easing"]
    CSS --> FRAME["Browser-paced transform / opacity"]
    CSS --> FLOW["Island expansion inside fixed overlay"]
    FRAME --> END
    FLOW --> END
```

The lightweight CSS motion system preserves the centered gray island, colors,
clock and page hierarchy. It uses a 280 ms route transition, 360 ms expansion,
480 ms progress/comet motion and 160 ms control feedback. No frame-rate control
is attempted; the browser and hardware determine achievable refresh rate.

The real workspace shows unavailable sections honestly instead of substituting mock tasks, assessments or work hours. The separately hosted private preview uses simulated API responses and fictional accounts. It is a UI demonstration, not a production FastAPI/PostgreSQL deployment.

### Phase 1.11 extension — role-based activity hub

A shared workspace provider now connects administrator account and department counts to real FastAPI data and keeps the intern’s real internship-day progress. The fixed grey pill includes a small 12-hour clock, expands over the page without reflow, and exposes a single secondary activity bubble, priority/deduplication, timeout/dismissal, connectivity warnings, and optional Ocean Dark. Native damped-spring CSS and comet motion respect reduced-motion settings. Production data is not simulated; attendance, session timers, assessment events and mentor permissions remain downstream integrations. See the [architecture and activity contract](../docs/dynamic-island.md).

### Event-driven Island motion refinement

The Island now automatically expands for urgent and critical events and brief
success confirmations, then returns to its compact activity. A separate React
presentation reducer manages interruptible timers, duplicate suppression,
manual-panel precedence and satellite transitions. It reuses the existing
native CSS damped-spring tokens rather than introducing a second animation
runtime. The role previews contain an explicit sample trigger; authenticated
workspaces activate the reveal for real connectivity events or authorized
module events as these are implemented. See the
[activity presentation policy](../docs/dynamic-island.md#event-driven-presentation).

## 6. Verification and what Phase 1 delivers

| Check | Result after the clock refinement |
| --- | --- |
| Backend pytest suite, including PostgreSQL integration | **52 passed** |
| Frontend Node unit suite | **15 passed** |
| Browser automation (auth including live backend, design/navigation/clock) | **10 passed** |
| Total | **77 passed** |
| Alembic upgrade, schema drift check and disposable DB downgrade/re-upgrade | Passed |
| Frontend production/design builds and API proxy smoke test | Passed |

[Backend CI run](https://github.com/Mole1614x/InternSphere/actions/runs/52524195576) · [Frontend CI run](https://github.com/Mole1614x/InternSphere/actions/runs/52524195562)

**Phase 1.11 local verification:** 15 frontend unit tests and 9 workspace
browser tests passed; the design-preview build succeeded. The four added
browser checks cover sidebar geometry, synchronized progress/comet, system
reduced-motion settings, and clock digit updates. The clock-refinement table
above records the preceding milestone; GitHub Actions reruns the complete
backend and frontend suites for this UI change.

**Run locally:** use the documented [installation and execution instructions](../README.md) to configure the database and JWT secret, apply migrations, create the initial administrator, start FastAPI and launch React. Use `/connection` to inspect service status. See [architecture](../docs/architecture.md), [database design](../docs/database.md) and [Ocean Glass specifications](../docs/ocean-glass.md) for more detail.

**Scope boundary:** Phase 1 completes the foundation, login/RBAC and basic profile/summary integration. It is not the finished company assessment application. Department CRUD, intern registration, tasks, attendance, working-hour sessions, scheduling, uploads and complete analytics remain in subsequent phases.

---

## 7. Next: Phase 2 — Intern and department management

| Planned step | Objective |
| --- | --- |
| **2.1 Department API** | Create, list, update and safely deactivate departments; prevent conflicting names and invalid assignments. |
| **2.2 Department workspace** | Connect the admin department UI to the API, with search, filters, validation and actual department-wise intern counts. |
| **2.3 Intern registration API** | Create and update accounts and intern profiles in a transaction; validate email, department, dates and temporary password. |
| **2.4 Internship duration logic** | Calculate end dates from joining dates for all required day-based, calendar-month and custom durations. Define and test inclusive calendar-date behavior. |
| **2.5 Intern management UI and account lifecycle** | Add the registration form, paginated/filterable intern list, profile editing, activation/deactivation and password reset interface. Revoke sessions when required. |
| **2.6 Automatic assessment calendar** | Generate 15-day milestones from joining date through the internship end date, store schedules, and prepare the assessment API and calendar for Meriton AI. Use an explicit mock adapter if no supported API is available; build reschedule/bypass audit controls in the assessment work. |

**Phase 2 acceptance goal:** an administrator can register and manage a real intern in PostgreSQL, with a calculated internship timeline and initial assessment milestones. The intern signs in using the temporary password, changes it, and sees their own updated profile and schedule. All newly connected screens follow the same Ocean Glass design, use real records, keep permissions backend-enforced and pass automated tests.

```mermaid
flowchart LR
    D["Create / select department"] --> F["Register intern"]
    F --> VAL["Validate identity + duration"]
    VAL --> DB[("Save account and internship profile")]
    DB --> S["Generate 15-day assessment milestones"]
    S --> L["First login and password change"]
    L --> W["Personalized intern workspace"]
```

**Later phases:** daily tasks and status history, productive time tracking, attendance, Meriton AI assessment completion and admin exception auditing, secure project submissions/reviews, individual and organization analytics, notifications, integration testing, documentation and submission packaging.
