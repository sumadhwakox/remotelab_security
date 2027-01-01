// src/routes/helpRoutes.js
const express = require('express');
const auth = require('../middleware/authMiddleware');
const LabSession = require('../models/LabSession');
const HelpRequest = require('../models/HelpRequest');

const router = express.Router();

/**
 * GET /api/help-requests
 * For instructors/admin: get pending help requests in their sessions
 */
router.get('/', auth(['instructor', 'admin']), async (req, res) => {
  try {
    const instructorId = req.user.id;

    // sessions where this instructor is owner
    const sessions = await LabSession.find({ instructor: instructorId }, '_id');
    const sessionIds = sessions.map((s) => s._id);

    const helpRequests = await HelpRequest.find({
      session: { $in: sessionIds },
      status: 'pending'
    })
      .sort({ createdAt: -1 })
      .populate('student', 'name email')
      .populate('session', 'title');

    res.json(helpRequests);
  } catch (err) {
    console.error('Get help requests error:', err);
    res.status(500).json({ message: 'Server error' });
  }
});

module.exports = router;
