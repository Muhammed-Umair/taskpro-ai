const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const express = require('express');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const { calculatePriorityScore, getScoreLabel } = require('../utils/priorityEngine');
const { seedDemoIfEmpty } = require('../utils/seedDemo');

process.env.JWT_SECRET = 'test_integration_jwt_secret';
process.env.FACULTY_ACCESS_CODE = 'FACULTY2026';
process.env.ADMIN_EMAIL = 'owner@taskprio.local';
process.env.ADMIN_PASSWORD = 'OwnerAdmin#Test2026';
process.env.ADMIN_NAME = 'Platform Owner';

describe('TaskPrio AI Backend Integration & Classroom Groups', () => {
  let dbDir;
  let mongod;
  let server;
  let baseUrl;

  const reqJson = async (urlPath, opts = {}) => {
    const res = await fetch(baseUrl + urlPath, opts);
    const data = await res.json().catch(() => ({}));
    return { status: res.status, data };
  };

  before(async () => {
    dbDir = path.join(os.tmpdir(), `taskprio_test_${Date.now()}`);
    fs.mkdirSync(dbDir, { recursive: true });
    mongod = await MongoMemoryServer.create({
      instance: { dbPath: dbDir, storageEngine: 'wiredTiger', dbName: 'taskprio_test' },
      dispose: { enabled: false, cleanup: { doCleanup: false, force: false } }
    });
    await mongoose.connect(mongod.getUri());
    await seedDemoIfEmpty();

    const app = express();
    app.use(express.json());
    app.use('/api/auth', require('../routes/auth'));
    app.use('/api/team', require('../routes/team'));
    app.use('/api/tasks', require('../routes/tasks'));
    app.use('/api/dashboard', require('../routes/dashboard'));
    app.use('/api/admin', require('../routes/admin'));

    server = http.createServer(app);
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    if (server) await new Promise(resolve => server.close(resolve));
    await mongoose.disconnect().catch(() => {});
    if (mongod) await mongod.stop({ doCleanup: false, force: false }).catch(() => {});
    try { fs.rmSync(dbDir, { recursive: true, force: true }); } catch (_) {}
  });

  test('Priority Engine calculates exact weights and escalates overdue tasks', () => {
    const future3d = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
    const score = calculatePriorityScore({ impact: 8, effort: 5, deadline: future3d, status: 'todo' });
    assert.equal(score, 8.0);
    assert.equal(getScoreLabel(score), 'Critical');

    const past4d = new Date(Date.now() - 4 * 24 * 60 * 60 * 1000);
    const overdueScore = calculatePriorityScore({ impact: 7, effort: 5, deadline: past4d, status: 'in_progress' });
    const dueTodayScore = calculatePriorityScore({ impact: 7, effort: 5, deadline: new Date(Date.now() + 60000), status: 'in_progress' });
    assert.ok(overdueScore > dueTodayScore, 'Overdue task should escalate above due-today task');
  });

  test('Auth blocks educator signup without valid FACULTY_ACCESS_CODE and allows students', async () => {
    const config = await reqJson('/api/auth/register-config');
    assert.equal(config.status, 200);
    assert.equal(config.data.requiresFacultyCode, true);

    const badMentor = await reqJson('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Sneaky Student', email: 'sneaky@college.edu', password: 'password123', role: 'faculty_mentor' })
    });
    assert.equal(badMentor.status, 403);

    const goodMentor = await reqJson('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Dr. Kapoor', email: 'kapoor@college.edu', password: 'password123', role: 'faculty_mentor', facultyCode: 'FACULTY2026' })
    });
    assert.equal(goodMentor.status, 200);
    assert.equal(goodMentor.data.user.role, 'faculty_mentor');

    const student = await reqJson('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Meera Joshi', email: 'meera@college.edu', password: 'password123', role: 'team_member' })
    });
    assert.equal(student.status, 200);
    assert.equal(student.data.user.role, 'team_member');
  });

  test('Classroom multi-group creation, auto-join, approval-queue, lock, and privacy isolation', async () => {
    const mentorLogin = await reqJson('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'kapoor@college.edu', password: 'password123' })
    });
    const studentLogin = await reqJson('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'meera@college.edu', password: 'password123' })
    });

    const mToken = mentorLogin.data.token;
    const sToken = studentLogin.data.token;
    const sId = studentLogin.data.user.id;

    // Student cannot access mentor dashboard
    const blocked = await reqJson('/api/dashboard', { headers: { Authorization: `Bearer ${sToken}` } });
    assert.equal(blocked.status, 403);

    // Mentor creates Group 1 (auto-join) & Group 2 (approval)
    const g1 = await reqJson('/api/team/groups', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${mToken}` },
      body: JSON.stringify({ name: 'AI Research Group 1', subject: 'Machine Learning', joinMode: 'auto' })
    });
    assert.equal(g1.status, 201);
    assert.match(g1.data.joinCode, /^TP-[A-Z0-9]{6}$/);

    const g2 = await reqJson('/api/team/groups', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${mToken}` },
      body: JSON.stringify({ name: 'Private Thesis Lab', subject: 'Capstone', joinMode: 'approval' })
    });
    assert.equal(g2.status, 201);

    // Student joins Group 1 automatically
    const j1 = await reqJson('/api/team/join', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sToken}` },
      body: JSON.stringify({ joinCode: g1.data.joinCode })
    });
    assert.equal(j1.status, 200);
    assert.equal(j1.data.status, 'joined');

    // Student requests Group 2 -> pending
    const j2 = await reqJson('/api/team/join', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sToken}` },
      body: JSON.stringify({ joinCode: g2.data.joinCode })
    });
    assert.equal(j2.status, 200);
    assert.equal(j2.data.status, 'pending');

    // Mentor approves pending request
    const approve = await reqJson(`/api/team/groups/${g2.data._id}/requests/${sId}/respond`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${mToken}` },
      body: JSON.stringify({ action: 'approve' })
    });
    assert.equal(approve.status, 200);
    assert.ok(approve.data.members.some(m => m._id === sId));

    // Verify locked group code blocks new joins
    await reqJson(`/api/team/groups/${g2.data._id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${mToken}` },
      body: JSON.stringify({ joinCodeEnabled: false })
    });
    const alexLogin = await reqJson('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'alex@college.edu', password: 'password123' })
    });
    const lockedAttempt = await reqJson('/api/team/join', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${alexLogin.data.token}` },
      body: JSON.stringify({ joinCode: g2.data.joinCode })
    });
    assert.equal(lockedAttempt.status, 403);

    // Bulk assign task to all members of Group 1
    const bulkAssign = await reqJson('/api/tasks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${mToken}` },
      body: JSON.stringify({
        title: 'Group 1 Architecture Draft',
        deadline: new Date(Date.now() + 2 * 86400000).toISOString(),
        effort: 4,
        impact: 9,
        teamId: g1.data._id,
        assignToAllInTeam: true
      })
    });
    assert.equal(bulkAssign.status, 200);
    assert.equal(bulkAssign.data.bulkCreated, true);
    assert.equal(bulkAssign.data.count, 1);

    const assignedTaskId = bulkAssign.data.tasks[0]._id;

    // Student moves task to in_review & posts comment
    const submitReview = await reqJson(`/api/tasks/${assignedTaskId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sToken}` },
      body: JSON.stringify({ status: 'in_review' })
    });
    assert.equal(submitReview.status, 200);
    assert.equal(submitReview.data.status, 'in_review');

    const commentRes = await reqJson(`/api/tasks/${assignedTaskId}/comments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sToken}` },
      body: JSON.stringify({ text: 'Uploaded notes, ready for review.' })
    });
    assert.equal(commentRes.status, 200);
    assert.equal(commentRes.data.comments.length, 1);

    // Unrelated student (Alex) cannot read/modify Meera's task
    const unauthorizedComment = await reqJson(`/api/tasks/${assignedTaskId}/comments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${alexLogin.data.token}` },
      body: JSON.stringify({ text: 'Intrusion check' })
    });
    assert.equal(unauthorizedComment.status, 403);

    // Mentor dashboard for Dr. Kapoor only sees Dr. Kapoor's group tasks (isolated from Dr. Sharma)
    const kapoorDash = await reqJson('/api/dashboard?scope=all', {
      headers: { Authorization: `Bearer ${mToken}` }
    });
    assert.equal(kapoorDash.status, 200);
    assert.equal(kapoorDash.data.groups.length, 2);
    assert.equal(kapoorDash.data.summary.total, 1);

    // Privacy check: global student listing endpoints are removed; exact email lookup works
    const availRes = await reqJson('/api/team/available', {
      headers: { Authorization: `Bearer ${mToken}` }
    });
    assert.equal(availRes.status, 404);

    const legacyMembersRes = await reqJson('/api/auth/members', {
      headers: { Authorization: `Bearer ${sToken}` }
    });
    assert.equal(legacyMembersRes.status, 404);

    const searchRes = await reqJson('/api/team/search?email=meera@college.edu', {
      headers: { Authorization: `Bearer ${mToken}` }
    });
    assert.equal(searchRes.status, 200);
    assert.equal(searchRes.data.email, 'meera@college.edu');

    // Option A: Per-group student task permissions
    // Group 1 defaults to allowStudentTasks=false (Faculty-Assigned Only)
    const blockedStudentGroupTask = await reqJson('/api/tasks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sToken}` },
      body: JSON.stringify({
        title: 'Unauthorized Student Group Task',
        deadline: new Date(Date.now() + 3 * 86400000).toISOString(),
        teamId: g1.data._id
      })
    });
    assert.equal(blockedStudentGroupTask.status, 403);

    // Student cannot delete a faculty-assigned group task
    const blockedStudentDelete = await reqJson(`/api/tasks/${assignedTaskId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${sToken}` }
    });
    assert.equal(blockedStudentDelete.status, 403);

    // Faculty enables allowStudentTasks on Group 1 -> student can add a group task there
    const openGroupRes = await reqJson(`/api/team/groups/${g1.data._id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${mToken}` },
      body: JSON.stringify({ allowStudentTasks: true })
    });
    assert.equal(openGroupRes.status, 200);
    assert.equal(openGroupRes.data.allowStudentTasks, true);

    const allowedStudentGroupTask = await reqJson('/api/tasks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sToken}` },
      body: JSON.stringify({
        title: 'Student Self-Managed Capstone Sub-goal',
        deadline: new Date(Date.now() + 3 * 86400000).toISOString(),
        teamId: g1.data._id
      })
    });
    assert.equal(allowedStudentGroupTask.status, 200);
    assert.equal(allowedStudentGroupTask.data.taskType, 'group');
    assert.equal(allowedStudentGroupTask.data.team._id, g1.data._id);

    // Student personal tasks (no teamId) remain unaffected
    const personalTaskRes = await reqJson('/api/tasks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sToken}` },
      body: JSON.stringify({
        title: 'Private Study Notes',
        deadline: new Date(Date.now() + 4 * 86400000).toISOString()
      })
    });
    assert.equal(personalTaskRes.status, 200);
    assert.equal(personalTaskRes.data.taskType, 'personal');

    // Batch update via assignmentBatchId updates bulk-assigned tasks together
    assert.ok(bulkAssign.data.batchId);
    const batchDeadline = new Date(Date.now() + 10 * 86400000).toISOString();
    const batchUpdateRes = await reqJson(`/api/tasks/batch/${bulkAssign.data.batchId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${mToken}` },
      body: JSON.stringify({ deadline: batchDeadline, title: 'Group 1 Revised Architecture Draft' })
    });
    assert.equal(batchUpdateRes.status, 200);
    assert.equal(batchUpdateRes.data.updatedCount, 1);
    assert.equal(batchUpdateRes.data.tasks[0].title, 'Group 1 Revised Architecture Draft');

    // Faculty numeric grading: student blocked 403, mentor records 92/100 -> reflected in dashboard
    const studentGradeAttempt = await reqJson(`/api/tasks/${assignedTaskId}/grade`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sToken}` },
      body: JSON.stringify({ score: 100, maxScore: 100 })
    });
    assert.equal(studentGradeAttempt.status, 403);

    const mentorGradeRes = await reqJson(`/api/tasks/${assignedTaskId}/grade`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${mToken}` },
      body: JSON.stringify({ score: 92, maxScore: 100, mentorNotes: 'Well-structured ER diagrams.' })
    });
    assert.equal(mentorGradeRes.status, 200);
    assert.equal(mentorGradeRes.data.facultyGrade.score, 92);

    const gradedDash = await reqJson('/api/dashboard?scope=all', {
      headers: { Authorization: `Bearer ${mToken}` }
    });
    const meeraRow = gradedDash.data.workload.find(w => w.user._id === sId);
    assert.equal(meeraRow.avgGradePct, 92);
  });

  test('Password recovery flow resets credentials safely', async () => {
    const reqReset = await reqJson('/api/auth/forgot-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'meera@college.edu' })
    });
    assert.equal(reqReset.status, 200);
    assert.ok(reqReset.data.devResetCode);

    const badReset = await reqJson('/api/auth/reset-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'meera@college.edu', resetCode: '000000', newPassword: 'newpassword123' })
    });
    assert.equal(badReset.status, 400);

    const goodReset = await reqJson('/api/auth/reset-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'meera@college.edu',
        resetCode: reqReset.data.devResetCode,
        newPassword: 'newpassword123'
      })
    });
    assert.equal(goodReset.status, 200);

    const oldLogin = await reqJson('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'meera@college.edu', password: 'password123' })
    });
    assert.equal(oldLogin.status, 400);

    const newLogin = await reqJson('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'meera@college.edu', password: 'newpassword123' })
    });
    assert.equal(newLogin.status, 200);
    assert.ok(newLogin.data.token);
  });

  test('Protected deliverable upload enforces extension allowlist & download ownership', async () => {
    const meeraLogin = await reqJson('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'meera@college.edu', password: 'newpassword123' })
    });
    const alexLogin = await reqJson('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'alex@college.edu', password: 'password123' })
    });

    const personalRes = await reqJson('/api/tasks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${meeraLogin.data.token}` },
      body: JSON.stringify({
        title: 'Protected Deliverable Check',
        deadline: new Date(Date.now() + 2 * 86400000).toISOString()
      })
    });
    assert.equal(personalRes.status, 200);
    const taskId = personalRes.data._id;

    // 1. Disallowed executable extension blocked with 400
    const badForm = new FormData();
    badForm.append('file', new Blob(['binary'], { type: 'application/octet-stream' }), 'malware.exe');
    const badUpload = await fetch(`${baseUrl}/api/tasks/${taskId}/attachments`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${meeraLogin.data.token}` },
      body: badForm
    });
    assert.equal(badUpload.status, 400);

    // 2. Allowed .txt file uploads and downloads strictly for owner
    const goodForm = new FormData();
    goodForm.append('file', new Blob(['Verification proof text'], { type: 'text/plain' }), 'proof-notes.txt');
    const goodUpload = await fetch(`${baseUrl}/api/tasks/${taskId}/attachments`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${meeraLogin.data.token}` },
      body: goodForm
    });
    assert.equal(goodUpload.status, 200);
    const updatedTask = await goodUpload.json();
    const attId = updatedTask.attachments[0]._id;

    const noAuthDownload = await fetch(`${baseUrl}/api/tasks/${taskId}/attachments/${attId}/download`);
    assert.equal(noAuthDownload.status, 401);

    const outsiderDownload = await fetch(`${baseUrl}/api/tasks/${taskId}/attachments/${attId}/download`, {
      headers: { Authorization: `Bearer ${alexLogin.data.token}` }
    });
    assert.equal(outsiderDownload.status, 403);

    const ownerDownload = await fetch(`${baseUrl}/api/tasks/${taskId}/attachments/${attId}/download`, {
      headers: { Authorization: `Bearer ${meeraLogin.data.token}` }
    });
    assert.equal(ownerDownload.status, 200);
    assert.equal(await ownerDownload.text(), 'Verification proof text');

    // Clean up uploaded test file via API delete attachment
    const delAtt = await fetch(`${baseUrl}/api/tasks/${taskId}/attachments/${attId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${meeraLogin.data.token}` }
    });
    assert.equal(delAtt.status, 200);
  });

  test('Owner Admin Console enforces POST-only routes, non-owner blocking, cascade delete & reset', async () => {
    // 1. Public registration cannot spoof admin role
    const fakeAdminReg = await reqJson('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Spoof Admin',
        email: 'spoofadmin@college.edu',
        password: 'password123',
        role: 'admin',
        facultyCode: 'FACULTY2026'
      })
    });
    assert.equal(fakeAdminReg.status, 200);
    assert.equal(fakeAdminReg.data.user.role, 'team_member');

    // 2. Non-POST methods rejected cleanly with 405
    const adminLogin = await reqJson('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'owner@taskprio.local', password: 'OwnerAdmin#Test2026' })
    });
    assert.equal(adminLogin.status, 200);
    assert.equal(adminLogin.data.user.role, 'admin');
    const aToken = adminLogin.data.token;

    const getAttempt = await reqJson('/api/admin/overview', {
      method: 'GET',
      headers: { Authorization: `Bearer ${aToken}` }
    });
    assert.equal(getAttempt.status, 405);

    // 3. Regular user / faculty blocked from POST /api/admin/*
    const studentAttempt = await reqJson('/api/admin/overview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${fakeAdminReg.data.token}` },
      body: JSON.stringify({})
    });
    assert.equal(studentAttempt.status, 403);

    // 4. Owner reads telemetry & deletes spoof account with password verification
    const ovRes = await reqJson('/api/admin/overview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${aToken}` },
      body: JSON.stringify({})
    });
    assert.equal(ovRes.status, 200);
    assert.ok(ovRes.data.counts.users >= 5);

    const wrongPwdDelete = await reqJson('/api/admin/users/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${aToken}` },
      body: JSON.stringify({ userId: fakeAdminReg.data.user.id, adminPassword: 'WrongPassword!' })
    });
    assert.equal(wrongPwdDelete.status, 403);

    const goodDelete = await reqJson('/api/admin/users/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${aToken}` },
      body: JSON.stringify({ userId: fakeAdminReg.data.user.id, adminPassword: 'OwnerAdmin#Test2026' })
    });
    assert.equal(goodDelete.status, 200);

    // 5. Full reset requires exact phrase & password, then resets cleanly
    const badPhraseReset = await reqJson('/api/admin/system/reset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${aToken}` },
      body: JSON.stringify({ mode: 'clean_seed', confirmPhrase: 'WRONG', adminPassword: 'OwnerAdmin#Test2026' })
    });
    assert.equal(badPhraseReset.status, 400);

    const emptyReset = await reqJson('/api/admin/system/reset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${aToken}` },
      body: JSON.stringify({ mode: 'empty_owner_only', confirmPhrase: 'reset all data', adminPassword: 'OwnerAdmin#Test2026' })
    });
    assert.equal(emptyReset.status, 200);

    const postEmptyOv = await reqJson('/api/admin/overview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${aToken}` },
      body: JSON.stringify({})
    });
    assert.equal(postEmptyOv.status, 200);
    assert.equal(postEmptyOv.data.counts.users, 0);
    assert.equal(postEmptyOv.data.counts.groups, 0);
    assert.equal(postEmptyOv.data.counts.tasks, 0);

    // Simulating a server restart after empty reset must NOT re-seed demo accounts
    await seedDemoIfEmpty();
    const postRestartEmptyOv = await reqJson('/api/admin/overview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${aToken}` },
      body: JSON.stringify({})
    });
    assert.equal(postRestartEmptyOv.status, 200);
    assert.equal(postRestartEmptyOv.data.counts.users, 0);

    const validReset = await reqJson('/api/admin/system/reset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${aToken}` },
      body: JSON.stringify({ mode: 'clean_seed', confirmPhrase: 'RESET ALL DATA', adminPassword: 'OwnerAdmin#Test2026' })
    });
    assert.equal(validReset.status, 200);

    // Owner Admin can still query immediately after reset & starter Alex account was re-seeded
    const postResetOv = await reqJson('/api/admin/overview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${aToken}` },
      body: JSON.stringify({})
    });
    assert.equal(postResetOv.status, 200);
    assert.equal(postResetOv.data.counts.users, 5);
  });

  test('Email OTP verification gates registration cleanly when REQUIRE_EMAIL_OTP=true', async () => {
    process.env.REQUIRE_EMAIL_OTP = 'true';
    try {
      const cfg = await reqJson('/api/auth/register-config');
      assert.equal(cfg.status, 200);
      assert.equal(cfg.data.requiresEmailOtp, true);

      const blockedNoOtp = await reqJson('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Otp User', email: 'otpuser@college.edu', password: 'password123', role: 'team_member' })
      });
      assert.equal(blockedNoOtp.status, 400);

      const otpReq = await reqJson('/api/auth/send-register-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'otpuser@college.edu', name: 'Otp User' })
      });
      assert.equal(otpReq.status, 200);
      assert.match(otpReq.data.devOtp, /^\d{6}$/);

      const badOtp = await reqJson('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Otp User',
          email: 'otpuser@college.edu',
          password: 'password123',
          role: 'team_member',
          otpCode: '000000'
        })
      });
      assert.equal(badOtp.status, 400);

      const goodOtp = await reqJson('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Otp User',
          email: 'otpuser@college.edu',
          password: 'password123',
          role: 'team_member',
          otpCode: otpReq.data.devOtp
        })
      });
      assert.equal(goodOtp.status, 200);
      assert.equal(goodOtp.data.user.email, 'otpuser@college.edu');
    } finally {
      delete process.env.REQUIRE_EMAIL_OTP;
    }
  });

  test('Shared multi-assignee tasks allow pair/sub-team collaboration and appear in both members workload', async () => {
    const mentorLogin = await reqJson('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'mentor@college.edu', password: 'password123' })
    });
    assert.equal(mentorLogin.status, 200);
    const mToken = mentorLogin.data.token;

    const alexLogin = await reqJson('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'alex@college.edu', password: 'password123' })
    });
    const priyaLogin = await reqJson('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'priya@college.edu', password: 'password123' })
    });
    assert.equal(alexLogin.status, 200);
    assert.equal(priyaLogin.status, 200);

    const alexId = alexLogin.data.user.id;
    const priyaId = priyaLogin.data.user.id;

    const sharedCreate = await reqJson('/api/tasks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${mToken}` },
      body: JSON.stringify({
        title: 'Shared Pair Capstone Prototype',
        deadline: new Date(Date.now() + 3 * 86400000).toISOString(),
        effort: 6,
        impact: 9,
        assignees: [alexId, priyaId],
        subtasks: [{ title: 'Joint API Contract', completed: false }]
      })
    });
    assert.equal(sharedCreate.status, 200);
    assert.equal(sharedCreate.data.assignees.length, 2);

    const sharedTaskId = sharedCreate.data._id;

    const priyaTasks = await reqJson('/api/tasks/my', {
      headers: { Authorization: `Bearer ${priyaLogin.data.token}` }
    });
    assert.equal(priyaTasks.status, 200);
    assert.ok(priyaTasks.data.tasks.some(t => t._id === sharedTaskId));

    const priyaComment = await reqJson(`/api/tasks/${sharedTaskId}/comments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${priyaLogin.data.token}` },
      body: JSON.stringify({ text: 'Priya joined shared milestone review' })
    });
    assert.equal(priyaComment.status, 200);
    assert.equal(priyaComment.data.comments.length, 1);

    const dashRes = await reqJson('/api/dashboard', {
      headers: { Authorization: `Bearer ${mToken}` }
    });
    assert.equal(dashRes.status, 200);
    const priyaLoad = dashRes.data.workload.find(w => w.user._id === priyaId);
    const alexLoad = dashRes.data.workload.find(w => w.user._id === alexId);
    assert.ok(priyaLoad && priyaLoad.total >= 1);
    assert.ok(alexLoad && alexLoad.total >= 1);
  });
});
