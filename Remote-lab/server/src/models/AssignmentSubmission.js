const mongoose = require('mongoose');

const AssignmentSubmissionSchema = new mongoose.Schema({
  session: { type: mongoose.Schema.Types.ObjectId, ref: 'LabSession', required: true, index: true },
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  fileUrl: { type: String, default: '' },
  storageKey: { type: String, default: '' },
  originalName: { type: String, default: 'submission' },
  mimeType: { type: String, default: 'application/octet-stream' },
  fileSize: { type: Number, default: 0 },
  sha256: { type: String, default: '' },
  scanStatus: { type: String, enum: ['clean', 'infected', 'not_enabled', 'scanner_unavailable'], default: 'not_enabled' },
  submittedAt: { type: Date, default: Date.now },
  grade: { type: String },
  feedback: { type: String }
});

module.exports = mongoose.model('AssignmentSubmission', AssignmentSubmissionSchema);
