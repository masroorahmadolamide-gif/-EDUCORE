const mongoose = require('mongoose');

const emailOutboxSchema = new mongoose.Schema(
  {
    idempotencyKey: {
      type: String,
      required: true,
      unique: true
    },
    recipient: {
      type: String,
      required: true
    },
    tokenHash: {
      type: String,
      required: true
    },
    encryptedToken: {
      ciphertext: { type: String, required: true },
      iv: { type: String, required: true },
      authTag: { type: String, required: true }
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    school: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'School',
      default: null
    },
    details: {
      schoolName: { type: String, default: '' },
      adminEmail: { type: String, default: '' }
    },
    tokenExpiresAt: {
      type: Date,
      required: true
    },
    status: {
      type: String,
      enum: ['pending', 'processing', 'sent', 'failed'],
      default: 'pending'
    },
    attempts: {
      type: Number,
      default: 0
    },
    nextAttemptAt: {
      type: Date,
      default: Date.now
    },
    lockedUntil: {
      type: Date,
      default: null
    },
    sentAt: {
      type: Date,
      default: null
    },
    lastErrorCode: {
      type: String,
      default: null,
      select: false
    },
    expiresAt: {
      type: Date,
      required: true
    }
  },
  { timestamps: true }
);

emailOutboxSchema.index({ status: 1, nextAttemptAt: 1, createdAt: 1 });
emailOutboxSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model('EmailOutbox', emailOutboxSchema);
