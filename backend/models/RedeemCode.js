const mongoose = require('mongoose');

const redeemCodeSchema = new mongoose.Schema(
  {
    codeHash: {
      type: String,
      required: true,
      unique: true
    },
    school: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'School',
      required: true
    },
    durationDays: {
      type: Number,
      required: true,
      min: 1,
      max: 3650
    },
    status: {
      type: String,
      enum: ['unused', 'redeemed', 'revoked', 'expired'],
      default: 'unused'
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    redeemedBySchool: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'School',
      default: null
    },
    redeemedByUser: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    redeemedAt: {
      type: Date,
      default: null
    },
    expiresAt: {
      type: Date,
      default: null
    },
    revokedAt: {
      type: Date,
      default: null
    }
  },
  { timestamps: true }
);

redeemCodeSchema.index({ status: 1, createdAt: -1 });
redeemCodeSchema.index({ school: 1, status: 1, expiresAt: 1 });
redeemCodeSchema.index({ redeemedBySchool: 1, redeemedAt: -1 });

module.exports = mongoose.model('RedeemCode', redeemCodeSchema);
