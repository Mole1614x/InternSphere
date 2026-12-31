# Security and privacy

- Authentication: Argon2id password hashes, expiring HS256 JWTs with audience validation, secure HttpOnly browser cookies, forced initial password change and auth-version revocation. Browser writes require a same-origin request marker and Fetch Metadata checks. See [authentication](authentication.md).
- Authorization: administrator/intern route guards and service-level ownership checks. Never trust a browser-supplied role or owner. Deactivated or reset accounts lose prior sessions. Use admin reset rather than sharing permanent passwords.
- Login throttling is process-local and bounded. Multi-instance deployments require a shared rate-limit store and trusted-proxy policy. Do not trust arbitrary forwarding headers for rate-limit identity.
- Requests: 1 MiB non-upload mutation limit; declared and actual length checked; project uploads have a separate configured multipart limit. API responses are no-store; exception messages and SQL parameters are hidden; security headers and correlation IDs included. Frontend CSP constrains scripts, connections, frames and objects to its own origin; inline style attributes are allowed for dynamic visualizations.
- Storage: server-held service key, private bucket verification, opaque object identifiers, size/type/signature checks, ZIP/Office screening and authorization of downloads. No extracted/archive execution. Fail-closed quarantine is not a real malware scanner. The local unscanned flag is allowed only in explicitly isolated tests.
- Reports and notifications: role/owner-scoped data, bounded filters, report generation and notification preference controls. Never put report contents or notification payloads in logs.
- Privacy: operational log events include request ID, method, route template, status and time; not headers, query strings, submitted values or raw exceptions. The request guard disables Uvicorn default access logs (which can include URL queries); review provider/proxy logs and retention separately.
- Secrets reside in local ignored .env or provider secret configuration. Never commit database URLs, JWTs, private object keys or third-party keys. Rotate a secret if disclosed. Remote production connections require encrypted transport; configure verify-full and the trusted provider CA to verify server identity. Confirm the live connection policy after promotion.
- Dependency review: CI runs npm audit and pip-audit. Treat unavailable advisory services or unresolved high severity findings as release risks; audit results are not penetration-test certification.
- Report vulnerabilities privately to the repository maintainer, with minimal reproduction against isolated fixtures. Do not open a public issue containing credentials or real student information.

**Release limitations:** production storage/scanner, provider backup and TLS configuration, centralized alerting, physical device and independent security verification are not certified by code-level tests.


## Open advisory (reviewed 31 December 2026)

`CVE-2026-137940` / [GHSA-rr9w-vmjp-9cg9](https://github.com/advisories/GHSA-rr9w-vmjp-9cg9):
**moderate** denial-of-service issue in Pillow ≤13.0.0, transitively installed
by ReportLab. The project maintainers confirmed the fix is scheduled for Pillow 13.1.0 on 2 January 2027 ([release issue](https://github.com/python-pillow/Pillow/issues/10276)); no released supported patch was verified on 31 December 2026. The affected ImageMath
integer division/modulo is not used by InternSphere: PDF exports build escaped
text tables with ReportLab; project validation checks byte signatures and archive
metadata without decoding uploaded imagery or applying ImageMath. This lowers
app-specific exploitability but does not remove the vulnerable dependency.

The release-candidate CI prints the complete audit and permits this **one
explicit advisory only**, while keeping all other findings fatal. Stable release
requires a patched version or an owner-approved documented risk decision.
Reassess when the patch is released and remove the exception; do not add image
processing while it is open. No claim of clean Python dependencies is made.

## Phase 8.9 attachment boundary

Only an exact ClamAV clean verdict with scan engine and timestamp permits production attachment access. Errors quarantine; detections reject. Admin can retry a submitted quarantined file, never override a verdict. Integrity-checked previews are no-store, MIME-restricted, escaped/sandboxed and capped at 8 MiB (text 128 KiB). Existing unverified clearance is blocked. Real daemon validation is a release gate.

The demonstration question answer keys are never exposed through intern responses. Versioned snapshot/deadline and saved answers are server-owned; automatic evaluation prevents timer and score manipulation. New question bank tables are backend-only with RLS. Explicit demo configuration never validates external Meriton results.

## Release hardening (0012)

Apply RLS and revoke all explicit PUBLIC, anon and authenticated privileges on only the application tables and their owned sequences. Backend SQLAlchemy and Alembic run with the same table-owner role. No provider-managed storage/auth tables or global/default grants are changed. Downgrade retains the restricted ACLs. CI models default grants and verifies they are absent; confirm after production migration as well. The ClamAV client refuses public, link-local and mixed DNS responses and connects only to a validated private IP; this is not peer authentication. Deploy the scanner on a trusted, isolated private network and keep its definitions updated. A real loopback ClamAV test uses a harmless QA signature; it does not certify live signature coverage.
