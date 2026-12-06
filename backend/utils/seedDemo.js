const bcrypt = require('bcryptjs');
const User = require('../models/User');
const Team = require('../models/Team');
const Task = require('../models/Task');
const Activity = require('../models/Activity');
const { calculatePriorityScore } = require('./priorityEngine');
const { generateUniqueJoinCode } = require('./joinCode');

/**
 * Ensures any legacy Team documents created before Classroom Multi-Groups
 * receive a default name, joinCode, and taskType backfill safely.
 */
async function migrateLegacyGroups() {
  try {
    const legacyTeams = await Team.find({
      $or: [
        { joinCode: { $exists: false } },
        { joinCode: null },
        { joinCode: '' },
        { name: { $exists: false } },
        { name: '' }
      ]
    });
    for (const team of legacyTeams) {
      if (!team.name) team.name = 'Supervised Group';
      if (!team.joinCode) team.joinCode = await generateUniqueJoinCode();
      if (!team.joinMode) team.joinMode = 'auto';
      await team.save();
    }
  } catch (err) {
    console.warn('Group migration notice:', err.message);
  }
}

/**
 * Provisions or synchronizes the exclusive Owner Admin account from .env credentials.
 * Runs on startup so only the configured ADMIN_EMAIL holds the admin role.
 */
async function ensureOwnerAdmin() {
  try {
    const adminEmail = process.env.ADMIN_EMAIL?.toLowerCase().trim();
    const adminPassword = process.env.ADMIN_PASSWORD;
    const adminName = process.env.ADMIN_NAME?.trim() || 'Platform Owner';
    if (!adminEmail || !adminPassword) return null;

    // Demote any stale admin accounts that no longer match ADMIN_EMAIL
    await User.updateMany(
      { role: 'admin', email: { $ne: adminEmail } },
      { $set: { role: 'team_member' } }
    );

    const hashedPassword = await bcrypt.hash(adminPassword, 10);
    let owner = await User.findOne({ email: adminEmail });
    if (!owner) {
      owner = await User.create({
        name: adminName,
        email: adminEmail,
        password: hashedPassword,
        role: 'admin'
      });
    } else {
      owner.name = adminName;
      owner.role = 'admin';
      owner.password = hashedPassword;
      await owner.save();
    }
    return owner;
  } catch (err) {
    console.error('Owner admin provisioning notice:', err.message);
    return null;
  }
}

/**
 * Seeds initial demo accounts, two sample Classroom groups, and realistic milestones
 * ONLY when the database has zero non-admin users and was not explicitly reset by Owner.
 */
async function seedDemoIfEmpty({ force = false } = {}) {
  try {
    await ensureOwnerAdmin();
    const existingCount = await User.countDocuments({ role: { $ne: 'admin' } });
    if (existingCount > 0) {
      await migrateLegacyGroups();
      return;
    }

    if (!force) {
      if (process.env.SEED_DEMO === 'false') {
        return;
      }
      const wasExplicitlyReset = await Activity.exists({ action: 'admin_system_reset' });
      if (wasExplicitlyReset) {
        return;
      }
    }

    console.log('Empty database detected. Seeding initial demo cohort & Classroom groups...');

    const hashedPassword = await bcrypt.hash('password123', 10);

    const [mentor, teacher, alex, priya, rohan] = await User.create([
      {
        name: 'Dr. Sharma (Mentor)',
        email: 'mentor@college.edu',
        password: hashedPassword,
        role: 'faculty_mentor'
      },
      {
        name: 'Prof. Verma (Teacher)',
        email: 'teacher@college.edu',
        password: hashedPassword,
        role: 'subject_teacher'
      },
      {
        name: 'Alex Patel (Student)',
        email: 'alex@college.edu',
        password: hashedPassword,
        role: 'team_member'
      },
      {
        name: 'Priya Nair',
        email: 'priya@college.edu',
        password: hashedPassword,
        role: 'team_member'
      },
      {
        name: 'Rohan Mehta',
        email: 'rohan@college.edu',
        password: hashedPassword,
        role: 'team_member'
      }
    ]);

    const codeAlpha = await generateUniqueJoinCode();
    const codeBeta = await generateUniqueJoinCode();

    const capstoneAlpha = await Team.create({
      name: 'BCA Sem 6 - Capstone Alpha',
      subject: 'Capstone Project',
      semester: 'Sem 6',
      description: 'Core project supervision group with auto-join enabled via group code.',
      manager: mentor._id,
      joinCode: codeAlpha,
      joinCodeEnabled: true,
      joinMode: 'auto',
      members: [alex._id, priya._id, rohan._id]
    });

    const labGroupB = await Team.create({
      name: 'Web Engineering Lab - Batch B',
      subject: 'Full-Stack Lab',
      semester: 'Sem 6',
      description: 'Controlled lab group requiring mentor approval for incoming join requests.',
      manager: mentor._id,
      joinCode: codeBeta,
      joinCodeEnabled: true,
      joinMode: 'approval',
      members: [alex._id]
    });

    const dayMs = 24 * 60 * 60 * 1000;
    const now = Date.now();

    const sampleTasks = [
      {
        title: 'Finalize System Architecture & ER Diagrams',
        description: 'Prepare verified database schema diagrams and API specification document for mentor review.',
        deadline: new Date(now + 2 * dayMs),
        effort: 4,
        impact: 9,
        status: 'in_progress',
        taskType: 'group',
        team: capstoneAlpha._id,
        assignedTo: alex._id,
        createdBy: mentor._id,
        subtasks: [
          { title: 'Draft 5-collection Mongoose schema relationships', completed: true },
          { title: 'Document priority scoring weight formula', completed: true },
          { title: 'Export architecture diagrams for report submission', completed: false }
        ]
      },
      {
        title: 'Implement REST API Security & Rate Limiting',
        description: 'Configure Helmet headers, JWT middleware, and NoSQL sanitization across backend routes.',
        deadline: new Date(now + 5 * dayMs),
        effort: 6,
        impact: 8,
        status: 'in_review',
        taskType: 'group',
        team: capstoneAlpha._id,
        assignedTo: priya._id,
        createdBy: mentor._id,
        subtasks: [
          { title: 'Configure JWT token expiration & verification', completed: true },
          { title: 'Verify role checks on mentor routes', completed: true }
        ],
        submissionNotes: 'JWT verification and mentor role guards enabled and ready for sign-off.'
      },
      {
        title: 'Design Kanban Drag-and-Drop Board UI',
        description: 'Implement responsive Kanban columns synced with MongoDB status transitions.',
        deadline: new Date(now - 1 * dayMs),
        effort: 5,
        impact: 7,
        status: 'done',
        completedAt: new Date(now - 6 * 60 * 60 * 1000),
        taskType: 'group',
        team: labGroupB._id,
        assignedTo: alex._id,
        createdBy: mentor._id,
        subtasks: [
          { title: 'Build column drop zones with visual highlights', completed: true },
          { title: 'Persist status updates via PUT /api/tasks/:id', completed: true }
        ],
        submissionNotes: 'Implemented HTML5 drag-and-drop with optimistic updates across workflow columns.',
        aiReview: {
          score: 92,
          feedback: 'Milestone Progress: 2/2 subtasks verified. Documentation: Student provided submission rationale notes. Excellent academic progress; ready for mentor sign-off.',
          analyzedAt: new Date()
        }
      },
      {
        title: 'Prepare Semester Evaluation Presentation Deck',
        description: 'Compile system workflow, live demo scenarios, and velocity metrics for panel review.',
        deadline: new Date(now + 10 * dayMs),
        effort: 3,
        impact: 8,
        status: 'todo',
        taskType: 'group',
        team: capstoneAlpha._id,
        assignedTo: rohan._id,
        createdBy: mentor._id,
        subtasks: [
          { title: 'Outline narrative structure and demo flow', completed: false },
          { title: 'Attach exported Semester PDF Progress Report', completed: false }
        ]
      }
    ];

    for (const item of sampleTasks) {
      const score = calculatePriorityScore(item);
      const created = await Task.create({ ...item, priorityScore: score });
      await Activity.create({
        user: item.createdBy,
        action: item.status === 'done' ? 'task_completed' : 'task_created',
        task: created._id,
        targetUser: item.assignedTo,
        details: `Assigned "${item.title}" (Priority ${score})`
      });
    }

    console.log('Seeded demo accounts (mentor@college.edu, teacher@college.edu, alex@college.edu | password123)');
  } catch (err) {
    console.error('Demo seed warning:', err.message);
  }
}

module.exports = { seedDemoIfEmpty, migrateLegacyGroups, ensureOwnerAdmin };
