# User guide and client demonstration

Use authorized accounts on the hosted application. Create fresh temporary demo
credentials only in an approved test environment; do not share real admin
passwords or commit demo credentials. The private preview is fictional.

## Administrator
1. Sign in; change the initial password if prompted.
2. Open Departments, confirm the six initial departments and add/edit as needed.
3. Open Interns, register an intern with unique email, department, joining date
   and duration; confirm calculated end date and milestones. Manage activation
   and password reset, communicate temporary credentials securely.
4. Assign a morning/evening task, description, priority and deadline. Review
   progress/history or assign in bulk.
5. Work Hours/Attendance: see active sessions, recorded breaks and daily totals;
   mark or correct attendance with a reason, force-close when necessary.
6. Assessments: filter milestones, inspect status; reschedule/bypass with reason
   and audit trail. Manage question banks by department/milestone and set duration; review actual demonstration attempts and scores.
7. Projects: allocate a project, inspect submitted versions, review and approve
   or request revision. Do not approve/download an uncleared file.
8. Analytics: use date/department/intern filters; inspect charts and attendance
   drill-downs, then export an authorized report. Notifications shows updates
   and reminders; mark read or adjust preferences.

## Intern
1. Log in with the administrator-issued credentials; set a unique new password.
2. Dashboard: see Today, upcoming assessment, work progress and the top-center
   Dynamic Island. Click it to expand; click outside or Escape to close.
3. My Tasks: read instructions, update status/remarks/blockers and history.
4. Work Hours: check in, take break, resume, then check out. Refreshing does
   not erase backend time. Attendance shows recorded days; request an admin
   correction for inaccuracies.
5. Assessments: inspect the personalized calendar and due date. Launch a due
   demonstration assessment, select answers, verify they are saved, and submit
   or let the countdown expire. Actual demo results are not Meriton verified.
6. Projects: open an assignment, draft/upload permitted deliverables, submit,
   inspect review and revise. Downloads depend on security scanning.
7. Performance: examine personal metrics and report; Notifications: inspect
   reminders; Profile/Settings: dates, appearance and password.

## Demonstration sequence
Use CI/test accounts: register → password change → assign and complete task →
check in/break/resume/check out → attendance → milestone/exception → timed assessment/result → project
submission/revision → analytics/report → notification. Show production as a
read-only smoke, not a rehearsal with actual records. Explain blocked external
provider operations honestly.

## Phase 8.9 usage

Pending means waiting, not all unfinished work. Select Pending explicitly to view those assignments; resume when ready. Open project attachments using Preview for supported clean/isolated files; ZIP and Office use Download. Administrators may retry security scans on quarantined submitted files if the trusted scanner is available; rejected files require a new revision. Analytics details explain scheduled, recorded and per-intern averages.

Open Assessments → Manage question banks as admin to create or edit an assessment per department and milestone. Interns start a due assessment, select answers (each confirmed save persists), view the timer, and submit; expiry auto-grades saved choices. Results explicitly say demonstration, not Meriton verified.

## Phase 8.10 updates

- Intern → **Project Workspace** → **New personal project**: give it a title,
  description and deadline inside your current internship; then create a draft,
  attach your contribution and submit to admin. Personal projects are not
  allocatable to other interns.
- Admin → **Work Hours** → record details: select **Set Active**, **Sign Out**
  or **Close session (Launched)** as applicable. Confirm and explain the change;
  it is saved with the actor, timestamp and audit action. No time is backdated.
- Assessment **Pending (due today)** and **Rescheduled** can be filtered without
  losing the true underlying lifecycle. Review the original and revised dates.
