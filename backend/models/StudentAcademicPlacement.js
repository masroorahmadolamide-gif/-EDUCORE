const mongoose = require('mongoose');

const studentAcademicPlacementSchema = new mongoose.Schema({
  school: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'School',
    required: true
  },
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  academicSession: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'AcademicSession',
    required: true
  },
  academicClass: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'AcademicClass',
    required: true
  },
  arm: { type: mongoose.Schema.Types.ObjectId, ref: 'ClassArm', default: null },
  isCurrent: { type: Boolean, default: true },
  status: {
    type: String,
    enum: ['current', 'promoted', 'completed'],
    default: 'current'
  },
  startedAt: { type: Date, default: Date.now },
  endedAt: { type: Date, default: null },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }
}, { timestamps: true });

studentAcademicPlacementSchema.index(
  { school: 1, student: 1, academicSession: 1 },
  { unique: true, partialFilterExpression: { isCurrent: true } }
);
studentAcademicPlacementSchema.index({ school: 1, academicSession: 1, academicClass: 1, arm: 1, isCurrent: 1 });
studentAcademicPlacementSchema.index({ school: 1, student: 1, createdAt: -1 });

module.exports = mongoose.model('StudentAcademicPlacement', studentAcademicPlacementSchema);
