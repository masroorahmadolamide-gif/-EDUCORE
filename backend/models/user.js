
const mongoose = require('mongoose');

const userSchema = new mongoose.Schema(
  {
    fullName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100
    },

    email: {
      type: String,
      lowercase: true,
      trim: true,
      default: undefined
    },

    password: {
      type: String,
      required: true,
      minlength: 8
    },

    role: {
      type: String,
      enum: ['student', 'teacher', 'school_admin', 'super_admin'],
      default: 'student',
      required: true
    },

    school: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'School',
      default: null
    },

    // Student account identification
    studentId: {
      type: String,
      trim: true,
      uppercase: true,
      unique: true,
      sparse: true,
      default: undefined
    },

    teacherId: {
      type: String,
      trim: true,
      uppercase: true,
      unique: true,
      sparse: true,
      default: undefined
    },

    homeAddress: {
      type: String,
      trim: true,
      default: '',
      maxlength: 300
    },

    profileImage: {
      type: String,
      default: ''
    },

    profileImageLocked: {
      type: Boolean,
      default: false
    },
    className: {
      type: String,
      trim: true,
      maxlength: 100,
      default: ''
    },
    deactivatedAt: {
      type: Date,
      default: null
    },

    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },

    mustChangePassword: {
      type: Boolean,
      default: false
    },

    lastLoginAt: {
      type: Date,
      default: null
    },

    // Account verification
    isEmailVerified: {
      type: Boolean,
      default: false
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
    }],

    // Account status
    isActive: {
      type: Boolean,
      default: true
    },

    canPostToFeed: {
      type: Boolean,
      default: false
    }
  },
  { timestamps: true }
);

// Optional email, unique when supplied.
userSchema.index(
  { email: 1 },
  { unique: true, sparse: true }
);

module.exports = mongoose.model('User', userSchema);
