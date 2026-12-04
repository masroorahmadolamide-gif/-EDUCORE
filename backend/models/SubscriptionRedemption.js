const mongoose = require('mongoose');

const subscriptionRedemptionSchema = new mongoose.Schema(
  {
    school: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'School',
      required: true
    },
    redeemedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    codeIssuer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    redeemCode: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'RedeemCode',
      required: true
    },
    durationDays: {
      type: Number,
      required: true
    },
    redeemedAt: {
      type: Date,
      required: true
    },
    previousExpiry: {
      type: Date,
      default: null
    },
    newExpiry: {
      type: Date,
      required: true
    }
  },
  { timestamps: true }
);

subscriptionRedemptionSchema.index({ school: 1, createdAt: -1 });
subscriptionRedemptionSchema.index({ redeemCode: 1 }, { unique: true });

module.exports = mongoose.model(
  'SubscriptionRedemption',
  subscriptionRedemptionSchema
);
