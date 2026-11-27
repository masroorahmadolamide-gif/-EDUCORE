
const mongoose = require('mongoose');

const schoolInvitationSchema = new mongoose.Schema(
  {
    school: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'School',
      required: true
    },
    codeHash: {
      type: String,
      required: true,
      unique: true
    },
    allowedRole: {
      type: String,
      enum: ['student', 'teacher'],
      required: true
    },
    maxUses: {
      type: Number,
      default: 1,
      min: 1
    },
    usedCount: {
      type: Number,
      default: 0
    },
    expiresAt: {
      type: Date,
      required: true
    },
    isActive: {
      type: Boolean,
      default: true
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    }
  },
  { timestamps: true }
);

schoolInvitationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model(
  'SchoolInvitation',
  schoolInvitationSchema
);
