const mongoose = require('mongoose');

const administrativeAuditLogSchema = new mongoose.Schema(
  {
    action: {
      type: String,
      required: true,
      trim: true
    },
    actor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    school: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'School',
      default: null
    },
    details: {
      type: mongoose.Schema.Types.Mixed,
      default: {}
    },
    ipAddress: {
      type: String,
      default: ''
    }
  },
  { timestamps: true }
);

administrativeAuditLogSchema.index({ createdAt: -1 });
administrativeAuditLogSchema.index({ school: 1, createdAt: -1 });

module.exports = mongoose.model(
  'AdministrativeAuditLog',
  administrativeAuditLogSchema
);
