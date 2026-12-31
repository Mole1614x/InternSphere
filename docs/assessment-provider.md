# Assessment engine — current release and future Meriton integration

The client's original requirement expressly allows simulated integration when an official API is unavailable. The owner confirmed that no official Meriton AI API access is available in this release. Accordingly, InternSphere's current assessment solution is a **functional, internally evaluated demonstration provider**, not a Meriton AI connection or externally verified test. Production enablement is an explicit server-side configuration decision.

## Provider selection

```dotenv
ASSESSMENT_PROVIDER=demo
ASSESSMENT_EXPIRY_POLL_SECONDS=15
```

`DemoAssessmentProvider` evaluates actual MCQ attempts on the server. `MeritonAssessmentProvider` is reserved; selecting `meriton` returns unavailable until an authorized official contract exists. `disabled` prevents launches. The legacy `MERITON_MODE=demo` / `MERITON_DEMO_ENABLED=true` flags retain their isolated-database behavior only when the new setting has not been explicitly supplied. No external API routes or credentials are invented. Provider selection never relabels existing results.

A demo attempt/result has provider_mode=demo, source=fictional_demo. The source string is retained for historical compatibility; the score is not random or fictitious: it is calculated from submitted MCQ answers. Actual user attempts in an approved demo deployment remain tagged demo; synthetic QA data lives only in disposable CI/private browser preview. External provider results use provider_mode=real and source=provider; reports and dashboards select the current provider's results, never average both. An eventual live-provider transition requires client-approved schedule reconciliation, not rewriting historic demo results.

## Admin workflow

1. Open Assessments → Manage question banks.
2. Select the department. There are five original starter questions for each of the six initial departments.
3. Edit a department default (milestone 0) or create a definition for a specific milestone number (1 = day 15, 2 = day 30, etc.).
4. Set duration (1–180 minutes) and add/edit/remove 1–60 questions. Each has 2–6 unique options and exactly one correct answer.
5. Save. Optimistic versions reject stale edits and duplicate department/milestone definitions; actor and configuration versions are audited. Attempts already launched retain their original snapshot, even if the definition is edited or the intern's department changes.
6. Review scheduled assessments, use existing audited reschedule or bypass controls, and inspect attempt histories/results.

New departments need their own default or milestone-specific bank; launch fails explicitly if none exists. No random cross-department fallback.

## Intern workflow and timing

Schedules still use joining-date-based 15-day intervals. An eligible intern launches a due/overdue assessment. The backend locks the schedule and snapshots the selected definition's title, version, question prompts/options/answer key and absolute UTC deadline; the intern receives questions/options, but **never** the key. The UI displays a countdown based on server time and a monotonic local clock. Each confirmed radio selection is sent to the authorized save API with optimistic attempt version; refresh/resume returns the original deadline and saved answers. No client-scored marks or client-supplied deadlines are accepted.

Submit evaluates actual answers; skipped or incorrect questions earn zero. The transaction writes one result, one completion transition, and an audit history. Late or duplicate commands cannot change the result. The background worker reconciles expired attempts every 15 seconds while the backend is running. When the hosting service sleeps or is unavailable, an expired attempt is finalized from its last saved answers on the next backend sweep or authorized assessment read. The logical submission time is the original deadline; evaluation timestamp records when processing actually occurred. Failed network saves are visibly unconfirmed, not counted as saved.

```mermaid
flowchart TD
    A[Mandatory schedule] --> B[Resolve department and milestone template]
    B --> C[Snapshot version, questions and deadline]
    C --> D[Intern sees prompt and options only]
    D --> E[Save choices with attempt version]
    E --> F{Submit or server deadline reached?}
    F -->|No| D
    F -->|Yes| G[Score saved MCQs server-side]
    G --> H[Atomic result and immutable history]
    H --> I[Demo-labelled analytics and notifications]
```

## API

- GET /api/v1/admin/assessments/templates (paginated, department filter)
- POST /api/v1/admin/assessments/templates (create)
- PUT /api/v1/admin/assessments/templates/{id} (versioned edit)
- GET /api/v1/admin/assessments/templates/{id}/history (admin-only)
- POST /api/v1/intern/assessments/{id}/launch (returns public questions, saved answers, deadline and server time)
- POST /api/v1/intern/assessments/{id}/demo-save (attempt_id, version, nullable answer indices)
- POST /api/v1/intern/assessments/{id}/demo-submit (same payload; immediate evaluation)
- Existing GET calendar/detail/dashboard, reschedule, bypass and sync endpoints retained. Legacy pre-engine submitted attempts can still use sync.

## Database & security

Migration 0011_demo_assessment_engine adds normalized definitions/questions/admin change log, backend-only RLS, and indexed immutable timed-attempt metadata. Existing schedules, results, exceptions and audit records are preserved. No production seeding of test accounts or scores. Starter content is original question-bank curriculum only. The migration refuses a downgrade that would discard historical timed attempts or administrator edits.

The real provider's future launch, authentication, callback/result verification and external identifier mapping must be built only from an authorized contract. No change to the UI's assessment navigation or result display should be necessary. The private design preview uses distinct fictional questions and ephemeral adapter state; it is not a production backend test.

## Verification

CI exercises the new migration, seeded banks, versioned admin commands, authorization/ownership, concurrent launch, no exposed correct answers, score calculation, partial saved answers, stale versions, expiry, immutable snapshot after edits, idempotency and historic sync recovery. Chromium exercises timed execution plus refresh/resume, admin question banks, and result persistence; existing Firefox/WebKit responsive and security checks remain. Actual run links and deployment evidence are recorded in the Phase 8.9 PR, not claimed before completion.
