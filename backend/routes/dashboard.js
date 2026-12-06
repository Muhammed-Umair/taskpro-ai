const router = require('express').Router();
const auth = require('../middleware/auth');
const { requireMentor } = require('../middleware/roles');
const Task = require('../models/Task');
const User = require('../models/User');
const Team = require('../models/Team');
const Activity = require('../models/Activity');
const { calculatePriorityScore, getScoreLabel } = require('../utils/priorityEngine');

router.get('/', auth, requireMentor, async (req, res) => {
  try {
    const managerId = req.user.id;
    const requestedTeamId = req.query.teamId;

    // Fetch all active Classroom groups managed by this educator
    const allMyGroups = await Team.find({ manager: managerId, isArchived: { $ne: true } })
      .populate('members', 'name email role')
      .populate('pendingRequests.user', 'name email role')
      .sort({ createdAt: 1 });

    const activeGroups = requestedTeamId
      ? allMyGroups.filter(g => g._id.toString() === requestedTeamId)
      : allMyGroups;

    const selectedGroupIds = activeGroups.map(g => g._id);
    const groupMemberIds = [...new Set(activeGroups.flatMap(g => (g.members || []).map(m => m._id.toString())))];
    const memberSet = new Set(groupMemberIds);

    // Fetch tasks strictly scoped to this mentor's groups / assigned milestones (exclude student personal tasks)
    const taskQuery = requestedTeamId
      ? { team: { $in: selectedGroupIds } }
      : {
          $or: [
            { team: { $in: selectedGroupIds } },
            { createdBy: managerId, taskType: { $ne: 'personal' } }
          ]
        };

    const rawTasks = await Task.find(taskQuery)
      .sort({ priorityScore: -1 })
      .populate('assignedTo', 'name email role')
      .populate('assignees', 'name email role')
      .populate('createdBy', 'name email role')
      .populate('team', 'name subject semester joinCode allowStudentTasks')
      .populate('attachments.uploadedBy', 'name');

    const now = new Date();
    const formattedTasks = rawTasks.map(t => {
      const score = calculatePriorityScore(t);
      return { ...t.toObject(), priorityScore: score, scoreLabel: getScoreLabel(score) };
    });

    const assignedUserIds = formattedTasks.flatMap(t => {
      const ids = [];
      if (t.assignedTo?._id) ids.push(t.assignedTo._id.toString());
      for (const a of (t.assignees || [])) {
        if (a?._id) ids.push(a._id.toString());
        else if (a) ids.push(a.toString());
      }
      return ids;
    });

    const visibleMemberIds = [...new Set([...groupMemberIds, ...assignedUserIds])];
    const members = await User.find({ _id: { $in: visibleMemberIds } }, 'name email role createdAt').sort({ name: 1 });

    const workload = members.map(u => {
      const uid = u._id.toString();
      const userTasks = formattedTasks.filter(t => (
        t.assignedTo?._id?.toString() === uid ||
        (t.assignees || []).some(a => (a?._id ? a._id.toString() : String(a)) === uid)
      ));
      const pendingTasks = userTasks.filter(t => t.status !== 'done');
      const doneCount = userTasks.filter(t => t.status === 'done').length;
      const inReviewCount = userTasks.filter(t => t.status === 'in_review').length;
      const overdueCount = pendingTasks.filter(t => new Date(t.deadline) < now).length;
      const totalUserTasks = userTasks.length;
      const completionRate = totalUserTasks > 0 ? Math.round((doneCount / totalUserTasks) * 100) : 0;

      const avgScore = pendingTasks.length > 0
        ? Math.round(
            (pendingTasks.reduce((s, t) => s + t.priorityScore, 0) / pendingTasks.length) * 10
          ) / 10
        : 0;

      const gradedTasks = userTasks.filter(t => t.facultyGrade && typeof t.facultyGrade.score === 'number' && (t.facultyGrade.maxScore || 100) > 0);
      const avgGradePct = gradedTasks.length > 0
        ? Math.round(
            gradedTasks.reduce((sum, t) => sum + ((t.facultyGrade.score / (t.facultyGrade.maxScore || 100)) * 100), 0) / gradedTasks.length
          )
        : null;

      return {
        user: {
          ...u.toObject(),
          inMyTeam: memberSet.has(uid)
        },
        pending: pendingTasks.length,
        inReview: inReviewCount,
        done: doneCount,
        overdue: overdueCount,
        total: totalUserTasks,
        completionRate,
        avgScore,
        avgGradePct
      };
    });

    const overdue = formattedTasks.filter(t => new Date(t.deadline) < now && t.status !== 'done').length;
    const critical = formattedTasks.filter(t => t.priorityScore >= 8 && t.status !== 'done').length;
    const completed = formattedTasks.filter(t => t.status === 'done').length;
    const inReview = formattedTasks.filter(t => t.status === 'in_review').length;
    const inProgress = formattedTasks.filter(t => t.status === 'in_progress').length;
    const todo = formattedTasks.filter(t => t.status === 'todo').length;

    const taskIds = formattedTasks.map(t => t._id);
    const activities = await Activity.find({
      $or: [{ user: managerId }, { task: { $in: taskIds } }]
    })
      .sort({ createdAt: -1 })
      .limit(25)
      .populate('user', 'name role')
      .populate('targetUser', 'name')
      .populate('task', 'title');

    const pendingRequestsCount = allMyGroups.reduce((sum, g) => sum + (g.pendingRequests?.length || 0), 0);

    res.json({
      scope: requestedTeamId ? 'group' : 'all',
      selectedTeamId: requestedTeamId || null,
      groups: allMyGroups.map(g => ({
        _id: g._id,
        name: g.name,
        subject: g.subject,
        semester: g.semester,
        description: g.description,
        joinCode: g.joinCode,
        joinCodeEnabled: g.joinCodeEnabled,
        joinMode: g.joinMode,
        membersCount: g.members?.length || 0,
        pendingRequests: g.pendingRequests || []
      })),
      workload,
      summary: {
        total: formattedTasks.length,
        overdue,
        critical,
        completed,
        pending: formattedTasks.length - completed,
        inReview,
        inProgress,
        todo,
        membersCount: members.length,
        teamMembersCount: groupMemberIds.length,
        groupsCount: allMyGroups.length,
        pendingRequestsCount
      },
      tasks: formattedTasks,
      activities
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
