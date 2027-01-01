const SecurityAuditLog = require('../models/SecurityAuditLog');

async function writeAuditLog(req, event = {}) {
  try {
    return await SecurityAuditLog.create({
      actorId: event.actorId || req?.user?.id || null,
      actorRole: event.actorRole || req?.user?.role || 'anonymous',
      action: event.action || 'unspecified_event',
      severity: event.severity || 'info',
      targetType: event.targetType || '',
      targetId: event.targetId ? String(event.targetId) : '',
      ipAddress: req?.ip || req?.headers?.['x-forwarded-for']?.toString().split(',')[0].trim() || 'unknown',
      userAgent: String(req?.get?.('user-agent') || '').slice(0, 500),
      details: event.details || {}
    });
  } catch (error) {
    // Audit logging must not crash the primary user request.
    console.error('Audit log write failed:', error.message);
    return null;
  }
}

module.exports = { writeAuditLog };
