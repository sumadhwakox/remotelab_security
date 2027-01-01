# Security setup checklist

1. Copy `server/.env.example` to `server/.env`.
2. Set three different random secrets: `JWT_SECRET`, `JWT_REFRESH_SECRET`, `CSRF_SECRET` (at least 32 characters each).
3. Configure `MONGODB_URI` and run MongoDB.
4. Install backend dependencies with `npm install` and run `npm test`.
5. Create the initial admin using `npm run create-admin`; public admin signup is disabled. Instructor self-registration is disabled unless a unique `INSTRUCTOR_SIGNUP_CODE` is configured.
6. Start server with `npm run dev` and frontend with `npm run dev` in `client`.
7. Confirm login, access-token refresh, logout, device revocation and CSRF rejection in browser developer tools.
8. Confirm students cannot read other students' attendance, snapshots or assignment submissions.
9. Confirm an unassigned student cannot join a Socket.IO lab room or send chat/help/screen events to it.
10. Enable ClamAV only after installing it; set `REQUIRE_CLAMAV=true` to fail closed if scanner unavailable.
11. Deploy behind HTTPS/WSS, set `NODE_ENV=production`, `TRUST_PROXY=true` only behind a trusted proxy, and update `CLIENT_ORIGINS` and `CSRF_TRUSTED_ORIGINS` to exact production origins.
12. Review audit events and test backups, retention and incident response.
