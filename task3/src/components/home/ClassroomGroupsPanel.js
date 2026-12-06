import React from 'react';
import { IconKey } from '../Icons';
import { Button, Card, Badge } from '../ui';

export default function ClassroomGroupsPanel({
  myGroups,
  onOpenJoinModal,
  onSelectGroup,
  onConfirmLeaveGroup,
}) {
  return (
    <Card padding={20}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginBottom: 14 }}>
        <div>
          <h3 style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-primary)' }}>
            My Classroom Groups
          </h3>
          <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
            Joined subject batches and supervised project groups
          </p>
        </div>
        <Button variant="secondary" size="sm" onClick={onOpenJoinModal}>
          <IconKey size={13} />
          <span>Enter Group Code</span>
        </Button>
      </div>

      {myGroups.joined.length === 0 && myGroups.pending.length === 0 ? (
        <div style={{ padding: '18px 14px', borderRadius: 10, background: 'var(--bg-input)', border: '1px dashed var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
          <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
            You have not joined any faculty group yet. Ask your mentor for a 6-character group code (e.g. TP-XXXXXX).
          </span>
          <Button size="sm" onClick={onOpenJoinModal}>Join Group</Button>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 12 }}>
          {myGroups.joined.map(g => (
            <div
              key={g._id}
              onClick={() => onSelectGroup(g._id)}
              style={{
                padding: 15,
                borderRadius: 11,
                background: 'var(--bg-input)',
                border: '1px solid var(--border)',
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {g.name}
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                    {g.manager?.name || 'Faculty Mentor'} {g.subject ? `| ${g.subject}` : ''}
                  </div>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4, flexShrink: 0 }}>
                  <Badge tone="success">Joined</Badge>
                  <Badge tone={g.allowStudentTasks ? 'accent' : 'neutral'}>
                    {g.allowStudentTasks ? 'Student Tasks Allowed' : 'Faculty-Assigned Only'}
                  </Badge>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11.5, color: 'var(--text-secondary)', paddingTop: 8, borderTop: '1px solid var(--border-subtle)' }}>
                <span className="font-mono-num">{g.myPendingTasks} pending tasks</span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onConfirmLeaveGroup(g);
                  }}
                  style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', fontSize: 11.5, cursor: 'pointer' }}
                >
                  Leave
                </button>
              </div>
            </div>
          ))}

          {myGroups.pending.map(pg => (
            <div
              key={pg._id}
              style={{
                padding: 15,
                borderRadius: 11,
                background: 'var(--bg-input)',
                border: '1px solid var(--warning-border)',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-primary)' }}>{pg.name}</div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                    Mentor: {pg.manager?.name || 'Faculty'}
                  </div>
                </div>
                <Badge tone="warning">Pending Approval</Badge>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11.5, color: 'var(--text-muted)' }}>
                <span>Waiting for mentor accept</span>
                <button
                  type="button"
                  onClick={() => onConfirmLeaveGroup(pg)}
                  style={{ background: 'transparent', border: 'none', color: 'var(--error)', fontSize: 11.5, cursor: 'pointer' }}
                >
                  Cancel Request
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
