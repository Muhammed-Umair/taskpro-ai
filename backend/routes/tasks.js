const router = require('express').Router();
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const auth = require('../middleware/auth');
const { requireMentor } = require('../middleware/roles');
const Task = require('../models/Task');
const Team = require('../models/Team');
const User = require('../models/User');
const Alert = require('../models/Alert');
const Activity = require('../models/Activity');
const { calculatePriorityScore, getScoreLabel } = require('../utils/priorityEngine');
const { sendTaskAssignEmail, sendDeadlineReminderEmail } = require('../utils/emailService');
const { emitToUser, emitToMentors } = require('../utils/socket');
const { ensureUploadsDir, resolveLocalUpload, deleteStoredFile } = require('../utils/fileStorage');

const ALLOWED_EXTENSIONS = new Set([
  '.pdf', '.doc', '.docx', '.ppt', '.pptx', '.xls', '.xlsx',
  '.zip', '.rar', '.tar', '.gz',
  '.png', '.jpg', '.jpeg', '.webp',
  '.txt', '.csv', '.md', '.json', '.py', '.js', '.jsx', '.ts', '.tsx', '.java', '.cpp', '.c', '.css'
]);

// Multer Storage & Allowlist for Task Deliverables
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, ensureUploadsDir());
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    const sanitized = file.originalname.replace(/[^a-zA-Z0-9.-]/g, '_');
    cb(null, `${uniqueSuffix}-${sanitized}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 30 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      return cb(new Error(`Unsupported file type "${ext}". Upload documents, archives, images, or source files only.`));
    }
    cb(null, true);
  }
});

function getAssigneeIds(task) {
  const ids = new Set();
  const extract = (ref) => {
    if (!ref) return null;
    return ref._id ? ref._id.toString() : ref.toString();
  };
  const primary = extract(task?.assignedTo);
  if (primary) ids.add(primary);
  for (const item of (task?.assignees || [])) {
    const id = extract(item);
    if (id) ids.add(id);
  }
  return Array.from(ids);
}

function emitToTaskParticipants(task, event, payload, extraIds = []) {
  const targets = new Set(getAssigneeIds(task));
  if (task?.createdBy) {
    const creatorId = task.createdBy._id ? task.createdBy._id.toString() : task.createdBy.toString();
    targets.add(creatorId);
  }
  for (const eid of extraIds) {
    if (eid) targets.add(eid.toString());
  }
  for (const uid of targets) {
    emitToUser(uid, event, payload);
  }
}

// Helper: populate common task fields
function populateTask(query) {
  return query
    .populate('createdBy', 'name role')
    .populate('assignedTo', 'name email role')
    .populate('assignees', 'name email role')
    .populate('team', 'name subject semester joinCode allowStudentTasks')
    .populate('attachments.uploadedBy', 'name');
}

// Privacy & RBAC Ownership Guard
async function canModifyTask(task, user) {
  if (!task || !user) return false;
  const uid = String(user.id);
  if (getAssigneeIds(task).includes(uid)) {
    return true;
  }
  if (task.createdBy && (task.createdBy._id ? task.createdBy._id.toString() : task.createdBy.toString()) === uid) {
    return true;
  }
  if (['faculty_mentor', 'subject_teacher'].includes(user.role)) {
    const teamId = task.team?._id || task.team;
    if (teamId) {
      const ownsTeam = await Team.exists({ _id: teamId, manager: uid });
      if (ownsTeam) return true;
    }
  }
  return false;
}

// Create task (single student, shared multi-assignee team card, OR bulk assign across a Classroom group)
router.post('/', auth, async (req, res) => {
  try {
    const {
      title, description, deadline, effort, impact,
      assignedTo, assignees, subtasks, teamId, assignToAllInTeam
    } = req.body;
    if (!title || !title.trim()) {
      return res.status(400).json({ message: 'Task title is required' });
    }
    if (!deadline || isNaN(new Date(deadline).getTime())) {
      return res.status(400).json({ message: 'Valid target deadline is required' });
    }

    const isMentor = ['faculty_mentor', 'subject_teacher'].includes(req.user.role);
    const cleanEffort = Math.min(10, Math.max(1, Number(effort) || 5));
    const cleanImpact = Math.min(10, Math.max(1, Number(impact) || 5));
    const cleanSubtasks = Array.isArray(subtasks) ? subtasks : [];

    let groupDoc = null;
    if (teamId && isMentor) {
      groupDoc = await Team.findOne({ _id: teamId, manager: req.user.id });
      if (!groupDoc) {
        return res.status(404).json({ message: 'Selected Classroom group not found or access denied' });
      }
    } else if (teamId && !isMentor) {
      groupDoc = await Team.findOne({ _id: teamId, members: req.user.id, isArchived: { $ne: true } });
      if (!groupDoc) {
        return res.status(403).json({ message: 'You are not an active member of that Classroom group' });
      }
      if (!groupDoc.allowStudentTasks) {
        return res.status(403).json({
          message: `Group "${groupDoc.name}" is set to Faculty-Assigned Only. Students cannot create tasks inside this group.`
        });
      }
    }

    const manager = await User.findById(req.user.id, 'name');
    const createForMembers = async (memberDocs, batchId = null) => {
      const memberIds = memberDocs.map(m => m._id);
      const taskType = (isMentor || groupDoc) ? 'group' : 'personal';
      const taskData = {
        title: title.trim(),
        description: description ? description.trim() : '',
        deadline,
        effort: cleanEffort,
        impact: cleanImpact,
        taskType,
        team: groupDoc ? groupDoc._id : null,
        assignmentBatchId: batchId,
        assignedTo: memberIds[0],
        assignees: memberIds,
        createdBy: req.user.id,
        subtasks: cleanSubtasks
      };

      const score = calculatePriorityScore(taskData);
      const task = await Task.create({ ...taskData, priorityScore: score });

      const memberNames = memberDocs.map(m => m.name).join(', ');
      await Activity.create({
        user: req.user.id,
        action: 'task_created',
        task: task._id,
        targetUser: memberIds[0],
        details: `${groupDoc ? `[${groupDoc.name}] ` : ''}Created "${taskData.title}" for ${memberNames} (Priority ${score})`
      });

      const daysLeft = (new Date(deadline) - new Date()) / (1000 * 60 * 60 * 24);
      for (const m of memberDocs) {
        if (m.email && m._id.toString() !== req.user.id.toString()) {
          sendTaskAssignEmail(m.email, m.name, taskData.title, deadline, manager?.name || 'Mentor')
            .catch(e => console.error('Email error:', e.message));
        }
        if (daysLeft <= 2) {
          const alert = await Alert.create({
            task: task._id,
            user: m._id,
            type: daysLeft < 0 ? 'overdue' : 'approaching',
            message: daysLeft < 0
              ? `Task "${taskData.title}" is already past deadline!`
              : `Task "${taskData.title}" is due in ${Math.max(1, Math.ceil(daysLeft))} day(s)!`
          });
          emitToUser(m._id, 'alert:new', alert);
        }
      }

      const populated = await populateTask(Task.findById(task._id));
      const formatted = { ...populated.toObject(), priorityScore: score, scoreLabel: getScoreLabel(score) };
      emitToTaskParticipants(task, 'task:created', formatted, groupDoc?.manager ? [groupDoc.manager] : []);
      return formatted;
    };

    // Bulk Classroom assignment to every member of the group (one tracked card per student)
    if (isMentor && assignToAllInTeam && groupDoc) {
      if (!groupDoc.members || groupDoc.members.length === 0) {
        return res.status(400).json({ message: `Group "${groupDoc.name}" has no joined members yet.` });
      }
      const batchId = crypto.randomUUID();
      const groupMembers = await User.find({ _id: { $in: groupDoc.members } }, 'name email');
      const createdList = [];
      for (const m of groupMembers) {
        createdList.push(await createForMembers([m], batchId));
      }
      return res.json({ bulkCreated: true, batchId, count: createdList.length, tasks: createdList });
    }

    // Single student OR shared multi-assignee pair/sub-team task creation
    let requestedIds = [];
    if (isMentor) {
      const merged = [
        ...(Array.isArray(assignees) ? assignees : []),
        ...(assignedTo ? [assignedTo] : []),
      ].filter(Boolean).map(String);
      requestedIds = [...new Set(merged)];
      if (requestedIds.length === 0) requestedIds = [String(req.user.id)];
    } else {
      requestedIds = [String(req.user.id)];
    }

    const memberDocs = await User.find({ _id: { $in: requestedIds } }, 'name email');
    if (memberDocs.length === 0) {
      return res.status(404).json({ message: 'Assigned member(s) not found' });
    }

    const createdResult = await createForMembers(memberDocs);
    res.json(createdResult);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// AI Task Deconstruct / Breakdown
router.post('/ai-breakdown', auth, async (req, res) => {
  try {
    const { title, description } = req.body;
    if (!title) return res.status(400).json({ message: 'Task title is required' });

    const apiKey = req.headers['x-gemini-key'] || req.body.apiKey || process.env.GEMINI_API_KEY;
    if (apiKey) {
      try {
        const prompt = `You are a project management AI. Given the task title "${title}" and description "${description || ''}", break it down into 3 to 5 clear, actionable subtasks with an estimated effort (1-10) and impact (1-10).
Respond with ONLY valid JSON object with this structure:
{
  "suggestedEffort": 6,
  "suggestedImpact": 8,
  "subtasks": [
    { "title": "Subtask 1 description" },
    { "title": "Subtask 2 description" }
  ]
}`;
        const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { responseMimeType: 'application/json' }
          })
        });

        if (response.ok) {
          const data = await response.json();
          const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
          if (text) {
            const parsed = JSON.parse(text);
            return res.json(parsed);
          }
        }
      } catch (geminiErr) {
        console.warn('Gemini API call failed, falling back to smart heuristic:', geminiErr.message);
      }
    }

    const lower = (title + ' ' + (description || '')).toLowerCase();
    let subtasks = [];
    let suggestedEffort = 5;
    let suggestedImpact = 6;

    if (lower.includes('research') || lower.includes('paper') || lower.includes('study')) {
      suggestedEffort = 7;
      suggestedImpact = 8;
      subtasks = [
        { title: 'Gather relevant academic literature and references' },
        { title: 'Analyze key findings and synthesize core arguments' },
        { title: 'Draft methodology and literature review sections' },
        { title: 'Review citations and finalize submission document' }
      ];
    } else if (lower.includes('code') || lower.includes('build') || lower.includes('develop') || lower.includes('api') || lower.includes('app')) {
      suggestedEffort = 8;
      suggestedImpact = 9;
      subtasks = [
        { title: 'Architect data model and API endpoint specifications' },
        { title: 'Implement core functionality and business logic' },
        { title: 'Write unit & integration tests and verify edge cases' },
        { title: 'Deploy to staging and prepare documentation' }
      ];
    } else if (lower.includes('presentation') || lower.includes('slide') || lower.includes('ppt')) {
      suggestedEffort = 4;
      suggestedImpact = 7;
      subtasks = [
        { title: 'Outline narrative structure and key speaking points' },
        { title: 'Design visual slides with diagrams and charts' },
        { title: 'Conduct dry-run rehearsal and time delivery' }
      ];
    } else if (lower.includes('exam') || lower.includes('test') || lower.includes('quiz')) {
      suggestedEffort = 6;
      suggestedImpact = 9;
      subtasks = [
        { title: 'Review lecture notes and textbook summary chapters' },
        { title: 'Solve practice problem sets and past exam papers' },
        { title: 'Clarify remaining doubts with mentor or peer group' }
      ];
    } else {
      suggestedEffort = 5;
      suggestedImpact = 6;
      subtasks = [
        { title: `Initial planning and requirements gathering for "${title}"` },
        { title: 'Execute primary deliverables and implementation' },
        { title: 'Quality review, verification, and final submission' }
      ];
    }

    res.json({ suggestedEffort, suggestedImpact, subtasks });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Get tasks for logged-in user (supports optional ?teamId=all|personal|<teamObjectId>)
router.get('/my', auth, async (req, res) => {
  try {
    const page = parseInt(req.query.page, 10) || 1;
    const limit = parseInt(req.query.limit, 10) || 500;
    const skip = (page - 1) * limit;
    const statusFilter = req.query.status;
    const teamFilter = req.query.teamId;

    const query = { $or: [{ assignedTo: req.user.id }, { assignees: req.user.id }] };
    if (statusFilter && statusFilter !== 'all') {
      query.status = statusFilter;
    } else if (!statusFilter && req.query.includeDone !== 'true') {
      query.status = { $ne: 'done' };
    }

    if (teamFilter === 'personal') {
      query.team = null;
    } else if (teamFilter && teamFilter !== 'all') {
      query.team = teamFilter;
    }

    const total = await Task.countDocuments(query);
    const tasks = await populateTask(
      Task.find(query).sort({ priorityScore: -1 }).skip(skip).limit(limit)
    );

    const updated = tasks.map(t => {
      const score = calculatePriorityScore(t);
      return { ...t.toObject(), priorityScore: score, scoreLabel: getScoreLabel(score) };
    });

    res.json({ tasks: updated, total, page, totalPages: Math.ceil(total / limit) });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Get all supervised tasks for logged-in mentor/teacher
router.get('/all', auth, requireMentor, async (req, res) => {
  try {
    const myGroups = await Team.find({ manager: req.user.id }, '_id');
    const myGroupIds = myGroups.map(g => g._id);

    const tasks = await populateTask(
      Task.find({
        $or: [
          { team: { $in: myGroupIds } },
          { createdBy: req.user.id, taskType: { $ne: 'personal' } }
        ]
      }).sort({ priorityScore: -1 })
    );

    const formatted = tasks.map(t => {
      const score = calculatePriorityScore(t);
      return { ...t.toObject(), priorityScore: score, scoreLabel: getScoreLabel(score) };
    });

    res.json(formatted);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Add subtask
router.post('/:id/subtasks', auth, async (req, res) => {
  try {
    const { title } = req.body;
    if (!title || !title.trim()) return res.status(400).json({ message: 'Subtask title is required' });

    const task = await Task.findById(req.params.id);
    if (!task) return res.status(404).json({ message: 'Task not found' });
    if (!(await canModifyTask(task, req.user))) return res.status(403).json({ message: 'Not authorized' });

    task.subtasks.push({ title: title.trim(), completed: false });
    await task.save();

    const populated = await populateTask(Task.findById(task._id));
    const score = calculatePriorityScore(populated);
    const result = { ...populated.toObject(), priorityScore: score, scoreLabel: getScoreLabel(score) };
    emitToTaskParticipants(task, 'task:updated', result);

    res.json(result);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Toggle subtask completed
router.put('/:id/subtasks/:subtaskId/toggle', auth, async (req, res) => {
  try {
    const task = await Task.findById(req.params.id);
    if (!task) return res.status(404).json({ message: 'Task not found' });
    if (!(await canModifyTask(task, req.user))) return res.status(403).json({ message: 'Not authorized' });

    const sub = task.subtasks.id(req.params.subtaskId);
    if (!sub) return res.status(404).json({ message: 'Subtask not found' });

    sub.completed = !sub.completed;
    await task.save();

    const populated = await populateTask(Task.findById(task._id));
    const score = calculatePriorityScore(populated);
    const result = { ...populated.toObject(), priorityScore: score, scoreLabel: getScoreLabel(score) };
    emitToTaskParticipants(task, 'task:updated', result);

    res.json(result);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Delete subtask
router.delete('/:id/subtasks/:subtaskId', auth, async (req, res) => {
  try {
    const task = await Task.findById(req.params.id);
    if (!task) return res.status(404).json({ message: 'Task not found' });
    if (!(await canModifyTask(task, req.user))) return res.status(403).json({ message: 'Not authorized' });

    task.subtasks = task.subtasks.filter(s => s._id.toString() !== req.params.subtaskId);
    await task.save();

    const populated = await populateTask(Task.findById(task._id));
    const score = calculatePriorityScore(populated);
    const result = { ...populated.toObject(), priorityScore: score, scoreLabel: getScoreLabel(score) };
    emitToTaskParticipants(task, 'task:updated', result);

    res.json(result);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Batch Update cloned group tasks together (Mentor / Creator only)
router.put('/batch/:batchId', auth, requireMentor, async (req, res) => {
  try {
    const batchTasks = await Task.find({
      assignmentBatchId: req.params.batchId,
      createdBy: req.user.id
    });
    if (!batchTasks || batchTasks.length === 0) {
      return res.status(404).json({ message: 'No bulk-assigned batch tasks found for this ID' });
    }

    const { title, description, deadline, effort, impact } = req.body;
    const updatedResults = [];
    for (const item of batchTasks) {
      if (title !== undefined && title.trim()) item.title = title.trim();
      if (description !== undefined) item.description = description.trim();
      if (deadline !== undefined && !isNaN(new Date(deadline).getTime())) item.deadline = deadline;
      if (effort !== undefined) item.effort = Math.min(10, Math.max(1, Number(effort) || item.effort));
      if (impact !== undefined) item.impact = Math.min(10, Math.max(1, Number(impact) || item.impact));
      item.priorityScore = calculatePriorityScore(item);
      await item.save();

      const populated = await populateTask(Task.findById(item._id));
      const formatted = { ...populated.toObject(), priorityScore: item.priorityScore, scoreLabel: getScoreLabel(item.priorityScore) };
      updatedResults.push(formatted);
      emitToTaskParticipants(item, 'task:updated', formatted);
    }

    emitToUser(req.user.id, 'task:updated', updatedResults[0]);
    await Activity.create({
      user: req.user.id,
      action: 'batch_updated',
      details: `Updated ${updatedResults.length} group milestone(s) in batch "${updatedResults[0]?.title || ''}"`
    });

    res.json({ updatedCount: updatedResults.length, tasks: updatedResults });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Update task (supports todo, in_progress, in_review, done)
router.put('/:id', auth, async (req, res) => {
  try {
    const task = await Task.findById(req.params.id);
    if (!task) return res.status(404).json({ message: 'Task not found' });
    if (!(await canModifyTask(task, req.user))) return res.status(403).json({ message: 'Not authorized to update this task' });

    const allowedFields = ['title', 'description', 'deadline', 'effort', 'impact', 'status'];
    const update = {};
    for (const key of allowedFields) {
      if (req.body[key] !== undefined) update[key] = req.body[key];
    }

    const oldStatus = task.status;
    if (update.status === 'done') {
      update.completedAt = new Date();
    } else if (update.status && update.status !== 'done') {
      update.completedAt = null;
    }

    const mergedData = { ...task.toObject(), ...update };
    const score = calculatePriorityScore(mergedData);
    update.priorityScore = score;

    const updatedTask = await populateTask(
      Task.findByIdAndUpdate(req.params.id, update, { new: true })
    );

    if (update.status && update.status !== oldStatus) {
      await Activity.create({
        user: req.user.id,
        action: update.status === 'done' ? 'task_completed' : 'status_changed',
        task: updatedTask._id,
        details: `Task "${updatedTask.title}" marked as ${update.status.replace('_', ' ')}`
      });

      if (update.status === 'in_review' && task.createdBy && task.createdBy.toString() !== req.user.id) {
        const alert = await Alert.create({
          task: updatedTask._id,
          user: task.createdBy,
          type: 'approaching',
          message: `Milestone "${updatedTask.title}" submitted for review.`
        });
        emitToUser(task.createdBy, 'alert:new', alert);
      }
    }

    const updatedResult = { ...updatedTask.toObject(), priorityScore: score, scoreLabel: getScoreLabel(score) };

    emitToTaskParticipants(task, 'task:updated', updatedResult);

    res.json(updatedResult);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Reassign task (Mentor / Creator only; accepts single assignedTo or assignees[])
router.put('/:id/reassign', auth, async (req, res) => {
  try {
    const { assignedTo, assignees } = req.body;
    const rawIds = [
      ...(Array.isArray(assignees) ? assignees : []),
      ...(assignedTo ? [assignedTo] : []),
    ].filter(Boolean).map(String);
    const nextIds = [...new Set(rawIds)];
    if (nextIds.length === 0) {
      return res.status(400).json({ message: 'At least one assignee ID is required' });
    }

    const task = await Task.findById(req.params.id);
    if (!task) return res.status(404).json({ message: 'Task not found' });

    if (!(await canModifyTask(task, req.user)) || !['faculty_mentor', 'subject_teacher'].includes(req.user.role)) {
      if (task.createdBy?.toString() !== req.user.id) {
        return res.status(403).json({ message: 'Only supervising mentors or creators can reassign tasks' });
      }
    }

    const prevAssigneeIds = getAssigneeIds(task);
    const newMembers = await User.find({ _id: { $in: nextIds } }, 'name email');
    if (newMembers.length === 0) return res.status(404).json({ message: 'Assignee not found' });

    task.assignedTo = newMembers[0]._id;
    task.assignees = newMembers.map(m => m._id);
    await task.save();

    await Activity.create({
      user: req.user.id,
      action: 'task_reassigned',
      task: task._id,
      targetUser: newMembers[0]._id,
      details: `Reassigned "${task.title}" to ${newMembers.map(m => m.name).join(', ')}`
    });

    for (const member of newMembers) {
      if (member._id.toString() !== req.user.id) {
        const alert = await Alert.create({
          task: task._id,
          user: member._id,
          type: 'approaching',
          message: `Task "${task.title}" was assigned to you.`
        });
        emitToUser(member._id, 'alert:new', alert);
      }
    }

    const populated = await populateTask(Task.findById(task._id));
    const score = calculatePriorityScore(populated);
    const result = { ...populated.toObject(), priorityScore: score, scoreLabel: getScoreLabel(score) };

    emitToTaskParticipants(task, 'task:reassigned', result, prevAssigneeIds);

    res.json(result);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Delete task
router.delete('/:id', auth, async (req, res) => {
  try {
    const task = await Task.findById(req.params.id);
    if (!task) return res.status(404).json({ message: 'Task not found' });

    if (!(await canModifyTask(task, req.user))) {
      return res.status(403).json({ message: 'Not authorized to delete this task' });
    }

    const isMentor = ['faculty_mentor', 'subject_teacher'].includes(req.user.role);
    if (!isMentor && task.taskType === 'group' && task.createdBy?.toString() !== req.user.id) {
      return res.status(403).json({ message: 'Students cannot delete faculty-assigned group milestones.' });
    }

    await Task.findByIdAndDelete(req.params.id);
    await Alert.deleteMany({ task: req.params.id });

    emitToTaskParticipants(task, 'task:deleted', { id: req.params.id });

    res.json({ message: 'Task deleted successfully' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Deliverables: Upload File or External Link
router.post('/:id/attachments', auth, (req, res, next) => {
  upload.single('file')(req, res, (err) => {
    if (err) return res.status(400).json({ message: err.message || 'File upload error' });
    next();
  });
}, async (req, res) => {
  try {
    const task = await Task.findById(req.params.id);
    if (!task) return res.status(404).json({ message: 'Task not found' });
    if (!(await canModifyTask(task, req.user))) return res.status(403).json({ message: 'Not authorized' });

    let attachment = null;
    if (req.file) {
      const fileUrl = `/uploads/${req.file.filename}`;
      const ext = path.extname(req.file.originalname).toLowerCase();
      let fileType = 'document';
      if (['.jpg', '.jpeg', '.png', '.webp'].includes(ext)) fileType = 'image';
      else if (ext === '.pdf') fileType = 'pdf';
      else if (['.zip', '.rar', '.tar', '.gz'].includes(ext)) fileType = 'archive';
      else if (['.js', '.jsx', '.py', '.java', '.cpp', '.c', '.css', '.ts', '.tsx', '.json'].includes(ext)) fileType = 'code';

      attachment = {
        name: req.body.name || req.file.originalname,
        url: fileUrl,
        fileType,
        size: req.file.size,
        uploadedBy: req.user.id,
        uploadedAt: new Date()
      };
    } else if (req.body.url) {
      attachment = {
        name: req.body.name || 'Deliverable Link',
        url: req.body.url.trim(),
        fileType: req.body.fileType || 'link',
        size: 0,
        uploadedBy: req.user.id,
        uploadedAt: new Date()
      };
    } else {
      return res.status(400).json({ message: 'Please attach a file or provide a valid deliverable URL' });
    }

    task.attachments.push(attachment);
    await task.save();

    await Activity.create({
      user: req.user.id,
      action: 'deliverable_submitted',
      task: task._id,
      details: `Submitted deliverable "${attachment.name}" for "${task.title}"`
    });

    const populated = await populateTask(Task.findById(task._id));
    const score = calculatePriorityScore(populated);
    const result = { ...populated.toObject(), priorityScore: score, scoreLabel: getScoreLabel(score) };

    emitToTaskParticipants(task, 'task:updated', result);

    res.json(result);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Authenticated Deliverable Download (replaces open static /uploads)
router.get('/:id/attachments/:attachmentId/download', auth, async (req, res) => {
  try {
    const task = await Task.findById(req.params.id);
    if (!task) return res.status(404).json({ message: 'Task not found' });
    if (!(await canModifyTask(task, req.user))) {
      return res.status(403).json({ message: 'Not authorized to access this deliverable' });
    }

    const att = task.attachments.id(req.params.attachmentId);
    if (!att) return res.status(404).json({ message: 'Deliverable not found' });
    if (att.fileType === 'link' || att.url.startsWith('http')) {
      return res.status(400).json({ message: 'External links cannot be downloaded as local files' });
    }

    const localFile = resolveLocalUpload(att.url);
    if (!localFile || !fs.existsSync(localFile.resolved)) {
      return res.status(404).json({ message: 'Deliverable file no longer exists on server' });
    }

    res.download(localFile.resolved, att.name || localFile.filename);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Delete deliverable attachment
router.delete('/:id/attachments/:attachmentId', auth, async (req, res) => {
  try {
    const task = await Task.findById(req.params.id);
    if (!task) return res.status(404).json({ message: 'Task not found' });
    if (!(await canModifyTask(task, req.user))) return res.status(403).json({ message: 'Not authorized' });

    const targetAtt = task.attachments.id(req.params.attachmentId);
    if (targetAtt && targetAtt.fileType !== 'link' && targetAtt.url?.startsWith('/uploads/')) {
      deleteStoredFile(targetAtt.url);
    }

    task.attachments = task.attachments.filter(a => a._id.toString() !== req.params.attachmentId);
    await task.save();

    const populated = await populateTask(Task.findById(task._id));
    const score = calculatePriorityScore(populated);
    const result = { ...populated.toObject(), priorityScore: score, scoreLabel: getScoreLabel(score) };

    emitToTaskParticipants(task, 'task:updated', result);
    res.json(result);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Update Student Submission Notes & Mentor Evaluation Notes
router.put('/:id/notes', auth, async (req, res) => {
  try {
    const { submissionNotes, mentorNotes } = req.body;
    const task = await Task.findById(req.params.id);
    if (!task) return res.status(404).json({ message: 'Task not found' });
    if (!(await canModifyTask(task, req.user))) return res.status(403).json({ message: 'Not authorized' });

    const isMentor = ['faculty_mentor', 'subject_teacher'].includes(req.user.role);

    if (submissionNotes !== undefined) task.submissionNotes = submissionNotes;
    if (mentorNotes !== undefined) {
      if (!isMentor) {
        return res.status(403).json({ message: 'Only mentors or teachers can edit mentor feedback notes' });
      }
      task.mentorNotes = mentorNotes;
    }

    await task.save();

    if (mentorNotes !== undefined && isMentor) {
      await Activity.create({
        user: req.user.id,
        action: 'mentor_feedback',
        task: task._id,
        targetUser: task.assignedTo,
        details: `Added mentor feedback on "${task.title}"`
      });
      for (const uid of getAssigneeIds(task)) {
        if (uid !== req.user.id) {
          const alert = await Alert.create({
            task: task._id,
            user: uid,
            type: 'completed',
            message: `Mentor left feedback on "${task.title}".`
          });
          emitToUser(uid, 'alert:new', alert);
        }
      }
    }

    const populated = await populateTask(Task.findById(task._id));
    const score = calculatePriorityScore(populated);
    const result = { ...populated.toObject(), priorityScore: score, scoreLabel: getScoreLabel(score) };

    emitToTaskParticipants(task, 'task:updated', result);
    res.json(result);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Faculty Numeric Evaluation Grade (Mentor / Subject Teacher only)
router.put('/:id/grade', auth, requireMentor, async (req, res) => {
  try {
    const task = await Task.findById(req.params.id);
    if (!task) return res.status(404).json({ message: 'Task not found' });
    if (!(await canModifyTask(task, req.user))) {
      return res.status(403).json({ message: 'Not authorized to grade this milestone' });
    }

    const numMax = Math.min(1000, Math.max(1, Number(req.body.maxScore) || 100));
    const rawScore = Number(req.body.score);
    if (Number.isNaN(rawScore) || rawScore < 0 || rawScore > numMax) {
      return res.status(400).json({ message: `Grade score must be between 0 and ${numMax}` });
    }

    task.facultyGrade = {
      score: Math.round(rawScore * 10) / 10,
      maxScore: numMax,
      gradedAt: new Date(),
      gradedBy: req.user.id
    };
    if (req.body.mentorNotes !== undefined) {
      task.mentorNotes = req.body.mentorNotes;
    }
    await task.save();

    await Activity.create({
      user: req.user.id,
      action: 'mentor_grade',
      task: task._id,
      targetUser: task.assignedTo,
      details: `Graded "${task.title}" (${task.facultyGrade.score}/${numMax})`
    });

    for (const uid of getAssigneeIds(task)) {
      if (uid !== req.user.id) {
        const alert = await Alert.create({
          task: task._id,
          user: uid,
          type: 'completed',
          message: `Faculty graded "${task.title}": ${task.facultyGrade.score}/${numMax}.`
        });
        emitToUser(uid, 'alert:new', alert);
      }
    }

    const populated = await populateTask(Task.findById(task._id));
    const score = calculatePriorityScore(populated);
    const result = { ...populated.toObject(), priorityScore: score, scoreLabel: getScoreLabel(score) };

    emitToTaskParticipants(task, 'task:updated', result);
    res.json(result);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Add Timestamped Discussion Comment
router.post('/:id/comments', auth, async (req, res) => {
  try {
    const { text } = req.body;
    if (!text || !text.trim()) return res.status(400).json({ message: 'Comment text is required' });

    const task = await Task.findById(req.params.id);
    if (!task) return res.status(404).json({ message: 'Task not found' });
    if (!(await canModifyTask(task, req.user))) return res.status(403).json({ message: 'Not authorized' });

    const authorUser = await User.findById(req.user.id, 'name role');
    task.comments.push({
      author: req.user.id,
      authorName: authorUser?.name || 'Member',
      authorRole: authorUser?.role || req.user.role,
      text: text.trim(),
      createdAt: new Date()
    });
    await task.save();

    await Activity.create({
      user: req.user.id,
      action: 'task_comment',
      task: task._id,
      details: `Commented on "${task.title}"`
    });

    const recipients = new Set(getAssigneeIds(task));
    if (task.createdBy) recipients.add(task.createdBy.toString());
    recipients.delete(String(req.user.id));

    for (const recipientId of recipients) {
      const alert = await Alert.create({
        task: task._id,
        user: recipientId,
        type: 'approaching',
        message: `${authorUser?.name || 'Collaborator'} commented on "${task.title}".`
      });
      emitToUser(recipientId, 'alert:new', alert);
    }

    const populated = await populateTask(Task.findById(task._id));
    const score = calculatePriorityScore(populated);
    const result = { ...populated.toObject(), priorityScore: score, scoreLabel: getScoreLabel(score) };
    emitToTaskParticipants(task, 'task:updated', result);

    res.json(result);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// AI Review / Deliverable Quality Evaluation
router.post('/:id/ai-review', auth, async (req, res) => {
  try {
    const task = await Task.findById(req.params.id);
    if (!task) return res.status(404).json({ message: 'Task not found' });
    if (!(await canModifyTask(task, req.user))) return res.status(403).json({ message: 'Not authorized' });

    const clientApiKey = req.headers['x-gemini-key'] || req.body.apiKey || process.env.GEMINI_API_KEY;
    const totalSubs = task.subtasks.length;
    const completedSubs = task.subtasks.filter(s => s.completed).length;
    const hasAttachments = task.attachments.length > 0;

    let reviewResult = null;

    if (clientApiKey) {
      try {
        const prompt = `You are a strict, constructive academic project evaluator. Evaluate this completed or in-progress student milestone:
Title: "${task.title}"
Description: "${task.description || 'N/A'}"
Subtasks Completed: ${completedSubs} out of ${totalSubs}
Deliverables/Attachments: ${task.attachments.map(a => a.name + ' (' + a.fileType + ')').join(', ') || 'None attached'}
Student Submission Notes: "${task.submissionNotes || 'No submission notes provided.'}"
Current Task Status: "${task.status}"

Respond with ONLY valid JSON with this structure:
{
  "score": 88,
  "feedback": "Comprehensive summary of work done and constructive critique for student improvement.",
  "strengths": ["Clear milestone execution"],
  "improvements": ["Add automated verification in submission notes"]
}`;

        const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${clientApiKey}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { responseMimeType: 'application/json' }
          })
        });

        if (response.ok) {
          const data = await response.json();
          const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
          if (text) {
            const parsed = JSON.parse(text);
            reviewResult = {
              score: parsed.score || 85,
              feedback: parsed.feedback + (parsed.strengths ? ` Strengths: ${parsed.strengths.join(', ')}.` : '') + (parsed.improvements ? ` Areas to polish: ${parsed.improvements.join(', ')}.` : ''),
              analyzedAt: new Date()
            };
          }
        }
      } catch (geminiErr) {
        console.warn('Gemini review API failed, falling back to smart academic evaluator:', geminiErr.message);
      }
    }

    if (!reviewResult) {
      let calculatedScore = 60;
      const feedbackPoints = [];

      if (totalSubs > 0) {
        const subRatio = completedSubs / totalSubs;
        calculatedScore += Math.round(subRatio * 20);
        feedbackPoints.push(`Milestone Progress: ${completedSubs}/${totalSubs} subtasks verified.`);
      } else {
        calculatedScore += 10;
      }

      if (hasAttachments) {
        calculatedScore += 15;
        feedbackPoints.push(`Deliverable Artifacts: ${task.attachments.length} submission file(s)/link(s) attached.`);
      } else {
        feedbackPoints.push('Deliverable Artifacts: No formal project artifacts attached yet.');
      }

      if (task.submissionNotes && task.submissionNotes.trim().length > 15) {
        calculatedScore += 5;
        feedbackPoints.push('Documentation: Student provided submission rationale notes.');
      }

      if (task.status === 'done') {
        calculatedScore = Math.min(100, calculatedScore + 5);
      }

      calculatedScore = Math.min(98, Math.max(50, calculatedScore));

      reviewResult = {
        score: calculatedScore,
        feedback: feedbackPoints.join(' ') + (calculatedScore >= 80
          ? ' Excellent academic progress; ready for mentor sign-off.'
          : ' Good foundation; recommend completing remaining subtasks and attaching formal verification artifacts before final evaluation.'),
        analyzedAt: new Date()
      };
    }

    task.aiReview = reviewResult;
    await task.save();

    await Activity.create({
      user: req.user.id,
      action: 'ai_review_generated',
      task: task._id,
      details: `Generated AI evaluation for "${task.title}" (Score: ${reviewResult.score}/100)`
    });

    const populated = await populateTask(Task.findById(task._id));
    const score = calculatePriorityScore(populated);
    const result = { ...populated.toObject(), priorityScore: score, scoreLabel: getScoreLabel(score) };

    emitToTaskParticipants(task, 'task:updated', result);
    res.json(result);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Automated Deadline Reminders & Alerts Trigger (Scoped to mentor's groups/tasks)
router.post('/run-reminders', auth, requireMentor, async (req, res) => {
  try {
    const now = new Date();
    const next24h = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const myGroups = await Team.find({ manager: req.user.id }, '_id');
    const myGroupIds = myGroups.map(g => g._id);

    const urgentTasks = await Task.find({
      deadline: { $lte: next24h },
      status: { $ne: 'done' },
      $or: [{ team: { $in: myGroupIds } }, { createdBy: req.user.id }]
    })
      .populate('assignedTo', 'name email')
      .populate('assignees', 'name email');

    let createdAlerts = 0;
    const sentTo = [];

    for (const task of urgentTasks) {
      const members = [];
      const seenMemberIds = new Set();
      for (const member of [task.assignedTo, ...(task.assignees || [])]) {
        if (member?._id && !seenMemberIds.has(String(member._id))) {
          seenMemberIds.add(String(member._id));
          members.push(member);
        }
      }
      if (members.length === 0) continue;

      const isOverdue = new Date(task.deadline) < now;
      const type = isOverdue ? 'overdue' : 'approaching';
      const msg = isOverdue
        ? `Task "${task.title}" is overdue!`
        : `Task "${task.title}" is due within 24 hours!`;

      for (const member of members) {
        const existing = await Alert.findOne({
          task: task._id,
          user: member._id,
          type,
          read: false
        });

        if (!existing) {
          const alert = await Alert.create({
            task: task._id,
            user: member._id,
            type,
            message: msg
          });
          createdAlerts++;

          emitToUser(member._id, 'alert:new', alert);

          if (member.email) {
            sendDeadlineReminderEmail(member.email, member.name, task.title, task.deadline)
              .catch(e => console.error('Reminder email send error:', e.message));
            sentTo.push(member.name);
          }
        }
      }
    }

    res.json({
      success: true,
      scanned: urgentTasks.length,
      createdAlerts,
      notifiedUsers: sentTo
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Get unread alerts for user
router.get('/alerts', auth, async (req, res) => {
  try {
    const alerts = await Alert.find({ user: req.user.id, read: false })
      .populate('task', 'title deadline')
      .sort({ createdAt: -1 });
    res.json(alerts);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Mark all alerts read
router.put('/alerts/read-all', auth, async (req, res) => {
  try {
    await Alert.updateMany({ user: req.user.id, read: false }, { read: true });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Mark single alert read (scoped to owner)
router.put('/alerts/:id/read', auth, async (req, res) => {
  try {
    await Alert.findOneAndUpdate({ _id: req.params.id, user: req.user.id }, { read: true });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
