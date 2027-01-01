# Security implementation notes

## Controls implemented in source

- Access JWT: 15-minute HS256 token, issuer/audience checks, held in frontend memory.
- Refresh JWT: 7-day token signed with a separate secret, stored in an HttpOnly cookie, stored as a SHA-256 hash in MongoDB, rotated at refresh, and replay of a remembered previous refresh token revokes the session.
- Session enforcement: REST auth middleware checks the auth session and active user on every request; Socket.IO middleware rechecks session and lab membership for each scoped event.
- CSRF: signed double-submit token in HttpOnly cookie plus client-held token in `X-CSRF-Token`, with trusted-origin validation for unsafe methods.
- Login protection: IP rate limit, account-based progressive retry windows and temporary lockout after repeated failures.
- Admin bootstrap: no public admin creation; `scripts/createAdmin.js` is an operator-run setup script.
- RBAC: role checks plus ownership/enrollment checks in session, attendance, assignment, message and report routes.
- Socket.IO: token/session auth, room authorization, participant checks for direct messages, student self-visibility rule, event rate cap and screen snapshot validation.
- Uploads: private disk storage, random names, 10 MB limit, extension/MIME/magic-byte checks and authorized downloads.
- Malware scanning: optional ClamAV command integration; not enabled unless configured.
- Audit: MongoDB security audit collection and admin-only Security Center endpoints/UI.
- Hardening: Helmet, strict CORS allowlist, JSON size limit and Mongo operator-key input guard.

## Controls requiring deployment configuration

- Configure real HTTPS/WSS termination and frontend CSP/security headers at the hosting layer.
- Use a shared Redis-backed rate-limit store in multi-instance deployment.
- Install and enable ClamAV if assignment malware scanning is required.
- Configure MongoDB authentication, network ACLs, encrypted backups and retention.
- Set production origin allowlists and trusted proxy settings correctly.

## Remaining validation before production

- Run a complete manual regression test of student/instructor/admin workflows.
- Run OWASP ZAP or Burp Suite against the deployed environment.
- Verify legacy screenshot and assignment file migration.
- Perform load tests for per-request session checks and Socket.IO packet validation.
- Review all remaining route-specific ownership rules and deployment CSP.
