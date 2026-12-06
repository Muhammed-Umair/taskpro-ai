import '@testing-library/jest-dom';
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import TaskCard from './components/TaskCard';
import ClassroomGroupsPanel from './components/home/ClassroomGroupsPanel';
import CreateGroupModal from './components/manager/CreateGroupModal';

describe('TaskPrio AI Frontend Components', () => {
  test('TaskCard displays priority badge, score, deadline, and multi-assignee avatars', () => {
    const mockTask = {
      _id: 'task-1',
      title: 'Shared Architecture Deliverable',
      description: 'Design API and database schemas.',
      deadline: new Date(Date.now() + 86400000).toISOString(),
      status: 'in_progress',
      priorityScore: 8.4,
      scoreLabel: 'Critical',
      subtasks: [
        { _id: 's1', title: 'Schema', completed: true },
        { _id: 's2', title: 'Endpoints', completed: false },
      ],
      attachments: [{ _id: 'a1', name: 'spec.pdf' }],
      assignedTo: { _id: 'u1', name: 'Alex Patel' },
      assignees: [
        { _id: 'u1', name: 'Alex Patel' },
        { _id: 'u2', name: 'Priya Nair' },
      ],
    };

    const handleSelect = jest.fn();
    render(<TaskCard task={mockTask} onSelect={handleSelect} />);

    expect(screen.getByText('Shared Architecture Deliverable')).toBeInTheDocument();
    expect(screen.getByText('Critical')).toBeInTheDocument();
    expect(screen.getByText('8.4')).toBeInTheDocument();
    expect(screen.getByText('1/2')).toBeInTheDocument();
    expect(screen.getByTitle('Alex Patel, Priya Nair')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Shared Architecture Deliverable'));
    expect(handleSelect).toHaveBeenCalledWith(mockTask);
  });

  test('ClassroomGroupsPanel renders joined/pending badges and join button handler', () => {
    const onOpenJoinModal = jest.fn();
    const onSelectGroup = jest.fn();
    const onConfirmLeaveGroup = jest.fn();

    render(
      <ClassroomGroupsPanel
        myGroups={{
          joined: [
            {
              _id: 'g1',
              name: 'Sem 6 Capstone',
              subject: 'Software Eng',
              manager: { name: 'Dr. Sharma' },
              allowStudentTasks: false,
              myPendingTasks: 3,
            },
          ],
          pending: [
            {
              _id: 'g2',
              name: 'AI Elective',
              manager: { name: 'Dr. Kapoor' },
            },
          ],
        }}
        onOpenJoinModal={onOpenJoinModal}
        onSelectGroup={onSelectGroup}
        onConfirmLeaveGroup={onConfirmLeaveGroup}
      />
    );

    expect(screen.getByText('Sem 6 Capstone')).toBeInTheDocument();
    expect(screen.getByText('Faculty-Assigned Only')).toBeInTheDocument();
    expect(screen.getByText('3 pending tasks')).toBeInTheDocument();
    expect(screen.getByText('Pending Approval')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Enter Group Code'));
    expect(onOpenJoinModal).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByText('Sem 6 Capstone'));
    expect(onSelectGroup).toHaveBeenCalledWith('g1');
  });

  test('CreateGroupModal displays group fields and submits form cleanly', () => {
    const onSubmit = jest.fn((e) => e.preventDefault());
    const setGroupForm = jest.fn();

    render(
      <CreateGroupModal
        isOpen
        onClose={jest.fn()}
        groupForm={{
          name: 'Cloud Cohort',
          subject: 'Distributed Systems',
          semester: 'Sem 7',
          joinMode: 'auto',
          allowStudentTasks: false,
          description: '',
        }}
        setGroupForm={setGroupForm}
        onSubmit={onSubmit}
        creatingGroup={false}
        error=""
      />
    );

    expect(screen.getByDisplayValue('Cloud Cohort')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Create & Generate Code'));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });
});
