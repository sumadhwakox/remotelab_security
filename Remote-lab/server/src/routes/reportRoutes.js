// src/routes/reportRoutes.js
const express = require('express');
const auth = require('../middleware/authMiddleware');
const LabSession = require('../models/LabSession');
const HelpRequest = require('../models/HelpRequest');
const Message = require('../models/Message');
const AssignmentSubmission = require('../models/AssignmentSubmission');

const router = express.Router();

/**
 * GET /api/reports/session/:sessionId
 * Basic engagement stats for a session
 */
router.get('/session/:sessionId', auth(['instructor', 'admin']), async (req, res) => {
  try {
    const { sessionId } = req.params;
    const userId = req.user.id;

    const session = await LabSession.findById(sessionId)
      .populate('instructor', '_id')
      .populate('students', '_id');

    if (!session) {
      return res.status(404).json({ message: 'Session not found' });
    }

    const isInstructor = session.instructor._id.toString() === userId;
    const isAdmin = req.user.role === 'admin';

    if (!isInstructor && !isAdmin) {
      return res.status(403).json({ message: 'Not allowed' });
    }

    const [helpCount, messageCount, submissionCount] = await Promise.all([
      HelpRequest.countDocuments({ session: sessionId }),
      Message.countDocuments({ session: sessionId }),
      AssignmentSubmission.countDocuments({ session: sessionId })
    ]);

    const totalStudents = session.students.length;

    res.json({
      sessionId,
      title: session.title,
      totalStudents,
      helpRequests: helpCount,
      messages: messageCount,
      submissions: submissionCount
    });
  } catch (err) {
    console.error('Session report error:', err);
    res.status(500).json({ message: 'Server error' });
  }
});

module.exports = router;
