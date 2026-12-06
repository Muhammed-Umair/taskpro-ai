import React, { useState, useEffect, useRef } from 'react';
import API from '../api';
import {
  IconCalendar,
  IconCheck,
  IconPlus,
  IconTrash,
  IconUpload,
  IconFileText,
  IconDownload,
  IconExternalLink,
  IconSparkles,
  IconMessage,
} from './Icons';
import {
  Drawer,
  Button,
  Badge,
  Avatar,
  ProgressBar,
  Select,
  StatusNotice,
  ConfirmDialog,
} from './ui';

const PRIORITY_TONES = {
  Critical: 'critical',
  High: 'high',
  Medium: 'medium',
  Low: 'low',
};

const STATUS_LABELS = {
  todo: { label: 'To Do', tone: 'neutral' },
  in_progress: { label: 'In Progress', tone: 'accent' },
  in_review: { label: 'In Review', tone: 'warning' },
  done: { label: 'Completed', tone: 'success' },
};

export default function TaskDetailsDrawer({
  task,
  isOpen,
  onClose,
  currentUser,
  assignableUsers = [],
  onTaskUpdated,
  onTaskDeleted,
}) {
  const isMentor = ['faculty_mentor', 'subject_teacher'].includes(currentUser?.role);
  const currentUserId = currentUser?.id || currentUser?._id;
  const isCreator = task?.createdBy?._id === currentUserId || task?.createdBy === currentUserId;
  const canDelete = isMentor || isCreator || task?.taskType === 'personal';
  const canReassign = isMentor || isCreator;

  const [localTask, setLocalTask] = useState(task);
  const [newSubtaskTitle, setNewSubtaskTitle] = useState('');
  const [addingSubtask, setAddingSubtask] = useState(false);

  // Deliverables
  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadMsg, setUploadMsg] = useState({ type: '', text: '' });
  const [showLinkForm, setShowLinkForm] = useState(false);
  const [linkForm, setLinkForm] = useState({ name: '', url: '' });
  const fileInputRef = useRef(null);

  // Notes & Mentor Feedback
  const [submissionNotes, setSubmissionNotes] = useState('');
  const [savingNotes, setSavingNotes] = useState(false);
  const [notesMsg, setNotesMsg] = useState({ type: '', text: '' });

  const [mentorNotes, setMentorNotes] = useState('');
  const [savingMentorNotes, setSavingMentorNotes] = useState(false);
  const [mentorMsg, setMentorMsg] = useState({ type: '', text: '' });
  const [gradeScore, setGradeScore] = useState('');
  const [gradeMaxScore, setGradeMaxScore] = useState('100');
  const [savingGrade, setSavingGrade] = useState(false);

  // Batch Deadline Update (for bulk-assigned group milestones)
  const [batchDeadline, setBatchDeadline] = useState('');
  const [syncingBatch, setSyncingBatch] = useState(false);
  const [batchMsg, setBatchMsg] = useState({ type: '', text: '' });

  // Discussion Comments
  const [commentText, setCommentText] = useState('');
  const [postingComment, setPostingComment] = useState(false);

  // AI Review & Confirm Delete
  const [evaluatingAI, setEvaluatingAI] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    setLocalTask(task);
    setSubmissionNotes(task?.submissionNotes || '');
    setMentorNotes(task?.mentorNotes || '');
    setGradeScore(task?.facultyGrade?.score !== null && task?.facultyGrade?.score !== undefined ? String(task.facultyGrade.score) : '');
    setGradeMaxScore(String(task?.facultyGrade?.maxScore || 100));
    setBatchDeadline(task?.deadline ? new Date(task.deadline).toISOString().slice(0, 16) : '');
    setBatchMsg({ type: '', text: '' });
    setUploadMsg({ type: '', text: '' });
    setNotesMsg({ type: '', text: '' });
    setMentorMsg({ type: '', text: '' });
    setNewSubtaskTitle('');
    setCommentText('');
  }, [task, isOpen]);

  if (!localTask) return null;

  const syncUpdate = (updated) => {
    setLocalTask(updated);
    if (onTaskUpdated) onTaskUpdated(updated);
  };

  const subtasks = localTask.subtasks || [];
  const completedSubs = subtasks.filter(s => s.completed).length;
  const subPct = subtasks.length > 0 ? Math.round((completedSubs / subtasks.length) * 100) : 0;
  const attachments = localTask.attachments || [];

  const handleStatusChange = async (newStatus) => {
    try {
      const { data } = await API.put(`/api/tasks/${localTask._id}`, { status: newStatus });
      syncUpdate(data);
    } catch (err) {
      setNotesMsg({ type: 'error', text: err.response?.data?.message || 'Could not update status.' });
    }
  };

  const handleReassign = async (newAssigneeId) => {
    if (!newAssigneeId) return;
    try {
      const { data } = await API.put(`/api/tasks/${localTask._id}/reassign`, { assignedTo: newAssigneeId });
      syncUpdate(data);
    } catch (err) {
      setMentorMsg({ type: 'error', text: err.response?.data?.message || 'Reassignment failed.' });
    }
  };

  const handleToggleSubtask = async (subtaskId) => {
    try {
      const { data } = await API.put(`/api/tasks/${localTask._id}/subtasks/${subtaskId}/toggle`);
      syncUpdate(data);
    } catch (err) {
      console.error('Subtask toggle error:', err);
    }
  };

  const handleAddSubtask = async (e) => {
    e.preventDefault();
    if (!newSubtaskTitle.trim()) return;
    setAddingSubtask(true);
    try {
      const { data } = await API.post(`/api/tasks/${localTask._id}/subtasks`, { title: newSubtaskTitle.trim() });
      setNewSubtaskTitle('');
      syncUpdate(data);
    } catch (err) {
      console.error('Add subtask error:', err);
    } finally {
      setAddingSubtask(false);
    }
  };

  const handleDeleteSubtask = async (subtaskId) => {
    try {
      const { data } = await API.delete(`/api/tasks/${localTask._id}/subtasks/${subtaskId}`);
      syncUpdate(data);
    } catch (err) {
      console.error('Delete subtask error:', err);
    }
  };

  const uploadFile = async (file) => {
    if (!file) return;
    setUploadMsg({ type: '', text: '' });
    const formData = new FormData();
    formData.append('file', file);
    formData.append('name', file.name);

    setUploading(true);
    try {
      const { data } = await API.post(`/api/tasks/${localTask._id}/attachments`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      syncUpdate(data);
      setUploadMsg({ type: 'success', text: `Uploaded "${file.name}".` });
    } catch (err) {
      setUploadMsg({ type: 'error', text: err.response?.data?.message || 'File upload failed.' });
    } finally {
      setUploading(false);
    }
  };

  const handleAddLink = async (e) => {
    e.preventDefault();
    if (!linkForm.url.trim()) return;
    setUploadMsg({ type: '', text: '' });
    try {
      const { data } = await API.post(`/api/tasks/${localTask._id}/attachments`, {
        url: linkForm.url.trim(),
        name: linkForm.name.trim() || linkForm.url.trim(),
        fileType: 'link',
      });
      setLinkForm({ name: '', url: '' });
      setShowLinkForm(false);
      syncUpdate(data);
      setUploadMsg({ type: 'success', text: 'External link attached.' });
    } catch (err) {
      setUploadMsg({ type: 'error', text: err.response?.data?.message || 'Failed to attach link.' });
    }
  };

  const handleDeleteAttachment = async (attachmentId) => {
    try {
      const { data } = await API.delete(`/api/tasks/${localTask._id}/attachments/${attachmentId}`);
      syncUpdate(data);
    } catch (err) {
      setUploadMsg({ type: 'error', text: 'Failed to remove attachment.' });
    }
  };

  const handleSaveSubmissionNotes = async () => {
    setSavingNotes(true);
    setNotesMsg({ type: '', text: '' });
    try {
      const { data } = await API.put(`/api/tasks/${localTask._id}/notes`, { submissionNotes });
      syncUpdate(data);
      setNotesMsg({ type: 'success', text: 'Submission notes saved.' });
    } catch (err) {
      setNotesMsg({ type: 'error', text: err.response?.data?.message || 'Could not save notes.' });
    } finally {
      setSavingNotes(false);
    }
  };

  const handleSaveMentorNotes = async () => {
    setSavingMentorNotes(true);
    setMentorMsg({ type: '', text: '' });
    try {
      const { data } = await API.put(`/api/tasks/${localTask._id}/notes`, { mentorNotes });
      syncUpdate(data);
      setMentorMsg({ type: 'success', text: 'Mentor feedback saved and student notified.' });
    } catch (err) {
      setMentorMsg({ type: 'error', text: err.response?.data?.message || 'Could not save feedback.' });
    } finally {
      setSavingMentorNotes(false);
    }
  };

  const handleSaveFacultyGrade = async () => {
    if (gradeScore === '' || Number.isNaN(Number(gradeScore))) {
      return setMentorMsg({ type: 'error', text: 'Enter a valid numeric evaluation score.' });
    }
    setSavingGrade(true);
    setMentorMsg({ type: '', text: '' });
    try {
      const { data } = await API.put(`/api/tasks/${localTask._id}/grade`, {
        score: Number(gradeScore),
        maxScore: Number(gradeMaxScore) || 100,
        mentorNotes,
      });
      syncUpdate(data);
      setMentorMsg({ type: 'success', text: `Grade ${data.facultyGrade?.score}/${data.facultyGrade?.maxScore} recorded and student notified.` });
    } catch (err) {
      setMentorMsg({ type: 'error', text: err.response?.data?.message || 'Could not save grade.' });
    } finally {
      setSavingGrade(false);
    }
  };

  const handleSyncBatchDeadline = async () => {
    if (!localTask?.assignmentBatchId || !batchDeadline) return;
    setSyncingBatch(true);
    setBatchMsg({ type: '', text: '' });
    try {
      const { data } = await API.put(`/api/tasks/batch/${localTask.assignmentBatchId}`, { deadline: batchDeadline });
      const matching = data.tasks?.find(t => t._id === localTask._id) || data.tasks?.[0];
      if (matching) syncUpdate(matching);
      setBatchMsg({ type: 'success', text: `Synced deadline across ${data.updatedCount} group milestone(s).` });
    } catch (err) {
      setBatchMsg({ type: 'error', text: err.response?.data?.message || 'Batch deadline update failed.' });
    } finally {
      setSyncingBatch(false);
    }
  };

  const handleRunAiReview = async () => {
    setEvaluatingAI(true);
    try {
      const { data } = await API.post(`/api/tasks/${localTask._id}/ai-review`);
      syncUpdate(data);
    } catch (err) {
      setNotesMsg({ type: 'error', text: err.response?.data?.message || 'AI evaluation failed.' });
    } finally {
      setEvaluatingAI(false);
    }
  };

  const handleAddComment = async (e) => {
    e.preventDefault();
    if (!commentText.trim()) return;
    setPostingComment(true);
    try {
      const { data } = await API.post(`/api/tasks/${localTask._id}/comments`, { text: commentText.trim() });
      setCommentText('');
      syncUpdate(data);
    } catch (err) {
      setNotesMsg({ type: 'error', text: err.response?.data?.message || 'Could not post comment.' });
    } finally {
      setPostingComment(false);
    }
  };

  const handleDownloadAttachment = async (att) => {
    try {
      const res = await API.get(`/api/tasks/${localTask._id}/attachments/${att._id}/download`, {
        responseType: 'blob',
      });
      const blobUrl = URL.createObjectURL(res.data);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = att.name || 'deliverable';
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
    } catch (err) {
      setUploadMsg({ type: 'error', text: 'Failed to download deliverable.' });
    }
  };

  const handleConfirmDelete = async () => {
    setDeleting(true);
    try {
      await API.delete(`/api/tasks/${localTask._id}`);
      setConfirmDeleteOpen(false);
      if (onTaskDeleted) onTaskDeleted(localTask._id);
      onClose();
    } catch (err) {
      setConfirmDeleteOpen(false);
      setNotesMsg({ type: 'error', text: err.response?.data?.message || 'Failed to delete task.' });
    } finally {
      setDeleting(false);
    }
  };

  const dl = new Date(localTask.deadline);
  const now = new Date();
  const isOverdue = localTask.status !== 'done' && dl < now;
  const assigneeList = [];
  const seenAssignees = new Set();
  for (const person of [localTask.assignedTo, ...(localTask.assignees || [])]) {
    if (person && person.name) {
      const pid = String(person._id || person.name);
      if (!seenAssignees.has(pid)) {
        seenAssignees.add(pid);
        assigneeList.push(person);
      }
    }
  }
  const assigneeName = assigneeList.length > 0
    ? assigneeList.map(a => a.name).join(', ')
    : 'Unassigned';
  const priorityTone = PRIORITY_TONES[localTask.scoreLabel] || 'neutral';
  const statusMeta = STATUS_LABELS[localTask.status] || STATUS_LABELS.todo;

  return (
    <>
      <Drawer
        isOpen={isOpen}
        onClose={onClose}
        width={560}
        title="Milestone Details"
        subtitle={localTask.createdBy?.name ? `Created by ${localTask.createdBy.name}` : 'Task workspace record'}
        footer={
          <div style={{ width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            {canDelete ? (
              <Button variant="danger" size="sm" onClick={() => setConfirmDeleteOpen(true)}>
                <IconTrash size={13} />
                <span>Delete Task</span>
              </Button>
            ) : (
              <div />
            )}
            <Button variant="secondary" size="sm" onClick={onClose}>
              Close
            </Button>
          </div>
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          {/* Overview Header Card */}
          <div className="obsidian-card" style={{ padding: 18 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <Badge tone={priorityTone} showDot>{localTask.scoreLabel || 'Normal'}</Badge>
                <span className="font-mono-num" style={{ fontSize: 12, fontWeight: 600, color: 'var(--accent)' }}>
                  Score {localTask.priorityScore}
                </span>
                {localTask.team?.name && <Badge tone="neutral">{localTask.team.name}</Badge>}
              </div>
              <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
            </div>

            <h3 style={{ fontSize: 17, fontWeight: 600, color: 'var(--text-primary)', letterSpacing: '-0.015em', marginBottom: 8 }}>
              {localTask.title}
            </h3>
            <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.6, marginBottom: 16 }}>
              {localTask.description || 'No additional description provided for this milestone.'}
            </p>

            {/* Metadata Grid */}
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
              gap: 10,
              paddingTop: 14,
              borderTop: '1px solid var(--border-subtle)',
            }}>
              <div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 3 }}>Deadline</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 500, color: isOverdue ? 'var(--error)' : 'var(--text-primary)' }}>
                  <IconCalendar size={13} color={isOverdue ? 'var(--error)' : 'var(--text-muted)'} />
                  <span>{dl.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}</span>
                  {isOverdue && <Badge tone="error">Overdue</Badge>}
                </div>
              </div>

              <div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 3 }}>
                  {assigneeList.length > 1 ? `Assigned Members (${assigneeList.length})` : 'Assigned Member'}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                  {assigneeList.length > 0 ? (
                    assigneeList.slice(0, 3).map((person, idx) => (
                      <div key={person._id || idx} style={{ marginLeft: idx === 0 ? 0 : -6 }}>
                        <Avatar name={person.name} size={22} accent />
                      </div>
                    ))
                  ) : (
                    <Avatar name={assigneeName} size={22} accent />
                  )}
                  <span style={{ fontSize: 12.5, fontWeight: 500, color: 'var(--text-primary)' }}>{assigneeName}</span>
                </div>
              </div>

              <div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 3 }}>Weight Factors</div>
                <div className="font-mono-num" style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                  Impact {localTask.impact}/10 | Effort {localTask.effort}/10
                </div>
              </div>
            </div>

            {isMentor && localTask.assignmentBatchId && (
              <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--border-subtle)', display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--accent)' }}>
                  Bulk Group Batch Controls
                </div>
                {batchMsg.text && <StatusNotice type={batchMsg.type}>{batchMsg.text}</StatusNotice>}
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <input
                    type="datetime-local"
                    aria-label="Sync batch deadline"
                    value={batchDeadline}
                    onChange={(e) => setBatchDeadline(e.target.value)}
                    style={{ flex: 1, minWidth: 185, padding: '7px 10px', borderRadius: 8, fontSize: 12 }}
                  />
                  <Button type="button" variant="secondary" size="sm" loading={syncingBatch} onClick={handleSyncBatchDeadline}>
                    Sync Entire Batch Deadline
                  </Button>
                </div>
              </div>
            )}

            {/* Interactive Controls Row */}
            <div style={{
              display: 'grid',
              gridTemplateColumns: canReassign && assignableUsers.length > 0 ? '1fr 1fr' : '1fr',
              gap: 10,
              marginTop: 14,
              paddingTop: 14,
              borderTop: '1px solid var(--border-subtle)',
            }}>
              <Select
                id="details-status"
                label="Workflow Status"
                value={localTask.status}
                onChange={(e) => handleStatusChange(e.target.value)}
              >
                <option value="todo">To Do</option>
                <option value="in_progress">In Progress</option>
                <option value="in_review">In Review</option>
                <option value="done">Completed</option>
              </Select>

              {canReassign && assignableUsers.length > 0 && (
                <Select
                  id="details-reassign"
                  label="Reassign Member"
                  value={localTask.assignedTo?._id || ''}
                  onChange={(e) => handleReassign(e.target.value)}
                >
                  <option value="">Select assignee...</option>
                  {assignableUsers.map(m => (
                    <option key={m._id} value={m._id}>{m.name}</option>
                  ))}
                </Select>
              )}
            </div>

            {/* Quick Submission / Faculty Review Actions */}
            {((!isMentor && localTask.status !== 'done' && localTask.status !== 'in_review') ||
              (isMentor && localTask.status === 'in_review')) && (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
                {!isMentor && localTask.status !== 'done' && localTask.status !== 'in_review' && (
                  <Button type="button" variant="primary" size="sm" onClick={() => handleStatusChange('in_review')}>
                    Submit for Mentor Review
                  </Button>
                )}
                {isMentor && localTask.status === 'in_review' && (
                  <>
                    <Button type="button" variant="primary" size="sm" onClick={() => handleStatusChange('done')}>
                      Approve & Complete
                    </Button>
                    <Button type="button" variant="secondary" size="sm" onClick={() => handleStatusChange('in_progress')}>
                      Request Revision
                    </Button>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Subtasks Section */}
          <div className="obsidian-card" style={{ padding: 18 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
              <span style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--text-primary)' }}>
                Subtasks
              </span>
              <span className="font-mono-num" style={{ fontSize: 11.5, color: 'var(--accent)' }}>
                {completedSubs}/{subtasks.length} ({subPct}%)
              </span>
            </div>
            <ProgressBar value={subPct} height={5} style={{ marginBottom: 14 }} />

            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 12 }}>
              {subtasks.length === 0 ? (
                <div style={{ fontSize: 12.5, color: 'var(--text-muted)', padding: '6px 0' }}>
                  No subtasks added yet. Break down deliverables below.
                </div>
              ) : (
                subtasks.map(sub => (
                  <div
                    key={sub._id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      padding: '8px 10px',
                      borderRadius: 8,
                      background: 'var(--bg-input)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => handleToggleSubtask(sub._id)}
                      aria-label={sub.completed ? `Mark "${sub.title}" incomplete` : `Mark "${sub.title}" complete`}
                      style={{
                        width: 18,
                        height: 18,
                        borderRadius: 5,
                        background: sub.completed ? 'var(--accent)' : 'transparent',
                        border: `1.5px solid ${sub.completed ? 'var(--accent)' : 'var(--text-muted)'}`,
                        color: 'var(--accent-ink)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                        flexShrink: 0,
                      }}
                    >
                      {sub.completed && <IconCheck size={11} />}
                    </button>
                    <span style={{
                      flex: 1,
                      fontSize: 12.5,
                      color: sub.completed ? 'var(--text-muted)' : 'var(--text-primary)',
                      textDecoration: sub.completed ? 'line-through' : 'none',
                    }}>
                      {sub.title}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDeleteSubtask(sub._id)}
                      aria-label={`Delete subtask ${sub.title}`}
                      style={{
                        background: 'transparent',
                        border: 'none',
                        color: 'var(--text-muted)',
                        cursor: 'pointer',
                        display: 'flex',
                        padding: 3,
                      }}
                    >
                      <IconTrash size={12} />
                    </button>
                  </div>
                ))
              )}
            </div>

            <form onSubmit={handleAddSubtask} style={{ display: 'flex', gap: 8 }}>
              <input
                type="text"
                placeholder="Add new subtask step..."
                value={newSubtaskTitle}
                onChange={(e) => setNewSubtaskTitle(e.target.value)}
                style={{ flex: 1, padding: '8px 11px', borderRadius: 8, fontSize: 12.5 }}
              />
              <Button type="submit" variant="secondary" size="sm" loading={addingSubtask}>
                <IconPlus size={13} />
                <span>Add</span>
              </Button>
            </form>
          </div>

          {/* Deliverables Section (Drag & Drop Multer Upload + Links) */}
          <div className="obsidian-card" style={{ padding: 18 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
              <div>
                <div style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--text-primary)' }}>
                  Deliverables & Artifacts
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                  PDF, DOC, ZIP, Images, or Code up to 30 MB
                </div>
              </div>
              <Button type="button" variant="secondary" size="sm" onClick={() => setShowLinkForm(v => !v)}>
                <IconExternalLink size={12} />
                <span>{showLinkForm ? 'Hide Link' : 'Attach Link'}</span>
              </Button>
            </div>

            {uploadMsg.text && (
              <StatusNotice type={uploadMsg.type} style={{ marginBottom: 12 }}>
                {uploadMsg.text}
              </StatusNotice>
            )}

            {/* Drag and Drop Zone */}
            <div
              onDragOver={(e) => { e.preventDefault(); setDragActive(true); }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                if (e.dataTransfer.files?.[0]) uploadFile(e.dataTransfer.files[0]);
              }}
              onClick={() => fileInputRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInputRef.current?.click(); } }}
              style={{
                padding: '16px 14px',
                borderRadius: 10,
                border: `1.5px dashed ${dragActive ? 'var(--accent)' : 'var(--border)'}`,
                background: dragActive ? 'var(--accent-soft)' : 'var(--bg-input)',
                textAlign: 'center',
                cursor: uploading ? 'wait' : 'pointer',
                marginBottom: 12,
                transition: 'border-color 160ms ease, background-color 160ms ease',
              }}
            >
              <input
                ref={fileInputRef}
                type="file"
                style={{ display: 'none' }}
                onChange={(e) => {
                  if (e.target.files?.[0]) uploadFile(e.target.files[0]);
                  e.target.value = '';
                }}
              />
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, color: 'var(--text-secondary)', fontSize: 12.5, fontWeight: 500 }}>
                <IconUpload size={15} color="var(--accent)" />
                <span>{uploading ? 'Uploading deliverable...' : 'Drag and drop file here, or click to browse'}</span>
              </div>
            </div>

            {showLinkForm && (
              <form onSubmit={handleAddLink} style={{ display: 'grid', gridTemplateColumns: '1fr 1.2fr auto', gap: 8, marginBottom: 12 }}>
                <input
                  type="text"
                  placeholder="Label (e.g. GitHub PR)"
                  value={linkForm.name}
                  onChange={(e) => setLinkForm({ ...linkForm, name: e.target.value })}
                  style={{ padding: '7px 10px', borderRadius: 8, fontSize: 12 }}
                />
                <input
                  type="url"
                  required
                  placeholder="https://..."
                  value={linkForm.url}
                  onChange={(e) => setLinkForm({ ...linkForm, url: e.target.value })}
                  style={{ padding: '7px 10px', borderRadius: 8, fontSize: 12 }}
                />
                <Button type="submit" variant="primary" size="sm">Save</Button>
              </form>
            )}

            {attachments.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                {attachments.map(att => {
                  const isLink = att.fileType === 'link' || att.url?.startsWith('http');
                  return (
                    <div
                      key={att._id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                        padding: '8px 10px',
                        borderRadius: 8,
                        background: 'var(--bg-input)',
                        border: '1px solid var(--border-subtle)',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0 }}>
                        {isLink ? <IconExternalLink size={14} color="var(--accent)" /> : <IconFileText size={14} color="var(--accent)" />}
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 12.5, fontWeight: 500, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {att.name}
                          </div>
                          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                            {isLink ? 'External Resource' : 'Protected Deliverable File'}
                          </div>
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                        {isLink ? (
                          <a
                            href={att.url}
                            target="_blank"
                            rel="noreferrer"
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 5,
                              padding: '4px 9px',
                              borderRadius: 6,
                              background: 'var(--bg-elevated)',
                              border: '1px solid var(--border)',
                              color: 'var(--accent)',
                              fontSize: 11.5,
                              fontWeight: 600,
                              textDecoration: 'none',
                            }}
                          >
                            <IconExternalLink size={11} />
                            <span>Open</span>
                          </a>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleDownloadAttachment(att)}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 5,
                              padding: '4px 9px',
                              borderRadius: 6,
                              background: 'var(--bg-elevated)',
                              border: '1px solid var(--border)',
                              color: 'var(--accent)',
                              fontSize: 11.5,
                              fontWeight: 600,
                              cursor: 'pointer',
                            }}
                          >
                            <IconDownload size={11} />
                            <span>Download</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDeleteAttachment(att._id)}
                          aria-label={`Remove ${att.name}`}
                          style={{
                            width: 26,
                            height: 26,
                            borderRadius: 6,
                            background: 'transparent',
                            border: '1px solid transparent',
                            color: 'var(--text-muted)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            cursor: 'pointer',
                          }}
                        >
                          <IconTrash size={12} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Submission Notes */}
          <div className="obsidian-card" style={{ padding: 18 }}>
            <div style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 8 }}>
              Submission Notes
            </div>
            {notesMsg.text && (
              <StatusNotice type={notesMsg.type} style={{ marginBottom: 10 }}>
                {notesMsg.text}
              </StatusNotice>
            )}
            <textarea
              rows={2}
              placeholder="Document methodology notes, verification summary, or completion remarks..."
              value={submissionNotes}
              onChange={(e) => setSubmissionNotes(e.target.value)}
              style={{ width: '100%', padding: '9px 11px', borderRadius: 9, fontSize: 12.5, marginBottom: 10 }}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <Button type="button" variant="secondary" size="sm" loading={savingNotes} onClick={handleSaveSubmissionNotes}>
                Save Notes
              </Button>
            </div>
          </div>

          {/* Mentor Feedback Section */}
          <div
            className="obsidian-card"
            style={{
              padding: 18,
              borderColor: localTask.mentorNotes ? 'var(--accent-border)' : 'var(--border)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <IconMessage size={14} color="var(--accent)" />
              <span style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--text-primary)' }}>
                Mentor Feedback
              </span>
              {isMentor && <Badge tone="accent">Sends live alert</Badge>}
            </div>

            {mentorMsg.text && (
              <StatusNotice type={mentorMsg.type} style={{ marginBottom: 10 }}>
                {mentorMsg.text}
              </StatusNotice>
            )}

            {isMentor ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <textarea
                  rows={2}
                  placeholder="Write evaluation notes, revision guidance, or milestone approval..."
                  value={mentorNotes}
                  onChange={(e) => setMentorNotes(e.target.value)}
                  style={{ width: '100%', padding: '9px 11px', borderRadius: 9, fontSize: 12.5 }}
                />

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: 8, alignItems: 'end' }}>
                  <div>
                    <label htmlFor="faculty-grade-score" style={{ display: 'block', fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>
                      Marks Obtained
                    </label>
                    <input
                      id="faculty-grade-score"
                      type="number"
                      step="0.5"
                      min="0"
                      placeholder="e.g. 90"
                      value={gradeScore}
                      onChange={(e) => setGradeScore(e.target.value)}
                      style={{ width: '100%', padding: '7px 10px', borderRadius: 8, fontSize: 12.5 }}
                    />
                  </div>
                  <div>
                    <label htmlFor="faculty-grade-max" style={{ display: 'block', fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>
                      Out Of Max
                    </label>
                    <input
                      id="faculty-grade-max"
                      type="number"
                      min="1"
                      placeholder="100"
                      value={gradeMaxScore}
                      onChange={(e) => setGradeMaxScore(e.target.value)}
                      style={{ width: '100%', padding: '7px 10px', borderRadius: 8, fontSize: 12.5 }}
                    />
                  </div>
                  <Button type="button" variant="primary" size="sm" loading={savingGrade} onClick={handleSaveFacultyGrade}>
                    Save Grade
                  </Button>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <Button type="button" variant="secondary" size="sm" loading={savingMentorNotes} onClick={handleSaveMentorNotes}>
                    Save Feedback Only
                  </Button>
                </div>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {localTask.facultyGrade && typeof localTask.facultyGrade.score === 'number' && (
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 10px', borderRadius: 8, background: 'var(--accent-soft)', border: '1px solid var(--accent-border)' }}>
                    <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--accent)' }}>Official Faculty Evaluation Grade</span>
                    <span className="font-mono-num" style={{ fontSize: 14, fontWeight: 700, color: 'var(--accent)' }}>
                      {localTask.facultyGrade.score} / {localTask.facultyGrade.maxScore || 100}
                    </span>
                  </div>
                )}
                <div style={{ fontSize: 13, color: localTask.mentorNotes ? 'var(--text-primary)' : 'var(--text-muted)', lineHeight: 1.55 }}>
                  {localTask.mentorNotes || 'No mentor evaluation notes recorded yet.'}
                </div>
              </div>
            )}
          </div>

          {/* Timestamped Discussion Thread */}
          <div className="obsidian-card" style={{ padding: 18 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
              <span style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--text-primary)' }}>
                Discussion Thread
              </span>
              <span className="font-mono-num" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                {(localTask.comments || []).length} comment{(localTask.comments || []).length === 1 ? '' : 's'}
              </span>
            </div>

            {(localTask.comments || []).length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 12, maxHeight: 200, overflowY: 'auto' }}>
                {localTask.comments.map((c, idx) => (
                  <div
                    key={c._id || idx}
                    style={{
                      padding: '9px 11px',
                      borderRadius: 8,
                      background: 'var(--bg-input)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                      <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--accent)' }}>
                        {c.authorName || 'Member'}
                      </span>
                      <span className="font-mono-num" style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                        {c.createdAt ? new Date(c.createdAt).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''}
                      </span>
                    </div>
                    <div style={{ fontSize: 12.5, color: 'var(--text-primary)', lineHeight: 1.45 }}>
                      {c.text}
                    </div>
                  </div>
                ))}
              </div>
            )}

            <form onSubmit={handleAddComment} style={{ display: 'flex', gap: 8 }}>
              <input
                type="text"
                placeholder="Write a reply or clarification..."
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                style={{ flex: 1, padding: '8px 11px', borderRadius: 8, fontSize: 12.5 }}
              />
              <Button type="submit" variant="secondary" size="sm" loading={postingComment}>
                Post
              </Button>
            </form>
          </div>

          {/* AI Deliverable Evaluation (Restrained Champagne Identity) */}
          <div
            className="obsidian-card"
            style={{
              padding: 18,
              borderColor: 'var(--accent-border)',
              background: 'linear-gradient(180deg, rgba(212, 185, 140, 0.06) 0%, var(--bg-card) 100%)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <IconSparkles size={15} color="var(--accent)" />
                <span style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--text-primary)' }}>
                  AI Deliverable Evaluation
                </span>
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                loading={evaluatingAI}
                onClick={handleRunAiReview}
                style={{ borderColor: 'var(--accent-border)', color: 'var(--accent)' }}
              >
                <IconSparkles size={13} color="var(--accent)" />
                <span>{localTask.aiReview ? 'Re-evaluate' : 'Run AI Review'}</span>
              </Button>
            </div>

            {localTask.aiReview ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                  <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>Quality Score</span>
                  <span className="font-mono-num" style={{ fontSize: 18, fontWeight: 600, color: 'var(--accent)' }}>
                    {localTask.aiReview.score} / 100
                  </span>
                </div>
                <ProgressBar value={localTask.aiReview.score} height={6} color="var(--accent)" />
                <div style={{ fontSize: 12.5, color: 'var(--text-primary)', lineHeight: 1.6, marginTop: 4 }}>
                  {localTask.aiReview.feedback}
                </div>
              </div>
            ) : (
              <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                Evaluate subtask progress, attached deliverables, and submission notes using Gemini AI or the built-in Academic Heuristic Rules Engine.
              </div>
            )}
          </div>
        </div>
      </Drawer>

      <ConfirmDialog
        isOpen={confirmDeleteOpen}
        onClose={() => setConfirmDeleteOpen(false)}
        onConfirm={handleConfirmDelete}
        title="Delete Milestone"
        message={`Permanently delete "${localTask.title}"? Subtasks and deliverable records on this milestone cannot be recovered.`}
        confirmLabel="Delete Milestone"
        loading={deleting}
      />
    </>
  );
}
