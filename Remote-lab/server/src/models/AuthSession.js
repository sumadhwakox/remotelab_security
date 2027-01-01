const mongoose = require('mongoose');

const AuthSessionSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  currentRefreshTokenHash: { type: String, required: true, unique: true, select: false },
  previousRefreshTokenHashes: [{ hash: { type: String, required: true }, usedAt: { type: Date, default: Date.now } }],
  deviceName: { type: String, default: 'Unknown device', maxlength: 160 },
  browser: { type: String, default: 'Unknown browser', maxlength: 100 },
  ipAddress: { type: String, default: 'unknown', maxlength: 100 },
  userAgent: { type: String, default: '', maxlength: 500 },
  lastUsedAt: { type: Date, default: Date.now },
  expiresAt: { type: Date, required: true, index: true },
  revokedAt: { type: Date, default: null, index: true },
  revokeReason: { type: String, default: '' }
}, { timestamps: true });

AuthSessionSchema.index({ userId: 1, revokedAt: 1 });
module.exports = mongoose.model('AuthSession', AuthSessionSchema);
