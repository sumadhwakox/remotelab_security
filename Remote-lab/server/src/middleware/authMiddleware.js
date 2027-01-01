const jwt = require('jsonwebtoken');
const AuthSession = require('../models/AuthSession');
const User = require('../models/User');
const { writeAuditLog } = require('../utils/auditLogger');

const auth = (roles = []) => {
  if (typeof roles === 'string') roles = [roles];

  return async (req, res, next) => {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      return res.status(401).json({ message: 'Authentication required' });
    }

    try {
      const token = authHeader.slice(7);
      const decoded = jwt.verify(token, process.env.JWT_SECRET, {
        algorithms: ['HS256'],
        issuer: 'remote-lab',
        audience: 'remote-lab-api'
      });
      if (!decoded.id || !decoded.sid) {
        return res.status(401).json({ message: 'Session is no longer valid. Please sign in again.' });
      }

      const [session, user] = await Promise.all([
        AuthSession.findOne({
          _id: decoded.sid,
          userId: decoded.id,
          revokedAt: null,
          expiresAt: { $gt: new Date() }
        }),
        User.findById(decoded.id).select('_id name email role isActive')
      ]);

      if (!session || !user || !user.isActive) {
        await writeAuditLog(req, { action: 'protected_api_session_rejected', severity: 'medium', targetType: 'user', targetId: decoded.id });
        return res.status(401).json({ message: 'Session expired or revoked. Please sign in again.' });
      }

      req.user = { id: user._id.toString(), role: user.role, name: user.name, email: user.email, sid: session._id.toString() };
      if (roles.length && !roles.includes(user.role)) {
        await writeAuditLog(req, { action: 'role_authorization_denied', severity: 'high', targetType: 'route', targetId: req.originalUrl, details: { requiredRoles: roles } });
        return res.status(403).json({ message: 'Forbidden: insufficient permissions' });
      }

      next();
    } catch (err) {
      if (err.name !== 'JsonWebTokenError' && err.name !== 'TokenExpiredError' && err.name !== 'NotBeforeError') {
        console.error('Auth middleware error:', err.message);
        return res.status(500).json({ message: 'Authentication service error' });
      }
      return res.status(401).json({ message: 'Invalid or expired access token' });
    }
  };
};

module.exports = auth;
