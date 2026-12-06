const router = require('express').Router();
const path = require('path');
const fs = require('fs');
const bcrypt = require('bcryptjs');
const auth = require('../middleware/auth');
const { requireOwnerAdmin } = require('../middleware/roles');
const User = require('../models/User');
const Team = require('../models/Team');
const Task = require('../models/Task');
const Alert = require('../models/Alert');
const Activity = require('../models/Activity');
const { seedDemoIfEmpty, ensureOwnerAdmin } = require('../utils/seedDemo');
const {
  deleteStoredFile,
  listLocalUploads,
  pruneAllStoredFiles,
} = require('../utils/fileStorage');

// Enforce POST-only semantics and non-cached responses across entire Admin Console API
router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    return res.status(405).json({ message: 'Owner Admin API accepts POST requests only.' });
  }
  next();
});

router.use(auth, requireOwnerAdmin);

async function verifyOwnerPassword(ownerId, candidatePassword) {
  if (!candidatePassword || typeof candidatePassword !== 'string') return false;
  const owner = await User.findById(ownerId, 'password');
  if (!owner || !owner.password) return false;
  return bcrypt.compare(candidatePassword, owner.password);
}

function removeTaskAttachmentFiles(tasks) {
  let removed = 0;
  for (const t of tasks) {
    for (const att of (t.attachments || [])) {
      if (att.fileType !== 'link' && att.url?.startsWith('/uploads/')) {
        if (deleteStoredFile(att.url)) removed++;
      }
    }
  }
  return removed;
}

async function getUploadInventory() {
  const diskFiles = listLocalUploads();
  if (diskFiles.length === 0) {
    return { files: [], totalBytes: 0, orphanCount: 0 };
  }

  const tasksWithAtt = await Task.find({ 'attachments.0': { $exists: true } }, 'title attachments');
  const linkedMap = new Map();
  for (const t of tasksWithAtt) {
    for (const att of (t.attachments || [])) {
      if (att.url?.startsWith('/uploads/')) {
        linkedMap.set(path.basename(att.url), t.title);
      }
    }
  }

  let totalBytes = 0;
  let orphanCount = 0;
  const files = diskFiles.map((entry) => {
    totalBytes += entry.sizeBytes;
    const linkedTaskTitle = linkedMap.get(entry.filename) || null;
    const isOrphan = !linkedTaskTitle;
    if (isOrphan) orphanCount++;
    return {
      filename: entry.filename,
      sizeBytes: entry.sizeBytes,
      isOrphan,
      linkedTaskTitle,
      modifiedAt: entry.modifiedAt
    };
  }).sort((a, b) => new Date(b.modifiedAt) - new Date(a.modifiedAt));

  return { files, totalBytes, orphanCount };
}

// POST /api/admin/overview - Global system health & counts
router.post('/overview', async (req, res) => {
  try {
    const [
      totalUsers,
      studentsCount,
      mentorsCount,
      teachersCount,
      groupsCount,
      tasksCount,
      overdueCount,
      alertsCount,
      activitiesCount,
      uploadInfo,
      recentActivities
    ] = await Promise.all([
      User.countDocuments({ role: { $ne: 'admin' } }),
      User.countDocuments({ role: 'team_member' }),
      User.countDocuments({ role: 'faculty_mentor' }),
      User.countDocuments({ role: 'subject_teacher' }),
      Team.countDocuments(),
      Task.countDocuments(),
      Task.countDocuments({ deadline: { $lt: new Date() }, status: { $ne: 'done' } }),
      Alert.countDocuments(),
      Activity.countDocuments(),
      getUploadInventory(),
      Activity.find()
        .sort({ createdAt: -1 })
        .limit(20)
        .populate('user', 'name email role')
        .populate('targetUser', 'name')
        .populate('task', 'title')
    ]);

    res.json({
      ownerEmail: req.ownerAdmin.email,
      counts: {
        users: totalUsers,
        students: studentsCount,
        educators: mentorsCount + teachersCount,
        groups: groupsCount,
        tasks: tasksCount,
        overdueTasks: overdueCount,
        alerts: alertsCount,
        activities: activitiesCount,
        uploadFiles: uploadInfo.files.length,
        orphanFiles: uploadInfo.orphanCount,
        uploadBytes: uploadInfo.totalBytes
      },
      recentActivities
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// POST /api/admin/users/list - List platform accounts with task/group summary
router.post('/users/list', async (req, res) => {
  try {
    const { search = '', role = 'all' } = req.body || {};
    const query = {};
    if (role !== 'all' && ['team_member', 'faculty_mentor', 'subject_teacher', 'admin'].includes(role)) {
      query.role = role;
    }
    if (search.trim()) {
      const escaped = search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escaped, 'i');
      query.$or = [{ name: regex }, { email: regex }];
    }

    const users = await User.find(query, 'name email role createdAt').sort({ createdAt: -1 }).lean();
    const userIds = users.map(u => u._id);

    const [taskCounts, teamDocs] = await Promise.all([
      Task.aggregate([
        { $match: { assignedTo: { $in: userIds } } },
        { $group: { _id: '$assignedTo', count: { $sum: 1 } } }
      ]),
      Team.find({}, 'manager members').lean()
    ]);

    const taskCountMap = new Map(taskCounts.map(r => [r._id.toString(), r.count]));
    const payload = users.map(u => {
      const uid = u._id.toString();
      const managedCount = teamDocs.filter(g => g.manager?.toString() === uid).length;
      const joinedCount = teamDocs.filter(g => (g.members || []).some(m => m.toString() === uid)).length;
      return {
        ...u,
        assignedTasksCount: taskCountMap.get(uid) || 0,
        managedGroupsCount: managedCount,
        joinedGroupsCount: joinedCount,
        isOwner: uid === req.ownerAdmin._id.toString()
      };
    });

    res.json({ users: payload });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// POST /api/admin/users/role - Adjust a non-owner account's role safely
router.post('/users/role', async (req, res) => {
  try {
    const { userId, role } = req.body || {};
    if (!userId || !['team_member', 'faculty_mentor', 'subject_teacher'].includes(role)) {
      return res.status(400).json({ message: 'Valid userId and target academic role are required.' });
    }
    if (String(userId) === req.ownerAdmin._id.toString()) {
      return res.status(400).json({ message: 'Cannot modify the Owner Admin role.' });
    }

    const updated = await User.findByIdAndUpdate(
      userId,
      { role },
      { new: true, select: 'name email role createdAt' }
    );
    if (!updated) return res.status(404).json({ message: 'User account not found.' });

    await Activity.create({
      user: req.ownerAdmin._id,
      action: 'admin_role_change',
      targetUser: updated._id,
      details: `Owner changed role of ${updated.name} (${updated.email}) to ${role}`
    });

    res.json({ user: updated });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// POST /api/admin/users/delete - Password-verified cascade deletion of a user account
router.post('/users/delete', async (req, res) => {
  try {
    const { userId, adminPassword } = req.body || {};
    if (!userId) return res.status(400).json({ message: 'Target userId is required.' });
    if (!(await verifyOwnerPassword(req.ownerAdmin._id, adminPassword))) {
      return res.status(403).json({ message: 'Invalid Owner Admin password.' });
    }
    if (String(userId) === req.ownerAdmin._id.toString()) {
      return res.status(400).json({ message: 'Cannot delete the active Owner Admin account.' });
    }

    const target = await User.findById(userId, 'name email role');
    if (!target) return res.status(404).json({ message: 'User account not found.' });

    // Remove managed groups & tasks in those groups
    const managedGroups = await Team.find({ manager: userId }, '_id');
    const managedGroupIds = managedGroups.map(g => g._id);

    const relatedTasks = await Task.find({
      $or: [
        { assignedTo: userId },
        { createdBy: userId },
        ...(managedGroupIds.length > 0 ? [{ team: { $in: managedGroupIds } }] : [])
      ]
    });
    const relatedTaskIds = relatedTasks.map(t => t._id);
    const removedFiles = removeTaskAttachmentFiles(relatedTasks);

    if (relatedTaskIds.length > 0) {
      await Task.deleteMany({ _id: { $in: relatedTaskIds } });
    }
    if (managedGroupIds.length > 0) {
      await Team.deleteMany({ _id: { $in: managedGroupIds } });
    }

    // Pull user from other Classroom groups & queues
    await Team.updateMany(
      {},
      { $pull: { members: userId, pendingRequests: { user: userId } } }
    );

    await Alert.deleteMany({
      $or: [
        { user: userId },
        ...(relatedTaskIds.length > 0 ? [{ task: { $in: relatedTaskIds } }] : [])
      ]
    });
    await Activity.deleteMany({
      $or: [
        { user: userId },
        { targetUser: userId },
        ...(relatedTaskIds.length > 0 ? [{ task: { $in: relatedTaskIds } }] : [])
      ]
    });

    await User.findByIdAndDelete(userId);

    await Activity.create({
      user: req.ownerAdmin._id,
      action: 'admin_user_deleted',
      details: `Owner removed account ${target.name} (${target.email}) [${relatedTaskIds.length} task(s), ${managedGroupIds.length} group(s), ${removedFiles} file(s)]`
    });

    res.json({
      message: `Account "${target.name}" removed cleanly.`,
      removedTasks: relatedTaskIds.length,
      removedGroups: managedGroupIds.length,
      removedFiles
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// POST /api/admin/groups/list - List all Classroom groups across all faculty
router.post('/groups/list', async (req, res) => {
  try {
    const groups = await Team.find()
      .populate('manager', 'name email role')
      .sort({ createdAt: -1 })
      .lean();

    const taskCounts = await Task.aggregate([
      { $match: { team: { $ne: null } } },
      { $group: { _id: '$team', count: { $sum: 1 } } }
    ]);
    const countMap = new Map(taskCounts.map(c => [c._id.toString(), c.count]));

    const payload = groups.map(g => ({
      ...g,
      membersCount: g.members?.length || 0,
      pendingCount: g.pendingRequests?.length || 0,
      tasksCount: countMap.get(g._id.toString()) || 0
    }));

    res.json({ groups: payload });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// POST /api/admin/groups/delete - Cascade delete any Classroom group
router.post('/groups/delete', async (req, res) => {
  try {
    const { teamId, adminPassword } = req.body || {};
    if (!teamId) return res.status(400).json({ message: 'Target teamId is required.' });
    if (!(await verifyOwnerPassword(req.ownerAdmin._id, adminPassword))) {
      return res.status(403).json({ message: 'Invalid Owner Admin password.' });
    }

    const group = await Team.findById(teamId);
    if (!group) return res.status(404).json({ message: 'Classroom group not found.' });

    const groupTasks = await Task.find({ team: group._id });
    const groupTaskIds = groupTasks.map(t => t._id);
    const removedFiles = removeTaskAttachmentFiles(groupTasks);

    if (groupTaskIds.length > 0) {
      await Task.deleteMany({ _id: { $in: groupTaskIds } });
      await Alert.deleteMany({ task: { $in: groupTaskIds } });
      await Activity.deleteMany({ task: { $in: groupTaskIds } });
    }

    await Team.findByIdAndDelete(group._id);
    await Activity.create({
      user: req.ownerAdmin._id,
      action: 'admin_group_deleted',
      details: `Owner deleted group "${group.name}" (${groupTaskIds.length} task(s), ${removedFiles} file(s))`
    });

    res.json({
      message: `Group "${group.name}" deleted cleanly.`,
      removedTasks: groupTaskIds.length,
      removedFiles
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// POST /api/admin/uploads/list - Inspect Deliverable Vault files & orphan status
router.post('/uploads/list', async (req, res) => {
  try {
    const info = await getUploadInventory();
    res.json(info);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// POST /api/admin/uploads/prune - Clean orphaned files (or specific file with owner password)
router.post('/uploads/prune', async (req, res) => {
  try {
    const { target = 'orphans', filename, adminPassword } = req.body || {};
    if (!(await verifyOwnerPassword(req.ownerAdmin._id, adminPassword))) {
      return res.status(403).json({ message: 'Invalid Owner Admin password.' });
    }

    const info = await getUploadInventory();
    let deleted = 0;

    if (target === 'file' && filename) {
      const cleanName = path.basename(filename);
      if (deleteStoredFile(cleanName)) {
        await Task.updateMany(
          {},
          { $pull: { attachments: { url: `/uploads/${cleanName}` } } }
        );
        deleted = 1;
      }
    } else {
      for (const f of info.files) {
        if (f.isOrphan && deleteStoredFile(f.filename)) {
          deleted++;
        }
      }
    }

    await Activity.create({
      user: req.ownerAdmin._id,
      action: 'admin_uploads_pruned',
      details: `Owner pruned ${deleted} file(s) from Deliverable Vault (${target})`
    });

    res.json({ message: `Removed ${deleted} file(s) from Deliverable Vault.`, deleted });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// POST /api/admin/system/reset - Full workspace database & upload reset (requires password + exact phrase)
router.post('/system/reset', async (req, res) => {
  try {
    const { mode = 'empty_owner_only', confirmPhrase = '', adminPassword } = req.body || {};
    const normalizedPhrase = String(confirmPhrase).trim().toUpperCase().replace(/\s+/g, ' ');
    if (normalizedPhrase !== 'RESET ALL DATA') {
      return res.status(400).json({ message: 'Confirmation phrase must be "RESET ALL DATA".' });
    }
    if (!(await verifyOwnerPassword(req.ownerAdmin._id, adminPassword))) {
      return res.status(403).json({ message: 'Invalid Owner Admin password.' });
    }

    // Remove all disk uploads safely via pluggable fileStorage
    pruneAllStoredFiles();

    // Clear operational collections while preserving the Owner Admin account
    await Promise.all([
      Alert.deleteMany({}),
      Activity.deleteMany({}),
      Task.deleteMany({}),
      Team.deleteMany({}),
      User.deleteMany({ _id: { $ne: req.ownerAdmin._id } })
    ]);

    await ensureOwnerAdmin();
    if (mode === 'clean_seed') {
      await seedDemoIfEmpty({ force: true });
    }

    await Activity.create({
      user: req.ownerAdmin._id,
      action: 'admin_system_reset',
      details: `Owner executed full workspace reset (${mode})`
    });

    res.json({
      message: mode === 'clean_seed'
        ? 'All previous data wiped and fresh demo starter cohort seeded cleanly.'
        : 'All accounts, groups, milestones, alerts, and uploads wiped cleanly (0 operational records remaining).',
      mode
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
