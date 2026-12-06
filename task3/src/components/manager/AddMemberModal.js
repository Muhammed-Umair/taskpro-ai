import React from 'react';
import { Button, Modal, Input, Select, StatusNotice } from '../ui';

export default function AddMemberModal({
  isOpen,
  onClose,
  myGroups,
  currentGroupObj,
  targetGroupForAdd,
  setTargetGroupForAdd,
  addMode,
  setAddMode,
  memberActionError,
  setMemberActionError,
  emailLookup,
  setEmailLookup,
  lookupResult,
  setLookupResult,
  selectedStudentId,
  setSelectedStudentId,
  onLookupByEmail,
  onAddExistingStudent,
  newMemberForm,
  setNewMemberForm,
  onCreateNewMember,
  addingMember,
}) {
  const effectiveTargetId = targetGroupForAdd || currentGroupObj?._id || myGroups[0]?._id;
  const targetGroup = myGroups.find(g => g._id === effectiveTargetId);
  const targetMemberIds = new Set((targetGroup?.members || []).map(m => m._id));
  const seen = new Set();
  const otherGroupStudents = [];
  myGroups.forEach(g => {
    (g.members || []).forEach(m => {
      if (m?._id && !targetMemberIds.has(m._id) && !seen.has(m._id)) {
        seen.add(m._id);
        otherGroupStudents.push(m);
      }
    });
  });
  otherGroupStudents.sort((a, b) => (a.name || '').localeCompare(b.name || ''));

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Add or Onboard Student"
      subtitle="Lookup an existing student account or create a new student inside a group."
      maxWidth={480}
    >
      {myGroups.length > 0 && (
        <Select
          id="add-member-group"
          label="Target Classroom Group"
          value={targetGroupForAdd}
          onChange={(e) => setTargetGroupForAdd(e.target.value)}
          containerStyle={{ marginBottom: 14 }}
        >
          {myGroups.map(g => (
            <option key={g._id} value={g._id}>{g.name}</option>
          ))}
        </Select>
      )}

      <div style={{ display: 'flex', gap: 6, padding: 3, borderRadius: 9, background: 'var(--bg-input)', border: '1px solid var(--border)', marginBottom: 16 }}>
        {[
          { key: 'existing', label: 'Existing Student' },
          { key: 'create', label: 'Create Student Account' },
        ].map(m => (
          <button
            key={m.key}
            type="button"
            onClick={() => { setAddMode(m.key); setMemberActionError(''); }}
            style={{
              flex: 1,
              padding: '7px 10px',
              borderRadius: 7,
              border: 'none',
              fontSize: 12.5,
              fontWeight: 600,
              cursor: 'pointer',
              background: addMode === m.key ? 'var(--bg-elevated)' : 'transparent',
              color: addMode === m.key ? 'var(--accent)' : 'var(--text-secondary)',
            }}
          >
            {m.label}
          </button>
        ))}
      </div>

      {memberActionError && <StatusNotice type="error" style={{ marginBottom: 14 }}>{memberActionError}</StatusNotice>}

      {addMode === 'existing' ? (
        <form onSubmit={onAddExistingStudent} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
            <Input
              id="lookup-student-email"
              label="Find Student by Exact Email"
              placeholder="student@college.edu"
              value={emailLookup}
              onChange={(e) => {
                setEmailLookup(e.target.value);
                if (lookupResult) {
                  setLookupResult(null);
                  setSelectedStudentId('');
                }
              }}
              containerStyle={{ flex: 1 }}
            />
            <Button type="button" variant="secondary" onClick={onLookupByEmail} style={{ height: 39 }}>
              Lookup
            </Button>
          </div>

          <p style={{ fontSize: 11.5, color: 'var(--text-muted)', lineHeight: 1.45, margin: 0 }}>
            Global student directories are disabled for privacy. Enter a student&apos;s exact registered email or share your group&apos;s Join Code.
          </p>

          {lookupResult && (
            <StatusNotice type="success">
              Selected: {lookupResult.name} ({lookupResult.email})
            </StatusNotice>
          )}

          {otherGroupStudents.length > 0 && (
            <Select
              id="select-other-group-student"
              label="Or Pick from Your Other Groups"
              value={lookupResult ? '' : selectedStudentId}
              onChange={(e) => {
                setLookupResult(null);
                setSelectedStudentId(e.target.value);
              }}
            >
              <option value="">Select student from another supervised group...</option>
              {otherGroupStudents.map(s => (
                <option key={s._id} value={s._id}>{s.name} ({s.email})</option>
              ))}
            </Select>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
            <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
            <Button type="submit" variant="primary" loading={addingMember} disabled={!selectedStudentId}>
              Add to Group
            </Button>
          </div>
        </form>
      ) : (
        <form onSubmit={onCreateNewMember} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <Input
            id="new-student-name"
            label="Student Full Name *"
            placeholder="e.g. Riya Verma"
            value={newMemberForm.name}
            onChange={(e) => setNewMemberForm({ ...newMemberForm, name: e.target.value })}
          />
          <Input
            id="new-student-email"
            label="College Email *"
            type="email"
            placeholder="riya@college.edu"
            value={newMemberForm.email}
            onChange={(e) => setNewMemberForm({ ...newMemberForm, email: e.target.value })}
          />
          <Input
            id="new-student-pw"
            label="Initial Password *"
            rightHint="Minimum 6 chars"
            type="password"
            placeholder="Set initial student password"
            value={newMemberForm.password}
            onChange={(e) => setNewMemberForm({ ...newMemberForm, password: e.target.value })}
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
            <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
            <Button type="submit" variant="primary" loading={addingMember}>
              Create & Onboard
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
