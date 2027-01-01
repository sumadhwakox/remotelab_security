const express = require('express');
const auth = require('../middleware/authMiddleware');
const Attendance = require('../models/Attendance');
const LabSession = require('../models/LabSession');
const User = require('../models/User');
const { writeAuditLog } = require('../utils/auditLogger');

const router = express.Router();

router.get('/:sessionId', auth(), async (req, res) => {
  try {
    const { sessionId } = req.params;
    const session = await LabSession.findById(sessionId).select('title instructor students');
    if (!session) return res.status(404).json({ message: 'Session not found.' });

    const isAdmin = req.user.role === 'admin';
    const isInstructor = req.user.role === 'instructor' && session.instructor.toString() === req.user.id;
    const isEnrolledStudent = req.user.role === 'student' && session.students.some((id) => id.toString() === req.user.id);
    if (!isAdmin && !isInstructor && !isEnrolledStudent) {
      await writeAuditLog(req, { action: 'attendance_access_denied', severity: 'high', targetType: 'lab_session', targetId: sessionId });
      return res.status(403).json({ message: 'Not allowed to view attendance for this session.' });
    }

    if (isAdmin || isInstructor) {
      const records = await Attendance.find({ session: sessionId })
        .populate('student', 'name email')
        .populate('markedBy', 'name email')
        .sort({ markedAt: -1 });
      return res.json({ sessionId, title: session.title, attendance: records });
    }

    const record = await Attendance.findOne({ session: sessionId, student: req.user.id });
    return res.json({ sessionId, title: session.title, attendance: record || null });
  } catch (err) {
    console.error('Get attendance error:', err.message);
    res.status(500).json({ message: 'Server error.' });
  }
});

router.post('/:sessionId/mark', auth(['instructor', 'admin']), async (req, res) => {
  try {
    const { sessionId } = req.params;
    const { studentId, status } = req.body || {};
    if (!/^[a-f\d]{24}$/i.test(String(studentId || '')) || !['present', 'absent'].includes(status)) {
      return res.status(400).json({ message: 'Provide a valid studentId and status.' });
    }

    const session = await LabSession.findById(sessionId).select('instructor students');
    if (!session) return res.status(404).json({ message: 'Session not found.' });
    const isAdmin = req.user.role === 'admin';
    if (!isAdmin && session.instructor.toString() !== req.user.id) {
      await writeAuditLog(req, { action: 'attendance_mark_denied', severity: 'high', targetType: 'lab_session', targetId: sessionId });
      return res.status(403).json({ message: 'You can only mark attendance for your own sessions.' });
    }
    const enrolled = session.students.some((id) => id.toString() === String(studentId));
    if (!enrolled) return res.status(400).json({ message: 'The selected student is not enrolled in this session.' });
    const student = await User.findOne({ _id: studentId, role: 'student' }).select('_id');
    if (!student) return res.status(400).json({ message: 'A valid student account is required.' });

    const record = await Attendance.findOneAndUpdate(
      { session: sessionId, student: studentId },
      { status, markedBy: req.user.id, markedAt: new Date() },
      { upsert: true, new: true, setDefaultsOnInsert: true, runValidators: true }
    );
    const populated = await Attendance.findById(record._id)
      .populate('student', 'name email')
      .populate('markedBy', 'name email');
    await writeAuditLog(req, { action: 'attendance_marked', severity: 'info', targetType: 'attendance', targetId: record._id, details: { sessionId, studentId, status } });
    res.json(populated);
  } catch (err) {
    console.error('Mark attendance error:', err.message);
    res.status(500).json({ message: 'Server error.' });
  }
});

module.exports = router;
