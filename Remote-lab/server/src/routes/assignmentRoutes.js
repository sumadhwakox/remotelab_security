const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const auth = require('../middleware/authMiddleware');
const LabSession = require('../models/LabSession');
const AssignmentSubmission = require('../models/AssignmentSubmission');
const { validateAssignmentFile, scanWithClamAV, savePrivateFile, resolvePrivateFile, MAX_UPLOAD_BYTES } = require('../utils/fileSecurity');
const { writeAuditLog } = require('../utils/auditLogger');

const router = express.Router();
const assignmentsDir = path.resolve(__dirname, '../../assignments');
fs.mkdirSync(assignmentsDir, { recursive: true });
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 },
  fileFilter: (_req, file, callback) => {
    const allowed = /\.(pdf|docx|zip|txt|csv|png|jpe?g)$/i.test(file.originalname || '');
    callback(allowed ? null : new Error('Unsupported file extension.'), allowed);
  }
});

router.post('/:sessionId/submit', auth('student'), upload.single('file'), async (req, res) => {
  let savedPath = null;
  try {
    const { sessionId } = req.params;
    const userId = req.user.id;
    const session = await LabSession.findById(sessionId);
    if (!session) return res.status(404).json({ message: 'Session not found.' });

    const enrolled = session.students.some((studentId) => studentId.toString() === userId);
    if (!enrolled) {
      await writeAuditLog(req, { action: 'assignment_upload_unauthorized', severity: 'high', targetType: 'lab_session', targetId: sessionId });
      return res.status(403).json({ message: 'You are not enrolled in this session.' });
    }
    if (!req.file) return res.status(400).json({ message: 'Choose an assignment file.' });

    const { extension, mimeType } = validateAssignmentFile(req.file);
    const scan = await scanWithClamAV(req.file.buffer);
    if (scan.status === 'infected') {
      await writeAuditLog(req, { action: 'malware_detected_upload_rejected', severity: 'critical', targetType: 'lab_session', targetId: sessionId, details: { fileName: path.basename(req.file.originalname) } });
      return res.status(422).json({ message: 'The uploaded file was flagged by malware scanning and rejected.' });
    }

    const stored = await savePrivateFile(assignmentsDir, req.file.buffer, extension);
    savedPath = stored.absolutePath;
    const safeOriginalName = path.basename(req.file.originalname).replace(/[\r\n"\\]/g, '_').slice(0, 180);
    const submission = await AssignmentSubmission.create({
      session: sessionId,
      student: userId,
      fileUrl: '',
      storageKey: stored.storageKey,
      originalName: safeOriginalName,
      mimeType,
      fileSize: req.file.size,
      sha256: stored.sha256,
      scanStatus: scan.status
    });
    submission.fileUrl = `/assignments/download/${submission._id}`;
    await submission.save();

    await writeAuditLog(req, {
      action: 'assignment_uploaded', severity: scan.status === 'clean' ? 'info' : 'medium',
      targetType: 'assignment_submission', targetId: submission._id,
      details: { fileName: safeOriginalName, size: req.file.size, scanStatus: scan.status }
    });
    if (scan.status !== 'clean') {
      await writeAuditLog(req, { action: 'assignment_upload_not_malware_scanned', severity: 'medium', targetType: 'assignment_submission', targetId: submission._id, details: { scanStatus: scan.status } });
    }

    return res.status(201).json({
      _id: submission._id,
      session: submission.session,
      student: submission.student,
      fileUrl: submission.fileUrl,
      originalName: submission.originalName,
      fileSize: submission.fileSize,
      scanStatus: submission.scanStatus,
      submittedAt: submission.submittedAt
    });
  } catch (err) {
    if (savedPath) fs.promises.unlink(savedPath).catch(() => {});
    if (err.message?.includes('ClamAV')) return res.status(503).json({ message: err.message });
    if (err.message?.includes('Unsupported') || err.message?.includes('File') || err.message?.includes('MIME')) {
      await writeAuditLog(req, { action: 'assignment_upload_rejected', severity: 'medium', targetType: 'lab_session', targetId: req.params.sessionId, details: { reason: String(err.message).slice(0, 240) } });
      return res.status(400).json({ message: err.message });
    }
    console.error('Assignment submit error:', err.message);
    return res.status(500).json({ message: 'Assignment submission failed.' });
  }
});

router.get('/download/:submissionId', auth(), async (req, res) => {
  try {
    const submission = await AssignmentSubmission.findById(req.params.submissionId);
    if (!submission) return res.status(404).json({ message: 'Submission not found.' });

    const session = await LabSession.findById(submission.session).select('instructor students');
    if (!session) return res.status(404).json({ message: 'Lab session not found.' });
    const isAdmin = req.user.role === 'admin';
    const isOwnerStudent = req.user.role === 'student' && submission.student.toString() === req.user.id;
    const isSessionInstructor = req.user.role === 'instructor' && session.instructor.toString() === req.user.id;
    if (!isAdmin && !isOwnerStudent && !isSessionInstructor) {
      await writeAuditLog(req, { action: 'assignment_download_denied', severity: 'high', targetType: 'assignment_submission', targetId: submission._id });
      return res.status(403).json({ message: 'You are not allowed to download this submission.' });
    }

    let storageKey = submission.storageKey;
    if (!storageKey && submission.fileUrl) storageKey = path.basename(submission.fileUrl);
    const filePath = resolvePrivateFile(assignmentsDir, storageKey);
    if (!filePath || !fs.existsSync(filePath)) return res.status(404).json({ message: 'Stored file is unavailable.' });

    await writeAuditLog(req, { action: 'assignment_downloaded', severity: 'info', targetType: 'assignment_submission', targetId: submission._id });
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('Cache-Control', 'private, no-store');
    return res.download(filePath, submission.originalName || 'assignment-submission');
  } catch (err) {
    console.error('Assignment download error:', err.message);
    return res.status(400).json({ message: 'Could not download submission.' });
  }
});

router.get('/:sessionId', auth(['instructor', 'admin']), async (req, res) => {
  try {
    const { sessionId } = req.params;
    const session = await LabSession.findById(sessionId).select('instructor');
    if (!session) return res.status(404).json({ message: 'Session not found.' });
    const isAdmin = req.user.role === 'admin';
    const isInstructor = req.user.role === 'instructor' && session.instructor.toString() === req.user.id;
    if (!isAdmin && !isInstructor) return res.status(403).json({ message: 'Not allowed to view submissions for this session.' });

    const submissions = await AssignmentSubmission.find({ session: sessionId })
      .select('-storageKey -sha256')
      .populate('student', 'name email')
      .sort({ submittedAt: -1 });
    res.json(submissions);
  } catch (err) {
    console.error('Get submissions error:', err.message);
    res.status(500).json({ message: 'Server error.' });
  }
});

module.exports = router;
