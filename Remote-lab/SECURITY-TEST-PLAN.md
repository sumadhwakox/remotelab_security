# Remote Lab security validation plan

Use a local test database and dummy student/instructor/admin accounts only. Do not test against real users or production data.

## Authentication and tokens

1. Sign in and inspect the login response: the short-lived access JWT is returned to the client; the refresh token should be set as an HttpOnly cookie with `Path=/api/auth`, `SameSite=Lax`, and `Secure` when `NODE_ENV=production`.
2. Confirm the access token is not persisted in localStorage. The shared Axios API module keeps it in memory.
3. Wait for access expiry or use a test token with a short expiry. Confirm `/api/auth/refresh` rotates the refresh cookie and returns a new access token.
4. Call logout, then retry with the old access token. The server-side auth-session check should reject it.
5. Open Manage Devices, revoke a different device, and verify its next API request/Socket.IO event is rejected. Test Log out all devices as well.
6. Attempt to reuse a previously rotated refresh token in an isolated test account. Confirm the corresponding session is revoked and an audit event is recorded.

## CSRF and origin protection

1. Call `GET /api/auth/csrf` from the configured frontend origin and confirm a token is returned and a CSRF cookie is set.
2. Send a state-changing API request without `X-CSRF-Token`; expect HTTP 403.
3. Send a request with a mismatched token; expect HTTP 403.
4. Send a request with a valid token but an untrusted `Origin`; expect HTTP 403.

## Login abuse controls

1. Submit repeated invalid passwords for a test account. Confirm progressive `Retry-After` delays.
2. Continue attempts until the configured temporary account lock activates; check the admin Security Center lockout list.
3. Exceed the IP login limiter in a controlled test; expect HTTP 429.
4. Confirm registration endpoints are also rate limited. Public admin registration must return HTTP 403. Instructor registration should only appear when `INSTRUCTOR_SIGNUP_CODE` is set and must reject an incorrect code.

## RBAC and resource ownership

1. Create two lab sessions owned by different instructors and enroll different students.
2. Confirm an instructor cannot read, update attendance for, or download submissions from another instructor's session.
3. Confirm a student can read only their own attendance and assignment file and cannot access another student's private file or screen snapshot.
4. Confirm a student cannot access admin routes or the Security Center.
5. Confirm admin role assignment is not possible through public registration.

## Socket.IO checks

1. Attempt a socket connection without an access token; expect rejection.
2. Connect as a student and attempt to join an unassigned lab room; expect denial.
3. Attempt chat, help and snapshot events against a lab session the student is not enrolled in; expect denial and an audit event.
4. Attempt to send an oversized chat message or too many events; confirm rejection/rate limiting.
5. Revoke a device session, then send another socket event; confirm the socket is disconnected/rejected.

## File security checks

1. Upload a supported PDF with matching MIME and signature; expect it to be stored privately.
2. Upload an executable renamed as `.pdf`, a mismatched MIME type, an unsupported extension, and a file larger than 10 MB; expect rejection.
3. Confirm assignment files are not accessible through a public static URL. Download must require authentication and ownership/role authorization.
4. Confirm screenshots are only served through the protected screenshot endpoint.
5. Enable ClamAV only in an environment where it is installed, then test with the standard antivirus test file (EICAR) in a controlled local environment. Without ClamAV enabled, the app records that a file was not malware-scanned.

## Audit and hardening checks

1. Review the admin Security Center for login successes/failures, access denials, lockouts, assignment activity and screenshot access events.
2. Send JSON containing MongoDB operator keys such as `$ne`; expect HTTP 400.
3. Confirm React renders user-generated text as text and no `dangerouslySetInnerHTML` is used.
4. In production, deploy behind HTTPS/WSS, set exact CORS/CSRF origin allowlists, configure trusted proxy settings, and apply a frontend Content-Security-Policy.

## Automated tests included

Run from `server`:

```powershell
npm test
```

The included 11 unit tests cover CSRF token validation, file signature/type and size checks, private-path traversal rejection and NoSQL operator-key filtering. Full MongoDB, browser and end-to-end tests must still be run as part of deployment validation.
