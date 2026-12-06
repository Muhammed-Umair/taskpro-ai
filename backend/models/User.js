const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true },
  password: { type: String, required: true },
  role: { type: String, enum: ['team_member', 'faculty_mentor', 'subject_teacher', 'admin'], default: 'team_member' },
  resetPasswordTokenHash: { type: String, default: null },
  resetPasswordExpiresAt: { type: Date, default: null }
}, { timestamps: true });


userSchema.index({ role: 1 }); // For faster role-based queries

module.exports = mongoose.model('User', userSchema);