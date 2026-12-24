const mongoose = require('mongoose');

const academicSessionSchema = new mongoose.Schema({
  school: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'School',
    required: true
  },
  name: { type: String, required: true, trim: true, maxlength: 40 },
  nameKey: { type: String, required: true, lowercase: true, trim: true },
  startDate: { type: Date, required: true },
  endDate: { type: Date, required: true },
  isActive: { type: Boolean, default: false },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }
}, { timestamps: true });

academicSessionSchema.index({ school: 1, nameKey: 1 }, { unique: true });
academicSessionSchema.index(
  { school: 1, isActive: 1 },
  { unique: true, partialFilterExpression: { isActive: true } }
);
academicSessionSchema.index({ school: 1, startDate: -1 });

module.exports = mongoose.model('AcademicSession', academicSessionSchema);
