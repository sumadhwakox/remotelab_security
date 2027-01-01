// src/routes/sessionRoutes.js
const express = require('express');
const LabSession = require('../models/LabSession');
const auth = require('../middleware/authMiddleware');
const { writeAuditLog } = require('../utils/auditLogger');

const router = express.Router();

/**
 * POST /api/sessions
 * Create a new lab session (instructor or admin only)
 */
router.post('/', auth(['instructor', 'admin']), async (req, res) => {
  try {
    const { title, description, startTime, endTime } = req.body;

    if (!title) {
      return res.status(400).json({ message: 'Title is required' });
    }

    let parsedStartTime;
    let parsedEndTime;
    if (startTime || endTime) {
      parsedStartTime = new Date(startTime);
      parsedEndTime = new Date(endTime);

      if (!startTime || !endTime || Number.isNaN(parsedStartTime.getTime()) || Number.isNaN(parsedEndTime.getTime())) {
        return res.status(400).json({ message: 'Provide valid start and end times' });
      }

      const durationMs = parsedEndTime.getTime() - parsedStartTime.getTime();
      if (durationMs <= 0 || durationMs > 3 * 60 * 60 * 1000) {
        return res.status(400).json({ message: 'A session must be longer than 0 and no more than 3 hours' });
      }

      const dayStart = new Date(parsedStartTime);
      dayStart.setUTCHours(0, 0, 0, 0);
      const dayEnd = new Date(dayStart);
      dayEnd.setUTCDate(dayEnd.getUTCDate() + 1);

      const sessionsForDay = await LabSession.countDocuments({
        instructor: req.user.id,
        startTime: { $gte: dayStart, $lt: dayEnd }
      });

      if (sessionsForDay >= 3) {
        return res.status(409).json({
          message: 'An instructor can have a maximum of 3 sessions per day'
        });
      }
    }

    const session = await LabSession.create({
      title: String(title).trim().slice(0, 160),
      description: typeof description === 'string' ? description.trim().slice(0, 3000) : '',
      startTime: parsedStartTime,
      endTime: parsedEndTime,
      instructor: req.user.id
    });

    await writeAuditLog(req, { action: 'lab_session_created', severity: 'info', targetType: 'lab_session', targetId: session._id });
    res.status(201).json(session);
  } catch (err) {
    console.error('Create session error:', err);
    res.status(500).json({ message: 'Server error' });
  }
});

/**
 * GET /api/sessions/mine
 * Get sessions relevant to the logged-in user:
 * - instructor: sessions they created
 * - student   : sessions they are enrolled in
 * - admin     : all sessions
 */
router.get('/mine', auth(), async (req, res) => {
  try {
    const { role, id } = req.user;

    let query = {};
    if (role === 'instructor') {
      query.instructor = id;
    } else if (role === 'student') {
      query.students = id;
    } else if (role === 'admin') {
      // no filter, get all
    }


    const sessions = await LabSession.find(query)
      .populate('instructor', 'name email')
      .populate('students', 'name email');


    res.json(sessions);
  } catch (err) {
    console.error('Get sessions error:', err);
    res.status(500).json({ message: 'Server error' });
  }
});

/**
 * DELETE /api/sessions/:id
 * Delete a session owned by the logged-in instructor (admin may also delete)
 */
router.delete('/:id', auth(['instructor', 'admin']), async (req, res) => {
  try {
    const session = await LabSession.findById(req.params.id);

    if (!session) {
      return res.status(404).json({ message: 'Session not found' });
    }

    if (req.user.role !== 'admin' && session.instructor.toString() !== req.user.id) {
      return res.status(403).json({ message: 'You can only delete your own sessions' });
    }

    await session.deleteOne();
    const io = req.app.get('io');
    if (io) {
      io.to(`session:${session._id}`).emit('session:deleted', { sessionId: session._id.toString() });
      io.in(`session:${session._id}`).disconnectSockets(true);
    }
    await writeAuditLog(req, { action: 'lab_session_deleted', severity: 'medium', targetType: 'lab_session', targetId: session._id });
    res.json({ message: 'Session deleted' });
  } catch (err) {
    console.error('Delete session error:', err);
    res.status(500).json({ message: 'Server error' });
  }
});


/**
 * GET /api/sessions/:id
 * Get single session details (any logged-in user involved or admin)
 */
router.get('/:id', auth(), async (req, res) => {
  try {
    const session = await LabSession.findById(req.params.id)
      .populate('instructor', 'name email')
      .populate('students', 'name email');

    if (!session) {
      return res.status(404).json({ message: 'Session not found' });
    }

    const { role, id } = req.user;

    // Basic access control
    if (
      role !== 'admin' &&
      session.instructor._id.toString() !== id &&
      !session.students.some((s) => s._id.toString() === id)
    ) {
      return res.status(403).json({ message: 'Not allowed to view this session' });
    }

    res.json(session);
  } catch (err) {
    console.error('Get session error:', err);
    res.status(500).json({ message: 'Server error' });
  }
});

module.exports = router;
