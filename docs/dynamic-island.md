# Advanced Dynamic Island foundation (Phase 1.11 extension)

The single, fixed, top-centre Island belongs to the authenticated workspace layout, not individual pages. Ocean Light is unchanged by default; Ocean Dark is an optional workspace appearance in Settings. The compact glass pill keeps the green calendar icon and internship day count for interns, adding a small local 12-hour clock; administrators receive a role-specific account overview. Expanded content overlays the workspace (no dashboard reflow) and is scrollable on short screens. Click/tap, Enter, Space, Escape and outside dismissal are supported; the closed region is inert.

## Architecture

```mermaid
flowchart TD
  DB[(PostgreSQL users, departments, profiles)] --> API["FastAPI /admin/summary and /auth/me"]
  API --> SYNC["Authenticated request + visible-tab refresh"]
  SYNC --> PROVIDER["ActivityProvider (role + identity scope)"]
  MODULE["Future authorized module events"] --> NORMALIZE["normalizeActivity"]
  NORMALIZE --> PROVIDER
  PROVIDER --> QUEUE["Priority, stable-ID replacement, expiry, dismissal"]
  QUEUE --> PRIMARY["Primary activity"]
  QUEUE --> SECONDARY["One secondary satellite"]
  QUEUE --> EXPANDED["Expanded activity list"]
  PRIMARY --> PRESENT["Presentation reducer: compact / timed notice / details"]
  PRESENT --> UI["Shared DynamicIsland + CSS motion"]
  SECONDARY --> UI
  EXPANDED --> UI
```

| Layer | Why |
| --- | --- |
| FastAPI, SQLAlchemy, PostgreSQL | The admin API aggregates enabled/disabled intern accounts and counts per department using authorized, actual records. The outer join includes departments with zero interns; no schema migration is necessary. |
| React context + pure reducer functions | Provide one bounded, role-scoped queue across workspace navigation without additional state-library dependencies. |
| BroadcastChannel | Same-account tabs can request refreshed snapshots, transmitting only invalidation signals, not records or credentials. |
| Browser CSS | Native, reversible width/radius/grid-row/opacity/transform transitions with a shared motion vocabulary; no fixed-FPS loop or extra animation runtime. |

## Activity contract

`useIslandActivities()` exposes `publish(input)`, `cancel(id)`, `dismiss(id)`, current ordered activities and `invalidate()` for admin snapshots. Producers must be trusted modules operating within server-authorized permissions.

| Field | Meaning |
| --- | --- |
| id | Stable scoped ID; repeated publication replaces rather than duplicates. |
| role, scope | Must match the mounted user's role and identity scope. Not a substitute for authorization. |
| type, source, tone | Supported semantic types, validated source, neutral/green/amber/red. |
| priority | P0 critical, P1 urgent, P2 active, P3 notification, P4 overview. |
| title, compact, description | Bounded display strings, rendered as text. |
| startedAt, expiresAt | Unix milliseconds; null expiry means persistent during the provider's lifetime. |
| progress | Finite value clamped to 0–100, or null for indeterminate. |
| route, dismissible | Allowlisted workspace-relative route segment, optional dismissal. |

At most 50 producer activities are retained. The highest priority is displayed first, then oldest start; one satellite exposes all other activities through the expanded panel. Repeated IDs retain their original priority tie-break time; expiration/cancellation restores the previous eligible activity. The overview and connectivity IDs are reserved. Logout or identity changes unmount the queue; it is intentionally not persisted to local storage.

```mermaid
stateDiagram-v2
  [*] --> Compact
  Compact --> Notification: new urgent or critical event
  Notification --> Notification: higher-priority unshown event
  Notification --> Compact: timeout / expiry / outside / Escape / route
  Notification --> Expanded: activate trigger
  Compact --> Expanded: toggle / activate satellite
  Expanded --> Compact: toggle / outside / Escape / route
  Compact --> Compact: routine progress / already shown notice
  Expanded --> Expanded: update details without interruption
```

### Event-driven presentation

The presentation reducer and hook are deliberately separate from the activity
queue. P0 critical notices reveal a short 6.5-second panel, P1 urgent notices
4.5 seconds, and P2-or-higher success notices 3 seconds, bounded by each event's
expiry. A new higher-priority eligible event can interrupt an existing reveal.
A stable ID/start/priority key prevents repeated data refreshes or progress
updates from reopening it. After the short reveal, the outstanding event still
appears in the compact pill until it expires or is dismissed; the next eligible
activity resumes automatically. Routine progress and P3/P4 events remain compact.

Manual details always take precedence over automatic reveals. The timed notice
does not steal focus or contain disappearing interactive controls; a polite
status announcement communicates the message and the existing trigger opens
full details. Escape and outside clicks collapse it early. The secondary
satellite merges out during the reveal and reappears when compact. Different
notice priorities use different target widths and adaptive height, capped by
the viewport. No additional animation dependency is necessary: browser-native
spring easing and concurrent grid transitions support interruptible morphing
within the fixed overlay. Reduced-motion preferences remove the animation but
retain the notification timing and content.

## What is real now

- **Admin:** registered, enabled and disabled intern accounts, department counts and enabled-account percentage with red comet. **Account enablement is not attendance or a live working session.** Links lead to the real read-only department view and settings; no fabricated leave or review counts.
- **Intern:** actual calendar-day count, completed/remaining days and internship progress from the authenticated profile. No attendance, work timer or assessment schedule is fabricated.
- **Both:** connection warnings, clock, priority-aware activity UI, keyboard interactions and reduced motion. The admin snapshot refreshes every 45 seconds only when visible and online, on focus/reconnection, or manual refresh; at most one request is in flight with an abort timeout. Last known counts are labeled stale on failure. The provider retains activity state on navigation.
- **Design preview only:** fictional department and work figures, plus an explicit “Try sample activities” control in both role previews which collapses the manually opened panel and triggers a timed assessment notice, then demonstrates the satellite and restores the queued sample review/work activity. Production only reveals real connectivity notices or events published by authorized modules.

## Motion and performance

Width, radius and internal grid rows use a 360 ms damped-spring curve sampled into native CSS `linear()` easing (stiffness 340, damping 34, mass 0.9, normalized endpoint, cubic-bezier fallback). The existing shared feedback/page motion and red-leading-digit clock are preserved; the Island's progress fill and comet use 320 ms interpolation. The fixed overlay contains the geometry changes; the underlying dashboard does not move. Content measurements run on size/content changes, not every frame. The browser controls rendering cadence, so high-Hz devices can render additional frames naturally, but the website cannot set or guarantee physical refresh rate or FPS. The system reduced-motion preference disables motion. The page background remains static.

## Future module integration

| Roadmap module | Planned Island event source |
| --- | --- |
| Intern/department CRUD | Invalidate the admin snapshot after successful authorized changes. |
| Attendance and productive time | Server-backed session timestamps, break/working/checkout state, policy-configured goal, restore and reconcile; admin working/pause/absent counts. |
| Tasks, assessments/Meriton AI, projects | Real scoped deadline and review events, actionable links, actual upload progress. |
| Reporting/training/leave/notifications | Progress, approvals, alerts and completion via implementations only when these modules exist. |
| Mentor (additional scope) | Requires explicit mentor role, assignment tables and RBAC queries before enabling any mentor data. The company baseline specifies only administrator/intern. |
| Durable cross-tab events and real-time streaming | Add authorized server event IDs, replay/snapshot reconciliation and SSE/WebSocket when actual event sources exist; current refresh is polling/invalidation, not a live push feed. |

Never synthesize production events to fill empty cards. The mock preview is explicitly separate from the real application. No new endpoint authorizes data changes on the basis of an activity payload.

## Verification

Unit tests cover normalization, scope, ordering, deduplication, expiry, dismissal, snapshot validation and the independent presentation reducer (timing, deduplication, preemption, manual override and recurring connection loss). Playwright covers role-specific views, automatic notification growth/shrink, priority interruption, focus and layout stability, satellite and temporary priority restoration, dark preference, 12-hour clock, reduced motion, mobile, and real/mock API integration. PostgreSQL integration tests exercise authorization, actual department counts and account deactivation. Physical refresh-rate and extended hardware profiling remain device-specific.

### Local profiling (29 December 2026)

Headless Chromium/CDP, five expand/collapse cycles including a reversal after 100 ms, with the same admin design fixture. These are observations on the shared execution host, not hardware-display or production benchmarks.

| Viewport / CPU throttle | rAF samples | Median / p95 frame interval | Intervals >33.5ms | Main dashboard geometry delta | Layout count / total | Main-thread task time |
| --- | ---: | ---: | ---: | --- | --- | ---: |
| 1440×900 / 1× | 78 | 49.9 / 116.6 ms | 39 | 0 px | 52 / 57 ms | 390 ms |
| 360×800 / 4× | 165 | 16.7 / 50.0 ms | 11 | 0 px | 135 / 358 ms | 2,559 ms |

Both runs settled closed and retained the underlying dashboard's exact geometry. The desktop schedule was irregular on the shared headless host; these results show that dropped/long frame intervals still occur and are **not** proof of 60/90/120/144 Hz smoothness. Heap change during the short run was −2 KB / +1,246 KB respectively; this is not a long-running memory/leak test. GPU utilization, repaint attribution, actual display-refresh behavior, long-running work sessions and sustained production workloads are unverified. Device profiling and narrower paint/layout optimization remain follow-up tasks.

Local regression: 18 Node tests, 11 design-preview browser tests and 4 production-build mocked authentication browser tests passed; production and design builds succeeded. CI runs live PostgreSQL/API tests and the complete regression suite.
