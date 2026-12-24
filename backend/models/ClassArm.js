const mongoose = require('mongoose');

const classArmSchema = new mongoose.Schema({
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
  name: { type: String, required: true, trim: true, maxlength: 40 },
  nameKey: { type: String, required: true, lowercase: true, trim: true },
  isActive: { type: Boolean, default: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }
}, { timestamps: true });

classArmSchema.index(
  { school: 1, academicClass: 1, nameKey: 1 },
  { unique: true }
);
classArmSchema.index({ school: 1, academicClass: 1, isActive: 1, nameKey: 1 });

module.exports = mongoose.model('ClassArm', classArmSchema);
