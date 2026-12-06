const mongoose = require('mongoose');

const teamSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, default: 'Supervised Group' },
  subject: { type: String, trim: true, default: '' },
  semester: { type: String, trim: true, default: '' },
  description: { type: String, trim: true, default: '' },
  manager: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  joinCode: { type: String, unique: true, sparse: true, uppercase: true, trim: true },
  joinCodeEnabled: { type: Boolean, default: true },
  joinMode: { type: String, enum: ['auto', 'approval'], default: 'auto' },
  allowStudentTasks: { type: Boolean, default: false },
  members: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  pendingRequests: [{
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    requestedAt: { type: Date, default: Date.now }
  }],
  isArchived: { type: Boolean, default: false }
}, { timestamps: true });

teamSchema.index({ manager: 1, isArchived: 1 });
teamSchema.index({ members: 1 });

module.exports = mongoose.model('Team', teamSchema);
