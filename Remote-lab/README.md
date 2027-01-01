# Remote Lab Assistance System — Security Upgrade

This is the security-enhanced version of the uploaded Remote Lab Assistance System. It preserves the existing MERN application and adds authentication hardening, session/device management, resource-level authorization, Socket.IO authorization, private file access and a Security Center for audit events.

## Security upgrades included

### 1. Authentication and session security
- 15-minute signed JWT access tokens kept in frontend memory (not localStorage).
- 7-day signed JWT refresh tokens in HttpOnly, Secure-in-production, SameSite=Lax cookies.
- Refresh-token rotation, stored token hashes, reuse detection and session revocation.
- MongoDB-backed device/session records; view active devices, revoke one device or revoke all.
- Login and registration IP rate limiting, progressive retry delays and temporary account lock after repeated failures.
- Public signup allows students; instructor signup is hidden unless a long invitation code is configured. Admin signup is never public; create the first admin through the server-side script.
- CSRF signed double-submit cookie plus a custom `X-CSRF-Token` header and trusted-origin validation for state-changing API calls.

### 2. Authorization / RBAC
- Student, instructor and admin roles are resolved from the database for each authenticated API request.
- Instructors can manage their own lab sessions, roster, attendance and submissions.
- Students can access only their enrolled sessions, own attendance and own assignment files.
- Admin-only Security Center and administrative user-management routes.
- Public admin registration is disabled.

### 3. Socket.IO security
- Socket handshake requires a valid short-lived access JWT and an active server-side auth session.
- Session room joins require student enrollment, instructor ownership or admin role.
- Session membership is rechecked for scoped socket events; revoked sessions fail event middleware.
- Chat recipients must be participants in the same lab session; message length and event-rate limits apply.
- Students can report visibility only for their own user ID.
- Screen snapshots are restricted to enrolled students, limited in size and validated as JPEG/PNG by file signature.

### 4. Private file handling
- Assignment files are stored outside the public static web root and use randomized server-side filenames.
- Uploads are limited to 10 MB and supported extensions; declared MIME and file signatures are checked.
- Assignment downloads use authenticated ownership checks: submitting student, owning instructor or admin.
- Screen snapshots are private and served through an authenticated authorization-checked endpoint.
- Optional ClamAV integration is available. It is disabled by default; enable it only after installing ClamAV.

### 5. Audit logging and Security Center
- Login successes/failures, temporary lockouts, refresh-token reuse, authorization denials, file operations, snapshot access and selected admin actions are stored as audit events.
- Admin dashboard includes a Security Center with 24-hour event counts, recent audit events and active account lockouts.

### 6. Application hardening
- Helmet security headers, strict CORS allowlist, API and login rate limiting, JSON body size limit and NoSQL operator-key rejection.
- React renders user-provided text as text (no `dangerouslySetInnerHTML` introduced).
- Secrets are configured through `.env`; the server refuses to start with missing, placeholder, short or duplicated JWT/CSRF secrets. `.env` and private upload folders are excluded from Git.
- Production deployment expects HTTPS/WSS behind a TLS reverse proxy. Set `TRUST_PROXY=true` only when behind a trusted proxy.

## Windows setup

Requirements: Node.js 22 LTS (22.12+ recommended), MongoDB running locally or MongoDB Atlas, and npm.

### 1. Configure backend

```powershell
cd Remote-lab\server
Copy-Item .env.example .env
```

Edit `server/.env` and set:
- `MONGODB_URI`
- `JWT_SECRET` (random value, at least 32 characters)
- `JWT_REFRESH_SECRET` (different random value, at least 32 characters)
- `CSRF_SECRET` (different random value, at least 32 characters)

Generate a value with Node.js:
```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```
Run that command separately for each secret. Never commit `.env` or share real secrets.

Then install and start the backend:
```powershell
npm install
npm run dev
```
Backend: `http://localhost:5001`

### 2. Create the first administrator

Public registration does not allow the admin role. In a separate backend terminal, set one-time environment values and run:
```powershell
$env:ADMIN_NAME = "Remote Lab Administrator"
$env:ADMIN_EMAIL = "admin@example.com"
$env:ADMIN_PASSWORD = "Use-A-Unique-Long-Password-Here"
npm run create-admin
Remove-Item Env:ADMIN_NAME, Env:ADMIN_EMAIL, Env:ADMIN_PASSWORD
```
The script refuses to create another admin if one already exists. Replace the example password with a unique strong value; do not reuse it.

### 3. Start the frontend

Open a second terminal:
```powershell
cd Remote-lab\client
Copy-Item .env.example .env
npm install
npm run dev
```
Frontend: `http://localhost:5173`

### 4. Run backend tests

```powershell
cd Remote-lab\server
npm test
```

## Optional ClamAV scanning

Install ClamAV and ensure `clamscan` is available on PATH. In `server/.env`, set:
```env
CLAMAV_SCAN_ENABLED=true
CLAMAV_COMMAND=clamscan
REQUIRE_CLAMAV=true
```
With `REQUIRE_CLAMAV=true`, the assignment upload fails closed if the scanner is unavailable. When scanning is disabled, files are still extension/MIME/signature checked but the API records that malware scanning was not performed. This is an explicit development default, not a claim that files have been scanned.

## Important endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/auth/csrf` | Get CSRF token bootstrap |
| GET | `/api/auth/registration-options` | Shows whether instructor signup is enabled |
| POST | `/api/auth/register` | Public student signup; instructor signup requires invitation code |
| POST | `/api/auth/login` | Login, access JWT response + refresh cookie |
| POST | `/api/auth/refresh` | Rotate refresh JWT and issue new access JWT |
| POST | `/api/auth/logout` | Revoke current device session |
| POST | `/api/auth/logout-all` | Revoke all user sessions |
| GET | `/api/auth/sessions` | List active devices |
| DELETE | `/api/auth/sessions/:sessionId` | Revoke one device |
| GET | `/api/security/summary` | Admin security summary |
| GET | `/api/security/events` | Admin audit events |
| GET | `/api/security/users/lockouts` | Current temporary lockouts (admin) |
| GET | `/api/assignments/download/:submissionId` | Authorized private assignment download |
| GET | `/api/screens/:snapshotId` | Authorized private screenshot access |

## Notes and limitations

- This is a security-enhanced educational project, not a certified production platform or full SIEM.
- Access JWT revocation is enforced by checking the server-side session ID on every REST request and socket event. This adds database reads and should be load-tested.
- Login rate limiting uses the default in-memory store. Multi-instance production deployments should configure a shared rate-limit store.
- ClamAV is an optional integration and is not active unless explicitly enabled and installed.
- HTTPS/WSS certificates, reverse proxy, frontend-host security headers/CSP, backups, monitoring and MongoDB network/firewall configuration must be configured for the deployment environment.
- Old access JWTs from the previous version do not have a server-side session ID and must be replaced by signing in again.
- Existing public file URLs are no longer served statically. Older file records may need migration or users may need to re-upload files into private storage.
- Do not expose this application publicly without operational review, dependency scanning and penetration testing.
