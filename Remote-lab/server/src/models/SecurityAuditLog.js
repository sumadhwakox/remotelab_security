const mongoose = require('mongoose');

const SecurityAuditLogSchema = new mongoose.Schema({
  actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
  actorRole: { type: String, default: 'anonymous' },
  action: { type: String, required: true, index: true, maxlength: 120 },
  severity: { type: String, enum: ['info', 'low', 'medium', 'high', 'critical'], default: 'info', index: true },
  targetType: { type: String, default: '', maxlength: 80 },
  targetId: { type: String, default: '', maxlength: 120 },
  ipAddress: { type: String, default: 'unknown', maxlength: 100 },
  userAgent: { type: String, default: '', maxlength: 500 },
  details: { type: mongoose.Schema.Types.Mixed, default: {} }
}, { timestamps: true });

SecurityAuditLogSchema.index({ createdAt: -1 });
module.exports = mongoose.model('SecurityAuditLog', SecurityAuditLogSchema);
