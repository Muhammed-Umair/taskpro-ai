import React, { useState, useMemo, useEffect } from 'react';
import API from '../api';
import { IconSparkles, IconPlus, IconTrash } from './Icons';
import { Drawer, Button, Input, Select, Textarea, Badge, StatusNotice } from './ui';

function calculateScorePreview(deadline, effort, impact) {
  if (!deadline) return null;
  const now = new Date();
  const dl = new Date(deadline);
  if (Number.isNaN(dl.getTime())) return null;
  const diffDays = (dl - now) / (1000 * 60 * 60 * 24);
  const daysLeft = Math.max(diffDays, 0);
  const urgency = Math.max(10 - daysLeft / 3, 1);
  const effortInverse = 11 - Number(effort || 5);
  const overdueBoost = diffDays < 0 ? Math.min(Math.abs(diffDays) * 0.2, 1.5) : 0;
  const score = Math.min(10, Number(impact || 5) * 0.4 + urgency * 0.4 + effortInverse * 0.2 + overdueBoost);
  return Math.round(score * 10) / 10;
}

function getScoreBadge(score) {
  if (score === null) return { label: 'Pending Deadline', tone: 'neutral' };
  if (score >= 8) return { label: 'Critical', tone: 'critical' };
  if (score >= 6) return { label: 'High', tone: 'high' };
  if (score >= 4) return { label: 'Medium', tone: 'medium' };
  return { label: 'Low', tone: 'low' };
}

export default function CreateTaskDrawer({
  isOpen,
  onClose,
  onCreated,
  isManagerMode = false,
  assignableUsers = [],
  groups = [],
  defaultTeamId = '',
  currentUserId,
}) {
  const [form, setForm] = useState({
    title: '',
    description: '',
    deadline: '',
    effort: 5,
    impact: 5,
    teamId: defaultTeamId || '',
    assignedTo: currentUserId || '',
    assignees: currentUserId ? [currentUserId] : [],
    assignToAllInTeam: false,
    subtasks: [],
  });
  const [newSubtask, setNewSubtask] = useState('');
  const [aiGenerating, setAiGenerating] = useState(false);
  const [aiNotice, setAiNotice] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (isOpen) {
      setError('');
      setAiNotice('');
      setNewSubtask('');
      const initialStudentGroup = !isManagerMode && defaultTeamId
        ? (groups.find(g => g._id === defaultTeamId && g.allowStudentTasks)?._id || '')
        : '';
      setForm({
        title: '',
        description: '',
        deadline: '',
        effort: 5,
        impact: 5,
        teamId: isManagerMode ? (defaultTeamId || (groups[0]?._id || '')) : initialStudentGroup,
        assignedTo: isManagerMode ? '' : (currentUserId || ''),
        assignees: isManagerMode ? [] : (currentUserId ? [currentUserId] : []),
        assignToAllInTeam: false,
        subtasks: [],
      });
    }
  }, [isOpen, isManagerMode, currentUserId, defaultTeamId, groups]);

  const liveScore = useMemo(
    () => calculateScorePreview(form.deadline, form.effort, form.impact),
    [form.deadline, form.effort, form.impact]
  );
  const scoreMeta = useMemo(() => getScoreBadge(liveScore), [liveScore]);

  const handleAiDeconstruct = async () => {
    setError('');
    setAiNotice('');
    if (!form.title.trim()) {
      setError('Enter a task title first so AI can generate subtasks.');
      return;
    }
    setAiGenerating(true);
    try {
      const { data } = await API.post('/api/tasks/ai-breakdown', {
        title: form.title.trim(),
        description: form.description,
      });
      setForm(prev => ({
        ...prev,
        effort: data.suggestedEffort || prev.effort,
        impact: data.suggestedImpact || prev.impact,
        subtasks: Array.isArray(data.subtasks) ? data.subtasks.map(s => s.title).filter(Boolean) : prev.subtasks,
      }));
      setAiNotice('Generated subtasks and suggested effort/impact values. Review or edit below.');
    } catch (err) {
      setError(err.response?.data?.message || 'AI task breakdown could not complete.');
    } finally {
      setAiGenerating(false);
    }
  };

  const handleAddSubtaskLine = () => {
    if (!newSubtask.trim()) return;
    setForm(prev => ({ ...prev, subtasks: [...prev.subtasks, newSubtask.trim()] }));
    setNewSubtask('');
  };

  const toggleAssignee = (uid) => {
    setForm(prev => {
      const current = prev.assignees || [];
      const next = current.includes(uid)
        ? current.filter(id => id !== uid)
        : [...current, uid];
      return { ...prev, assignees: next, assignedTo: next[0] || '' };
    });
  };

  const handleSubmit = async (e) => {
    if (e) e.preventDefault();
    setError('');

    if (!form.title.trim()) {
      return setError('Milestone title is required.');
    }
    if (!form.deadline) {
      return setError('Target deadline is required.');
    }
    const targetIds = isManagerMode
      ? (form.assignees?.length ? form.assignees : (form.assignedTo ? [form.assignedTo] : []))
      : [currentUserId].filter(Boolean);
    if (isManagerMode && !form.assignToAllInTeam && targetIds.length === 0) {
      return setError('Select at least one team member or enable Assign to Entire Group.');
    }

    setSubmitting(true);
    try {
      const formattedSubtasks = form.subtasks
        .map(t => t.trim())
        .filter(Boolean)
        .map(t => ({ title: t, completed: false }));

      const { data } = await API.post('/api/tasks', {
        title: form.title.trim(),
        description: form.description,
        deadline: form.deadline,
        effort: Number(form.effort),
        impact: Number(form.impact),
        teamId: form.teamId ? form.teamId : undefined,
        assignToAllInTeam: isManagerMode && Boolean(form.assignToAllInTeam && form.teamId),
        assignedTo: form.assignToAllInTeam ? undefined : targetIds[0],
        assignees: form.assignToAllInTeam ? undefined : targetIds,
        subtasks: formattedSubtasks,
      });
      if (onCreated) onCreated(data);
      onClose();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to save milestone.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Drawer
      isOpen={isOpen}
      onClose={onClose}
      width={520}
      title={isManagerMode ? 'Assign Milestone' : 'Create Milestone'}
      subtitle="Priority score updates automatically from impact, urgency, and effort."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button variant="primary" onClick={handleSubmit} loading={submitting}>
            {submitting
              ? isManagerMode ? 'Assigning...' : 'Creating...'
              : isManagerMode ? 'Assign Task' : 'Create Task'}
          </Button>
        </>
      }
    >
      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
        {error && <StatusNotice type="error">{error}</StatusNotice>}

        {/* Live Priority Score Preview */}
        <div
          style={{
            padding: '14px 16px',
            borderRadius: 12,
            background: 'var(--bg-card)',
            border: '1px solid var(--border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 14,
          }}
        >
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-primary)' }}>
                Live Priority Projection
              </span>
              <Badge tone={scoreMeta.tone} showDot>{scoreMeta.label}</Badge>
            </div>
            <div className="font-mono-num" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
              Score = (Impact x 0.4) + (Urgency x 0.4) + ((11 - Effort) x 0.2)
            </div>
          </div>
          <div
            className="font-mono-num"
            style={{
              fontSize: 24,
              fontWeight: 600,
              color: liveScore !== null ? 'var(--accent)' : 'var(--text-muted)',
              letterSpacing: '-0.02em',
              flexShrink: 0,
            }}
          >
            {liveScore !== null ? liveScore.toFixed(1) : '-'}
          </div>
        </div>

        {/* Section 1: Task Information */}
        <section style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{
            fontSize: 11,
            fontWeight: 600,
            textTransform: 'uppercase',
            letterSpacing: '0.08em',
            color: 'var(--accent-secondary)',
            paddingBottom: 6,
            borderBottom: '1px solid var(--border-subtle)',
          }}>
            Task Information
          </div>

          <Input
            id="drawer-task-title"
            label="Milestone Title *"
            placeholder="e.g. Finalize System Architecture & API Specification"
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
          />

          <Textarea
            id="drawer-task-desc"
            label="Description"
            rows={3}
            placeholder="Scope, deliverable expectations, and key evaluation criteria..."
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
          />

          {isManagerMode && groups.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <Select
                id="drawer-team"
                label="Classroom Group"
                value={form.teamId}
                onChange={(e) => setForm({ ...form, teamId: e.target.value })}
              >
                <option value="">No Group (Direct Assignment)</option>
                {groups.map(g => (
                  <option key={g._id} value={g._id}>
                    {g.name} ({g.membersCount ?? g.members?.length ?? 0} members)
                  </option>
                ))}
              </Select>

              {form.teamId && (
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 9,
                    padding: '9px 12px',
                    borderRadius: 9,
                    background: form.assignToAllInTeam ? 'var(--accent-soft)' : 'var(--bg-input)',
                    border: `1px solid ${form.assignToAllInTeam ? 'var(--accent-border)' : 'var(--border)'}`,
                    cursor: 'pointer',
                    fontSize: 12.5,
                    color: form.assignToAllInTeam ? 'var(--accent)' : 'var(--text-secondary)',
                    fontWeight: 500,
                  }}
                >
                  <input
                    type="checkbox"
                    checked={form.assignToAllInTeam}
                    onChange={(e) => setForm({ ...form, assignToAllInTeam: e.target.checked })}
                    style={{ accentColor: 'var(--accent)', width: 15, height: 15, cursor: 'pointer' }}
                  />
                  <span>Assign to all joined members in this Classroom group</span>
                </label>
              )}
            </div>
          )}

          {!isManagerMode && groups.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <Select
                id="drawer-student-team"
                label="Workspace / Classroom Group"
                value={form.teamId}
                onChange={(e) => setForm({ ...form, teamId: e.target.value })}
              >
                <option value="">Personal Workspace (Private to You)</option>
                {groups.map(g => (
                  <option key={g._id} value={g._id} disabled={!g.allowStudentTasks}>
                    {g.name} - {g.allowStudentTasks ? 'Student Tasks Allowed' : 'Faculty-Assigned Only'}
                  </option>
                ))}
              </Select>
              {defaultTeamId && groups.some(g => g._id === defaultTeamId && !g.allowStudentTasks) && !form.teamId && (
                <StatusNotice type="info">
                  That Classroom group is set to Faculty-Assigned Only. New milestones you create here stay in your private Personal Workspace.
                </StatusNotice>
              )}
              {form.teamId && (
                <p style={{ fontSize: 11.5, color: 'var(--text-muted)', margin: 0 }}>
                  Tasks added to a Classroom group are tracked by your Faculty Mentor alongside assigned milestones.
                </p>
              )}
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {isManagerMode && !form.assignToAllInTeam && (
              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                  <label style={{ fontSize: 12.5, fontWeight: 500, color: 'var(--text-secondary)' }}>
                    Assign Team Member(s) *
                  </label>
                  <span style={{ fontSize: 11, color: 'var(--accent)' }}>
                    {form.assignees.length > 1
                      ? `${form.assignees.length} collaborators (Shared Milestone)`
                      : form.assignees.length === 1
                        ? '1 selected'
                        : 'Pick 1 or multiple for pair work'}
                  </span>
                </div>
                {assignableUsers.length === 0 ? (
                  <div style={{ fontSize: 12, color: 'var(--text-muted)', padding: '8px 10px', borderRadius: 8, background: 'var(--bg-input)', border: '1px solid var(--border)' }}>
                    No joined members available yet.
                  </div>
                ) : (
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: 7,
                      maxHeight: 132,
                      overflowY: 'auto',
                      padding: 10,
                      borderRadius: 10,
                      background: 'var(--bg-input)',
                      border: '1px solid var(--border)',
                    }}
                  >
                    {assignableUsers.map(m => {
                      const active = form.assignees.includes(m._id);
                      return (
                        <button
                          key={m._id}
                          type="button"
                          onClick={() => toggleAssignee(m._id)}
                          aria-pressed={active}
                          style={{
                            padding: '5px 10px',
                            borderRadius: 8,
                            fontSize: 12,
                            fontWeight: active ? 600 : 500,
                            background: active ? 'var(--accent-soft)' : 'var(--bg-card)',
                            border: `1px solid ${active ? 'var(--accent-border)' : 'var(--border)'}`,
                            color: active ? 'var(--accent)' : 'var(--text-secondary)',
                            cursor: 'pointer',
                          }}
                        >
                          {m.name}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            <Input
              id="drawer-deadline"
              label="Target Deadline *"
              type="datetime-local"
              value={form.deadline}
              onChange={(e) => setForm({ ...form, deadline: e.target.value })}
            />
          </div>
        </section>

        {/* AI Task Deconstruction */}
        <section
          style={{
            padding: '14px 16px',
            borderRadius: 12,
            background: 'var(--bg-card)',
            border: '1px solid var(--accent-border)',
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>
                <IconSparkles size={14} color="var(--accent)" />
                <span>AI Task Deconstruction</span>
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 2 }}>
                Generate actionable subtasks and estimate effort/impact from title context.
              </div>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              loading={aiGenerating}
              onClick={handleAiDeconstruct}
              style={{ borderColor: 'var(--accent-border)', color: 'var(--accent)' }}
            >
              <IconSparkles size={13} color="var(--accent)" />
              <span>{aiGenerating ? 'Analyzing...' : 'Deconstruct with AI'}</span>
            </Button>
          </div>

          {aiNotice && <StatusNotice type="success">{aiNotice}</StatusNotice>}

          {form.subtasks.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {form.subtasks.map((st, idx) => (
                <div
                  key={idx}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    background: 'var(--bg-input)',
                    border: '1px solid var(--border)',
                    borderRadius: 8,
                    padding: '6px 9px',
                  }}
                >
                  <span className="font-mono-num" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    0{idx + 1}
                  </span>
                  <input
                    type="text"
                    value={st}
                    onChange={(e) => {
                      const next = [...form.subtasks];
                      next[idx] = e.target.value;
                      setForm({ ...form, subtasks: next });
                    }}
                    style={{
                      flex: 1,
                      background: 'transparent',
                      border: 'none',
                      padding: '2px 4px',
                      fontSize: 12.5,
                      boxShadow: 'none',
                    }}
                  />
                  <button
                    type="button"
                    aria-label="Remove generated subtask"
                    onClick={() => setForm({ ...form, subtasks: form.subtasks.filter((_, i) => i !== idx) })}
                    style={{
                      background: 'transparent',
                      border: 'none',
                      color: 'var(--text-muted)',
                      cursor: 'pointer',
                      display: 'flex',
                      padding: 3,
                    }}
                  >
                    <IconTrash size={13} />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Manual quick subtask line */}
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              type="text"
              placeholder="Add custom subtask step..."
              value={newSubtask}
              onChange={(e) => setNewSubtask(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddSubtaskLine();
                }
              }}
              style={{ flex: 1, padding: '7px 10px', borderRadius: 8, fontSize: 12.5 }}
            />
            <Button type="button" variant="secondary" size="sm" onClick={handleAddSubtaskLine}>
              <IconPlus size={13} />
              <span>Add</span>
            </Button>
          </div>
        </section>

        {/* Section 2: Priority Configuration */}
        <section style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{
            fontSize: 11,
            fontWeight: 600,
            textTransform: 'uppercase',
            letterSpacing: '0.08em',
            color: 'var(--accent-secondary)',
            paddingBottom: 6,
            borderBottom: '1px solid var(--border-subtle)',
          }}>
            Priority Configuration
          </div>

          <div style={{ padding: '12px 14px', borderRadius: 10, background: 'var(--bg-card)', border: '1px solid var(--border)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <div>
                <label htmlFor="slider-impact" style={{ fontSize: 12.5, fontWeight: 500, color: 'var(--text-primary)' }}>
                  Academic / Project Impact
                </label>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>40% weight in priority ranking</div>
              </div>
              <span className="font-mono-num" style={{ fontSize: 14, fontWeight: 600, color: 'var(--accent)', padding: '2px 9px', borderRadius: 6, background: 'var(--accent-soft)', border: '1px solid var(--accent-border)' }}>
                {form.impact} / 10
              </span>
            </div>
            <input
              id="slider-impact"
              type="range"
              min="1"
              max="10"
              value={form.impact}
              onChange={(e) => setForm({ ...form, impact: Number(e.target.value) })}
              style={{ width: '100%' }}
            />
          </div>

          <div style={{ padding: '12px 14px', borderRadius: 10, background: 'var(--bg-card)', border: '1px solid var(--border)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <div>
                <label htmlFor="slider-effort" style={{ fontSize: 12.5, fontWeight: 500, color: 'var(--text-primary)' }}>
                  Estimated Effort
                </label>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Lower effort tasks score slightly higher (20% weight)</div>
              </div>
              <span className="font-mono-num" style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-primary)', padding: '2px 9px', borderRadius: 6, background: 'var(--bg-elevated)', border: '1px solid var(--border)' }}>
                {form.effort} / 10
              </span>
            </div>
            <input
              id="slider-effort"
              type="range"
              min="1"
              max="10"
              value={form.effort}
              onChange={(e) => setForm({ ...form, effort: Number(e.target.value) })}
              style={{ width: '100%' }}
            />
          </div>
        </section>
      </form>
    </Drawer>
  );
}
