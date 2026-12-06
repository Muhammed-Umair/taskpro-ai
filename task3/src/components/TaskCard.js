import React, { useState } from 'react';
import {
  IconCalendar,
  IconPaperclip,
  IconCheckCircle,
  IconMessage,
  IconSparkles,
  IconTrash,
} from './Icons';
import { Badge, Avatar, ProgressBar, Select } from './ui';

const PRIORITY_TONES = {
  Critical: 'critical',
  High: 'high',
  Medium: 'medium',
  Low: 'low',
};

const STATUS_META = {
  todo: { label: 'To Do', tone: 'neutral' },
  in_progress: { label: 'In Progress', tone: 'accent' },
  in_review: { label: 'In Review', tone: 'warning' },
  done: { label: 'Completed', tone: 'success' },
};

export default function TaskCard({
  task,
  compact = false,
  onSelect,
  onStatusChange,
  onRequestDelete,
}) {
  const [hovered, setHovered] = useState(false);

  const deadlineDate = new Date(task.deadline);
  const now = new Date();
  const isOverdue = task.status !== 'done' && deadlineDate < now;
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfDl = new Date(deadlineDate.getFullYear(), deadlineDate.getMonth(), deadlineDate.getDate());
  const calDiff = Math.round((startOfDl - startOfToday) / (1000 * 60 * 60 * 24));

  const getDeadlineText = () => {
    if (task.status === 'done') return 'Completed';
    if (isOverdue && calDiff === 0) return 'Overdue today';
    if (isOverdue) return `${Math.abs(calDiff)}d overdue`;
    if (calDiff === 0) return 'Due today';
    if (calDiff === 1) return 'Due tomorrow';
    return deadlineDate.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
  };

  const subtasks = task.subtasks || [];
  const completedSubs = subtasks.filter(s => s.completed).length;
  const subPct = subtasks.length > 0 ? Math.round((completedSubs / subtasks.length) * 100) : 0;
  const attachmentsCount = task.attachments?.length || 0;
  const assigneeList = [];
  const seenIds = new Set();
  for (const person of [task.assignedTo, ...(task.assignees || [])]) {
    if (person && person.name) {
      const pid = String(person._id || person.name);
      if (!seenIds.has(pid)) {
        seenIds.add(pid);
        assigneeList.push(person);
      }
    }
  }
  if (assigneeList.length === 0) {
    assigneeList.push({ _id: 'fallback', name: task.createdBy?.name || 'Member' });
  }
  const priorityTone = PRIORITY_TONES[task.scoreLabel] || 'neutral';
  const statusMeta = STATUS_META[task.status] || STATUS_META.todo;

  return (
    <article
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onClick={() => onSelect && onSelect(task)}
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          if (onSelect) onSelect(task);
        }
      }}
      style={{
        background: 'var(--bg-card)',
        border: `1px solid ${hovered ? '#474744' : isOverdue ? 'rgba(223, 119, 119, 0.35)' : 'var(--border)'}`,
        borderRadius: 12,
        padding: compact ? '13px 14px' : '16px 18px',
        cursor: 'pointer',
        display: 'flex',
        flexDirection: 'column',
        gap: compact ? 10 : 12,
        transition: 'border-color 160ms ease, transform 160ms ease, background-color 160ms ease',
        transform: hovered ? 'translateY(-1px)' : 'none',
      }}
    >
      {/* Header Row: Priority + Mono Score + Quick Action */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
          <Badge tone={priorityTone} showDot>
            {task.scoreLabel || 'Medium'}
          </Badge>
          <span
            className="font-mono-num"
            title="Computed Priority Score"
            style={{
              fontSize: 11.5,
              fontWeight: 600,
              color: 'var(--accent)',
            }}
          >
            {task.priorityScore}
          </span>
        </div>

        <div
          style={{ display: 'flex', alignItems: 'center', gap: 6 }}
          onClick={(e) => e.stopPropagation()}
        >
          {onStatusChange ? (
            <Select
              size="xs"
              aria-label={`Change status for ${task.title}`}
              value={task.status}
              onChange={(e) => onStatusChange(task._id, e.target.value)}
              style={{
                background: 'var(--bg-elevated)',
                color: statusMeta.tone === 'success' ? 'var(--success)' : statusMeta.tone === 'warning' ? 'var(--warning)' : statusMeta.tone === 'accent' ? 'var(--accent)' : 'var(--text-secondary)',
                minWidth: 108,
              }}
            >
              <option value="todo">To Do</option>
              <option value="in_progress">In Progress</option>
              <option value="in_review">In Review</option>
              <option value="done">Completed</option>
            </Select>
          ) : (
            <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
          )}

          {onRequestDelete && !compact && (
            <button
              type="button"
              onClick={() => onRequestDelete(task)}
              aria-label={`Delete ${task.title}`}
              title="Delete milestone"
              style={{
                width: 26,
                height: 26,
                borderRadius: 7,
                background: 'transparent',
                border: '1px solid transparent',
                color: 'var(--text-muted)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
              }}
            >
              <IconTrash size={13} />
            </button>
          )}
        </div>
      </div>

      {/* Title & Short Description */}
      <div>
        {task.team?.name && (
          <div style={{ marginBottom: 6 }}>
            <Badge tone="neutral" style={{ fontSize: 10.5, padding: '2px 7px' }}>
              {task.team.name}
            </Badge>
          </div>
        )}
        <h3
          style={{
            fontSize: compact ? 13.5 : 14.5,
            fontWeight: 600,
            color: task.status === 'done' ? 'var(--text-secondary)' : 'var(--text-primary)',
            textDecoration: task.status === 'done' ? 'line-through' : 'none',
            letterSpacing: '-0.01em',
            lineHeight: 1.38,
            marginBottom: task.description && !compact ? 5 : 0,
          }}
        >
          {task.title}
        </h3>
        {task.description && !compact && (
          <p
            style={{
              fontSize: 12.5,
              color: 'var(--text-secondary)',
              lineHeight: 1.5,
              display: '-webkit-box',
              WebkitLineClamp: 2,
              WebkitBoxOrient: 'vertical',
              overflow: 'hidden',
            }}
          >
            {task.description}
          </p>
        )}
      </div>

      {/* Subtask Completion Bar */}
      {subtasks.length > 0 && (
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--text-muted)', marginBottom: 5 }}>
            <span>Subtasks</span>
            <span className="font-mono-num" style={{ color: subPct === 100 ? 'var(--success)' : 'var(--text-secondary)' }}>
              {completedSubs}/{subtasks.length}
            </span>
          </div>
          <ProgressBar value={subPct} height={4} color={subPct === 100 ? 'var(--success)' : 'var(--accent)'} />
        </div>
      )}

      {/* Footer Indicators */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          paddingTop: 10,
          borderTop: '1px solid var(--border-subtle)',
          fontSize: 11.5,
          color: 'var(--text-muted)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              color: isOverdue ? 'var(--error)' : task.status === 'done' ? 'var(--success)' : 'var(--text-secondary)',
              fontWeight: isOverdue ? 600 : 500,
              whiteSpace: 'nowrap',
            }}
          >
            {task.status === 'done' ? <IconCheckCircle size={12} color="var(--success)" /> : <IconCalendar size={12} />}
            <span>{getDeadlineText()}</span>
          </span>

          {attachmentsCount > 0 && (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }} title={`${attachmentsCount} deliverable(s)`}>
              <IconPaperclip size={12} />
              <span className="font-mono-num">{attachmentsCount}</span>
            </span>
          )}

          {task.mentorNotes && (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: 'var(--accent)' }} title="Mentor feedback available">
              <IconMessage size={12} />
            </span>
          )}

          {task.aiReview?.score && (
            <span className="font-mono-num" style={{ display: 'inline-flex', alignItems: 'center', gap: 3, color: 'var(--accent)' }} title="AI Quality Score">
              <IconSparkles size={11} />
              {task.aiReview.score}
            </span>
          )}
        </div>

        <div
          style={{ display: 'flex', alignItems: 'center', flexShrink: 0 }}
          title={assigneeList.map(a => a.name).join(', ')}
        >
          {assigneeList.slice(0, 3).map((person, idx) => (
            <div key={person._id || idx} style={{ marginLeft: idx === 0 ? 0 : -6 }}>
              <Avatar name={person.name} size={22} />
            </div>
          ))}
          {assigneeList.length > 3 && (
            <span
              className="font-mono-num"
              style={{
                marginLeft: 4,
                fontSize: 10.5,
                color: 'var(--text-secondary)',
                fontWeight: 600,
              }}
            >
              +{assigneeList.length - 3}
            </span>
          )}
        </div>
      </div>
    </article>
  );
}
