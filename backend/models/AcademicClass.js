const mongoose = require('mongoose');

const academicClassSchema = new mongoose.Schema({
  school: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'School',
    required: true
  },
  name: { type: String, required: true, trim: true, maxlength: 80 },
  nameKey: { type: String, required: true, lowercase: true, trim: true },
  level: { type: String, trim: true, maxlength: 80, default: '' },
  sortOrder: { type: Number, min: 0, max: 10000, default: 0 },
  isActive: { type: Boolean, default: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }
}, { timestamps: true });

academicClassSchema.index({ school: 1, nameKey: 1 }, { unique: true });
academicClassSchema.index({ school: 1, isActive: 1, sortOrder: 1, nameKey: 1 });

module.exports = mongoose.model('AcademicClass', academicClassSchema);
