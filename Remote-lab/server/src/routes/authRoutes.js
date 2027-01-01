const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const rateLimit = require('express-rate-limit');
const User = require('../models/User');
const AuthSession = require('../models/AuthSession');
const auth = require('../middleware/authMiddleware');
const { issueCsrfToken } = require('../middleware/csrfProtection');
const mongoose = require('mongoose');
const { hashToken, getDeviceDetails } = require('../utils/tokenUtils');
const { writeAuditLog } = require('../utils/auditLogger');

const router = express.Router();
const ACCESS_TOKEN_TTL = '15m';
const REFRESH_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const REFRESH_COOKIE = 'refreshToken';

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { message: 'Too many login attempts from this network. Try again later.' }
});


const registrationLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { message: 'Too many registration attempts. Try again later.' }
});

const refreshLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { message: 'Too many token refresh requests. Try again later.' }
});

function refreshCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/api/auth',
    maxAge: REFRESH_TOKEN_TTL_MS
  };
}

function setRefreshCookie(res, token) {
  res.cookie(REFRESH_COOKIE, token, refreshCookieOptions());
}

function clearRefreshCookie(res) {
  const options = refreshCookieOptions();
  delete options.maxAge;
  res.clearCookie(REFRESH_COOKIE, options);
}

function signAccessToken(user, sessionId) {
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
    throw new Error('JWT_SECRET must contain at least 32 characters.');
  }
  return jwt.sign(
    { id: user._id.toString(), role: user.role, sid: sessionId.toString() },
    process.env.JWT_SECRET,
    { expiresIn: ACCESS_TOKEN_TTL, algorithm: 'HS256', issuer: 'remote-lab', audience: 'remote-lab-api' }
  );
}

function signRefreshToken(user, sessionId) {
  if (!process.env.JWT_REFRESH_SECRET || process.env.JWT_REFRESH_SECRET.length < 32 || process.env.JWT_REFRESH_SECRET === process.env.JWT_SECRET) {
    throw new Error('JWT_REFRESH_SECRET must contain at least 32 characters and must differ from JWT_SECRET.');
  }
  return jwt.sign(
    { id: user._id.toString(), sid: sessionId.toString(), jti: crypto.randomUUID(), typ: 'refresh' },
    process.env.JWT_REFRESH_SECRET,
    { expiresIn: '7d', algorithm: 'HS256', issuer: 'remote-lab', audience: 'remote-lab-refresh' }
  );
}

function publicUser(user) {
  return { id: user._id.toString(), name: user.name, email: user.email, role: user.role };
}

function instructorInviteIsConfigured() {
  const code = process.env.INSTRUCTOR_SIGNUP_CODE || '';
  return code.length >= 24 && !code.startsWith('SET_') && !code.startsWith('REPLACE_WITH_');
}

function instructorInviteMatches(candidate) {
  if (!instructorInviteIsConfigured() || typeof candidate !== 'string' || !candidate) return false;
  const expectedDigest = crypto.createHash('sha256').update(process.env.INSTRUCTOR_SIGNUP_CODE).digest();
  const candidateDigest = crypto.createHash('sha256').update(candidate).digest();
  return crypto.timingSafeEqual(expectedDigest, candidateDigest);
}


async function createLoginSession(req, res, user) {
  const sessionId = new mongoose.Types.ObjectId();
  const refreshToken = signRefreshToken(user, sessionId);
  const refreshTokenHash = hashToken(refreshToken);
  const device = getDeviceDetails(req);
  const session = await AuthSession.create({
    _id: sessionId,
    userId: user._id,
    currentRefreshTokenHash: refreshTokenHash,
    deviceName: device.deviceName,
    browser: device.browser,
    ipAddress: device.ipAddress,
    userAgent: device.userAgent,
    lastUsedAt: new Date(),
    expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_MS)
  });

  setRefreshCookie(res, refreshToken);
  return { token: signAccessToken(user, session._id), user: publicUser(user), sessionId: session._id.toString() };
}

// The browser receives the CSRF token in JSON and the matching HttpOnly cookie.
router.get('/csrf', issueCsrfToken);

router.get('/test', (_req, res) => res.send('Remote Lab Auth API Backend Running'));

router.get('/registration-options', async (_req, res) => {
  // Admin creation is intentionally not exposed through public registration.
  res.json({ allowAdmin: false, allowInstructor: instructorInviteIsConfigured() });
});

router.post('/register', registrationLimiter, async (req, res) => {
  try {
    const { name, email, password, role = 'student', instructorInviteCode } = req.body || {};
    const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    const normalizedName = typeof name === 'string' ? name.trim() : '';

    if (!normalizedName || !normalizedEmail || typeof password !== 'string') {
      return res.status(400).json({ message: 'Name, email, and password are required.' });
    }
    if (normalizedName.length > 120 || normalizedEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      return res.status(400).json({ message: 'Provide a valid name and email address.' });
    }
    if (password.length < 12 || password.length > 128) {
      return res.status(400).json({ message: 'Password must be 12–128 characters long.' });
    }
    if (!['student', 'instructor'].includes(role)) {
      return res.status(403).json({ message: 'Public admin registration is disabled.' });
    }
    if (role === 'instructor' && !instructorInviteMatches(instructorInviteCode)) {
      return res.status(403).json({ message: 'Instructor registration requires a valid invitation code.' });
    }

    const existing = await User.findOne({ email: normalizedEmail }).select('_id');
    if (existing) return res.status(409).json({ message: 'Email already registered.' });

    const passwordHash = await bcrypt.hash(password, 12);
    const user = await User.create({ name: normalizedName, email: normalizedEmail, passwordHash, role });
    await writeAuditLog(req, { actorId: user._id, actorRole: user.role, action: 'user_registered', targetType: 'user', targetId: user._id });

    return res.status(201).json({ message: 'Account created. Please sign in.' });
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ message: 'Email already registered.' });
    console.error('Registration error:', err.message);
    return res.status(500).json({ message: 'Server error.' });
  }
});

router.post('/login', loginLimiter, async (req, res) => {
  try {
    const { email, password } = req.body || {};
    const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    if (!normalizedEmail || typeof password !== 'string' || password.length > 128) {
      return res.status(400).json({ message: 'Email and password are required.' });
    }

    const user = await User.findOne({ email: normalizedEmail }).select('+passwordHash');
    if (!user) {
      await writeAuditLog(req, { action: 'login_failed_unknown_account', severity: 'medium', targetType: 'account', targetId: normalizedEmail });
      return res.status(401).json({ message: 'Invalid email or password.' });
    }

    const now = new Date();
    if (user.lockedUntil && user.lockedUntil > now) {
      const retrySeconds = Math.max(1, Math.ceil((user.lockedUntil - now) / 1000));
      res.set('Retry-After', String(retrySeconds));
      await writeAuditLog(req, { actorId: user._id, action: 'login_blocked_account_lock', severity: 'high', targetType: 'user', targetId: user._id });
      return res.status(401).json({ message: 'Invalid email or password.' });
    }
    if (user.nextLoginAllowedAt && user.nextLoginAllowedAt > now) {
      const retrySeconds = Math.max(1, Math.ceil((user.nextLoginAllowedAt - now) / 1000));
      res.set('Retry-After', String(retrySeconds));
      return res.status(429).json({ message: 'Please wait before trying to sign in again.' });
    }
    if (!user.isActive) return res.status(403).json({ message: 'This account is disabled. Contact an administrator.' });

    const isMatch = await bcrypt.compare(password, user.passwordHash);
    if (!isMatch) {
      user.failedLoginAttempts = (user.failedLoginAttempts || 0) + 1;
      if (user.failedLoginAttempts >= 8) {
        user.lockedUntil = new Date(Date.now() + 15 * 60 * 1000);
        user.nextLoginAllowedAt = null;
      } else if (user.failedLoginAttempts >= 3) {
        const delayMs = Math.min(30_000, 1000 * (2 ** (user.failedLoginAttempts - 3)));
        user.nextLoginAllowedAt = new Date(Date.now() + delayMs);
      }
      await user.save();
      await writeAuditLog(req, {
        actorId: user._id,
        action: 'login_failed_invalid_password',
        severity: user.failedLoginAttempts >= 5 ? 'high' : 'medium',
        targetType: 'user', targetId: user._id,
        details: { failedAttempts: user.failedLoginAttempts }
      });
      return res.status(401).json({ message: 'Invalid email or password.' });
    }

    user.failedLoginAttempts = 0;
    user.lockedUntil = null;
    user.nextLoginAllowedAt = null;
    await user.save();

    const authResult = await createLoginSession(req, res, user);
    await writeAuditLog(req, { actorId: user._id, actorRole: user.role, action: 'login_success', targetType: 'auth_session', targetId: authResult.sessionId });
    return res.json({ message: 'Login successful.', ...authResult });
  } catch (error) {
    console.error('Login error:', error.message);
    return res.status(500).json({ message: 'Server error.' });
  }
});

router.post('/refresh', refreshLimiter, async (req, res) => {
  try {
    const presentedToken = req.cookies?.[REFRESH_COOKIE];
    if (!presentedToken || presentedToken.length > 512) {
      clearRefreshCookie(res);
      return res.status(401).json({ message: 'Refresh session is unavailable. Please sign in again.' });
    }

    let refreshClaims;
    try {
      refreshClaims = jwt.verify(presentedToken, process.env.JWT_REFRESH_SECRET, {
        algorithms: ['HS256'], issuer: 'remote-lab', audience: 'remote-lab-refresh'
      });
    } catch (_tokenError) {
      clearRefreshCookie(res);
      return res.status(401).json({ message: 'Refresh session is invalid. Please sign in again.' });
    }
    if (refreshClaims.typ !== 'refresh' || !refreshClaims.sid || !refreshClaims.id) {
      clearRefreshCookie(res);
      return res.status(401).json({ message: 'Refresh session is invalid. Please sign in again.' });
    }

    const tokenHash = hashToken(presentedToken);
    const now = new Date();
    const session = await AuthSession.findOne({
      _id: refreshClaims.sid,
      userId: refreshClaims.id,
      currentRefreshTokenHash: tokenHash,
      revokedAt: null,
      expiresAt: { $gt: now }
    }).select('+currentRefreshTokenHash');

    if (!session) {
      const reusedSession = await AuthSession.findOne({ _id: refreshClaims.sid, 'previousRefreshTokenHashes.hash': tokenHash, revokedAt: null });
      if (reusedSession) {
        reusedSession.revokedAt = now;
        reusedSession.revokeReason = 'refresh_token_reuse_detected';
        await reusedSession.save();
        await writeAuditLog(req, { actorId: reusedSession.userId, action: 'refresh_token_reuse_detected', severity: 'critical', targetType: 'auth_session', targetId: reusedSession._id });
      }
      clearRefreshCookie(res);
      return res.status(401).json({ message: 'Refresh session is invalid. Please sign in again.' });
    }

    const user = await User.findById(session.userId).select('_id name email role isActive');
    if (!user || !user.isActive) {
      session.revokedAt = now;
      session.revokeReason = 'user_inactive';
      await session.save();
      clearRefreshCookie(res);
      return res.status(401).json({ message: 'Account is unavailable. Please contact an administrator.' });
    }

    const newRefreshToken = signRefreshToken(user, session._id);
    session.previousRefreshTokenHashes = (session.previousRefreshTokenHashes || []).filter((entry) =>
      new Date(entry.usedAt).getTime() > now.getTime() - REFRESH_TOKEN_TTL_MS
    );
    session.previousRefreshTokenHashes.push({ hash: session.currentRefreshTokenHash, usedAt: now });
    session.currentRefreshTokenHash = hashToken(newRefreshToken);
    session.lastUsedAt = now;
    session.expiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_MS);
    await session.save();

    setRefreshCookie(res, newRefreshToken);
    const token = signAccessToken(user, session._id);
    return res.json({ token, user: publicUser(user) });
  } catch (error) {
    console.error('Token refresh error:', error.message);
    return res.status(500).json({ message: 'Could not refresh authentication.' });
  }
});

router.post('/logout', auth(), async (req, res) => {
  try {
    await AuthSession.findByIdAndUpdate(req.user.sid, {
      revokedAt: new Date(), revokeReason: 'user_logout'
    });
    clearRefreshCookie(res);
    await writeAuditLog(req, { action: 'logout', severity: 'info', targetType: 'auth_session', targetId: req.user.sid });
    return res.json({ message: 'Logged out successfully.' });
  } catch (error) {
    console.error('Logout error:', error.message);
    return res.status(500).json({ message: 'Logout failed.' });
  }
});

router.post('/logout-all', auth(), async (req, res) => {
  try {
    await AuthSession.updateMany({ userId: req.user.id, revokedAt: null }, { revokedAt: new Date(), revokeReason: 'logout_all_devices' });
    clearRefreshCookie(res);
    await writeAuditLog(req, { action: 'logout_all_devices', severity: 'medium', targetType: 'user', targetId: req.user.id });
    return res.json({ message: 'All sessions have been revoked.' });
  } catch (error) {
    console.error('Logout all error:', error.message);
    return res.status(500).json({ message: 'Could not revoke sessions.' });
  }
});

router.get('/sessions', auth(), async (req, res) => {
  try {
    const sessions = await AuthSession.find({ userId: req.user.id, revokedAt: null, expiresAt: { $gt: new Date() } })
      .select('deviceName browser ipAddress lastUsedAt expiresAt createdAt')
      .sort({ lastUsedAt: -1 }).lean();
    res.json(sessions.map((session) => ({ ...session, id: session._id.toString(), current: session._id.toString() === req.user.sid, _id: undefined })));
  } catch (error) {
    console.error('List auth sessions error:', error.message);
    res.status(500).json({ message: 'Could not load active sessions.' });
  }
});

router.delete('/sessions/:sessionId', auth(), async (req, res) => {
  try {
    if (!/^[a-f\d]{24}$/i.test(req.params.sessionId)) return res.status(400).json({ message: 'Invalid session ID.' });
    const session = await AuthSession.findOneAndUpdate(
      { _id: req.params.sessionId, userId: req.user.id, revokedAt: null },
      { revokedAt: new Date(), revokeReason: 'user_revoked_device' },
      { new: true }
    );
    if (!session) return res.status(404).json({ message: 'Active session not found.' });
    const isCurrent = session._id.toString() === req.user.sid;
    if (isCurrent) clearRefreshCookie(res);
    await writeAuditLog(req, { action: 'device_session_revoked', severity: 'medium', targetType: 'auth_session', targetId: session._id });
    return res.json({ message: 'Device session revoked.', current: isCurrent });
  } catch (error) {
    console.error('Revoke device error:', error.message);
    res.status(500).json({ message: 'Could not revoke device session.' });
  }
});

module.exports = router;
