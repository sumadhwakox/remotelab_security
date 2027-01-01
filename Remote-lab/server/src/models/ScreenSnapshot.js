const mongoose = require('mongoose');

const ScreenSnapshotSchema = new mongoose.Schema({
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  session: { type: mongoose.Schema.Types.ObjectId, ref: 'LabSession', required: true, index: true },
  imageUrl: { type: String, default: '' },
  storageKey: { type: String, default: '' },
  mimeType: { type: String, default: 'image/jpeg' },
  takenAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('ScreenSnapshot', ScreenSnapshotSchema);
