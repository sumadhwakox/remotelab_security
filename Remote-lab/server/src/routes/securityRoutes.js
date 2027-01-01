const express = require('express');
const auth = require('../middleware/authMiddleware');
const SecurityAuditLog = require('../models/SecurityAuditLog');
const AuthSession = require('../models/AuthSession');
const User = require('../models/User');

const router = express.Router();

router.use(auth('admin'));

router.get('/summary', async (_req, res) => {
  try {
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const [total24h, highSeverity24h, failedLogins24h, deniedEvents24h, activeSessions] = await Promise.all([
      SecurityAuditLog.countDocuments({ createdAt: { $gte: since } }),
      SecurityAuditLog.countDocuments({ createdAt: { $gte: since }, severity: { $in: ['high', 'critical'] } }),
      SecurityAuditLog.countDocuments({ createdAt: { $gte: since }, action: { $in: ['login_failed_unknown_account', 'login_failed_invalid_password', 'login_blocked_account_lock'] } }),
      SecurityAuditLog.countDocuments({ createdAt: { $gte: since }, action: { $regex: /denied|rejected|unauthorized/ } }),
      AuthSession.countDocuments({ revokedAt: null, expiresAt: { $gt: new Date() } })
    ]);
    res.json({ total24h, highSeverity24h, failedLogins24h, deniedEvents24h, activeSessions });
  } catch (error) {
    console.error('Security summary error:', error.message);
    res.status(500).json({ message: 'Could not load security summary.' });
  }
});

router.get('/events', async (req, res) => {
  try {
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 50, 1), 100);
    const events = await SecurityAuditLog.find()
      .sort({ createdAt: -1 })
      .limit(limit)
      .populate('actorId', 'name email role')
      .lean();
    res.json(events.map((event) => ({
      id: event._id,
      actor: event.actorId ? { name: event.actorId.name, email: event.actorId.email, role: event.actorId.role } : null,
      actorRole: event.actorRole,
      action: event.action,
      severity: event.severity,
      targetType: event.targetType,
      targetId: event.targetId,
      ipAddress: event.ipAddress,
      details: event.details,
      createdAt: event.createdAt
    })));
  } catch (error) {
    console.error('Security events error:', error.message);
    res.status(500).json({ message: 'Could not load security events.' });
  }
});

router.get('/users/lockouts', async (_req, res) => {
  try {
    const users = await User.find({ lockedUntil: { $gt: new Date() } })
      .select('name email role lockedUntil failedLoginAttempts')
      .sort({ lockedUntil: -1 })
      .limit(100)
      .lean();
    res.json(users);
  } catch (error) {
    console.error('Security lockout list error:', error.message);
    res.status(500).json({ message: 'Could not load account lockouts.' });
  }
});

module.exports = router;
