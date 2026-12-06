import React from 'react';
import {
  IconDownload,
  IconPlus,
  IconUsers,
  IconTrash,
  IconPrinter,
  IconKey,
  IconCheck,
  IconLock,
} from '../Icons';
import { Button, Card, Badge, Select, StatusNotice } from '../ui';

export default function ClassroomControlBar({
  currentGroupObj,
  myGroups,
  pendingRequestsCount,
  membersCount,
  totalTasks,
  selectedTeamId,
  onSelectTeamId,
  onSwitchToTeamTab,
  onOpenCreateGroup,
  onExportCsv,
  onOpenReport,
  onOpenAssignDrawer,
  errorMsg,
  copiedGroupId,
  onCopyJoinCode,
  onToggleJoinMode,
  onToggleAllowStudentTasks,
  onToggleJoinEnabled,
  onRegenerateCode,
  onConfirmDeleteGroup,
}) {
  return (
    <>
      <section
        className="obsidian-card"
        style={{
          padding: '20px 22px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 14,
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 4 }}>
            <h2 style={{ fontSize: 20, fontWeight: 600, letterSpacing: '-0.02em', color: 'var(--text-primary)' }}>
              Manager Control Center
            </h2>
            <Badge tone="accent">
              {currentGroupObj ? currentGroupObj.name : `${myGroups.length} Classroom Group${myGroups.length === 1 ? '' : 's'}`}
            </Badge>
            {pendingRequestsCount > 0 && (
              <button
                type="button"
                onClick={onSwitchToTeamTab}
                style={{ background: 'transparent', border: 'none', cursor: 'pointer', padding: 0 }}
              >
                <Badge tone="warning" showDot>
                  {pendingRequestsCount} Join Request{pendingRequestsCount === 1 ? '' : 's'}
                </Badge>
              </button>
            )}
          </div>
          <p style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
            Supervising {membersCount} student{membersCount === 1 ? '' : 's'} across {totalTasks} assigned milestone{totalTasks === 1 ? '' : 's'}.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <Select
            size="sm"
            aria-label="Filter Classroom Group"
            value={selectedTeamId}
            onChange={(e) => onSelectTeamId(e.target.value)}
            style={{ minWidth: 195 }}
          >
            <option value="all">All My Groups ({myGroups.length})</option>
            {myGroups.map(g => (
              <option key={g._id} value={g._id}>
                {g.name} ({g.members?.length || 0})
              </option>
            ))}
          </Select>

          <Button variant="secondary" size="sm" onClick={onOpenCreateGroup}>
            <IconUsers size={13} />
            <span>Create Group</span>
          </Button>
          <Button variant="secondary" size="sm" onClick={onExportCsv}>
            <IconDownload size={13} />
            <span>CSV</span>
          </Button>
          <Button variant="secondary" size="sm" onClick={onOpenReport}>
            <IconPrinter size={13} />
            <span>Report</span>
          </Button>
          <Button variant="primary" size="sm" onClick={onOpenAssignDrawer}>
            <IconPlus size={13} />
            <span>Assign Task</span>
          </Button>
        </div>
      </section>

      {errorMsg && <StatusNotice type="error">{errorMsg}</StatusNotice>}

      {currentGroupObj && (
        <Card padding={16} style={{ borderColor: 'var(--accent-border)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
              <div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                  Classroom Join Code
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 3 }}>
                  <span
                    className="font-mono-num"
                    style={{
                      fontSize: 18,
                      fontWeight: 600,
                      letterSpacing: '0.08em',
                      color: currentGroupObj.joinCodeEnabled ? 'var(--accent)' : 'var(--text-muted)',
                      textDecoration: currentGroupObj.joinCodeEnabled ? 'none' : 'line-through',
                    }}
                  >
                    {currentGroupObj.joinCode}
                  </span>
                  <Button variant="secondary" size="sm" onClick={() => onCopyJoinCode(currentGroupObj)}>
                    {copiedGroupId === currentGroupObj._id ? <IconCheck size={12} color="var(--success)" /> : <IconKey size={12} />}
                    <span>{copiedGroupId === currentGroupObj._id ? 'Copied' : 'Copy Code'}</span>
                  </Button>
                </div>
              </div>

              <div style={{ height: 32, width: 1, background: 'var(--border)' }} />

              <div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Onboarding &amp; Task Policy</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4, flexWrap: 'wrap' }}>
                  <Badge tone={currentGroupObj.joinMode === 'approval' ? 'warning' : 'success'} showDot>
                    {currentGroupObj.joinMode === 'approval' ? 'Faculty Approval Required' : 'Auto-Join Enabled'}
                  </Badge>
                  <Badge tone={currentGroupObj.joinCodeEnabled ? 'neutral' : 'error'}>
                    {currentGroupObj.joinCodeEnabled ? 'Code Active' : 'Code Locked'}
                  </Badge>
                  <Badge tone={currentGroupObj.allowStudentTasks ? 'accent' : 'neutral'}>
                    {currentGroupObj.allowStudentTasks ? 'Student Tasks Allowed' : 'Faculty-Assigned Only'}
                  </Badge>
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <Button variant="secondary" size="sm" onClick={() => onToggleJoinMode(currentGroupObj)}>
                {currentGroupObj.joinMode === 'auto' ? 'Switch to Approval' : 'Switch to Auto-Join'}
              </Button>
              <Button variant="secondary" size="sm" onClick={() => onToggleAllowStudentTasks(currentGroupObj)}>
                {currentGroupObj.allowStudentTasks ? 'Lock: Faculty-Only' : 'Allow Student Tasks'}
              </Button>
              <Button variant="secondary" size="sm" onClick={() => onToggleJoinEnabled(currentGroupObj)}>
                <IconLock size={12} />
                <span>{currentGroupObj.joinCodeEnabled ? 'Lock Code' : 'Unlock Code'}</span>
              </Button>
              <Button variant="secondary" size="sm" onClick={() => onRegenerateCode(currentGroupObj)}>
                Regenerate
              </Button>
              <Button variant="danger" size="sm" onClick={() => onConfirmDeleteGroup(currentGroupObj)}>
                <IconTrash size={12} />
              </Button>
            </div>
          </div>
        </Card>
      )}
    </>
  );
}
