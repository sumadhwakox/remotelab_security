// src/models/LabSession.js
const mongoose = require('mongoose');

const LabSessionSchema = new mongoose.Schema({
    title: { type: String, required: true },
    description: String,
    instructor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    students: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    startTime: Date,
    endTime: Date,
    status: {
        type: String,
        enum: ['scheduled', 'ongoing', 'paused', 'ended'],
        default: 'scheduled'
    },
    createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('LabSession', LabSessionSchema);
