
const mongoose = require('mongoose');

const schoolSchema = new mongoose.Schema(
  {
    schoolName: {
      type: String,
      required: true,
      trim: true
    },
    schoolCode: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true
    },
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true
    },
    phone: {
      type: String,
      default: ''
    },
    address: {
      type: String,
      default: ''
    },
    logo: {
      type: String,
      default: ''
    },
    feedSettings: {
      commentsEnabled: {
        type: Boolean,
        default: true
      },
      likesEnabled: {
        type: Boolean,
        default: true
      }
    },
    isActive: {
      type: Boolean,
      default: true
    },
    applicationStatus: {
      type: String,
      enum: ['Pending', 'Under Review', 'Approved', 'Rejected', 'Suspended'],
      default: 'Approved'
    },
    approvedAt: {
      type: Date,
      default: null
    },
    rejectedAt: {
      type: Date,
      default: null
    },
    suspendedAt: {
      type: Date,
      default: null
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    reviewNote: {
      type: String,
      trim: true,
      default: ''
    },
    subscriptionStatus: {
      type: String,
      enum: ['inactive', 'active', 'expired', 'cancelled'],
      default: 'inactive'
    },
    subscriptionExpiresAt: {
      type: Date,
      default: null
    },
    subscriptionStartedAt: {
      type: Date,
      default: null
    },
    isEmailVerified: {
      type: Boolean,
      default: true
    },
    emailVerificationTokenHash: {
      type: String,
      default: null
    },
    emailVerificationExpiresAt: {
      type: Date,
      default: null
    },
    emailVerificationTokens: [{
      tokenHash: {
        type: String,
        required: true
      },
      expiresAt: {
        type: Date,
        required: true
      },
      usedAt: {
        type: Date,
        default: null
      }
    }]
  },
  { timestamps: true }
);

module.exports = mongoose.model('School', schoolSchema);
