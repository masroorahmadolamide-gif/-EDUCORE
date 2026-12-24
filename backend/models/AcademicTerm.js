const mongoose = require('mongoose');

const academicTermSchema = new mongoose.Schema({
  school: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'School',
    required: true
  },
  academicSession: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'AcademicSession',
    required: true
  },
  name: { type: String, required: true, trim: true, maxlength: 60 },
  nameKey: { type: String, required: true, lowercase: true, trim: true },
  startDate: { type: Date, required: true },
  endDate: { type: Date, required: true },
  isActive: { type: Boolean, default: false },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }
}, { timestamps: true });

academicTermSchema.index(
  { school: 1, academicSession: 1, nameKey: 1 },
  { unique: true }
);
academicTermSchema.index(
  { school: 1, isActive: 1 },
  { unique: true, partialFilterExpression: { isActive: true } }
);
academicTermSchema.index({ school: 1, academicSession: 1, startDate: 1 });

module.exports = mongoose.model('AcademicTerm', academicTermSchema);
