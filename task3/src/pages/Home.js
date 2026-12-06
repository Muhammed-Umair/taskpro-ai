import React, { useState, useEffect, useContext, useCallback, useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import API from '../api';
import { AuthContext } from '../App';
import { initSocket } from '../socket';
import { ShellContext } from '../components/AppShell';
import TaskCard from '../components/TaskCard';
import AlertBanner from '../components/AlertBanner';
import CreateTaskDrawer from '../components/CreateTaskDrawer';
import TaskDetailsDrawer from '../components/TaskDetailsDrawer';
import ClassroomGroupsPanel from '../components/home/ClassroomGroupsPanel';
import {
  IconPlus,
  IconSearch,
  IconGrid,
  IconKanban,
  IconCalendar,
  IconTasks,
  IconClock,
  IconCheckCircle,
  IconAlertTriangle,
  IconUsers,
  IconKey,
} from '../components/Icons';
import {
  Button,
  Card,
  StatCard,
  Badge,
  ProgressBar,
  EmptyState,
  DashboardSkeleton,
  ConfirmDialog,
  Select,
  Modal,
  Input,
  StatusNotice,
} from '../components/ui';

export default function Home() {
  const { user } = useContext(AuthContext);
  const { searchQuery, setSearchQuery, setShowHeaderSearch, setSearchPlaceholder, setHeaderActions } = useContext(ShellContext);
  const location = useLocation();
  const navigate = useNavigate();

  const params = new URLSearchParams(location.search);
  const section = params.get('section') || 'overview';
  const activeSection = ['overview', 'tasks', 'kanban', 'schedule'].includes(section) ? section : 'overview';

  const [tasks, setTasks] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [myGroups, setMyGroups] = useState({ joined: [], pending: [] });
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState('');

  // Workspace Filters & Sort
  const [statusFilter, setStatusFilter] = useState('active');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [groupFilter, setGroupFilter] = useState('all'); // 'all' | 'personal' | <teamId>
  const [sortBy, setSortBy] = useState('priority'); // 'priority' | 'deadline' | 'recent'
  const [dragOverCol, setDragOverCol] = useState(null);

  // Join Group Modal
  const [joinModalOpen, setJoinModalOpen] = useState(false);
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [joining, setJoining] = useState(false);
  const [joinResult, setJoinResult] = useState({ type: '', text: '' });

  // Drawers & Dialogs
  const [createDrawerOpen, setCreateDrawerOpen] = useState(false);
  const [selectedTask, setSelectedTask] = useState(null);
  const [confirmDeleteTask, setConfirmDeleteTask] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [confirmLeaveGroup, setConfirmLeaveGroup] = useState(null);
  const [leavingGroup, setLeavingGroup] = useState(false);

  const fetchTasks = useCallback(async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      setFetchError('');
      const { data } = await API.get('/api/tasks/my?status=all&includeDone=true');
      setTasks(data.tasks || data || []);
    } catch (err) {
      console.error('Error fetching tasks:', err);
      setFetchError(err.response?.data?.message || 'Unable to load milestones right now.');
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  const fetchAlerts = useCallback(async () => {
    try {
      const { data } = await API.get('/api/tasks/alerts');
      setAlerts(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Error fetching alerts:', err);
    }
  }, []);

  const fetchMyGroups = useCallback(async () => {
    try {
      const { data } = await API.get('/api/team/my-groups');
      setMyGroups({
        joined: data.joined || [],
        pending: data.pending || [],
      });
    } catch (err) {
      console.error('Error fetching classroom groups:', err);
    }
  }, []);

  useEffect(() => {
    fetchTasks();
    fetchAlerts();
    fetchMyGroups();
  }, [fetchTasks, fetchAlerts, fetchMyGroups]);

  const selectedJoinedGroup = useMemo(() => {
    if (groupFilter === 'all' || groupFilter === 'personal') return null;
    return myGroups.joined.find(g => g._id === groupFilter) || null;
  }, [groupFilter, myGroups.joined]);

  const canCreateTaskHere = useMemo(() => {
    if (activeSection !== 'overview' && selectedJoinedGroup) {
      return Boolean(selectedJoinedGroup.allowStudentTasks);
    }
    return true;
  }, [activeSection, selectedJoinedGroup]);

  // Configure TopHeader quick search & primary action button
  useEffect(() => {
    setShowHeaderSearch(activeSection !== 'overview');
    setSearchPlaceholder('Filter tasks by title...');
    setHeaderActions(
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <Button variant="secondary" size="sm" onClick={() => { setJoinResult({ type: '', text: '' }); setJoinCodeInput(''); setJoinModalOpen(true); }}>
          <IconKey size={13} />
          <span>Join Group</span>
        </Button>
        {canCreateTaskHere && (
          <Button size="sm" onClick={() => setCreateDrawerOpen(true)}>
            <IconPlus size={13} />
            <span>New Task</span>
          </Button>
        )}
      </div>
    );
    return () => {
      setShowHeaderSearch(false);
      setHeaderActions(null);
    };
  }, [activeSection, canCreateTaskHere, setShowHeaderSearch, setSearchPlaceholder, setHeaderActions]);

  // Real-time WebSocket live synchronization
  useEffect(() => {
    const userId = user?._id || user?.id;
    if (!userId) return;
    const socket = initSocket(userId, user?.role);
    if (!socket) return;

    const refresh = () => {
      fetchTasks(true);
      fetchAlerts();
      fetchMyGroups();
    };

    socket.on('task:created', refresh);
    socket.on('task:updated', refresh);
    socket.on('task:reassigned', refresh);
    socket.on('task:deleted', refresh);
    socket.on('alert:new', refresh);

    return () => {
      socket.off('task:created', refresh);
      socket.off('task:updated', refresh);
      socket.off('task:reassigned', refresh);
      socket.off('task:deleted', refresh);
      socket.off('alert:new', refresh);
    };
  }, [user, fetchTasks, fetchAlerts, fetchMyGroups]);

  const handleStatusChange = async (taskId, newStatus) => {
    setTasks(prev => prev.map(t => (t._id === taskId ? { ...t, status: newStatus } : t)));
    try {
      const { data } = await API.put(`/api/tasks/${taskId}`, { status: newStatus });
      setTasks(prev => prev.map(t => (t._id === taskId ? data : t)));
      if (selectedTask && selectedTask._id === taskId) setSelectedTask(data);
    } catch (err) {
      console.error('Failed to update status:', err);
      fetchTasks(true);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDeleteTask) return;
    setDeleting(true);
    try {
      await API.delete(`/api/tasks/${confirmDeleteTask._id}`);
      setTasks(prev => prev.filter(t => t._id !== confirmDeleteTask._id));
      if (selectedTask?._id === confirmDeleteTask._id) setSelectedTask(null);
      setConfirmDeleteTask(null);
    } catch (err) {
      console.error('Failed to delete task:', err);
      fetchTasks(true);
      setConfirmDeleteTask(null);
    } finally {
      setDeleting(false);
    }
  };

  const handleJoinSubmit = async (e) => {
    e.preventDefault();
    setJoinResult({ type: '', text: '' });
    if (!joinCodeInput.trim()) {
      return setJoinResult({ type: 'error', text: 'Enter a group join code shared by your faculty.' });
    }
    setJoining(true);
    try {
      const { data } = await API.post('/api/team/join', { joinCode: joinCodeInput.trim() });
      setJoinResult({
        type: data.status === 'pending' ? 'warning' : 'success',
        text: data.message,
      });
      setJoinCodeInput('');
      fetchMyGroups();
      fetchTasks(true);
    } catch (err) {
      setJoinResult({
        type: 'error',
        text: err.response?.data?.message || 'Unable to join group with that code.',
      });
    } finally {
      setJoining(false);
    }
  };

  const handleConfirmLeaveGroup = async () => {
    if (!confirmLeaveGroup) return;
    setLeavingGroup(true);
    try {
      await API.post(`/api/team/${confirmLeaveGroup._id}/leave`);
      setConfirmLeaveGroup(null);
      if (groupFilter === confirmLeaveGroup._id) setGroupFilter('all');
      fetchMyGroups();
    } catch (err) {
      setFetchError(err.response?.data?.message || 'Could not leave group.');
      setConfirmLeaveGroup(null);
    } finally {
      setLeavingGroup(false);
    }
  };

  const handleDismissAlert = async (alertId) => {
    setAlerts(prev => prev.filter(a => a._id !== alertId));
    try {
      await API.put(`/api/tasks/alerts/${alertId}/read`);
    } catch (err) {
      console.error('Failed to dismiss alert:', err);
    }
  };

  // Live Statistics derived strictly from real fetched tasks
  const stats = useMemo(() => {
    const now = new Date();
    const total = tasks.length;
    const completed = tasks.filter(t => t.status === 'done').length;
    const pending = total - completed;
    const inReview = tasks.filter(t => t.status === 'in_review').length;
    const overdue = tasks.filter(t => t.status !== 'done' && new Date(t.deadline) < now).length;
    const critical = tasks.filter(t => t.status !== 'done' && (t.scoreLabel === 'Critical' || t.priorityScore >= 8)).length;
    const high = tasks.filter(t => t.status !== 'done' && t.scoreLabel === 'High').length;
    const medium = tasks.filter(t => t.status !== 'done' && t.scoreLabel === 'Medium').length;
    const low = tasks.filter(t => t.status !== 'done' && t.scoreLabel === 'Low').length;
    const completionPct = total > 0 ? Math.round((completed / total) * 100) : 0;

    const totalSubtasks = tasks.reduce((sum, t) => sum + (t.subtasks?.length || 0), 0);
    const completedSubtasks = tasks.reduce(
      (sum, t) => sum + (t.subtasks ? t.subtasks.filter(s => s.completed).length : 0),
      0
    );
    const totalAttachments = tasks.reduce((sum, t) => sum + (t.attachments?.length || 0), 0);

    return {
      total,
      completed,
      pending,
      inReview,
      overdue,
      critical,
      high,
      medium,
      low,
      completionPct,
      totalSubtasks,
      completedSubtasks,
      totalAttachments,
    };
  }, [tasks]);

  // Attention, Upcoming, and Recently Completed slices
  const overviewLists = useMemo(() => {
    const now = new Date();
    const active = tasks.filter(t => t.status !== 'done');
    const attention = active
      .filter(t => new Date(t.deadline) < now || t.scoreLabel === 'Critical' || t.priorityScore >= 8)
      .sort((a, b) => b.priorityScore - a.priorityScore)
      .slice(0, 5);

    const upcoming = active
      .filter(t => new Date(t.deadline) >= now)
      .sort((a, b) => new Date(a.deadline) - new Date(b.deadline))
      .slice(0, 5);

    const recentDone = tasks
      .filter(t => t.status === 'done')
      .sort((a, b) => new Date(b.completedAt || b.updatedAt) - new Date(a.completedAt || a.updatedAt))
      .slice(0, 4);

    return { attention, upcoming, recentDone };
  }, [tasks]);

  // Filtered and Sorted Tasks for Workspace Views
  const filteredTasks = useMemo(() => {
    const base = tasks.filter((t) => {
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const match =
          t.title.toLowerCase().includes(q) ||
          (t.description && t.description.toLowerCase().includes(q)) ||
          (t.team?.name && t.team.name.toLowerCase().includes(q));
        if (!match) return false;
      }

      if (groupFilter === 'personal' && (t.team || t.taskType === 'group')) return false;
      if (groupFilter !== 'all' && groupFilter !== 'personal' && t.team?._id !== groupFilter) return false;

      if (activeSection !== 'kanban') {
        if (statusFilter === 'active' && t.status === 'done') return false;
        if (statusFilter === 'todo' && t.status !== 'todo') return false;
        if (statusFilter === 'in_progress' && t.status !== 'in_progress') return false;
        if (statusFilter === 'in_review' && t.status !== 'in_review') return false;
        if (statusFilter === 'done' && t.status !== 'done') return false;
      }

      if (priorityFilter !== 'all' && t.scoreLabel !== priorityFilter) return false;
      return true;
    });

    return [...base].sort((a, b) => {
      if (sortBy === 'deadline') return new Date(a.deadline) - new Date(b.deadline);
      if (sortBy === 'recent') return new Date(b.createdAt) - new Date(a.createdAt);
      return (b.priorityScore || 0) - (a.priorityScore || 0);
    });
  }, [tasks, searchQuery, groupFilter, activeSection, statusFilter, priorityFilter, sortBy]);

  // Schedule Timeline Groups
  const timelineGroups = useMemo(() => {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const groups = { overdue: [], today: [], thisWeek: [], later: [], completed: [] };

    filteredTasks.forEach((t) => {
      if (t.status === 'done') {
        groups.completed.push(t);
        return;
      }
      const dl = new Date(t.deadline);
      const startOfDl = new Date(dl.getFullYear(), dl.getMonth(), dl.getDate());
      const calDiffDays = Math.round((startOfDl - startOfToday) / (1000 * 60 * 60 * 24));

      if (dl < now) groups.overdue.push(t);
      else if (calDiffDays === 0) groups.today.push(t);
      else if (calDiffDays <= 7) groups.thisWeek.push(t);
      else groups.later.push(t);
    });
    return groups;
  }, [filteredTasks]);

  const unreadAlerts = alerts.filter(a => !a.read);
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const firstName = user?.name ? user.name.split(' ')[0] : 'Workspace';
  const todayFormatted = new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });

  const ringRadius = 30;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference - (stats.completionPct / 100) * ringCircumference;

  const priorityDist = [
    { label: 'Critical', count: stats.critical, color: 'var(--error)' },
    { label: 'High', count: stats.high, color: 'var(--warning)' },
    { label: 'Medium', count: stats.medium, color: 'var(--accent)' },
    { label: 'Low', count: stats.low, color: 'var(--success)' },
  ];

  const switchSection = (sec) => navigate(`/?section=${sec}`);

  return (
    <div className="fade-in" style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
      {/* Unread Alert Strip */}
      {unreadAlerts.length > 0 && (
        <div>
          {unreadAlerts.slice(0, 2).map((alert) => (
            <AlertBanner
              key={alert._id}
              alert={alert}
              onDismiss={() => handleDismissAlert(alert._id)}
            />
          ))}
        </div>
      )}

      {fetchError && (
        <div style={{ padding: '14px 16px', borderRadius: 10, background: 'var(--error-soft)', border: '1px solid var(--error-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <span style={{ fontSize: 13, color: 'var(--error)' }}>{fetchError}</span>
          <Button variant="secondary" size="sm" onClick={() => fetchTasks()}>Retry</Button>
        </div>
      )}

      {loading ? (
        <DashboardSkeleton />
      ) : activeSection === 'overview' ? (
        /* ================= OVERVIEW DASHBOARD ================= */
        <>
          {/* Welcome Header */}
          <section
            className="obsidian-card"
            style={{
              padding: '22px 24px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 16,
            }}
          >
            <div>
              <div className="font-mono-num" style={{ fontSize: 11.5, color: 'var(--accent-secondary)', marginBottom: 4 }}>
                {todayFormatted}
              </div>
              <h2 style={{ fontSize: 22, fontWeight: 600, letterSpacing: '-0.025em', color: 'var(--text-primary)' }}>
                {greeting}, {firstName}
              </h2>
              <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 4 }}>
                {stats.total === 0
                  ? 'Your workspace is clear. Join a faculty group with a code or create your first task.'
                  : `${stats.pending} pending milestone${stats.pending === 1 ? '' : 's'}, ${stats.inReview} in review, ${stats.overdue} overdue, ${stats.completionPct}% overall completion.`}
              </p>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <Button variant="secondary" onClick={() => { setJoinResult({ type: '', text: '' }); setJoinCodeInput(''); setJoinModalOpen(true); }}>
                <IconKey size={14} />
                <span>Join Group</span>
              </Button>
              {canCreateTaskHere && (
                <Button variant="primary" onClick={() => setCreateDrawerOpen(true)}>
                  <IconPlus size={14} />
                  <span>Create Task</span>
                </Button>
              )}
            </div>
          </section>

          {/* 4 Compact Statistics Cards */}
          <section className="stat-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 14 }}>
            <StatCard
              label="Total Tasks"
              value={stats.total}
              sublabel="Group & personal milestones"
              icon={IconTasks}
              tone="neutral"
              onClick={() => { setStatusFilter('all'); switchSection('tasks'); }}
            />
            <StatCard
              label="Pending Tasks"
              value={stats.pending}
              sublabel={`${stats.inReview} submitted for review`}
              icon={IconClock}
              tone="accent"
              onClick={() => { setStatusFilter('active'); switchSection('tasks'); }}
            />
            <StatCard
              label="Completed Tasks"
              value={stats.completed}
              sublabel={`${stats.completionPct}% completion rate`}
              icon={IconCheckCircle}
              tone="success"
              onClick={() => { setStatusFilter('done'); switchSection('tasks'); }}
            />
            <StatCard
              label="Overdue Tasks"
              value={stats.overdue}
              sublabel={stats.overdue > 0 ? 'Requires immediate focus' : 'On schedule'}
              icon={IconAlertTriangle}
              tone={stats.overdue > 0 ? 'error' : 'neutral'}
              onClick={() => switchSection('schedule')}
            />
          </section>

          {/* My Classroom Groups Card */}
          <ClassroomGroupsPanel
            myGroups={myGroups}
            onOpenJoinModal={() => { setJoinResult({ type: '', text: '' }); setJoinCodeInput(''); setJoinModalOpen(true); }}
            onSelectGroup={(groupId) => {
              setGroupFilter(groupId);
              switchSection('tasks');
            }}
            onConfirmLeaveGroup={setConfirmLeaveGroup}
          />

          {tasks.length === 0 ? (
            <EmptyState
              title="No milestones assigned yet"
              description={canCreateTaskHere
                ? 'Join a faculty Classroom group or create a personal milestone to begin tracking priority.'
                : 'Your Classroom group is set to Faculty-Assigned Only. Assigned milestones from your mentor will appear here automatically.'}
              action={canCreateTaskHere ? (
                <Button variant="primary" onClick={() => setCreateDrawerOpen(true)}>
                  <IconPlus size={14} />
                  <span>Create First Milestone</span>
                </Button>
              ) : null}
            />
          ) : (
            /* Balanced Two-Column Productivity Overview */
            <div className="obsidian-split-overview" style={{ display: 'grid', gridTemplateColumns: '1.55fr 1fr', gap: 18, alignItems: 'start' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                <Card padding={20}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
                    <div>
                      <h3 style={{ fontSize: 14.5, fontWeight: 600, color: 'var(--text-primary)' }}>
                        Overall Progress
                      </h3>
                      <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                        Milestone and subtask completion across your queue
                      </p>
                    </div>
                    <Button variant="ghost" size="sm" onClick={() => switchSection('kanban')}>
                      Open Kanban
                    </Button>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 20, flexWrap: 'wrap' }}>
                    <div style={{ position: 'relative', width: 76, height: 76, flexShrink: 0 }}>
                      <svg width="76" height="76" viewBox="0 0 76 76" style={{ transform: 'rotate(-90deg)' }}>
                        <circle cx="38" cy="38" r={ringRadius} fill="none" stroke="#242422" strokeWidth="6" />
                        <circle
                          cx="38"
                          cy="38"
                          r={ringRadius}
                          fill="none"
                          stroke="var(--accent)"
                          strokeWidth="6"
                          strokeLinecap="round"
                          strokeDasharray={ringCircumference}
                          strokeDashoffset={ringOffset}
                          style={{ transition: 'stroke-dashoffset 450ms ease' }}
                        />
                      </svg>
                      <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <span className="font-mono-num" style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-primary)' }}>
                          {stats.completionPct}%
                        </span>
                      </div>
                    </div>

                    <div style={{ flex: 1, minWidth: 200, display: 'flex', flexDirection: 'column', gap: 10 }}>
                      <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 5 }}>
                          <span style={{ color: 'var(--text-secondary)' }}>Milestones Done</span>
                          <span className="font-mono-num" style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
                            {stats.completed} / {stats.total}
                          </span>
                        </div>
                        <ProgressBar value={stats.completionPct} height={6} />
                      </div>
                      <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 5 }}>
                          <span style={{ color: 'var(--text-secondary)' }}>Subtasks Verified</span>
                          <span className="font-mono-num" style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
                            {stats.completedSubtasks} / {stats.totalSubtasks}
                          </span>
                        </div>
                        <ProgressBar
                          value={stats.totalSubtasks > 0 ? Math.round((stats.completedSubtasks / stats.totalSubtasks) * 100) : 0}
                          height={6}
                          color="var(--success)"
                        />
                      </div>
                    </div>
                  </div>
                </Card>

                <Card padding={20}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
                    <div>
                      <h3 style={{ fontSize: 14.5, fontWeight: 600, color: 'var(--text-primary)' }}>
                        Immediate Attention
                      </h3>
                      <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                        Overdue and high-urgency critical milestones
                      </p>
                    </div>
                    <Badge tone={overviewLists.attention.length > 0 ? 'critical' : 'success'}>
                      {overviewLists.attention.length} flagged
                    </Badge>
                  </div>

                  {overviewLists.attention.length === 0 ? (
                    <div style={{ padding: '18px 14px', borderRadius: 9, background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', fontSize: 12.5, color: 'var(--text-secondary)' }}>
                      No critical or overdue milestones pending. Your queue is balanced.
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {overviewLists.attention.map((t) => {
                        const isOverdue = new Date(t.deadline) < new Date();
                        return (
                          <button
                            key={t._id}
                            type="button"
                            onClick={() => setSelectedTask(t)}
                            style={{
                              width: '100%',
                              textAlign: 'left',
                              padding: '11px 13px',
                              borderRadius: 9,
                              background: 'var(--bg-input)',
                              border: `1px solid ${isOverdue ? 'var(--error-border)' : 'var(--border)'}`,
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: 12,
                            }}
                          >
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {t.title}
                              </div>
                              <div style={{ fontSize: 11.5, color: isOverdue ? 'var(--error)' : 'var(--text-muted)', marginTop: 2 }}>
                                {t.team?.name ? `${t.team.name} | ` : ''}{isOverdue ? 'Overdue' : 'Due'} {new Date(t.deadline).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}
                              </div>
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                              <Badge tone={isOverdue ? 'critical' : 'high'} showDot>{t.scoreLabel}</Badge>
                              <span className="font-mono-num" style={{ fontSize: 12, fontWeight: 600, color: 'var(--accent)' }}>
                                {t.priorityScore}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </Card>

                {overviewLists.recentDone.length > 0 && (
                  <Card padding={20}>
                    <h3 style={{ fontSize: 14.5, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 12 }}>
                      Recently Completed
                    </h3>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {overviewLists.recentDone.map((t) => (
                        <button
                          key={t._id}
                          type="button"
                          onClick={() => setSelectedTask(t)}
                          style={{
                            width: '100%',
                            textAlign: 'left',
                            padding: '10px 12px',
                            borderRadius: 9,
                            background: 'var(--bg-input)',
                            border: '1px solid var(--border-subtle)',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 10,
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0 }}>
                            <IconCheckCircle size={14} color="var(--success)" />
                            <span style={{ fontSize: 13, color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {t.title}
                            </span>
                          </div>
                          <span className="font-mono-num" style={{ fontSize: 11, color: 'var(--text-muted)', flexShrink: 0 }}>
                            {new Date(t.completedAt || t.updatedAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}
                          </span>
                        </button>
                      ))}
                    </div>
                  </Card>
                )}
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                <Card padding={20}>
                  <h3 style={{ fontSize: 14.5, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 4 }}>
                    Priority Distribution
                  </h3>
                  <p style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 16 }}>
                    Classification across pending tasks
                  </p>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
                    {priorityDist.map((item) => {
                      const pct = stats.pending > 0 ? Math.round((item.count / stats.pending) * 100) : 0;
                      return (
                        <div key={item.label}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 5 }}>
                            <span style={{ color: 'var(--text-secondary)', fontWeight: 500 }}>{item.label}</span>
                            <span className="font-mono-num" style={{ color: 'var(--text-primary)' }}>
                              {item.count} ({pct}%)
                            </span>
                          </div>
                          <ProgressBar value={pct} height={5} color={item.color} />
                        </div>
                      );
                    })}
                  </div>
                </Card>

                <Card padding={20}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
                    <h3 style={{ fontSize: 14.5, fontWeight: 600, color: 'var(--text-primary)' }}>
                      Upcoming Deadlines
                    </h3>
                    <Button variant="ghost" size="sm" onClick={() => switchSection('schedule')}>
                      Schedule
                    </Button>
                  </div>

                  {overviewLists.upcoming.length === 0 ? (
                    <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                      No upcoming deadlines queued.
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {overviewLists.upcoming.map((t) => (
                        <button
                          key={t._id}
                          type="button"
                          onClick={() => setSelectedTask(t)}
                          style={{
                            width: '100%',
                            textAlign: 'left',
                            padding: '10px 12px',
                            borderRadius: 9,
                            background: 'var(--bg-input)',
                            border: '1px solid var(--border-subtle)',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 10,
                          }}
                        >
                          <span style={{ fontSize: 12.5, fontWeight: 500, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {t.title}
                          </span>
                          <span className="font-mono-num" style={{ fontSize: 11, color: 'var(--accent)', flexShrink: 0 }}>
                            {new Date(t.deadline).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </Card>

                <Card padding={20}>
                  <h3 style={{ fontSize: 14.5, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 14 }}>
                    Workspace Metrics
                  </h3>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                    {[
                      { label: 'Joined Groups', value: myGroups.joined.length },
                      { label: 'Deliverables', value: stats.totalAttachments },
                      { label: 'Subtasks Done', value: `${stats.completedSubtasks}/${stats.totalSubtasks}` },
                      { label: 'In Review', value: stats.inReview },
                    ].map((m) => (
                      <div key={m.label} style={{ padding: '11px 12px', borderRadius: 9, background: 'var(--bg-input)', border: '1px solid var(--border-subtle)' }}>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{m.label}</div>
                        <div className="font-mono-num" style={{ fontSize: 17, fontWeight: 600, color: 'var(--text-primary)', marginTop: 3 }}>
                          {m.value}
                        </div>
                      </div>
                    ))}
                  </div>
                </Card>
              </div>
            </div>
          )}
        </>
      ) : (
        /* ================= TASK MANAGEMENT WORKSPACE (GRID / 4-COL KANBAN / SCHEDULE) ================= */
        <>
          <Card padding={16}>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <h2 style={{ fontSize: 17, fontWeight: 600, color: 'var(--text-primary)', letterSpacing: '-0.02em' }}>
                  {activeSection === 'kanban'
                    ? 'Kanban Board'
                    : activeSection === 'schedule'
                    ? 'Schedule Timeline'
                    : 'My Tasks'}
                </h2>
                <Badge tone="neutral">{filteredTasks.length} shown</Badge>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <div
                  role="tablist"
                  aria-label="Workspace view switcher"
                  style={{
                    display: 'inline-flex',
                    background: 'var(--bg-input)',
                    border: '1px solid var(--border)',
                    borderRadius: 9,
                    padding: 3,
                    gap: 2,
                  }}
                >
                  {[
                    { key: 'tasks', label: 'Grid', Icon: IconGrid },
                    { key: 'kanban', label: 'Kanban', Icon: IconKanban },
                    { key: 'schedule', label: 'Timeline', Icon: IconCalendar },
                  ].map(({ key, label, Icon }) => {
                    const active = activeSection === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => switchSection(key)}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          padding: '6px 11px',
                          borderRadius: 7,
                          fontSize: 12,
                          fontWeight: 600,
                          border: 'none',
                          cursor: 'pointer',
                          background: active ? 'var(--bg-elevated)' : 'transparent',
                          color: active ? 'var(--accent)' : 'var(--text-secondary)',
                        }}
                      >
                        <Icon size={13} />
                        <span>{label}</span>
                      </button>
                    );
                  })}
                </div>

                <Button variant="secondary" size="sm" onClick={() => setJoinModalOpen(true)}>
                  <IconKey size={13} />
                  <span>Join Group</span>
                </Button>
                {canCreateTaskHere && (
                  <Button variant="primary" size="sm" onClick={() => setCreateDrawerOpen(true)}>
                    <IconPlus size={13} />
                    <span>Create Task</span>
                  </Button>
                )}
              </div>
            </div>

            {/* Filters Row */}
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
              <div style={{ position: 'relative', flex: '1 1 200px', minWidth: 170 }}>
                <span style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', display: 'flex' }}>
                  <IconSearch size={13} />
                </span>
                <input
                  type="search"
                  aria-label="Search tasks"
                  placeholder="Search milestones, descriptions, or groups..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  style={{ width: '100%', padding: '7px 11px 7px 31px', borderRadius: 8, fontSize: 12.5 }}
                />
              </div>

              {activeSection !== 'kanban' && (
                <div style={{ display: 'inline-flex', background: 'var(--bg-input)', border: '1px solid var(--border)', borderRadius: 8, padding: 2, gap: 2, flexWrap: 'wrap' }}>
                  {[
                    { key: 'active', label: 'Active' },
                    { key: 'todo', label: 'To Do' },
                    { key: 'in_progress', label: 'In Progress' },
                    { key: 'in_review', label: 'In Review' },
                    { key: 'done', label: 'Done' },
                    { key: 'all', label: 'All' },
                  ].map((st) => (
                    <button
                      key={st.key}
                      type="button"
                      onClick={() => setStatusFilter(st.key)}
                      style={{
                        padding: '5px 9px',
                        borderRadius: 6,
                        fontSize: 11.5,
                        fontWeight: 500,
                        border: 'none',
                        cursor: 'pointer',
                        background: statusFilter === st.key ? 'var(--accent)' : 'transparent',
                        color: statusFilter === st.key ? 'var(--accent-ink)' : 'var(--text-secondary)',
                      }}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
              )}

              <Select
                size="sm"
                aria-label="Filter by Classroom Group"
                value={groupFilter}
                onChange={(e) => setGroupFilter(e.target.value)}
                style={{ minWidth: 148 }}
              >
                <option value="all">All Sources</option>
                <option value="personal">Personal Tasks Only</option>
                {myGroups.joined.map(g => (
                  <option key={g._id} value={g._id}>{g.name}</option>
                ))}
              </Select>

              <Select
                size="sm"
                aria-label="Filter by priority"
                value={priorityFilter}
                onChange={(e) => setPriorityFilter(e.target.value)}
                style={{ minWidth: 125 }}
              >
                <option value="all">All Priorities</option>
                <option value="Critical">Critical</option>
                <option value="High">High</option>
                <option value="Medium">Medium</option>
                <option value="Low">Low</option>
              </Select>

              <Select
                size="sm"
                aria-label="Sort milestones"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                style={{ minWidth: 162 }}
              >
                <option value="priority">Sort: Priority Score</option>
                <option value="deadline">Sort: Earliest Deadline</option>
                <option value="recent">Sort: Recently Created</option>
              </Select>
            </div>
          </Card>

          {selectedJoinedGroup && !selectedJoinedGroup.allowStudentTasks && (
            <StatusNotice type="info">
              <strong>{selectedJoinedGroup.name}</strong> is set to <strong>Faculty-Assigned Only</strong>. Task creation is disabled in this group - you can track, upload deliverables, submit for review, and comment on faculty-assigned milestones.
            </StatusNotice>
          )}

          {activeSection === 'kanban' ? (
            <div className="kanban-columns" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 12, alignItems: 'start' }}>
              {[
                { key: 'todo', title: 'To Do', dotColor: 'var(--text-muted)' },
                { key: 'in_progress', title: 'In Progress', dotColor: 'var(--accent)' },
                { key: 'in_review', title: 'In Review', dotColor: 'var(--warning)' },
                { key: 'done', title: 'Completed', dotColor: 'var(--success)' },
              ].map((col) => {
                const colTasks = filteredTasks.filter(t => t.status === col.key);
                const isOver = dragOverCol === col.key;
                return (
                  <div
                    key={col.key}
                    onDragOver={(e) => { e.preventDefault(); setDragOverCol(col.key); }}
                    onDragLeave={() => setDragOverCol(null)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDragOverCol(null);
                      const taskId = e.dataTransfer.getData('text/plain');
                      if (taskId) handleStatusChange(taskId, col.key);
                    }}
                    style={{
                      background: isOver ? '#181713' : 'var(--bg-sidebar)',
                      border: `1px ${isOver ? 'dashed var(--accent)' : 'solid var(--border)'}`,
                      borderRadius: 12,
                      padding: 10,
                      minHeight: 420,
                      transition: 'border-color 150ms ease, background-color 150ms ease',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '4px 4px 12px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span style={{ width: 8, height: 8, borderRadius: '50%', background: col.dotColor }} />
                        <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-primary)' }}>{col.title}</span>
                      </div>
                      <Badge tone="neutral">{colTasks.length}</Badge>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
                      {colTasks.length === 0 ? (
                        <div style={{ padding: '28px 10px', textAlign: 'center', fontSize: 11.5, color: 'var(--text-muted)', border: '1px dashed var(--border-subtle)', borderRadius: 10 }}>
                          Drop task here
                        </div>
                      ) : (
                        colTasks.map(task => (
                          <div
                            key={task._id}
                            draggable
                            onDragStart={(e) => {
                              e.dataTransfer.setData('text/plain', task._id);
                              e.dataTransfer.effectAllowed = 'move';
                            }}
                            style={{ cursor: 'grab' }}
                          >
                            <TaskCard
                              task={task}
                              compact
                              onSelect={setSelectedTask}
                              onStatusChange={handleStatusChange}
                            />
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : activeSection === 'schedule' ? (
            filteredTasks.length === 0 ? (
              <EmptyState
                title="No scheduled milestones match these filters"
                description={canCreateTaskHere
                  ? 'Adjust your filters or join a faculty Classroom group.'
                  : 'No assigned milestones match these filters in this Faculty-Assigned Only group.'}
                action={canCreateTaskHere ? (
                  <Button variant="primary" size="sm" onClick={() => setCreateDrawerOpen(true)}>
                    <IconPlus size={13} />
                    <span>Create Task</span>
                  </Button>
                ) : null}
              />
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                {[
                  { key: 'overdue', title: 'Overdue', tone: 'error', items: timelineGroups.overdue },
                  { key: 'today', title: 'Due Today', tone: 'warning', items: timelineGroups.today },
                  { key: 'thisWeek', title: 'Due This Week', tone: 'accent', items: timelineGroups.thisWeek },
                  { key: 'later', title: 'Upcoming Later', tone: 'neutral', items: timelineGroups.later },
                  { key: 'completed', title: 'Completed', tone: 'success', items: timelineGroups.completed },
                ]
                  .filter(g => g.items.length > 0)
                  .map((group) => (
                    <Card key={group.key} padding={18}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
                        <Badge tone={group.tone} showDot>{group.title}</Badge>
                        <span className="font-mono-num" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                          {group.items.length} milestone{group.items.length === 1 ? '' : 's'}
                        </span>
                      </div>

                      <div style={{ display: 'flex', flexDirection: 'column', borderLeft: '1.5px solid var(--border)', marginLeft: 7, paddingLeft: 18, gap: 10 }}>
                        {group.items.map((t) => (
                          <div
                            key={t._id}
                            onClick={() => setSelectedTask(t)}
                            style={{
                              position: 'relative',
                              padding: '12px 14px',
                              borderRadius: 10,
                              background: 'var(--bg-input)',
                              border: '1px solid var(--border)',
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              flexWrap: 'wrap',
                              gap: 12,
                            }}
                          >
                            <span
                              aria-hidden="true"
                              style={{
                                position: 'absolute',
                                left: -24,
                                top: '50%',
                                transform: 'translateY(-50%)',
                                width: 9,
                                height: 9,
                                borderRadius: '50%',
                                background: group.key === 'overdue' ? 'var(--error)' : group.key === 'completed' ? 'var(--success)' : 'var(--accent)',
                                border: '2px solid var(--bg-card)',
                              }}
                            />
                            <div style={{ minWidth: 180, flex: 1 }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                                <span style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--text-primary)' }}>{t.title}</span>
                                {t.team?.name && <Badge tone="neutral">{t.team.name}</Badge>}
                              </div>
                              <div className="font-mono-num" style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 3 }}>
                                {new Date(t.deadline).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                              </div>
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                              <Badge tone={t.scoreLabel?.toLowerCase() || 'neutral'} showDot>{t.scoreLabel}</Badge>
                              <span className="font-mono-num" style={{ fontSize: 12, fontWeight: 600, color: 'var(--accent)' }}>
                                {t.priorityScore}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </Card>
                  ))}
              </div>
            )
          ) : filteredTasks.length === 0 ? (
            <EmptyState
              title="No matching milestones"
              description={canCreateTaskHere
                ? 'Try clearing your filters, join a faculty group, or add a personal task.'
                : 'No faculty-assigned milestones match these filters yet.'}
              action={canCreateTaskHere ? (
                <Button variant="primary" size="sm" onClick={() => setCreateDrawerOpen(true)}>
                  <IconPlus size={13} />
                  <span>Create Task</span>
                </Button>
              ) : null}
            />
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(310px, 1fr))', gap: 14 }}>
              {filteredTasks.map((task) => {
                const uid = user?.id || user?._id;
                const creatorId = task.createdBy?._id || task.createdBy;
                const canStudentDelete = task.taskType === 'personal' || (uid && creatorId === uid);
                return (
                  <TaskCard
                    key={task._id}
                    task={task}
                    onSelect={setSelectedTask}
                    onStatusChange={handleStatusChange}
                    onRequestDelete={canStudentDelete ? setConfirmDeleteTask : undefined}
                  />
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Join Classroom Group Modal */}
      <Modal
        isOpen={joinModalOpen}
        onClose={() => setJoinModalOpen(false)}
        title="Join Classroom Group"
        subtitle="Enter the group code shared by your Faculty Mentor or Subject Teacher."
        maxWidth={440}
      >
        <form onSubmit={handleJoinSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {joinResult.text && (
            <StatusNotice type={joinResult.type}>{joinResult.text}</StatusNotice>
          )}
          <Input
            id="student-join-code"
            label="Group Join Code *"
            placeholder="e.g. TP-8F3K9Q"
            value={joinCodeInput}
            onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
            style={{ fontFamily: 'var(--font-mono)', letterSpacing: '0.08em', textTransform: 'uppercase' }}
          />
          <div style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.5 }}>
            Depending on the group policy, you will join immediately or enter the faculty approval queue.
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
            <Button type="button" variant="secondary" onClick={() => setJoinModalOpen(false)}>Close</Button>
            <Button type="submit" variant="primary" loading={joining}>
              <IconUsers size={13} />
              <span>Join Group</span>
            </Button>
          </div>
        </form>
      </Modal>

      {/* Drawers & Confirmation Dialogs */}
      <CreateTaskDrawer
        isOpen={createDrawerOpen}
        onClose={() => setCreateDrawerOpen(false)}
        currentUserId={user?.id || user?._id}
        groups={myGroups.joined}
        defaultTeamId={activeSection !== 'overview' && groupFilter !== 'all' && groupFilter !== 'personal' ? groupFilter : ''}
        onCreated={(created) => {
          setTasks(prev => [created, ...prev]);
          fetchAlerts();
          fetchMyGroups();
        }}
      />

      <TaskDetailsDrawer
        task={selectedTask}
        isOpen={Boolean(selectedTask)}
        onClose={() => setSelectedTask(null)}
        currentUser={user}
        onTaskUpdated={(updated) => {
          setTasks(prev => prev.map(t => (t._id === updated._id ? updated : t)));
          setSelectedTask(updated);
        }}
        onTaskDeleted={(deletedId) => {
          setTasks(prev => prev.filter(t => t._id !== deletedId));
          setSelectedTask(null);
        }}
      />

      <ConfirmDialog
        isOpen={Boolean(confirmDeleteTask)}
        onClose={() => setConfirmDeleteTask(null)}
        onConfirm={handleConfirmDelete}
        title="Delete Milestone"
        message={confirmDeleteTask ? `Permanently delete "${confirmDeleteTask.title}"?` : ''}
        confirmLabel="Delete"
        loading={deleting}
      />

      <ConfirmDialog
        isOpen={Boolean(confirmLeaveGroup)}
        onClose={() => setConfirmLeaveGroup(null)}
        onConfirm={handleConfirmLeaveGroup}
        title="Leave Group"
        message={confirmLeaveGroup ? `Leave "${confirmLeaveGroup.name}"? Completed deliverables and submission history remain recorded.` : ''}
        confirmLabel="Leave Group"
        loading={leavingGroup}
      />
    </div>
  );
}
