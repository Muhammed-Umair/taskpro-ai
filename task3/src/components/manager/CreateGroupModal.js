import React from 'react';
import { Button, Modal, Input, Select, Textarea, StatusNotice } from '../ui';

export default function CreateGroupModal({
  isOpen,
  onClose,
  groupForm,
  setGroupForm,
  onSubmit,
  creatingGroup,
  error,
}) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Create Classroom Group"
      subtitle="Generate a unique join code that students can enter to join this batch."
      maxWidth={480}
    >
      <form onSubmit={onSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {error && <StatusNotice type="error">{error}</StatusNotice>}

        <Input
          id="new-group-name"
          label="Group / Class Name *"
          placeholder="e.g. BCA Sem 6 - Web Engineering"
          value={groupForm.name}
          onChange={(e) => setGroupForm({ ...groupForm, name: e.target.value })}
        />
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <Input
            id="new-group-subject"
            label="Subject"
            placeholder="e.g. Capstone"
            value={groupForm.subject}
            onChange={(e) => setGroupForm({ ...groupForm, subject: e.target.value })}
          />
          <Input
            id="new-group-semester"
            label="Batch / Semester"
            placeholder="e.g. Sem 6"
            value={groupForm.semester}
            onChange={(e) => setGroupForm({ ...groupForm, semester: e.target.value })}
          />
        </div>

        <Select
          id="new-group-join-mode"
          label="Join Code Policy"
          value={groupForm.joinMode}
          onChange={(e) => setGroupForm({ ...groupForm, joinMode: e.target.value })}
        >
          <option value="auto">Auto-Join (Students enter immediately)</option>
          <option value="approval">Requires Approval (Faculty accepts requests)</option>
        </Select>

        <Select
          id="new-group-task-policy"
          label="Student Task Permissions"
          value={groupForm.allowStudentTasks ? 'allow' : 'faculty_only'}
          onChange={(e) => setGroupForm({ ...groupForm, allowStudentTasks: e.target.value === 'allow' })}
        >
          <option value="faculty_only">Faculty-Assigned Only (Students only see &amp; submit faculty tasks)</option>
          <option value="allow">Allow Student Tasks (Students can also add tasks in this group)</option>
        </Select>

        <Textarea
          id="new-group-desc"
          label="Description"
          rows={2}
          placeholder="Optional guidelines or project cohort scope..."
          value={groupForm.description}
          onChange={(e) => setGroupForm({ ...groupForm, description: e.target.value })}
        />

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" loading={creatingGroup}>
            Create & Generate Code
          </Button>
        </div>
      </form>
    </Modal>
  );
}
