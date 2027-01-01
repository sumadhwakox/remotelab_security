const express = require('express');
const auth = require('../middleware/authMiddleware');
const Circular = require('../models/Circular');
const { writeAuditLog } = require('../utils/auditLogger');

const router = express.Router();

router.get('/', auth(['student', 'instructor', 'admin']), async (req, res) => {
  try {
    const filter = req.user.role === 'admin'
      ? {}
      : { audience: { $in: [req.user.role, 'all'] } };

    const circulars = await Circular.find(filter)
      .populate('createdBy', 'name')
      .sort({ createdAt: -1 });

    res.json(circulars);
  } catch (err) {
    console.error('List circulars error:', err);
    res.status(500).json({ message: 'Failed to load circulars' });
  }
});

router.post('/', auth('admin'), async (req, res) => {
  try {
    const { title, content, audience } = req.body;
    const normalizedTitle = typeof title === 'string' ? title.trim() : '';
    const normalizedContent = typeof content === 'string' ? content.trim() : '';

    if (!normalizedTitle || !normalizedContent) {
      return res.status(400).json({ message: 'Title and message are required' });
    }
    if (normalizedTitle.length > 160 || normalizedContent.length > 5000) {
      return res.status(400).json({ message: 'Title or message is too long' });
    }
    if (!['student', 'instructor', 'all'].includes(audience)) {
      return res.status(400).json({ message: 'Choose students, instructors, or everyone' });
    }

    const circular = await Circular.create({
      title: normalizedTitle,
      content: normalizedContent,
      audience,
      createdBy: req.user.id
    });

    await circular.populate('createdBy', 'name');
    await writeAuditLog(req, { action: 'admin_circular_created', severity: 'info', targetType: 'circular', targetId: circular._id });
    res.status(201).json(circular);
  } catch (err) {
    console.error('Create circular error:', err);
    res.status(500).json({ message: 'Failed to send circular' });
  }
});

module.exports = router;
