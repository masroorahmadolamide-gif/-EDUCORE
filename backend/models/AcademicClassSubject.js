const mongoose = require('mongoose');

const academicClassSubjectSchema = new mongoose.Schema({
  school: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'School',
    required: true
  },
  academicClass: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'AcademicClass',
    required: true
  },
  subject: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'AcademicSubject',
    required: true
  },
  isActive: { type: Boolean, default: true },
  assignedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  removedAt: { type: Date, default: null }
}, { timestamps: true });

academicClassSubjectSchema.index(
  { school: 1, academicClass: 1, subject: 1 },
  { unique: true, partialFilterExpression: { isActive: true } }
);
academicClassSubjectSchema.index({ school: 1, academicClass: 1, isActive: 1 });
academicClassSubjectSchema.index({ school: 1, subject: 1, isActive: 1 });

module.exports = mongoose.model('AcademicClassSubject', academicClassSubjectSchema);
