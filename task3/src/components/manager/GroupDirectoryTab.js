import React from 'react';
import { IconPlus, IconTrash } from '../Icons';
import { Button, Card, Badge, EmptyState } from '../ui';

export default function GroupDirectoryTab({
  myGroups,
  selectedTeamId,
  copiedGroupId,
  onSelectTeamId,
  onOpenCreateGroup,
  onCopyJoinCode,
  onRegenerateCode,
  onApproveAllRequests,
  onRespondJoinRequest,
  onToggleJoinMode,
  onToggleAllowStudentTasks,
  onToggleJoinEnabled,
  onConfirmDeleteGroup,
}) {
  return (
    <Card padding={20}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
        <div>
          <h3 style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-primary)' }}>
            My Classroom Groups ({myGroups.length})
          </h3>
          <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
            Create separate class/project groups, share join codes, and toggle auto-join vs faculty approval
          </p>
        </div>
        <Button variant="primary" size="sm" onClick={onOpenCreateGroup}>
          <IconPlus size={13} />
          <span>Create Group</span>
        </Button>
      </div>

      {myGroups.length === 0 ? (
        <EmptyState
          title="No Classroom groups created yet"
          description="Create your first group to generate a join code for your students."
          action={<Button size="sm" onClick={onOpenCreateGroup}>Create First Group</Button>}
        />
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 14 }}>
          {myGroups.map(g => {
            const isSelected = selectedTeamId === g._id;
            const pendingCnt = g.pendingRequests?.length || 0;
            return (
              <div
                key={g._id}
                style={{
                  padding: 16,
                  borderRadius: 12,
                  background: 'var(--bg-input)',
                  border: `1px solid ${isSelected ? 'var(--accent)' : 'var(--border)'}`,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 12,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 14.5, fontWeight: 600, color: 'var(--text-primary)' }}>{g.name}</div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                      {[g.subject, g.semester].filter(Boolean).join(' | ') || 'Academic Supervision Group'}
                    </div>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4, flexShrink: 0 }}>
                    <Badge tone={g.joinMode === 'approval' ? 'warning' : 'success'}>
                      {g.joinMode === 'approval' ? 'Approval Mode' : 'Auto-Join'}
                    </Badge>
                    <Badge tone={g.allowStudentTasks ? 'accent' : 'neutral'}>
                      {g.allowStudentTasks ? 'Student Tasks Allowed' : 'Faculty-Assigned Only'}
                    </Badge>
                  </div>
                </div>

                <div style={{ padding: '9px 11px', borderRadius: 9, background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <div>
                    <div style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>JOIN CODE</div>
                    <div className="font-mono-num" style={{ fontSize: 15, fontWeight: 600, letterSpacing: '0.07em', color: g.joinCodeEnabled ? 'var(--accent)' : 'var(--text-muted)' }}>
                      {g.joinCode} {!g.joinCodeEnabled && '(Locked)'}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <Button variant="secondary" size="sm" onClick={() => onCopyJoinCode(g)}>
                      {copiedGroupId === g._id ? 'Copied' : 'Copy'}
                    </Button>
                    <Button variant="secondary" size="sm" onClick={() => onRegenerateCode(g)} title="Generate fresh join code">
                      New Code
                    </Button>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12, color: 'var(--text-secondary)' }}>
                  <span>{g.members?.length || 0} active member{(g.members?.length || 0) === 1 ? '' : 's'}</span>
                  {pendingCnt > 0 && <Badge tone="warning">{pendingCnt} pending</Badge>}
                </div>

                {pendingCnt > 0 && (
                  <div style={{ paddingTop: 10, borderTop: '1px solid var(--border-subtle)', display: 'flex', flexDirection: 'column', gap: 7 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--warning)' }}>Pending Requests</span>
                      {pendingCnt > 1 && (
                        <button
                          type="button"
                          onClick={() => onApproveAllRequests(g._id)}
                          style={{ background: 'transparent', border: 'none', color: 'var(--accent)', fontSize: 11, fontWeight: 600, cursor: 'pointer' }}
                        >
                          Approve All
                        </button>
                      )}
                    </div>
                    {g.pendingRequests.map(pr => pr.user && (
                      <div key={pr.user._id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '6px 8px', borderRadius: 7, background: 'var(--bg-card)' }}>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{pr.user.name}</div>
                          <div style={{ fontSize: 10.5, color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{pr.user.email}</div>
                        </div>
                        <div style={{ display: 'flex', gap: 5, flexShrink: 0 }}>
                          <Button variant="primary" size="sm" onClick={() => onRespondJoinRequest(g._id, pr.user._id, 'approve')}>Accept</Button>
                          <Button variant="secondary" size="sm" onClick={() => onRespondJoinRequest(g._id, pr.user._id, 'reject')}>Decline</Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap', paddingTop: 8, borderTop: '1px solid var(--border-subtle)' }}>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <Button variant="secondary" size="sm" onClick={() => onToggleJoinMode(g)}>
                      {g.joinMode === 'auto' ? 'Require Approval' : 'Set Auto-Join'}
                    </Button>
                    <Button variant="secondary" size="sm" onClick={() => onToggleAllowStudentTasks(g)}>
                      {g.allowStudentTasks ? 'Faculty-Only Tasks' : 'Allow Student Tasks'}
                    </Button>
                    <Button variant="secondary" size="sm" onClick={() => onToggleJoinEnabled(g)}>
                      {g.joinCodeEnabled ? 'Lock' : 'Unlock'}
                    </Button>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <Button variant="ghost" size="sm" onClick={() => onSelectTeamId(isSelected ? 'all' : g._id)} style={{ color: 'var(--accent)' }}>
                      {isSelected ? 'Show All' : 'Filter Group'}
                    </Button>
                    <Button variant="danger" size="sm" aria-label={`Delete ${g.name}`} onClick={() => onConfirmDeleteGroup(g)}>
                      <IconTrash size={12} />
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}
