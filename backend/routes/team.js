const router = require('express').Router();
const bcrypt = require('bcryptjs');
const rateLimit = require('express-rate-limit');
const auth = require('../middleware/auth');
const { requireMentor } = require('../middleware/roles');
const Team = require('../models/Team');
const User = require('../models/User');
const Task = require('../models/Task');
const Alert = require('../models/Alert');
const Activity = require('../models/Activity');
const { calculatePriorityScore, getScoreLabel } = require('../utils/priorityEngine');
const { generateUniqueJoinCode } = require('../utils/joinCode');
const { sendTeamAddEmail } = require('../utils/emailService');
const { emitToUser, emitToMentors } = require('../utils/socket');

const joinLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 25,
  message: { message: 'Too many join code attempts. Please wait a few minutes.' }
});

const searchLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: { message: 'Too many student lookup attempts. Please wait a few minutes.' }
});

// =========================================================================
// STUDENT / AUTHENTICATED CLASSROOM ROUTES (All logged-in users)
// =========================================================================

// List groups logged-in student has joined or requested to join
router.get('/my-groups', auth, async (req, res) => {
  try {
    const [joinedGroups, pendingGroups] = await Promise.all([
      Team.find({ members: req.user.id, isArchived: { $ne: true } })
        .populate('manager', 'name email role')
        .sort({ createdAt: -1 }),
      Team.find({ 'pendingRequests.user': req.user.id, isArchived: { $ne: true } })
        .populate('manager', 'name email role')
        .sort({ createdAt: -1 })
    ]);

    const joinedIds = joinedGroups.map(g => g._id);
    const groupTasks = await Task.find({ team: { $in: joinedIds }, assignedTo: req.user.id }, 'team status');

    const joined = joinedGroups.map(g => {
      const gid = g._id.toString();
      const tasksForGroup = groupTasks.filter(t => t.team?.toString() === gid);
      const pendingTasks = tasksForGroup.filter(t => t.status !== 'done').length;
      return {
        _id: g._id,
        name: g.name,
        subject: g.subject,
        semester: g.semester,
        description: g.description,
        joinCode: g.joinCode,
        joinMode: g.joinMode,
        allowStudentTasks: Boolean(g.allowStudentTasks),
        manager: g.manager,
        membersCount: g.members?.length || 0,
        myPendingTasks: pendingTasks,
        myTotalTasks: tasksForGroup.length
      };
    });

    const pending = pendingGroups.map(g => {
      const reqEntry = (g.pendingRequests || []).find(r => r.user?.toString() === req.user.id);
      return {
        _id: g._id,
        name: g.name,
        subject: g.subject,
        semester: g.semester,
        manager: g.manager,
        requestedAt: reqEntry?.requestedAt || g.updatedAt
      };
    });

    res.json({ joined, pending });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Join a Classroom group using faculty-shared code (auto-join or pending approval)
router.post('/join', auth, joinLimiter, async (req, res) => {
  try {
    const rawCode = req.body.joinCode;
    if (!rawCode || typeof rawCode !== 'string' || !rawCode.trim()) {
      return res.status(400).json({ message: 'Group join code is required' });
    }
    const cleanCode = rawCode.trim().toUpperCase();

    const group = await Team.findOne({ joinCode: cleanCode }).populate('manager', 'name email role');
    if (!group) {
      return res.status(404).json({ message: 'No group found with that join code' });
    }
    if (group.isArchived) {
      return res.status(403).json({ message: 'This group has been archived and is no longer accepting members' });
    }
    if (!group.joinCodeEnabled) {
      return res.status(403).json({ message: 'Joining by code is currently locked for this group' });
    }
    if (group.manager?._id?.toString() === req.user.id) {
      return res.status(400).json({ message: 'You are the supervising faculty manager of this group' });
    }
    if (group.members.some(m => m.toString() === req.user.id)) {
      return res.status(400).json({ message: `You are already a member of "${group.name}"` });
    }

    const joiningUser = await User.findById(req.user.id, 'name email');

    if (group.joinMode === 'approval') {
      const alreadyPending = (group.pendingRequests || []).some(r => r.user?.toString() === req.user.id);
      if (alreadyPending) {
        return res.status(400).json({ message: `Join request for "${group.name}" is already pending faculty approval` });
      }
      group.pendingRequests.push({ user: req.user.id, requestedAt: new Date() });
      await group.save();

      await Activity.create({
        user: req.user.id,
        action: 'join_requested',
        targetUser: group.manager?._id,
        details: `${joiningUser?.name || 'Student'} requested to join "${group.name}"`
      });

      if (group.manager?._id) {
        const alert = await Alert.create({
          user: group.manager._id,
          type: 'approaching',
          message: `${joiningUser?.name || 'A student'} requested to join group "${group.name}".`
        });
        emitToUser(group.manager._id, 'alert:new', alert);
        emitToUser(group.manager._id, 'activity:new', { details: `Join request for ${group.name}` });
      }

      return res.json({
        status: 'pending',
        message: `Request sent to ${group.manager?.name || 'faculty mentor'} for "${group.name}".`,
        group: { _id: group._id, name: group.name, subject: group.subject }
      });
    }

    // Auto-join path
    group.members.push(req.user.id);
    group.pendingRequests = (group.pendingRequests || []).filter(r => r.user?.toString() !== req.user.id);
    await group.save();

    await Activity.create({
      user: req.user.id,
      action: 'member_joined',
      targetUser: group.manager?._id,
      details: `${joiningUser?.name || 'Student'} joined "${group.name}" via code`
    });

    if (group.manager?._id) {
      const alert = await Alert.create({
        user: group.manager._id,
        type: 'completed',
        message: `${joiningUser?.name || 'A student'} joined your group "${group.name}".`
      });
      emitToUser(group.manager._id, 'alert:new', alert);
      emitToUser(group.manager._id, 'activity:new', { details: `${joiningUser?.name} joined ${group.name}` });
    }

    return res.json({
      status: 'joined',
      message: `Joined "${group.name}" successfully.`,
      group: { _id: group._id, name: group.name, subject: group.subject }
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Leave a Classroom group cleanly
router.post('/:teamId/leave', auth, async (req, res) => {
  try {
    const group = await Team.findById(req.params.teamId);
    if (!group) return res.status(404).json({ message: 'Group not found' });

    const wasMember = group.members.some(m => m.toString() === req.user.id);
    const wasPending = (group.pendingRequests || []).some(r => r.user?.toString() === req.user.id);
    if (!wasMember && !wasPending) {
      return res.status(400).json({ message: 'You are not part of this group' });
    }

    group.members = group.members.filter(m => m.toString() !== req.user.id);
    group.pendingRequests = (group.pendingRequests || []).filter(r => r.user?.toString() !== req.user.id);
    await group.save();

    const u = await User.findById(req.user.id, 'name');
    await Activity.create({
      user: req.user.id,
      action: 'member_left',
      details: `${u?.name || 'Member'} left group "${group.name}"`
    });

    if (group.manager) {
      emitToUser(group.manager, 'activity:new', { details: `Member left ${group.name}` });
    }

    res.json({ message: `Left "${group.name}" cleanly.` });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// =========================================================================
// MENTOR / SUBJECT TEACHER GROUP MANAGEMENT ROUTES
// =========================================================================
router.use(auth, requireMentor);

// Helper: find one group owned by logged-in mentor (or primary active group fallback)
async function resolveMentorGroup(managerId, teamId) {
  if (teamId) {
    return Team.findOne({ _id: teamId, manager: managerId });
  }
  return Team.findOne({ manager: managerId, isArchived: { $ne: true } }).sort({ createdAt: 1 });
}

// Get all groups owned by mentor (+ backward-compatible flattened members array)
router.get(['/', '/groups'], async (req, res) => {
  try {
    const includeArchived = req.query.includeArchived === 'true';
    const filter = { manager: req.user.id };
    if (!includeArchived) filter.isArchived = { $ne: true };

    const groups = await Team.find(filter)
      .populate('members', 'name email role')
      .populate('pendingRequests.user', 'name email role')
      .sort({ createdAt: 1 });

    // Flatten unique supervised members for legacy callers
    const memberMap = new Map();
    for (const g of groups) {
      for (const m of (g.members || [])) {
        if (m?._id && !memberMap.has(m._id.toString())) {
          memberMap.set(m._id.toString(), m);
        }
      }
    }

    res.json({
      groups,
      members: Array.from(memberMap.values())
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Create a new Classroom group with unique joinCode
router.post('/groups', async (req, res) => {
  try {
    const { name, subject, semester, description, joinMode, allowStudentTasks } = req.body;
    if (!name || !name.trim()) {
      return res.status(400).json({ message: 'Group name is required' });
    }

    const joinCode = await generateUniqueJoinCode();
    const group = await Team.create({
      name: name.trim(),
      subject: subject ? subject.trim() : '',
      semester: semester ? semester.trim() : '',
      description: description ? description.trim() : '',
      manager: req.user.id,
      joinCode,
      joinCodeEnabled: true,
      joinMode: joinMode === 'approval' ? 'approval' : 'auto',
      allowStudentTasks: Boolean(allowStudentTasks),
      members: [],
      pendingRequests: []
    });

    await Activity.create({
      user: req.user.id,
      action: 'group_created',
      details: `Created group "${group.name}" (Code: ${joinCode})`
    });

    emitToMentors('activity:new', { details: `Created group ${group.name}` });
    res.status(201).json(group);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Update Classroom group settings (name, joinMode, joinCodeEnabled, isArchived)
router.put('/groups/:teamId', async (req, res) => {
  try {
    const group = await Team.findOne({ _id: req.params.teamId, manager: req.user.id });
    if (!group) return res.status(404).json({ message: 'Group not found or access denied' });

    const { name, subject, semester, description, joinMode, joinCodeEnabled, allowStudentTasks, isArchived } = req.body;
    if (name !== undefined && name.trim()) group.name = name.trim();
    if (subject !== undefined) group.subject = subject.trim();
    if (semester !== undefined) group.semester = semester.trim();
    if (description !== undefined) group.description = description.trim();
    if (joinMode === 'auto' || joinMode === 'approval') group.joinMode = joinMode;
    if (joinCodeEnabled !== undefined) group.joinCodeEnabled = Boolean(joinCodeEnabled);
    if (allowStudentTasks !== undefined) group.allowStudentTasks = Boolean(allowStudentTasks);
    if (isArchived !== undefined) group.isArchived = Boolean(isArchived);

    await group.save();
    const populated = await Team.findById(group._id)
      .populate('members', 'name email role')
      .populate('pendingRequests.user', 'name email role');
    res.json(populated);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Regenerate unique join code for a Classroom group
router.post('/groups/:teamId/regenerate-code', async (req, res) => {
  try {
    const group = await Team.findOne({ _id: req.params.teamId, manager: req.user.id });
    if (!group) return res.status(404).json({ message: 'Group not found or access denied' });

    group.joinCode = await generateUniqueJoinCode();
    group.joinCodeEnabled = true;
    await group.save();

    await Activity.create({
      user: req.user.id,
      action: 'join_code_rotated',
      details: `Regenerated join code for "${group.name}"`
    });

    res.json({ joinCode: group.joinCode, joinCodeEnabled: group.joinCodeEnabled });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Delete a managed group (unlinks group tasks safely instead of deleting student history)
router.delete('/groups/:teamId', async (req, res) => {
  try {
    const group = await Team.findOne({ _id: req.params.teamId, manager: req.user.id });
    if (!group) return res.status(404).json({ message: 'Group not found or access denied' });

    await Team.findByIdAndDelete(group._id);
    await Task.updateMany({ team: group._id }, { $set: { team: null } });

    await Activity.create({
      user: req.user.id,
      action: 'group_deleted',
      details: `Deleted group "${group.name}"`
    });

    res.json({ message: `Deleted "${group.name}" cleanly.` });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Approve or reject a pending student join request
router.post('/groups/:teamId/requests/:userId/respond', async (req, res) => {
  try {
    const { action } = req.body; // 'approve' | 'reject'
    const group = await Team.findOne({ _id: req.params.teamId, manager: req.user.id });
    if (!group) return res.status(404).json({ message: 'Group not found or access denied' });

    const reqExists = (group.pendingRequests || []).some(r => r.user?.toString() === req.params.userId);
    if (!reqExists) {
      return res.status(404).json({ message: 'Pending join request not found' });
    }

    group.pendingRequests = group.pendingRequests.filter(r => r.user?.toString() !== req.params.userId);

    const student = await User.findById(req.params.userId, 'name email');
    if (action === 'approve') {
      if (!group.members.some(m => m.toString() === req.params.userId)) {
        group.members.push(req.params.userId);
      }
      await group.save();

      await Activity.create({
        user: req.user.id,
        action: 'join_approved',
        targetUser: req.params.userId,
        details: `Approved ${student?.name || 'student'} into "${group.name}"`
      });

      const alert = await Alert.create({
        user: req.params.userId,
        type: 'completed',
        message: `Your request to join "${group.name}" was approved.`
      });
      emitToUser(req.params.userId, 'alert:new', alert);
      emitToUser(req.params.userId, 'task:created', { title: `Joined ${group.name}` });
    } else {
      await group.save();
      await Activity.create({
        user: req.user.id,
        action: 'join_rejected',
        targetUser: req.params.userId,
        details: `Declined join request from ${student?.name || 'student'} for "${group.name}"`
      });
    }

    const updated = await Team.findById(group._id)
      .populate('members', 'name email role')
      .populate('pendingRequests.user', 'name email role');
    res.json(updated);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Approve all pending requests for a group
router.post('/groups/:teamId/requests/approve-all', async (req, res) => {
  try {
    const group = await Team.findOne({ _id: req.params.teamId, manager: req.user.id });
    if (!group) return res.status(404).json({ message: 'Group not found' });

    const pendingIds = (group.pendingRequests || []).map(r => r.user.toString());
    for (const uid of pendingIds) {
      if (!group.members.some(m => m.toString() === uid)) {
        group.members.push(uid);
      }
      const alert = await Alert.create({
        user: uid,
        type: 'completed',
        message: `Your request to join "${group.name}" was approved.`
      });
      emitToUser(uid, 'alert:new', alert);
    }
    group.pendingRequests = [];
    await group.save();

    const updated = await Team.findById(group._id)
      .populate('members', 'name email role')
      .populate('pendingRequests.user', 'name email role');
    res.json(updated);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Privacy-scoped member directory: members inside THIS mentor's groups (or selected ?teamId=)
router.get('/all-members', async (req, res) => {
  try {
    const teamFilter = { manager: req.user.id };
    if (req.query.teamId) teamFilter._id = req.query.teamId;

    const myGroups = await Team.find(teamFilter);
    const groupIds = myGroups.map(g => g._id);
    const groupMemberIds = [...new Set(myGroups.flatMap(g => (g.members || []).map(m => m.toString())))];

    const tasks = await Task.find({
      $or: [
        { team: { $in: groupIds } },
        { createdBy: req.user.id, taskType: { $ne: 'personal' } }
      ]
    }, 'assignedTo status deadline team');

    const assignedIds = tasks.filter(t => t.assignedTo).map(t => t.assignedTo.toString());
    const visibleIds = [...new Set([...groupMemberIds, ...assignedIds])];

    const users = await User.find({ _id: { $in: visibleIds } }, 'name email role createdAt').sort({ name: 1 });
    const now = new Date();

    const directory = users.map(u => {
      const uid = u._id.toString();
      const userTasks = tasks.filter(t => t.assignedTo?.toString() === uid);
      const completed = userTasks.filter(t => t.status === 'done').length;
      const pending = userTasks.length - completed;
      const overdue = userTasks.filter(t => t.status !== 'done' && new Date(t.deadline) < now).length;
      const memberGroups = myGroups
        .filter(g => (g.members || []).some(m => m.toString() === uid))
        .map(g => ({ _id: g._id, name: g.name }));

      return {
        ...u.toObject(),
        inMyTeam: groupMemberIds.includes(uid),
        groups: memberGroups,
        stats: { total: userTasks.length, completed, pending, overdue }
      };
    });

    res.json(directory);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Search registered student by exact email (rate-limited, no global directory exposure)
router.get('/search', searchLimiter, async (req, res) => {
  try {
    const { email } = req.query;
    if (!email) return res.status(400).json({ message: 'Email required' });
    const user = await User.findOne({
      email: email.toLowerCase().trim(),
      role: 'team_member'
    }, 'name email role');
    if (!user) return res.status(404).json({ message: 'Student account not found for that email' });
    res.json(user);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Add existing registered member to a managed group (creates default group if mentor has none)
router.post('/add', async (req, res) => {
  try {
    const { memberId, teamId } = req.body;
    const member = await User.findById(memberId);
    if (!member) {
      return res.status(404).json({ message: 'Member not found' });
    }

    let group = await resolveMentorGroup(req.user.id, teamId);
    if (!group) {
      if (teamId) return res.status(404).json({ message: 'Target group not found' });
      group = await Team.create({
        name: 'Supervised Group',
        manager: req.user.id,
        joinCode: await generateUniqueJoinCode(),
        joinMode: 'auto',
        members: []
      });
    }

    if (group.members.some(m => m.toString() === memberId.toString())) {
      return res.status(400).json({ message: `Member is already in "${group.name}"` });
    }
    group.members.push(memberId);
    group.pendingRequests = (group.pendingRequests || []).filter(r => r.user?.toString() !== memberId.toString());
    await group.save();

    await Activity.create({
      user: req.user.id,
      action: 'member_added',
      targetUser: memberId,
      details: `Added ${member.name} (${member.email}) to "${group.name}"`
    });

    const manager = await User.findById(req.user.id, 'name');
    if (member.email) {
      sendTeamAddEmail(member.email, member.name, manager?.name || 'Mentor').catch(e => console.error('Team email error:', e.message));
    }

    emitToUser(memberId, 'alert:new', {
      _id: `team_${Date.now()}`,
      type: 'completed',
      message: `You were added to "${group.name}" by ${manager?.name || 'your mentor'}.`,
      read: false,
      createdAt: new Date()
    });
    emitToMentors('activity:new', { details: `Added ${member.name} to ${group.name}` });

    const updated = await Team.findById(group._id)
      .populate('members', 'name email role')
      .populate('pendingRequests.user', 'name email role');
    res.json(updated);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Direct student creation & onboarding into a managed group
router.post('/create-member', async (req, res) => {
  try {
    const { name, email, password, teamId } = req.body;
    if (!name || !email) {
      return res.status(400).json({ message: 'Name and email are required' });
    }
    if (!password || password.length < 6) {
      return res.status(400).json({ message: 'Initial password must be at least 6 characters' });
    }
    const cleanEmail = email.toLowerCase().trim();

    let user = await User.findOne({ email: cleanEmail });
    if (user) {
      if (user.role !== 'team_member') {
        return res.status(400).json({ message: 'This email is already registered with an elevated role' });
      }
    } else {
      const hashed = await bcrypt.hash(password, 10);
      user = await User.create({
        name: name.trim(),
        email: cleanEmail,
        password: hashed,
        role: 'team_member'
      });
    }

    let group = await resolveMentorGroup(req.user.id, teamId);
    if (!group) {
      if (teamId) return res.status(404).json({ message: 'Target group not found' });
      group = await Team.create({
        name: 'Supervised Group',
        manager: req.user.id,
        joinCode: await generateUniqueJoinCode(),
        joinMode: 'auto',
        members: []
      });
    }

    if (!group.members.some(m => m.toString() === user._id.toString())) {
      group.members.push(user._id);
      await group.save();
    }

    await Activity.create({
      user: req.user.id,
      action: 'member_added',
      targetUser: user._id,
      details: `Onboarded ${user.name} (${cleanEmail}) into "${group.name}"`
    });

    const manager = await User.findById(req.user.id, 'name');
    sendTeamAddEmail(cleanEmail, user.name, manager?.name || 'Mentor').catch(e => console.error('Team email error:', e.message));
    emitToMentors('activity:new', { details: `Onboarded ${user.name}` });

    const updated = await Team.findById(group._id)
      .populate('members', 'name email role')
      .populate('pendingRequests.user', 'name email role');
    res.json(updated);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Remove member from specific group (?teamId=) or mentor's primary group
router.delete('/remove/:memberId', async (req, res) => {
  try {
    const teamId = req.query.teamId;
    const member = await User.findById(req.params.memberId, 'name');

    if (teamId) {
      const group = await Team.findOne({ _id: teamId, manager: req.user.id });
      if (!group) return res.status(404).json({ message: 'Group not found' });
      group.members = group.members.filter(m => m.toString() !== req.params.memberId);
      await group.save();
      await Activity.create({
        user: req.user.id,
        action: 'member_removed',
        targetUser: req.params.memberId,
        details: `Removed ${member?.name || 'student'} from "${group.name}"`
      });
    } else {
      const groups = await Team.find({ manager: req.user.id, members: req.params.memberId });
      for (const g of groups) {
        g.members = g.members.filter(m => m.toString() !== req.params.memberId);
        await g.save();
      }
      await Activity.create({
        user: req.user.id,
        action: 'member_removed',
        targetUser: req.params.memberId,
        details: `Removed ${member?.name || 'student'} from supervised group(s)`
      });
    }

    emitToMentors('activity:new', { details: `Removed ${member?.name || 'student'} from team` });
    res.json({ message: 'Member removed from group cleanly' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Get individual member profile & scoped task metrics
router.get('/member/:memberId', async (req, res) => {
  try {
    const member = await User.findById(req.params.memberId, 'name email role createdAt');
    if (!member) return res.status(404).json({ message: 'Member not found' });

    const myGroups = await Team.find({ manager: req.user.id });
    const myGroupIds = myGroups.map(g => g._id);

    const tasks = await Task.find({
      assignedTo: req.params.memberId,
      $or: [
        { team: { $in: myGroupIds } },
        { createdBy: req.user.id, taskType: { $ne: 'personal' } }
      ]
    })
      .sort({ priorityScore: -1 })
      .populate('createdBy', 'name role')
      .populate('assignedTo', 'name email role')
      .populate('team', 'name subject');

    const formattedTasks = tasks.map(t => {
      const score = calculatePriorityScore(t);
      return { ...t.toObject(), priorityScore: score, scoreLabel: getScoreLabel(score) };
    });

    const now = new Date();
    const pending = formattedTasks.filter(t => t.status !== 'done');
    const done = formattedTasks.filter(t => t.status === 'done');
    const overdue = pending.filter(t => new Date(t.deadline) < now);
    const critical = pending.filter(t => t.priorityScore >= 8);

    res.json({
      member,
      tasks: formattedTasks,
      stats: {
        total: formattedTasks.length,
        pending: pending.length,
        done: done.length,
        completed: done.length,
        overdue: overdue.length,
        critical: critical.length,
        completionRate: formattedTasks.length > 0 ? Math.round((done.length / formattedTasks.length) * 100) : 0
      }
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Get recent activities scoped to mentor's supervised actions & groups
router.get('/activities', async (req, res) => {
  try {
    const myGroups = await Team.find({ manager: req.user.id });
    const groupIds = myGroups.map(g => g._id);
    const groupTasks = await Task.find({
      $or: [{ team: { $in: groupIds } }, { createdBy: req.user.id }]
    }, '_id');
    const taskIds = groupTasks.map(t => t._id);

    const activities = await Activity.find({
      $or: [{ user: req.user.id }, { task: { $in: taskIds } }]
    })
      .sort({ createdAt: -1 })
      .limit(30)
      .populate('user', 'name role')
      .populate('targetUser', 'name')
      .populate('task', 'title');
    res.json(activities);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
