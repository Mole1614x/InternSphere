# Ocean Glass design system

The approved intern dashboard is the visual baseline: cool white/icy blue,
teal and periwinkle accents, subtle abstract flowing glass ribbons, clean
typography and generous spacing. The original design is translated into
responsive HTML, CSS and React rather than embedding a screenshot.

## Visual tokens

- Ink: #102238; muted: #3e566a
- Teal: #087d8a; ice: #e5f4fc; periwinkle: #8ba9eb
- Surfaces: translucent pale blue with fine white borders, soft shadows and
  restrained backdrop blur.
- The live clock uses zero-padded local 12-hour time with a compact AM/PM label.
  Only its first digit is vivid red (#e60023); the remaining digits, colon and
  AM/PM label retain dark navy. Midnight shows 12:00 AM and noon shows 12:00 PM.
  Dashboard digit cells use tabular, equal-width figures with positive spacing,
  colon clearance and a separately baseline-aligned AM/PM label. The clock
  stays right-aligned and may wrap below the greeting on narrow viewports.
- The progress comet stays at the value's tip; percentages are clamped to 0–100.
- Compact Dynamic Island: centered at the top of the viewport, gray glass,
  lime-green calendar icon, white text, exactly "Internship Day: 21 / 60"
  for the sample internship. The advanced Island adds a compact 12-hour clock. No extra live label.
- Expansion shows completed and remaining days, overall progress and the next
  assessment when available. The advanced Island overlays the dashboard without layout shifts; the panel scrolls on shorter screens.
  A native button supports Enter/Space; Escape restores focus, click outside or
  toggle closes the panel, and the closed contents are inert. Reduced-motion
  preferences disable animation.

## Fluid motion — Phase 1.11

Motion uses browser-native CSS transitions and keyframes, without adding a
runtime animation library. Shared tokens define 160 ms interaction feedback,
280 ms page and navigation movement, 360 ms island expansion and 480 ms progress
movement. The spring-like easing settles without overshoot.

- Navigation: one persistent glass selection surface moves between active links.
  React measures the active link on route changes and ResizeObserver updates it
  on layout changes; CSS interpolates the transform.
- Dynamic Island: the compact pill keeps its original geometry. A grid-row
  transition reveals the panel inside a fixed top-centre surface; dashboard geometry stays unchanged. The advanced Island adds a role-scoped priority queue and a single satellite. New critical/urgent notices automatically morph into a bounded contextual panel, then shrink without a click; ongoing updates stay compact and manually opened details are never interrupted.
- Progress: the fill scales from the left and the comet translates across the
  same fraction on a separate layer. Both share duration and easing, preserving
  the numeric/ARIA value, including zero and full progress.
- Route changes and sign-in use a short opacity/translation entrance. Buttons,
  navigation icons and linked arrows provide small movement feedback. The
  abstract ribbons remain static and backdrop blur is never animated.
- The 12-hour clock retains its red leading digit and compact AM/PM label.
  Only changed characters receive a short transition. The clock samples time
  every second but skips React state updates for unchanged minutes.
- The system's reduced-motion preference disables animations and transitions,
  including delayed island visibility, without disabling controls.

The browser schedules CSS animation frames at the cadence it supports.
A website cannot set the device's physical refresh rate; 60–120 FPS is an
aspiration on supported hardware, not a guaranteed or benchmarked result.
The island's fixed overlay expansion confines layout work to the overlay; other major
motion uses transform and opacity where practical.

## Layout

The intern home has two prominent sections, Today and Next up. Today presents
the eight-hour daily goal, a few tasks and a compact work summary. Assessments,
projects and other sections are behind sidebar links. On small screens the
navigation opens from a menu and cards stack. The admin home uses the same
layout and visual components with sample organization totals, department
distribution and review queue.

The profile link is implemented; search/notifications and any real record
mutations will be added only with their functional modules. Secondary pages
without implemented domain logic say so instead of showing inert action
buttons.

## Data and access boundaries

`/preview/intern` and `/preview/admin` are intentionally public design-only
routes with clearly fictional fixtures. They do not implement authentication,
permissions, attendance, actual work sessions, task updates, uploads, or
Meriton AI operations. The real landing route leads to sign-in. Authenticated /intern and /admin routes load actual identity, calendar progress and account totals from the API. Other module data is explicitly unavailable until implemented. Preview routes are available in development or the opt-in design-preview build only.

`ActivityProvider` derives internship calendar figures from the authenticated profile (or explicitly fictional preview data). Day 21 means 20 full calendar days
completed in this example, leaving 40 including the current day. Progress is
therefore 33%, not 35%; this intentionally distinguishes elapsed days from the
current day number. A calendar-day calculation is not an attendance count.

The goal is eight productive hours. The sample 4.5h yields 56% rounded.
Frontend bars only display values: the backend owns internship date calculation and will own working time. Preview values are never sent as actual records.

## Testing

Node tests cover calculation inputs, malformed responses, and API health.
Playwright checks the compact pill at the viewport top, red first zero,
eight-hour goal, fixed overlay without layout shift, keyboard and outside dismissal,
role preview navigation and mobile layout. Phase 1.11 adds checks for the moving
selection surface at desktop/mobile sizes, accurate comet alignment, system
reduced-motion behavior and replacement of only the changing clock digit.

See [Advanced Dynamic Island](dynamic-island.md) for its role-scoped activity contract, spring motion, synchronization, optional dark mode and deferred module integrations.
