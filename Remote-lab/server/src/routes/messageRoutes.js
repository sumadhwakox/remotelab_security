// src/routes/messageRoutes.js
const express = require('express');
const auth = require('../middleware/authMiddleware');
const LabSession = require('../models/LabSession');
const Message = require('../models/Message');
const { writeAuditLog } = require('../utils/auditLogger');

const router = express.Router();

/**
 * GET /api/messages/:sessionId
 * Get messages for a session (optionally filtered by peerId for 1-1)
 * Query: ?peerId=&limit=50
 */
router.get('/:sessionId', auth(), async (req, res) => {
  try {
    const { sessionId } = req.params;
    const { peerId } = req.query;
    const userId = req.user.id;
    if (!/^[a-f\d]{24}$/i.test(sessionId)) {
      return res.status(400).json({ message: 'Invalid session ID.' });
    }

    const session = await LabSession.findById(sessionId)
      .populate('students', '_id')
      .populate('instructor', '_id');

    if (!session) {
      return res.status(404).json({ message: 'Session not found' });
    }

    // access control: must be instructor, admin, or enrolled student
    const isInstructor = session.instructor._id.toString() === userId;
    const isStudent = session.students.some(
      (s) => s._id.toString() === userId
    );
    const isAdmin = req.user.role === 'admin';

    if (!isInstructor && !isStudent && !isAdmin) {
      await writeAuditLog(req, { action: 'message_history_access_denied', severity: 'high', targetType: 'lab_session', targetId: sessionId });
      return res.status(403).json({ message: 'Not allowed to view messages' });
    }

    let filter = { session: sessionId };
    if (peerId) {
      if (!/^[a-f\d]{24}$/i.test(String(peerId))) {
        return res.status(400).json({ message: 'Invalid participant ID.' });
      }
      const participants = new Set([session.instructor._id.toString(), ...session.students.map((student) => student._id.toString())]);
      if (!participants.has(String(peerId))) {
        await writeAuditLog(req, { action: 'message_peer_access_denied', severity: 'high', targetType: 'lab_session', targetId: sessionId, details: { peerId: String(peerId) } });
        return res.status(403).json({ message: 'That participant is not in this lab session.' });
      }
      filter.$or = [
        { from: userId, to: peerId },
        { from: peerId, to: userId }
      ];
    }

    const requestedLimit = Number.parseInt(req.query.limit, 10);
    const safeLimit = Number.isFinite(requestedLimit) ? Math.min(Math.max(requestedLimit, 1), 100) : 50;
    const messages = await Message.find(filter)
      .sort({ createdAt: -1 })
      .limit(safeLimit)
      .populate('from', 'name role')
      .populate('to', 'name role');

    // reverse so client gets oldest → newest
    res.json(messages.reverse());
  } catch (err) {
    console.error('Get messages error:', err);
    res.status(500).json({ message: 'Server error' });
  }
});

module.exports = router;
