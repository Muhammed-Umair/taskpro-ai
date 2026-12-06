import React, { useState, useEffect, useContext, useCallback, useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import API from '../api';
import { AuthContext } from '../App';
import { initSocket } from '../socket';
import { ShellContext } from '../components/AppShell';
import CreateTaskDrawer from '../components/CreateTaskDrawer';
import TaskDetailsDrawer from '../components/TaskDetailsDrawer';
import SemesterReportModal from '../components/SemesterReportModal';
import ClassroomControlBar from '../components/manager/ClassroomControlBar';
import GroupDirectoryTab from '../components/manager/GroupDirectoryTab';
import CreateGroupModal from '../components/manager/CreateGroupModal';
import AddMemberModal from '../components/manager/AddMemberModal';
import {
  IconDownload,
  IconPlus,
  IconUsers,
  IconUserPlus,
  IconActivity,
  IconTrash,
  IconPrinter,
  IconSearch,
  IconTasks,
  IconCheckCircle,
  IconClock,
  IconAlertTriangle,
  IconFileText,
} from '../components/Icons';
import {
  Button,
  Card,
  StatCard,
  Badge,
  Avatar,
  ProgressBar,
  Drawer,
  Select,
  EmptyState,
  DashboardSkeleton,
  ConfirmDialog,
} from '../components/ui';

export default function Manager() {
  const { user } = useContext(AuthContext);
  const { setHeaderActions, setShowHeaderSearch, searchQuery, setSearchQuery, setSearchPlaceholder } = useContext(ShellContext);
  const location = useLocation();
  const navigate = useNavigate();

  const params = new URLSearchParams(location.search);
  const urlTab = params.get('tab') || 'overview';
  const activeTab = ['overview', 'team', 'tasks', 'activities', 'reports'].includes(urlTab) ? urlTab : 'overview';

  const [selectedTeamId, setSelectedTeamId] = useState('all'); // 'all' or <teamId>
  const [data, setData] = useState({ groups: [], workload: [], summary: {}, activities: [] });
  const [allTasks, setAllTasks] = useState([]);
  const [myGroups, setMyGroups] = useState([]);
  const [globalDirectory, setGlobalDirectory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [copiedGroupId, setCopiedGroupId] = useState('');

  // Filters
  const [rosterSearch, setRosterSearch] = useState('');
  const [taskFilterMember, setTaskFilterMember] = useState('all');
  const [taskFilterStatus, setTaskFilterStatus] = useState('all');
  const [taskQuickFilter, setTaskQuickFilter] = useState('all');

  // Drawers & Modals
  const [assignDrawerOpen, setAssignDrawerOpen] = useState(false);
  const [inspectTask, setInspectTask] = useState(null);
  const [showReportModal, setShowReportModal] = useState(false);
  const [memberDetail, setMemberDetail] = useState(null);

  // Create Classroom Group Modal
  const [createGroupOpen, setCreateGroupOpen] = useState(false);
  const [groupForm, setGroupForm] = useState({
    name: '',
    subject: '',
    semester: '',
    description: '',
    joinMode: 'auto',
    allowStudentTasks: false,
  });
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [groupActionError, setGroupActionError] = useState('');

  // Add/Onboard Member Modal
  const [showAddMemberModal, setShowAddMemberModal] = useState(false);
  const [targetGroupForAdd, setTargetGroupForAdd] = useState('');
  const [addMode, setAddMode] = useState('existing');
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [emailLookup, setEmailLookup] = useState('');
  const [lookupResult, setLookupResult] = useState(null);
  const [newMemberForm, setNewMemberForm] = useState({ name: '', email: '', password: '' });
  const [memberActionError, setMemberActionError] = useState('');
  const [addingMember, setAddingMember] = useState(false);

  // Confirmation Dialogs
  const [confirmRemoveMember, setConfirmRemoveMember] = useState(null);
  const [removingMember, setRemovingMember] = useState(false);
  const [confirmDeleteTask, setConfirmDeleteTask] = useState(null);
  const [deletingTask, setDeletingTask] = useState(false);
  const [confirmDeleteGroup, setConfirmDeleteGroup] = useState(null);
  const [deletingGroup, setDeletingGroup] = useState(false);

  const fetchDashboard = useCallback(async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      setErrorMsg('');
      const q = selectedTeamId !== 'all' ? `?teamId=${selectedTeamId}` : '?scope=all';
      const { data: d } = await API.get(`/api/dashboard${q}`);
      setData(d);
      setAllTasks(d.tasks || []);
    } catch (e) {
      console.error('Failed to load dashboard:', e);
      setErrorMsg(e.response?.data?.message || 'Unable to load management dashboard.');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [selectedTeamId]);

  const fetchTeamAndDirectory = useCallback(async () => {
    try {
      const teamParam = selectedTeamId !== 'all' ? `?teamId=${selectedTeamId}` : '';
      const [groupsRes, dirRes] = await Promise.all([
        API.get('/api/team/groups'),
        API.get(`/api/team/all-members${teamParam}`),
      ]);
      const fetchedGroups = groupsRes.data.groups || [];
      setMyGroups(fetchedGroups);
      setGlobalDirectory(dirRes.data || []);
      if (selectedTeamId !== 'all' && !fetchedGroups.some(g => g._id === selectedTeamId)) {
        setSelectedTeamId('all');
      }
    } catch (e) {
      console.error('Failed to load group directory:', e);
    }
  }, [selectedTeamId]);

  useEffect(() => {
    fetchDashboard();
    fetchTeamAndDirectory();
  }, [fetchDashboard, fetchTeamAndDirectory]);

  // Configure TopHeader
  useEffect(() => {
    setShowHeaderSearch(activeTab === 'tasks' || activeTab === 'team');
    setSearchPlaceholder(activeTab === 'team' ? 'Filter supervised members...' : 'Filter group milestones...');
    setHeaderActions(
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <Button variant="secondary" size="sm" onClick={() => { setGroupActionError(''); setCreateGroupOpen(true); }}>
          <IconUsers size={13} />
          <span>New Group</span>
        </Button>
        <Button size="sm" onClick={() => setAssignDrawerOpen(true)}>
          <IconPlus size={13} />
          <span>Assign Task</span>
        </Button>
      </div>
    );
    return () => {
      setShowHeaderSearch(false);
      setHeaderActions(null);
    };
  }, [activeTab, setShowHeaderSearch, setSearchPlaceholder, setHeaderActions]);

  // WebSocket live synchronization
  useEffect(() => {
    const userId = user?._id || user?.id;
    if (!userId) return;
    const socket = initSocket(userId, user?.role);
    if (!socket) return;

    const sync = () => {
      fetchDashboard(true);
      fetchTeamAndDirectory();
    };

    socket.on('task:created', sync);
    socket.on('task:updated', sync);
    socket.on('task:reassigned', sync);
    socket.on('task:deleted', sync);
    socket.on('activity:new', sync);
    socket.on('alert:new', sync);

    return () => {
      socket.off('task:created', sync);
      socket.off('task:updated', sync);
      socket.off('task:reassigned', sync);
      socket.off('task:deleted', sync);
      socket.off('activity:new', sync);
      socket.off('alert:new', sync);
    };
  }, [user, fetchDashboard, fetchTeamAndDirectory]);

  const currentGroupObj = useMemo(
    () => (selectedTeamId === 'all' ? null : myGroups.find(g => g._id === selectedTeamId) || null),
    [selectedTeamId, myGroups]
  );

  const assignableUsers = useMemo(() => {
    if (currentGroupObj && currentGroupObj.members) return currentGroupObj.members;
    const students = globalDirectory.filter(u => u.role === 'team_member');
    return students.length > 0 ? students : globalDirectory;
  }, [currentGroupObj, globalDirectory]);

  const switchTab = (tab) => navigate(`/manager?tab=${tab}`);

  const copyJoinCode = async (group) => {
    if (!group?.joinCode) return;
    try {
      await navigator.clipboard.writeText(group.joinCode);
      setCopiedGroupId(group._id);
      setTimeout(() => setCopiedGroupId(''), 2200);
    } catch (_) {}
  };

  // Group CRUD & Classroom Settings
  const handleCreateGroup = async (e) => {
    e.preventDefault();
    setGroupActionError('');
    if (!groupForm.name.trim()) {
      return setGroupActionError('Group name is required.');
    }
    setCreatingGroup(true);
    try {
      const { data: created } = await API.post('/api/team/groups', groupForm);
      setCreateGroupOpen(false);
      setGroupForm({ name: '', subject: '', semester: '', description: '', joinMode: 'auto', allowStudentTasks: false });
      setSelectedTeamId(created._id);
      fetchTeamAndDirectory();
      fetchDashboard(true);
    } catch (err) {
      setGroupActionError(err.response?.data?.message || 'Could not create group.');
    } finally {
      setCreatingGroup(false);
    }
  };

  const handleToggleJoinMode = async (group) => {
    const nextMode = group.joinMode === 'auto' ? 'approval' : 'auto';
    try {
      await API.put(`/api/team/groups/${group._id}`, { joinMode: nextMode });
      fetchTeamAndDirectory();
      fetchDashboard(true);
    } catch (e) {
      setErrorMsg('Failed to update join mode.');
    }
  };

  const handleToggleAllowStudentTasks = async (group) => {
    try {
      await API.put(`/api/team/groups/${group._id}`, { allowStudentTasks: !group.allowStudentTasks });
      fetchTeamAndDirectory();
      fetchDashboard(true);
    } catch (e) {
      setErrorMsg('Failed to update student task permission.');
    }
  };

  const handleToggleJoinEnabled = async (group) => {
    try {
      await API.put(`/api/team/groups/${group._id}`, { joinCodeEnabled: !group.joinCodeEnabled });
      fetchTeamAndDirectory();
      fetchDashboard(true);
    } catch (e) {
      setErrorMsg('Failed to update join lock.');
    }
  };

  const handleRegenerateCode = async (group) => {
    try {
      await API.post(`/api/team/groups/${group._id}/regenerate-code`);
      fetchTeamAndDirectory();
      fetchDashboard(true);
    } catch (e) {
      setErrorMsg('Could not regenerate join code.');
    }
  };

  const handleRespondJoinRequest = async (groupId, userId, action) => {
    try {
      await API.post(`/api/team/groups/${groupId}/requests/${userId}/respond`, { action });
      fetchTeamAndDirectory();
      fetchDashboard(true);
    } catch (e) {
      setErrorMsg('Could not process join request.');
    }
  };

  const handleApproveAllRequests = async (groupId) => {
    try {
      await API.post(`/api/team/groups/${groupId}/requests/approve-all`);
      fetchTeamAndDirectory();
      fetchDashboard(true);
    } catch (e) {
      setErrorMsg('Could not approve pending requests.');
    }
  };

  const handleConfirmDeleteGroup = async () => {
    if (!confirmDeleteGroup) return;
    setDeletingGroup(true);
    try {
      await API.delete(`/api/team/groups/${confirmDeleteGroup._id}`);
      if (selectedTeamId === confirmDeleteGroup._id) setSelectedTeamId('all');
      setConfirmDeleteGroup(null);
      fetchTeamAndDirectory();
      fetchDashboard(true);
    } catch (e) {
      setErrorMsg('Could not delete group.');
      setConfirmDeleteGroup(null);
    } finally {
      setDeletingGroup(false);
    }
  };

  // Member Actions
  const handleLookupByEmail = async () => {
    setMemberActionError('');
    setLookupResult(null);
    if (!emailLookup.trim()) return;
    try {
      const { data: found } = await API.get(`/api/team/search?email=${encodeURIComponent(emailLookup.trim())}`);
      setLookupResult(found);
      setSelectedStudentId(found._id);
    } catch (err) {
      setMemberActionError(err.response?.data?.message || 'No student account found with that email.');
    }
  };

  const handleAddExistingStudent = async (e) => {
    e.preventDefault();
    if (!selectedStudentId) return;
    setAddingMember(true);
    setMemberActionError('');
    try {
      await API.post('/api/team/add', {
        memberId: selectedStudentId,
        teamId: targetGroupForAdd || (currentGroupObj?._id || myGroups[0]?._id),
      });
      setShowAddMemberModal(false);
      setSelectedStudentId('');
      setEmailLookup('');
      setLookupResult(null);
      fetchTeamAndDirectory();
      fetchDashboard(true);
    } catch (e) {
      setMemberActionError(e.response?.data?.message || 'Error adding student.');
    } finally {
      setAddingMember(false);
    }
  };

  const handleCreateNewMember = async (e) => {
    e.preventDefault();
    setMemberActionError('');
    if (!newMemberForm.name.trim() || !newMemberForm.email.trim()) {
      return setMemberActionError('Name and email address are required.');
    }
    if (!newMemberForm.password || newMemberForm.password.length < 6) {
      return setMemberActionError('Initial password must be at least 6 characters.');
    }
    setAddingMember(true);
    try {
      await API.post('/api/team/create-member', {
        ...newMemberForm,
        teamId: targetGroupForAdd || (currentGroupObj?._id || myGroups[0]?._id),
      });
      setShowAddMemberModal(false);
      setNewMemberForm({ name: '', email: '', password: '' });
      fetchTeamAndDirectory();
      fetchDashboard(true);
    } catch (e) {
      setMemberActionError(e.response?.data?.message || 'Error creating student account.');
    } finally {
      setAddingMember(false);
    }
  };

  const handleConfirmRemoveMember = async () => {
    if (!confirmRemoveMember) return;
    setRemovingMember(true);
    try {
      const q = currentGroupObj ? `?teamId=${currentGroupObj._id}` : '';
      await API.delete(`/api/team/remove/${confirmRemoveMember._id}${q}`);
      if (memberDetail?.member?._id === confirmRemoveMember._id) setMemberDetail(null);
      setConfirmRemoveMember(null);
      fetchTeamAndDirectory();
      fetchDashboard(true);
    } catch (e) {
      setErrorMsg(e.response?.data?.message || 'Failed to remove member.');
      setConfirmRemoveMember(null);
    } finally {
      setRemovingMember(false);
    }
  };

  const handleOpenMemberDetail = async (memberId) => {
    try {
      const { data: res } = await API.get(`/api/team/member/${memberId}`);
      setMemberDetail(res);
    } catch (e) {
      setErrorMsg('Failed to inspect student performance profile.');
    }
  };

  // Task Table Actions
  const handleInlineStatus = async (taskId, newStatus) => {
    try {
      await API.put(`/api/tasks/${taskId}`, { status: newStatus });
      fetchDashboard(true);
      fetchTeamAndDirectory();
    } catch (e) {
      setErrorMsg('Could not update task status.');
    }
  };

  const handleInlineReassign = async (taskId, assigneeId) => {
    if (!assigneeId) return;
    try {
      await API.put(`/api/tasks/${taskId}/reassign`, { assignedTo: assigneeId });
      fetchDashboard(true);
      fetchTeamAndDirectory();
    } catch (e) {
      setErrorMsg('Could not reassign milestone.');
    }
  };

  const handleConfirmDeleteTask = async () => {
    if (!confirmDeleteTask) return;
    setDeletingTask(true);
    try {
      await API.delete(`/api/tasks/${confirmDeleteTask._id}`);
      if (inspectTask?._id === confirmDeleteTask._id) setInspectTask(null);
      setConfirmDeleteTask(null);
      fetchDashboard(true);
      fetchTeamAndDirectory();
    } catch (e) {
      setErrorMsg('Failed to delete milestone.');
      setConfirmDeleteTask(null);
    } finally {
      setDeletingTask(false);
    }
  };

  const exportCSV = () => {
    const escapeCSV = (val) => {
      if (val === null || val === undefined) return '""';
      const str = String(val).replace(/"/g, '""');
      return `"${str}"`;
    };
    const headers = ['Group', 'Task Title', 'Assigned To', 'Email', 'Status', 'Priority Score', 'Deadline', 'Effort', 'Impact'];
    const rows = allTasks.map((t) => [
      escapeCSV(t.team?.name || 'Direct Assignment'),
      escapeCSV(t.title),
      escapeCSV(t.assignedTo?.name || 'Unassigned'),
      escapeCSV(t.assignedTo?.email || ''),
      escapeCSV(t.status),
      escapeCSV(t.priorityScore),
      escapeCSV(new Date(t.deadline).toLocaleDateString('en-IN')),
      escapeCSV(t.effort),
      escapeCSV(t.impact),
    ].join(','));

    const csv = [headers.map(escapeCSV).join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    const label = currentGroupObj ? currentGroupObj.name.replace(/[^a-zA-Z0-9]+/g, '_') : 'All_Groups';
    link.download = `TaskPrio_${label}_Report.csv`;
    link.click();
  };

  const summary = data.summary || {};
  const workload = data.workload || [];
  const activities = data.activities || [];

  const totalTasks = summary.total || 0;
  const completedTasks = summary.completed || 0;
  const inReviewTasks = summary.inReview || 0;
  const pendingTasks = summary.pending ?? Math.max(0, totalTasks - completedTasks);
  const overdueTasks = summary.overdue || 0;
  const criticalTasks = summary.critical || 0;
  const membersCount = summary.membersCount || workload.length || 0;
  const pendingRequestsCount = summary.pendingRequestsCount || 0;

  const donePct = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;
  const inProgressCount = summary.inProgress || 0;
  const todoCount = summary.todo || 0;

  const allPendingRequests = useMemo(() => {
    const targetGroups = currentGroupObj ? [currentGroupObj] : myGroups;
    const rows = [];
    for (const g of targetGroups) {
      for (const req of (g.pendingRequests || [])) {
        if (req.user) {
          rows.push({
            groupId: g._id,
            groupName: g.name,
            user: req.user,
            requestedAt: req.requestedAt,
          });
        }
      }
    }
    return rows;
  }, [myGroups, currentGroupObj]);

  const priorityCounts = useMemo(() => {
    const counts = { Critical: 0, High: 0, Medium: 0, Low: 0 };
    allTasks.forEach((t) => {
      if (counts[t.scoreLabel] !== undefined) counts[t.scoreLabel] += 1;
    });
    return counts;
  }, [allTasks]);

  const overdueTaskList = useMemo(() => {
    const now = new Date();
    return allTasks
      .filter(t => t.status !== 'done' && new Date(t.deadline) < now)
      .sort((a, b) => new Date(a.deadline) - new Date(b.deadline));
  }, [allTasks]);

  const filteredTasks = useMemo(() => {
    const effectiveSearch = (activeTab === 'tasks' && searchQuery) ? searchQuery : '';
    return allTasks.filter((t) => {
      if (taskFilterMember !== 'all' && t.assignedTo?._id !== taskFilterMember) return false;
      if (taskFilterStatus !== 'all' && t.status !== taskFilterStatus) return false;
      if (taskQuickFilter === 'overdue' && !(t.status !== 'done' && new Date(t.deadline) < new Date())) return false;
      if (taskQuickFilter === 'critical' && !(t.status !== 'done' && (t.scoreLabel === 'Critical' || t.priorityScore >= 8))) return false;
      if (effectiveSearch.trim()) {
        const q = effectiveSearch.toLowerCase();
        const match =
          t.title.toLowerCase().includes(q) ||
          (t.assignedTo?.name && t.assignedTo.name.toLowerCase().includes(q)) ||
          (t.team?.name && t.team.name.toLowerCase().includes(q));
        if (!match) return false;
      }
      return true;
    });
  }, [allTasks, taskFilterMember, taskFilterStatus, taskQuickFilter, searchQuery, activeTab]);

  const displayedRoster = useMemo(() => {
    const q = (rosterSearch || (activeTab === 'team' ? searchQuery : '')).trim().toLowerCase();
    if (!q) return globalDirectory;
    return globalDirectory.filter(
      m => m.name.toLowerCase().includes(q) || m.email.toLowerCase().includes(q)
    );
  }, [globalDirectory, rosterSearch, searchQuery, activeTab]);

  return (
    <div className="fade-in" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Manager Header with Group Context Selector & Active Group Code Strip */}
      <ClassroomControlBar
        currentGroupObj={currentGroupObj}
        myGroups={myGroups}
        pendingRequestsCount={pendingRequestsCount}
        membersCount={membersCount}
        totalTasks={totalTasks}
        selectedTeamId={selectedTeamId}
        onSelectTeamId={setSelectedTeamId}
        onSwitchToTeamTab={() => switchTab('team')}
        onOpenCreateGroup={() => { setGroupActionError(''); setCreateGroupOpen(true); }}
        onExportCsv={exportCSV}
        onOpenReport={() => setShowReportModal(true)}
        onOpenAssignDrawer={() => setAssignDrawerOpen(true)}
        errorMsg={errorMsg}
        copiedGroupId={copiedGroupId}
        onCopyJoinCode={copyJoinCode}
        onToggleJoinMode={handleToggleJoinMode}
        onToggleAllowStudentTasks={handleToggleAllowStudentTasks}
        onToggleJoinEnabled={handleToggleJoinEnabled}
        onRegenerateCode={handleRegenerateCode}
        onConfirmDeleteGroup={setConfirmDeleteGroup}
      />

      {/* 6 KPI Metric Cards */}
      <section className="manager-kpi-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(6, minmax(0, 1fr))', gap: 12 }}>
        <StatCard label="Total Tasks" value={totalTasks} icon={IconTasks} onClick={() => { setTaskQuickFilter('all'); switchTab('tasks'); }} />
        <StatCard label="Completed" value={completedTasks} sublabel={`${donePct}% rate`} icon={IconCheckCircle} tone="success" onClick={() => { setTaskFilterStatus('done'); switchTab('tasks'); }} />
        <StatCard label="In Review" value={inReviewTasks} sublabel="Awaiting mentor" icon={IconClock} tone="warning" onClick={() => { setTaskFilterStatus('in_review'); switchTab('tasks'); }} />
        <StatCard label="Pending" value={pendingTasks} icon={IconClock} tone="accent" onClick={() => { setTaskFilterStatus('in_progress'); switchTab('tasks'); }} />
        <StatCard label="Overdue" value={overdueTasks} icon={IconAlertTriangle} tone={overdueTasks > 0 ? 'error' : 'neutral'} onClick={() => { setTaskQuickFilter('overdue'); switchTab('tasks'); }} />
        <StatCard label="Students" value={membersCount} sublabel={`${criticalTasks} critical tasks`} icon={IconUsers} onClick={() => switchTab('team')} />
      </section>

      {/* Section Tabs */}
      <nav aria-label="Manager workspace sections" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', borderBottom: '1px solid var(--border)', paddingBottom: 12 }}>
        {[
          { key: 'overview', label: 'Overview', Icon: IconActivity },
          { key: 'team', label: `Groups & Members (${myGroups.length})`, Icon: IconUsers, badge: pendingRequestsCount },
          { key: 'tasks', label: `All Tasks (${allTasks.length})`, Icon: IconTasks },
          { key: 'activities', label: 'Activity Logs', Icon: IconClock },
          { key: 'reports', label: 'Reports', Icon: IconFileText },
        ].map(({ key, label, Icon, badge }) => {
          const active = activeTab === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => switchTab(key)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 7,
                padding: '7px 14px',
                borderRadius: 8,
                fontSize: 12.5,
                fontWeight: active ? 600 : 500,
                cursor: 'pointer',
                background: active ? 'var(--accent-soft)' : 'var(--bg-card)',
                color: active ? 'var(--accent)' : 'var(--text-secondary)',
                border: `1px solid ${active ? 'var(--accent-border)' : 'var(--border)'}`,
              }}
            >
              <Icon size={14} />
              <span>{label}</span>
              {badge > 0 && <Badge tone="warning" style={{ padding: '1px 6px', fontSize: 10 }}>{badge}</Badge>}
            </button>
          );
        })}
      </nav>

      {loading ? (
        <DashboardSkeleton />
      ) : activeTab === 'overview' ? (
        /* ================= OVERVIEW & ANALYTICS ================= */
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {allPendingRequests.length > 0 && (
            <Card padding={18} style={{ borderColor: 'var(--warning-border)' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
                <div>
                  <h3 style={{ fontSize: 14.5, fontWeight: 600, color: 'var(--text-primary)' }}>
                    Pending Group Join Requests ({allPendingRequests.length})
                  </h3>
                  <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    Students waiting for faculty acceptance to enter approval-gated Classroom groups
                  </p>
                </div>
                <Button variant="secondary" size="sm" onClick={() => switchTab('team')}>Manage Queue</Button>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 10 }}>
                {allPendingRequests.slice(0, 4).map(req => (
                  <div key={`${req.groupId}-${req.user._id}`} style={{ padding: 12, borderRadius: 9, background: 'var(--bg-input)', border: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>{req.user.name}</div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{req.groupName}</div>
                    </div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <Button variant="primary" size="sm" onClick={() => handleRespondJoinRequest(req.groupId, req.user._id, 'approve')}>Approve</Button>
                      <Button variant="secondary" size="sm" onClick={() => handleRespondJoinRequest(req.groupId, req.user._id, 'reject')}>Decline</Button>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          )}

          <div className="obsidian-split-overview" style={{ display: 'grid', gridTemplateColumns: '1.35fr 1fr', gap: 16 }}>
            <Card padding={20}>
              <h3 style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 4 }}>
                Completion & Priority Analytics
              </h3>
              <p style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 18 }}>
                Live distribution across {totalTasks} assigned group milestones
              </p>

              <div style={{ marginBottom: 20 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 7 }}>
                  <span style={{ color: 'var(--text-secondary)', fontWeight: 500 }}>Workflow Completion Distribution</span>
                  <span className="font-mono-num" style={{ color: 'var(--accent)', fontWeight: 600 }}>{donePct}% Done</span>
                </div>
                <div style={{ height: 10, borderRadius: 99, background: '#242422', overflow: 'hidden', display: 'flex' }}>
                  {totalTasks > 0 && (
                    <>
                      <div title={`Completed: ${completedTasks}`} style={{ width: `${(completedTasks / totalTasks) * 100}%`, background: 'var(--success)' }} />
                      <div title={`In Review: ${inReviewTasks}`} style={{ width: `${(inReviewTasks / totalTasks) * 100}%`, background: 'var(--warning)' }} />
                      <div title={`In Progress: ${inProgressCount}`} style={{ width: `${(inProgressCount / totalTasks) * 100}%`, background: 'var(--accent)' }} />
                      <div title={`To Do: ${todoCount}`} style={{ width: `${(todoCount / totalTasks) * 100}%`, background: '#4B4B47' }} />
                    </>
                  )}
                </div>
                <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 8 }}>
                  <span>Done: <strong className="font-mono-num" style={{ color: 'var(--success)' }}>{completedTasks}</strong></span>
                  <span>In Review: <strong className="font-mono-num" style={{ color: 'var(--warning)' }}>{inReviewTasks}</strong></span>
                  <span>In Progress: <strong className="font-mono-num" style={{ color: 'var(--accent)' }}>{inProgressCount}</strong></span>
                  <span>To Do: <strong className="font-mono-num" style={{ color: 'var(--text-primary)' }}>{todoCount}</strong></span>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12, paddingTop: 16, borderTop: '1px solid var(--border-subtle)' }}>
                {[
                  { key: 'Critical', color: 'var(--error)' },
                  { key: 'High', color: 'var(--warning)' },
                  { key: 'Medium', color: 'var(--accent)' },
                  { key: 'Low', color: 'var(--success)' },
                ].map((p) => {
                  const cnt = priorityCounts[p.key] || 0;
                  const pct = totalTasks > 0 ? Math.round((cnt / totalTasks) * 100) : 0;
                  return (
                    <div key={p.key} style={{ padding: '10px 12px', borderRadius: 9, background: 'var(--bg-input)', border: '1px solid var(--border-subtle)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 6 }}>
                        <span style={{ color: 'var(--text-secondary)' }}>{p.key}</span>
                        <span className="font-mono-num" style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{cnt}</span>
                      </div>
                      <ProgressBar value={pct} height={4} color={p.color} />
                    </div>
                  );
                })}
              </div>
            </Card>

            <Card padding={20}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
                <div>
                  <h3 style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-primary)' }}>
                    Overdue Task Overview
                  </h3>
                  <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                    Past-deadline milestones in this scope
                  </p>
                </div>
                <Badge tone={overdueTaskList.length > 0 ? 'error' : 'success'}>
                  {overdueTaskList.length} overdue
                </Badge>
              </div>

              {overdueTaskList.length === 0 ? (
                <div style={{ padding: '26px 14px', textAlign: 'center', borderRadius: 10, background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', fontSize: 12.5, color: 'var(--text-secondary)' }}>
                  No overdue milestones across your selected group(s).
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 260, overflowY: 'auto' }}>
                  {overdueTaskList.slice(0, 6).map((t) => (
                    <button
                      key={t._id}
                      type="button"
                      onClick={() => setInspectTask(t)}
                      style={{
                        width: '100%',
                        textAlign: 'left',
                        padding: '10px 12px',
                        borderRadius: 9,
                        background: 'var(--bg-input)',
                        border: '1px solid var(--error-border)',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {t.title}
                        </div>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                          {t.assignedTo?.name || 'Unassigned'} | Due {new Date(t.deadline).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}
                        </div>
                      </div>
                      <span className="font-mono-num" style={{ fontSize: 12, fontWeight: 600, color: 'var(--error)', flexShrink: 0 }}>
                        {t.priorityScore}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </Card>
          </div>

          <Card padding={20}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginBottom: 16 }}>
              <div>
                <h3 style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-primary)' }}>
                  Team Performance Table
                </h3>
                <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                  Workload distribution, average priority, and completion velocity (group milestones only)
                </p>
              </div>
              <Button variant="secondary" size="sm" onClick={() => { setTargetGroupForAdd(currentGroupObj?._id || myGroups[0]?._id || ''); setShowAddMemberModal(true); }}>
                <IconUserPlus size={13} />
                <span>Add Member</span>
              </Button>
            </div>

            {workload.length === 0 ? (
              <EmptyState
                title="No students in this group yet"
                description="Share the Classroom Join Code or invite registered students manually."
                action={<Button size="sm" onClick={() => switchTab('team')}>Manage Groups</Button>}
              />
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid var(--border)', color: 'var(--text-muted)', fontSize: 11.5, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                      <th style={{ textAlign: 'left', padding: '10px 12px', fontWeight: 600 }}>Student</th>
                      <th style={{ textAlign: 'center', padding: '10px 10px', fontWeight: 600 }}>Assigned</th>
                      <th style={{ textAlign: 'center', padding: '10px 10px', fontWeight: 600 }}>Pending</th>
                      <th style={{ textAlign: 'center', padding: '10px 10px', fontWeight: 600 }}>Completed</th>
                      <th style={{ textAlign: 'center', padding: '10px 10px', fontWeight: 600 }}>Overdue</th>
                      <th style={{ textAlign: 'center', padding: '10px 10px', fontWeight: 600 }}>Avg Priority</th>
                      <th style={{ textAlign: 'center', padding: '10px 10px', fontWeight: 600 }}>Avg Grade</th>
                      <th style={{ textAlign: 'left', padding: '10px 12px', fontWeight: 600, minWidth: 150 }}>Velocity</th>
                      <th style={{ textAlign: 'right', padding: '10px 12px', fontWeight: 600 }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {workload.map((w) => (
                      <tr key={w.user._id} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                        <td style={{ padding: '12px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                            <Avatar name={w.user.name} size={30} accent={w.user.inMyTeam} />
                            <div>
                              <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{w.user.name}</div>
                              <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{w.user.email}</div>
                            </div>
                          </div>
                        </td>
                        <td className="font-mono-num" style={{ textAlign: 'center', padding: '12px 10px', color: 'var(--text-primary)' }}>{w.total}</td>
                        <td className="font-mono-num" style={{ textAlign: 'center', padding: '12px 10px', color: 'var(--accent)' }}>{w.pending}</td>
                        <td className="font-mono-num" style={{ textAlign: 'center', padding: '12px 10px', color: 'var(--success)', fontWeight: 600 }}>{w.done}</td>
                        <td className="font-mono-num" style={{ textAlign: 'center', padding: '12px 10px', color: w.overdue > 0 ? 'var(--error)' : 'var(--text-muted)', fontWeight: w.overdue > 0 ? 600 : 400 }}>{w.overdue}</td>
                        <td className="font-mono-num" style={{ textAlign: 'center', padding: '12px 10px', color: 'var(--text-secondary)' }}>{w.avgScore || '0.0'}</td>
                        <td className="font-mono-num" style={{ textAlign: 'center', padding: '12px 10px', color: w.avgGradePct != null ? 'var(--accent)' : 'var(--text-muted)', fontWeight: w.avgGradePct != null ? 600 : 400 }}>{w.avgGradePct != null ? `${w.avgGradePct}%` : '-'}</td>
                        <td style={{ padding: '12px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <ProgressBar value={w.completionRate} height={5} color={w.completionRate >= 70 ? 'var(--success)' : 'var(--accent)'} />
                            <span className="font-mono-num" style={{ fontSize: 11.5, color: 'var(--text-primary)', width: 34, textAlign: 'right' }}>
                              {w.completionRate}%
                            </span>
                          </div>
                        </td>
                        <td style={{ textAlign: 'right', padding: '12px' }}>
                          <Button variant="secondary" size="sm" onClick={() => handleOpenMemberDetail(w.user._id)}>
                            Inspect
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      ) : activeTab === 'team' ? (
        /* ================= GROUPS, INVITE CODES, PENDING REQUESTS & MEMBERS ================= */
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {/* Managed Classroom Groups Grid */}
          <GroupDirectoryTab
            myGroups={myGroups}
            selectedTeamId={selectedTeamId}
            copiedGroupId={copiedGroupId}
            onSelectTeamId={setSelectedTeamId}
            onOpenCreateGroup={() => { setGroupActionError(''); setCreateGroupOpen(true); }}
            onCopyJoinCode={copyJoinCode}
            onRegenerateCode={handleRegenerateCode}
            onApproveAllRequests={handleApproveAllRequests}
            onRespondJoinRequest={handleRespondJoinRequest}
            onToggleJoinMode={handleToggleJoinMode}
            onToggleAllowStudentTasks={handleToggleAllowStudentTasks}
            onToggleJoinEnabled={handleToggleJoinEnabled}
            onConfirmDeleteGroup={setConfirmDeleteGroup}
          />

          {/* Supervised Student Roster */}
          <Card padding={20}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginBottom: 18 }}>
              <div>
                <h3 style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-primary)' }}>
                  {currentGroupObj ? `Members in "${currentGroupObj.name}"` : 'Supervised Students Across Your Groups'}
                </h3>
                <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                  Inspect workload metrics, onboard students directly, or remove members from a group.
                </p>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <div style={{ position: 'relative', width: 220 }}>
                  <span style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', display: 'flex' }}>
                    <IconSearch size={13} />
                  </span>
                  <input
                    type="search"
                    placeholder="Search students..."
                    value={rosterSearch}
                    onChange={(e) => setRosterSearch(e.target.value)}
                    style={{ width: '100%', padding: '7px 10px 7px 30px', borderRadius: 8, fontSize: 12.5 }}
                  />
                </div>
                <Button variant="primary" size="sm" onClick={() => { setTargetGroupForAdd(currentGroupObj?._id || myGroups[0]?._id || ''); setShowAddMemberModal(true); }}>
                  <IconUserPlus size={13} />
                  <span>Add / Onboard Student</span>
                </Button>
              </div>
            </div>

            {displayedRoster.length === 0 ? (
              <EmptyState
                title="No supervised students yet"
                description="Share a group join code with your students or click Add / Onboard Student."
                action={<Button size="sm" onClick={() => { setTargetGroupForAdd(currentGroupObj?._id || myGroups[0]?._id || ''); setShowAddMemberModal(true); }}>Add Student</Button>}
              />
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))', gap: 14 }}>
                {displayedRoster.map((member) => (
                  <div
                    key={member._id}
                    onClick={() => handleOpenMemberDetail(member._id)}
                    style={{
                      padding: 16,
                      borderRadius: 12,
                      background: 'var(--bg-input)',
                      border: '1px solid var(--border)',
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 11,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                        <Avatar name={member.name} size={36} accent />
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {member.name}
                          </div>
                          <div style={{ fontSize: 11.5, color: 'var(--text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {member.email}
                          </div>
                        </div>
                      </div>
                    </div>

                    {member.groups && member.groups.length > 0 && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                        {member.groups.map(mg => (
                          <Badge key={mg._id} tone="neutral">{mg.name}</Badge>
                        ))}
                      </div>
                    )}

                    <div style={{ display: 'flex', gap: 14, fontSize: 12, color: 'var(--text-secondary)' }}>
                      <span>Pending: <strong className="font-mono-num" style={{ color: 'var(--accent)' }}>{member.stats?.pending ?? 0}</strong></span>
                      <span>Done: <strong className="font-mono-num" style={{ color: 'var(--success)' }}>{member.stats?.completed ?? 0}</strong></span>
                      {(member.stats?.overdue ?? 0) > 0 && (
                        <span>Overdue: <strong className="font-mono-num" style={{ color: 'var(--error)' }}>{member.stats.overdue}</strong></span>
                      )}
                    </div>

                    <div
                      style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 10, borderTop: '1px solid var(--border-subtle)' }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <Button variant="danger" size="sm" onClick={() => setConfirmRemoveMember(member)}>
                        Remove
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => handleOpenMemberDetail(member._id)} style={{ color: 'var(--accent)' }}>
                        Inspect Profile
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      ) : activeTab === 'tasks' ? (
        /* ================= ALL TASKS MANAGEMENT TABLE ================= */
        <Card padding={20}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
            <h3 style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-primary)' }}>
              Assigned Milestones ({filteredTasks.length})
            </h3>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <div style={{ display: 'inline-flex', padding: 2, borderRadius: 8, background: 'var(--bg-input)', border: '1px solid var(--border)', gap: 2 }}>
                {[
                  { key: 'all', label: 'All' },
                  { key: 'overdue', label: 'Overdue' },
                  { key: 'critical', label: 'Critical' },
                ].map(q => (
                  <button
                    key={q.key}
                    type="button"
                    onClick={() => setTaskQuickFilter(q.key)}
                    style={{
                      padding: '4px 9px',
                      borderRadius: 6,
                      border: 'none',
                      fontSize: 11.5,
                      fontWeight: 500,
                      cursor: 'pointer',
                      background: taskQuickFilter === q.key ? 'var(--accent)' : 'transparent',
                      color: taskQuickFilter === q.key ? 'var(--accent-ink)' : 'var(--text-secondary)',
                    }}
                  >
                    {q.label}
                  </button>
                ))}
              </div>

              <Select size="sm" aria-label="Filter by student" value={taskFilterMember} onChange={(e) => setTaskFilterMember(e.target.value)} style={{ minWidth: 145 }}>
                <option value="all">All Members</option>
                {globalDirectory.filter(m => m.role === 'team_member').map(m => (
                  <option key={m._id} value={m._id}>{m.name}</option>
                ))}
              </Select>

              <Select size="sm" aria-label="Filter by workflow status" value={taskFilterStatus} onChange={(e) => setTaskFilterStatus(e.target.value)} style={{ minWidth: 135 }}>
                <option value="all">All Statuses</option>
                <option value="todo">To Do</option>
                <option value="in_progress">In Progress</option>
                <option value="in_review">In Review</option>
                <option value="done">Completed</option>
              </Select>
            </div>
          </div>

          {filteredTasks.length === 0 ? (
            <EmptyState
              title="No milestones match these filters"
              description="Reset your filter criteria or assign a new milestone."
              action={<Button size="sm" onClick={() => { setTaskFilterMember('all'); setTaskFilterStatus('all'); setTaskQuickFilter('all'); setSearchQuery(''); }}>Reset Filters</Button>}
            />
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border)', color: 'var(--text-muted)', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                    <th style={{ textAlign: 'left', padding: '10px 12px' }}>Milestone</th>
                    <th style={{ textAlign: 'left', padding: '10px 10px' }}>Assigned To</th>
                    <th style={{ textAlign: 'center', padding: '10px 10px' }}>Priority</th>
                    <th style={{ textAlign: 'left', padding: '10px 10px' }}>Deadline</th>
                    <th style={{ textAlign: 'left', padding: '10px 10px' }}>Status</th>
                    <th style={{ textAlign: 'right', padding: '10px 12px' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredTasks.map((t) => {
                    const isOverdue = t.status !== 'done' && new Date(t.deadline) < new Date();
                    return (
                      <tr key={t._id} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                        <td style={{ padding: '11px 12px', maxWidth: 280 }}>
                          <button
                            type="button"
                            onClick={() => setInspectTask(t)}
                            style={{ background: 'transparent', border: 'none', color: 'var(--text-primary)', fontWeight: 600, fontSize: 13, cursor: 'pointer', textAlign: 'left' }}
                          >
                            {t.title}
                          </button>
                          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                            {t.team?.name ? `${t.team.name} | ` : ''}{t.subtasks?.length || 0} subtasks | {t.attachments?.length || 0} deliverables
                          </div>
                        </td>
                        <td style={{ padding: '11px 10px' }}>
                          <Select
                            size="xs"
                            aria-label={`Reassign ${t.title}`}
                            value={t.assignedTo?._id || ''}
                            onChange={(e) => handleInlineReassign(t._id, e.target.value)}
                            style={{ minWidth: 136 }}
                          >
                            <option value="">Unassigned</option>
                            {assignableUsers.map(m => (
                              <option key={m._id} value={m._id}>{m.name}</option>
                            ))}
                          </Select>
                        </td>
                        <td style={{ padding: '11px 10px', textAlign: 'center' }}>
                          <Badge tone={t.scoreLabel?.toLowerCase() || 'neutral'} showDot>
                            {t.scoreLabel} ({t.priorityScore})
                          </Badge>
                        </td>
                        <td className="font-mono-num" style={{ padding: '11px 10px', color: isOverdue ? 'var(--error)' : 'var(--text-secondary)' }}>
                          {new Date(t.deadline).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}
                        </td>
                        <td style={{ padding: '11px 10px' }}>
                          <Select
                            size="xs"
                            aria-label={`Status for ${t.title}`}
                            value={t.status}
                            onChange={(e) => handleInlineStatus(t._id, e.target.value)}
                            style={{ minWidth: 118 }}
                          >
                            <option value="todo">To Do</option>
                            <option value="in_progress">In Progress</option>
                            <option value="in_review">In Review</option>
                            <option value="done">Completed</option>
                          </Select>
                        </td>
                        <td style={{ padding: '11px 12px', textAlign: 'right' }}>
                          <div style={{ display: 'inline-flex', gap: 6 }}>
                            <Button variant="secondary" size="sm" onClick={() => setInspectTask(t)}>Inspect</Button>
                            <Button variant="danger" size="sm" aria-label={`Delete ${t.title}`} onClick={() => setConfirmDeleteTask(t)}>
                              <IconTrash size={12} />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : activeTab === 'activities' ? (
        <Card padding={20}>
          <h3 style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 4 }}>
            Audit Activity Logs
          </h3>
          <p style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 16 }}>
            Chronological log across your Classroom groups, join approvals, deliverables, and reviews.
          </p>
          {activities.length === 0 ? (
            <EmptyState title="No recorded activity events" description="Actions taken across groups and milestones appear here." />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {activities.map((act) => (
                <div
                  key={act._id}
                  style={{
                    padding: '11px 14px',
                    borderRadius: 9,
                    background: 'var(--bg-input)',
                    border: '1px solid var(--border-subtle)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: 10,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <Avatar name={act.user?.name || 'System'} size={28} />
                    <div>
                      <div style={{ fontSize: 13, color: 'var(--text-primary)' }}>
                        <strong>{act.user?.name || 'System'}</strong>{' '}
                        <span style={{ color: 'var(--text-secondary)' }}>{act.details}</span>
                      </div>
                      <div className="font-mono-num" style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                        {act.action}
                      </div>
                    </div>
                  </div>
                  <span className="font-mono-num" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                    {new Date(act.createdAt).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Card>
      ) : (
        <Card padding={24}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginBottom: 18 }}>
            <div>
              <h3 style={{ fontSize: 16, fontWeight: 600, color: 'var(--text-primary)' }}>
                Semester Reports & Data Export
              </h3>
              <p style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 3 }}>
                Scope: {currentGroupObj ? currentGroupObj.name : 'All My Supervised Groups'} (excludes student personal tasks).
              </p>
            </div>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <Button variant="secondary" onClick={exportCSV}>
                <IconDownload size={14} />
                <span>Download CSV Summary</span>
              </Button>
              <Button variant="primary" onClick={() => setShowReportModal(true)}>
                <IconPrinter size={14} />
                <span>Open Printable Semester Report</span>
              </Button>
            </div>
          </div>

          <div className="stat-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 12 }}>
            <StatCard label="Assigned Milestones" value={totalTasks} />
            <StatCard label="Verified Done" value={completedTasks} tone="success" />
            <StatCard label="Group Velocity" value={`${donePct}%`} tone="accent" />
            <StatCard label="Students Covered" value={workload.length} />
          </div>
        </Card>
      )}

      {/* Right-Side Create/Assign Task Drawer */}
      <CreateTaskDrawer
        isOpen={assignDrawerOpen}
        onClose={() => setAssignDrawerOpen(false)}
        isManagerMode
        assignableUsers={assignableUsers}
        groups={myGroups}
        defaultTeamId={currentGroupObj?._id || ''}
        currentUserId={user?.id || user?._id}
        onCreated={() => {
          fetchDashboard(true);
          fetchTeamAndDirectory();
        }}
      />

      {/* Right-Side Task Inspector & Grading Drawer */}
      <TaskDetailsDrawer
        task={inspectTask}
        isOpen={Boolean(inspectTask)}
        onClose={() => setInspectTask(null)}
        currentUser={user}
        assignableUsers={assignableUsers}
        onTaskUpdated={(updated) => {
          setInspectTask(updated);
          fetchDashboard(true);
          fetchTeamAndDirectory();
        }}
        onTaskDeleted={() => {
          setInspectTask(null);
          fetchDashboard(true);
          fetchTeamAndDirectory();
        }}
      />

      {/* Student Performance Inspection Drawer */}
      <Drawer
        isOpen={Boolean(memberDetail)}
        onClose={() => setMemberDetail(null)}
        width={500}
        title={memberDetail?.member?.name || 'Member Profile'}
        subtitle={memberDetail?.member?.email}
        footer={<Button variant="secondary" size="sm" onClick={() => setMemberDetail(null)}>Close</Button>}
      >
        {memberDetail && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
              {[
                { label: 'Total', value: memberDetail.stats?.total ?? 0, color: 'var(--text-primary)' },
                { label: 'Pending', value: memberDetail.stats?.pending ?? 0, color: 'var(--accent)' },
                { label: 'Done', value: memberDetail.stats?.done ?? 0, color: 'var(--success)' },
                { label: 'Overdue', value: memberDetail.stats?.overdue ?? 0, color: 'var(--error)' },
              ].map(s => (
                <div key={s.label} style={{ padding: '10px', borderRadius: 9, background: 'var(--bg-card)', border: '1px solid var(--border)', textAlign: 'center' }}>
                  <div style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>{s.label}</div>
                  <div className="font-mono-num" style={{ fontSize: 18, fontWeight: 600, color: s.color, marginTop: 2 }}>{s.value}</div>
                </div>
              ))}
            </div>

            <div>
              <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 10 }}>
                Assigned Milestones ({memberDetail.tasks?.length || 0})
              </div>
              {(!memberDetail.tasks || memberDetail.tasks.length === 0) ? (
                <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>No milestones assigned yet.</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {memberDetail.tasks.map((mt) => (
                    <button
                      key={mt._id}
                      type="button"
                      onClick={() => {
                        setMemberDetail(null);
                        setInspectTask(mt);
                      }}
                      style={{
                        width: '100%',
                        textAlign: 'left',
                        padding: '11px 12px',
                        borderRadius: 9,
                        background: 'var(--bg-card)',
                        border: '1px solid var(--border)',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {mt.title}
                        </div>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                          {mt.team?.name ? `${mt.team.name} | ` : ''}Due {new Date(mt.deadline).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}
                        </div>
                      </div>
                      <Badge tone={mt.status === 'done' ? 'success' : mt.status === 'in_review' ? 'warning' : 'accent'}>
                        {mt.status.replace('_', ' ')}
                      </Badge>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Drawer>

      {/* Create Classroom Group Modal */}
      <CreateGroupModal
        isOpen={createGroupOpen}
        onClose={() => setCreateGroupOpen(false)}
        groupForm={groupForm}
        setGroupForm={setGroupForm}
        onSubmit={handleCreateGroup}
        creatingGroup={creatingGroup}
        error={groupActionError}
      />

      {/* Add / Onboard Student Modal */}
      <AddMemberModal
        isOpen={showAddMemberModal}
        onClose={() => setShowAddMemberModal(false)}
        myGroups={myGroups}
        currentGroupObj={currentGroupObj}
        targetGroupForAdd={targetGroupForAdd}
        setTargetGroupForAdd={setTargetGroupForAdd}
        addMode={addMode}
        setAddMode={setAddMode}
        memberActionError={memberActionError}
        setMemberActionError={setMemberActionError}
        emailLookup={emailLookup}
        setEmailLookup={setEmailLookup}
        lookupResult={lookupResult}
        setLookupResult={setLookupResult}
        selectedStudentId={selectedStudentId}
        setSelectedStudentId={setSelectedStudentId}
        onLookupByEmail={handleLookupByEmail}
        onAddExistingStudent={handleAddExistingStudent}
        newMemberForm={newMemberForm}
        setNewMemberForm={setNewMemberForm}
        onCreateNewMember={handleCreateNewMember}
        addingMember={addingMember}
      />

      {/* Semester Report Preview */}
      <SemesterReportModal
        isOpen={showReportModal}
        onClose={() => setShowReportModal(false)}
        data={data}
        teamName={currentGroupObj ? currentGroupObj.name : `${user?.name}'s Supervised Groups`}
        mentorUser={user}
      />

      {/* Destructive Confirmations */}
      <ConfirmDialog
        isOpen={Boolean(confirmRemoveMember)}
        onClose={() => setConfirmRemoveMember(null)}
        onConfirm={handleConfirmRemoveMember}
        title="Remove Student"
        message={confirmRemoveMember ? `Remove ${confirmRemoveMember.name} from ${currentGroupObj ? `"${currentGroupObj.name}"` : 'your supervised groups'}? Submitted deliverables and audit records remain preserved.` : ''}
        confirmLabel="Remove Student"
        loading={removingMember}
      />

      <ConfirmDialog
        isOpen={Boolean(confirmDeleteTask)}
        onClose={() => setConfirmDeleteTask(null)}
        onConfirm={handleConfirmDeleteTask}
        title="Delete Milestone"
        message={confirmDeleteTask ? `Permanently delete "${confirmDeleteTask.title}"?` : ''}
        confirmLabel="Delete Milestone"
        loading={deletingTask}
      />

      <ConfirmDialog
        isOpen={Boolean(confirmDeleteGroup)}
        onClose={() => setConfirmDeleteGroup(null)}
        onConfirm={handleConfirmDeleteGroup}
        title="Delete Classroom Group"
        message={confirmDeleteGroup ? `Delete "${confirmDeleteGroup.name}"? Existing milestones will remain accessible without the group link.` : ''}
        confirmLabel="Delete Group"
        loading={deletingGroup}
      />
    </div>
  );
}
