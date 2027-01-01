# Remote Lab — authentication and application security update

This document supersedes the earlier CSRF-only update. The current source now uses short-lived access JWTs held in frontend memory, rotating refresh JWTs in an HttpOnly cookie, and MongoDB-backed authentication sessions.

## Implemented controls

- 15-minute access JWTs with issuer, audience and algorithm validation.
- 7-day refresh JWTs in an HttpOnly, SameSite=Lax cookie (Secure in production), hashed refresh-token persistence, rotation, reuse detection and server-side revocation.
- Device/session listing, single-device revocation, logout and logout-all.
- Signed double-submit CSRF protection and allowlisted Origin validation for unsafe API requests.
- Login and registration rate limits, progressive delays and temporary account lockout after repeated failures.
- Public student signup; instructor self-registration requires an optional invitation code; first admin is provisioned through `server/scripts/createAdmin.js`.
- Role/ownership checks for lab sessions, attendance, assignments, screenshots, chat and Socket.IO room membership.
- Private assignment and screenshot storage with authorization-checked download endpoints.
- Upload size, extension, MIME and file-signature validation; optional ClamAV integration.
- MongoDB security audit records and admin-only Security Center UI.
- Helmet, strict CORS allowlist, JSON body limits, NoSQL operator-key guard and secrets validation at startup.

## Setup

1. Copy `server/.env.example` to `server/.env`.
2. Set `MONGODB_URI` and generate three different random secrets for `JWT_SECRET`, `JWT_REFRESH_SECRET` and `CSRF_SECRET` (at least 32 characters each). The server refuses to start with the example placeholders.
3. Run `npm install` and `npm test` in `server`; then run `npm run dev`.
4. Run `npm install` and `npm run dev` in `client`.
5. Create the initial admin using the documented `npm run create-admin` procedure.

## Validation performed for this archive

- Backend JavaScript syntax checks passed.
- Native Node test suite passed: 11 tests covering CSRF, file signatures/size/path handling and NoSQL input guard behaviour.
- Full MongoDB/browser regression testing and frontend production build were not run in this packaging environment.

## Deployment limitations

- ClamAV is an optional integration and is disabled by default. Enable it only after installing and configuring the scanner.
- Configure HTTPS/WSS termination, frontend CSP, MongoDB network controls, backups and retention in the deployment environment.
- The default in-memory rate limiter is suitable for a single development instance; multi-instance deployment should use a shared rate-limit store.
- Complete manual regression and penetration testing with OWASP ZAP or Burp Suite before production use.
