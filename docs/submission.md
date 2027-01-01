# Object Automation evaluator handover

## Local acceptance walkthrough

1. Clone the repository and run the Docker instructions in the root README. Open the local URL. Log in using the generated admin account and change its initial password.
2. In **Departments**, inspect all six seeded departments. In **Interns**, register a 60-day intern, review the calculated end date and four assessment milestones; test editing and password reset.
3. In **Tasks**, assign morning and evening tasks. Interns update progress and blockers; admin inspects the audit.
4. In **Work Hours**, start a session, take lunch, resume and sign out. The backend records only productive intervals. The administrator can set Active, Sign Out, or Launched (close) with reason, version and confirmation. On a non-working day, configure an appropriate work policy or use a scheduled day.
5. In **Attendance**, view the daily/monthly history and mark attendance as admin.
6. In **Assessments**, edit the department question bank, open an eligible due/overdue milestone as the intern, answer MCQs, submit and verify the computed result and notification. Use a 60-second template to exercise expiry. Rescheduling/bypass requires reasons and leaves audit evidence.
7. In **Project Workspace**, create a personal project or use a project assigned by admin. Upload a fictional file, submit, and review/approve/request revision from the admin's Projects interface. Download or preview authorized files only.
8. In **Analytics**, use each filter and try combinations; explore accessible charts, paginated records and CSV/XLSX/PDF exports. Check the intern's My Performance view.
9. Open the Dynamic Island, dismiss with Escape, and inspect assessment reminders. Try a narrow viewport and the two workspace themes.

## Evidence and limitations

The full source, migrations, API docs, architecture and ER diagrams, CI suites,
sample generation and user guide are in the repository. Screenshots are from
the separate *fictional preview*, not real organization records or proof of
production deployment. See the GitHub pull request checks for the precise
Phase 8.10 execution results. The hosted site was for personal review only.

Official Meriton API access was not available: the user-facing demo provider
is functional, scores real MCQ attempts, and isolates demo outcomes. The
future reserved provider cannot launch or claim genuine external results.
Production private object storage and scanner provisioning, backups, deployment
and hosted authorized acceptance remain operator steps; local demo uses a
private volume and explicitly unscanned synthetic files. No production data
or deployment settings need to change for the evaluator's local run.
