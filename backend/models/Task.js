const mongoose = require('mongoose');

const taskSchema = new mongoose.Schema({
  title: { type: String, required: true },
  description: String,
  deadline: { type: Date, required: true },
  effort: { type: Number, min: 1, max: 10, required: true },
  impact: { type: Number, min: 1, max: 10, required: true },
  priorityScore: { type: Number, default: 0 },
  status: { type: String, enum: ['todo', 'in_progress', 'in_review', 'done'], default: 'todo' },
  taskType: { type: String, enum: ['group', 'personal'], default: 'personal' },
  team: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', default: null },
  assignmentBatchId: { type: String, default: null },
  assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  assignees: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  subtasks: [{
    title: { type: String, required: true },
    completed: { type: Boolean, default: false }
  }],
  attachments: [{
    name: { type: String, required: true },
    url: { type: String, required: true },
    fileType: { type: String, default: 'file' },
    size: { type: Number, default: 0 },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    uploadedAt: { type: Date, default: Date.now }
  }],
  comments: [{
    author: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    authorName: { type: String, default: 'User' },
    authorRole: { type: String, default: 'team_member' },
    text: { type: String, required: true },
    createdAt: { type: Date, default: Date.now }
  }],
  submissionNotes: { type: String, default: '' },
  mentorNotes: { type: String, default: '' },
  facultyGrade: {
    score: { type: Number, default: null },
    maxScore: { type: Number, default: 100 },
    gradedAt: { type: Date, default: null },
    gradedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }
  },
  aiReview: {
    score: { type: Number },
    feedback: { type: String },
    analyzedAt: { type: Date }
  },
  completedAt: Date
}, { timestamps: true });

// Indexing for faster queries
taskSchema.index({ assignedTo: 1, status: 1 });
taskSchema.index({ assignees: 1, status: 1 });
taskSchema.index({ team: 1, status: 1 });
taskSchema.index({ assignmentBatchId: 1 });
taskSchema.index({ createdBy: 1 });
taskSchema.index({ priorityScore: -1 });
taskSchema.index({ deadline: 1 });

module.exports = mongoose.model('Task', taskSchema);
