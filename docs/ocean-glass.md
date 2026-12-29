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
- The progress comet stays at the value's tip; percentages are clamped to 0–100.
- Compact Dynamic Island: centered at the top of the viewport, gray glass,
  lime-green calendar icon, white text, exactly "Internship Day: 21 / 60"
  for the sample internship. No extra live label.
- Expansion shows completed and remaining days, overall progress and the next
  assessment. It uses normal document flow so it does not occlude the greeting.
  A native button supports Enter/Space; Escape restores focus, click outside or
  toggle closes the panel, and the closed contents are inert. Reduced-motion
  preferences disable animation.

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

`DynamicIsland` accepts current day, total calendar days, completed calendar
days and the next assessment as props. Day 21 means 20 full calendar days
completed in this example, leaving 40 including the current day. Progress is
therefore 33%, not 35%; this intentionally distinguishes elapsed days from the
current day number. A calendar-day calculation is not an attendance count.

The goal is eight productive hours. The sample 4.5h yields 56% rounded.
Frontend bars only display values: the backend owns internship date calculation and will own working time. Preview values are never sent as actual records.

## Testing

Node tests cover calculation inputs, malformed responses, and API health.
Playwright checks the compact pill at the viewport top, red first zero,
eight-hour goal, expansion without overlay, keyboard and outside dismissal,
role preview navigation and mobile layout.
