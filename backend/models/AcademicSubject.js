const mongoose = require('mongoose');

const academicSubjectSchema = new mongoose.Schema({
  school: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'School',
    required: true
  },
  name: { type: String, required: true, trim: true, maxlength: 100 },
  nameKey: { type: String, required: true, lowercase: true, trim: true },
  code: { type: String, required: true, trim: true, uppercase: true, maxlength: 24 },
  codeKey: { type: String, required: true, uppercase: true, trim: true },
  isActive: { type: Boolean, default: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }
}, { timestamps: true });

academicSubjectSchema.index({ school: 1, nameKey: 1 }, { unique: true });
academicSubjectSchema.index({ school: 1, codeKey: 1 }, { unique: true });
academicSubjectSchema.index({ school: 1, isActive: 1, nameKey: 1 });

module.exports = mongoose.model('AcademicSubject', academicSubjectSchema);
