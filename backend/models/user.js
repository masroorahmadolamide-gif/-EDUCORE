
const mongoose = require('mongoose');

const userSchema = new mongoose.Schema(
  {
    fullName: {
      type: String,
      required: true,
      trim: true
    },

    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true
    },

    password: {
      type: String,
      required: true,
      minlength: 8
    },

    role: {
      type: String,
      enum: ['student', 'teacher', 'school_admin'],
      default: 'student'
    },

    school: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'School',
      default: null
    },

    profileImage: {
      type: String,
      default: ''
    },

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

module.exports = mongoose.model('User', userSchema);
