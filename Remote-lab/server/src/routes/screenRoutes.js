const express = require('express');
const fs = require('fs');
const path = require('path');
const auth = require('../middleware/authMiddleware');
const ScreenSnapshot = require('../models/ScreenSnapshot');
const LabSession = require('../models/LabSession');
const { resolvePrivateFile } = require('../utils/fileSecurity');
const { writeAuditLog } = require('../utils/auditLogger');

const router = express.Router();
const screensDir = path.resolve(__dirname, '../../screens');

router.get('/:snapshotId', auth(), async (req, res) => {
  try {
    const snapshot = await ScreenSnapshot.findById(req.params.snapshotId);
    if (!snapshot) return res.status(404).json({ message: 'Screen snapshot not found.' });
    const session = await LabSession.findById(snapshot.session).select('instructor students');
    if (!session) return res.status(404).json({ message: 'Lab session not found.' });

    const isAdmin = req.user.role === 'admin';
    const isInstructor = req.user.role === 'instructor' && session.instructor.toString() === req.user.id;
    const isOwnerStudent = req.user.role === 'student' && snapshot.student.toString() === req.user.id;
    if (!isAdmin && !isInstructor && !isOwnerStudent) {
      await writeAuditLog(req, { action: 'screen_snapshot_access_denied', severity: 'high', targetType: 'screen_snapshot', targetId: snapshot._id });
      return res.status(403).json({ message: 'Not allowed to view this screen snapshot.' });
    }

    const storageKey = snapshot.storageKey || path.basename(snapshot.imageUrl || '');
    const filePath = resolvePrivateFile(screensDir, storageKey);
    if (!filePath || !fs.existsSync(filePath)) return res.status(404).json({ message: 'Screen image is unavailable.' });
    await writeAuditLog(req, { action: 'screen_snapshot_accessed', severity: 'info', targetType: 'screen_snapshot', targetId: snapshot._id });
    res.set('Cache-Control', 'private, no-store');
    res.set('X-Content-Type-Options', 'nosniff');
    res.type(snapshot.mimeType || 'image/jpeg');
    res.sendFile(filePath);
  } catch (error) {
    console.error('Screen snapshot fetch error:', error.message);
    res.status(400).json({ message: 'Could not load screen snapshot.' });
  }
});

module.exports = router;
