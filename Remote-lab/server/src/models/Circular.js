const mongoose = require('mongoose');

const CircularSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160
    },
    content: {
      type: String,
      required: true,
      trim: true,
      maxlength: 5000
    },
    audience: {
      type: String,
      enum: ['student', 'instructor', 'all'],
      required: true
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    }
  },
  { timestamps: true }
);

module.exports = mongoose.model('Circular', CircularSchema);
