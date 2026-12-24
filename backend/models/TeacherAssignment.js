const mongoose = require('mongoose');

const teacherAssignmentSchema = new mongoose.Schema({
  school: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'School',
    required: true
  },
  teacher: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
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
  subject: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicSubject', default: null },
  isActive: { type: Boolean, default: true },
  assignedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  removedAt: { type: Date, default: null }
}, { timestamps: true });

teacherAssignmentSchema.index(
  { school: 1, teacher: 1, academicSession: 1, academicClass: 1, subject: 1 },
  { unique: true, partialFilterExpression: { isActive: true } }
);
teacherAssignmentSchema.index({ school: 1, academicSession: 1, isActive: 1 });
teacherAssignmentSchema.index({ school: 1, teacher: 1, academicSession: 1 });

module.exports = mongoose.model('TeacherAssignment', teacherAssignmentSchema);
