// src/routes/adminRoutes.js
const express = require('express');
const auth = require('../middleware/authMiddleware');
const User = require('../models/User');
const LabSession = require('../models/LabSession');
const AuthSession = require('../models/AuthSession');
const { writeAuditLog } = require('../utils/auditLogger');

const router = express.Router();

/**
 * GET /api/admin/users
 * List all users (admin only)
 */
router.get('/users', auth(), async (req, res) => {
  try {
    // auth() should populate req.user
    const user = req.user;
    if (!user) return res.status(401).json({ message: 'Unauthorized' });

    // Only admin or instructor can call this
    if (!['admin', 'instructor'].includes(user.role)) {
      return res.status(403).json({ message: 'Forbidden' });
    }

    const role = typeof req.query.role === 'string' ? req.query.role : undefined;
    const filter = {};
    if (user.role === 'instructor') {
      if (role && role !== 'student') return res.status(403).json({ message: 'Instructors can only list student accounts.' });
      filter.role = 'student';
    } else if (role) {
      if (!['student', 'instructor', 'admin'].includes(role)) return res.status(400).json({ message: 'Invalid role filter.' });
      filter.role = role;
    }

    // exclude sensitive fields
    const users = await User.find(filter).select('-passwordHash -failedLoginAttempts -lockedUntil -nextLoginAllowedAt -__v').sort({ createdAt: -1 });
    res.json(users);
  } catch (err) {
    console.error('Admin list users error:', err);
    res.status(500).json({ message: 'Server error' });
  }
});

/**
 * DELETE /api/admin/users/:id
 * Remove a student or instructor account (admin only)
 */
router.delete('/users/:id', auth('admin'), async (req, res) => {
  try {
    const user = await User.findById(req.params.id);

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    if (!['student', 'instructor'].includes(user.role)) {
      return res.status(400).json({ message: 'Only student or instructor accounts can be removed' });
    }

    await user.deleteOne();
    await AuthSession.updateMany({ userId: user._id, revokedAt: null }, { revokedAt: new Date(), revokeReason: 'user_deleted' });
    await writeAuditLog(req, { action: 'admin_deleted_user', severity: 'high', targetType: 'user', targetId: user._id });
    res.json({ message: 'User removed successfully' });
  } catch (err) {
    console.error('Admin delete user error:', err);
    res.status(500).json({ message: 'Server error' });
  }
});

/**
 * PATCH /api/admin/users/:id
 * Update user active status
 */
router.patch('/users/:id', auth('admin'), async (req, res) => {
  try {
    const { isActive } = req.body;

    if (Object.prototype.hasOwnProperty.call(req.body, 'role')) {
      return res.status(400).json({ message: 'User roles cannot be changed' });
    }

    const update = {};
    if (typeof isActive === 'boolean') update.isActive = isActive;

    const user = await User.findByIdAndUpdate(req.params.id, update, {
      new: true, runValidators: true
    }).select('-passwordHash -failedLoginAttempts -lockedUntil -nextLoginAllowedAt');

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }
    if (update.isActive === false) {
      await AuthSession.updateMany({ userId: user._id, revokedAt: null }, { revokedAt: new Date(), revokeReason: 'account_deactivated' });
    }
    await writeAuditLog(req, { action: 'admin_updated_user', severity: 'medium', targetType: 'user', targetId: user._id, details: update });
    res.json(user);
  } catch (err) {
    console.error('Admin update user error:', err);
    res.status(500).json({ message: 'Server error' });
  }
});

/**
 * GET /api/admin/sessions
 * Admin view all sessions
 */
router.get('/sessions', auth('admin'), async (req, res) => {
  try {
    const sessions = await LabSession.find()
      .populate('instructor', 'name email')
      .populate('students', 'name email')
      .sort({ createdAt: -1 });

    const now = Date.now();
    const sessionsWithStatus = sessions.map((session) => {
      const sessionData = session.toObject();
      const startTime = session.startTime?.getTime();
      const endTime = session.endTime?.getTime();

      if (endTime && endTime <= now) {
        sessionData.status = 'ended';
      } else if (startTime && startTime <= now) {
        sessionData.status = 'ongoing';
      } else {
        sessionData.status = 'scheduled';
      }

      return sessionData;
    });

    res.json(sessionsWithStatus);
  } catch (err) {
    console.error('Admin list sessions error:', err);
    res.status(500).json({ message: 'Server error' });
  }
});

/**
 * POST /api/admin/sessions
 * Allocate a scheduled lab session to an instructor (admin only)
 */
router.post('/sessions', auth('admin'), async (req, res) => {
  try {
    const { title, description, instructorId, startTime, durationHours } = req.body;
    const parsedStartTime = new Date(startTime);
    const parsedDuration = Number(durationHours);

    if (!title || !instructorId || !startTime || !Number.isFinite(parsedDuration)) {
      return res.status(400).json({
        message: 'Title, instructor, start time, and duration are required'
      });
    }

    if (Number.isNaN(parsedStartTime.getTime()) || parsedDuration <= 0 || parsedDuration > 3) {
      return res.status(400).json({
        message: 'Provide a valid start time and a duration up to 3 hours'
      });
    }

    const instructor = await User.findOne({ _id: instructorId, role: 'instructor' });
    if (!instructor) {
      return res.status(400).json({ message: 'A valid instructor is required' });
    }

    const dayStart = new Date(parsedStartTime);
    dayStart.setUTCHours(0, 0, 0, 0);
    const dayEnd = new Date(dayStart);
    dayEnd.setUTCDate(dayEnd.getUTCDate() + 1);

    const sessionsForDay = await LabSession.countDocuments({
      instructor: instructorId,
      startTime: { $gte: dayStart, $lt: dayEnd }
    });

    if (sessionsForDay >= 3) {
      return res.status(409).json({
        message: 'An instructor can have a maximum of 3 sessions per day'
      });
    }

    const endTime = new Date(parsedStartTime.getTime() + parsedDuration * 60 * 60 * 1000);
    const session = await LabSession.create({
      title: title.trim(),
      description: description?.trim(),
      instructor: instructorId,
      startTime: parsedStartTime,
      endTime
    });

    const populated = await LabSession.findById(session._id)
      .populate('instructor', 'name email')
      .populate('students', 'name email');

    await writeAuditLog(req, { action: 'admin_allocated_lab_session', severity: 'info', targetType: 'lab_session', targetId: session._id, details: { instructorId } });
    res.status(201).json(populated);
  } catch (err) {
    console.error('Admin allocate session error:', err);
    res.status(500).json({ message: 'Server error' });
  }
});

/**
 * POST /api/admin/sessions/:id/add-student
 * Add a student to a lab session (allowed for instructor & admin)
 *
 * Request body: { studentId: "<studentUserId>" }
 *
 * Response: populated LabSession
 */
router.post('/sessions/:id/add-student', auth(), async (req, res) => {
  try {
    // auth() should populate req.user (id, role, ...)
    const user = req.user;
    const sessionId = req.params.id;
    const { studentId } = req.body;

    if (!user) return res.status(401).json({ message: 'Unauthorized' });

    // only instructors and admins allowed
    if (!(user.role === 'admin' || user.role === 'instructor')) {
      return res.status(403).json({ message: 'Forbidden: insufficient role' });
    }

    if (!studentId) {
      return res.status(400).json({ message: 'studentId is required' });
    }

    if (!/^[a-f\d]{24}$/i.test(String(studentId))) {
      return res.status(400).json({ message: 'A valid studentId is required' });
    }
    const session = await LabSession.findById(sessionId);
    if (!session) return res.status(404).json({ message: 'Session not found' });
    if (user.role !== 'admin' && session.instructor.toString() !== user.id) {
      await writeAuditLog(req, { action: 'session_roster_update_denied', severity: 'high', targetType: 'lab_session', targetId: sessionId });
      return res.status(403).json({ message: 'You can only manage students in your own sessions' });
    }
    const student = await User.findOne({ _id: studentId, role: 'student', isActive: true }).select('_id');
    if (!student) return res.status(400).json({ message: 'A valid active student account is required' });

    // ensure students array exists and no duplicate
    if (!session.students) session.students = [];
    const exists = session.students.map(String).includes(String(studentId));
    if (!exists) {
      session.students.push(studentId);
      await session.save();
      await writeAuditLog(req, { action: 'student_added_to_session', severity: 'info', targetType: 'lab_session', targetId: sessionId, details: { studentId } });
    }

    // populate before returning
    const populated = await LabSession.findById(sessionId)
      .populate('instructor', 'name email')
      .populate('students', 'name email');

    // Emit socket event if io is attached to app
    try {
      const io = req.app && req.app.get && req.app.get('io');
      if (io) {
        io.to(`session:${sessionId}`).emit('session:students:updated', {
          sessionId
        });
      }
    } catch (emitErr) {
      // non-fatal
      console.warn('Could not emit session:students:updated', emitErr);
    }

    return res.json(populated);
  } catch (err) {
    console.error('POST /api/admin/sessions/:id/add-student error:', err);
    return res.status(500).json({ message: 'Server error' });
  }
});

/**
 * POST /api/admin/sessions/:id/remove-student
 * Remove a student from a session roster (session instructor or admin only)
 */
router.post('/sessions/:id/remove-student', auth(), async (req, res) => {
  try {
    const user = req.user;
    const { studentId } = req.body;

    if (!user) return res.status(401).json({ message: 'Unauthorized' });
    if (!['admin', 'instructor'].includes(user.role)) {
      return res.status(403).json({ message: 'Forbidden: insufficient role' });
    }
    if (!studentId) {
      return res.status(400).json({ message: 'studentId is required' });
    }

    const session = await LabSession.findById(req.params.id);
    if (!session) return res.status(404).json({ message: 'Session not found' });
    if (user.role !== 'admin' && session.instructor.toString() !== user.id) {
      return res.status(403).json({ message: 'You can only manage students in your own sessions' });
    }

    const studentIsEnrolled = session.students.some(
      (enrolledStudentId) => enrolledStudentId.toString() === String(studentId)
    );
    if (!studentIsEnrolled) {
      return res.status(404).json({ message: 'Student is not enrolled in this session' });
    }

    session.students.pull(studentId);
    await session.save();
    // Evict the removed student from the live Socket.IO room immediately.
    const io = req.app?.get?.('io');
    if (io) {
      const roomName = `session:${session._id}`;
      const sockets = await io.in(roomName).fetchSockets();
      for (const liveSocket of sockets) {
        if (liveSocket.user?.id === String(studentId)) {
          liveSocket.leave(roomName);
          liveSocket.data.sessions?.delete(String(session._id));
        }
      }
    }
    await writeAuditLog(req, { action: 'student_removed_from_session', severity: 'medium', targetType: 'lab_session', targetId: session._id, details: { studentId } });

    const populated = await LabSession.findById(session._id)
      .populate('instructor', 'name email')
      .populate('students', 'name email');

    io?.to(`session:${session._id}`).emit('session:students:updated', {
      sessionId: session._id.toString()
    });

    res.json(populated);
  } catch (err) {
    console.error('Remove session student error:', err);
    res.status(500).json({ message: 'Server error' });
  }
});

module.exports = router;
