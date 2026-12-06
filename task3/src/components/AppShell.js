import React, { useState, useEffect, useContext, useRef, createContext } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import API from '../api';
import { AuthContext } from '../App';
import { initSocket, disconnectSocket } from '../socket';
import {
  IconLogo,
  IconOverview,
  IconTasks,
  IconKanban,
  IconCalendar,
  IconDashboard,
  IconUsers,
  IconActivity,
  IconFileText,
  IconUser,
  IconSettings,
  IconBell,
  IconCheck,
  IconAlertTriangle,
  IconClock,
  IconCheckCircle,
  IconChevronLeft,
  IconChevronRight,
  IconMenu,
  IconX,
  IconLogOut,
  IconSearch,
  IconLock,
  IconSparkles,
} from './Icons';
import { Avatar, Badge } from './ui';

export const ShellContext = createContext({
  searchQuery: '',
  setSearchQuery: () => {},
  searchPlaceholder: '',
  setSearchPlaceholder: () => {},
  showHeaderSearch: false,
  setShowHeaderSearch: () => {},
  headerActions: null,
  setHeaderActions: () => {},
});

const ROLE_LABELS = {
  admin: { label: 'Platform Owner', tone: 'error' },
  faculty_mentor: { label: 'Faculty Mentor', tone: 'accent' },
  subject_teacher: { label: 'Subject Teacher', tone: 'accent' },
  team_member: { label: 'Student Member', tone: 'neutral' },
};

const ROUTE_META = {
  overview: { crumb: 'Workspace', title: 'Overview' },
  tasks: { crumb: 'Workspace', title: 'My Tasks' },
  kanban: { crumb: 'Workspace', title: 'Kanban Board' },
  schedule: { crumb: 'Workspace', title: 'Schedule' },
  'manager-overview': { crumb: 'Management', title: 'Manager Dashboard' },
  'manager-team': { crumb: 'Management', title: 'Team Members' },
  'manager-tasks': { crumb: 'Management', title: 'All Tasks' },
  'manager-activities': { crumb: 'Management', title: 'Activity Logs' },
  'manager-reports': { crumb: 'Management', title: 'Reports' },
  'admin-accounts': { crumb: 'Owner Console', title: 'Accounts' },
  'admin-groups': { crumb: 'Owner Console', title: 'Classroom Groups' },
  'admin-vault': { crumb: 'Owner Console', title: 'Deliverable Vault' },
  'admin-reset': { crumb: 'Owner Console', title: 'Database Reset' },
  'settings-profile': { crumb: 'Preferences', title: 'Profile' },
  'settings-security': { crumb: 'Preferences', title: 'Account Security' },
  'settings-ai': { crumb: 'Preferences', title: 'Settings' },
  'settings-performance': { crumb: 'Preferences', title: 'Personal Performance' },
};

function formatAlertTime(dateStr) {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  const diffMins = Math.floor((Date.now() - d.getTime()) / 60000);
  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  const diffHrs = Math.floor(diffMins / 60);
  if (diffHrs < 24) return `${diffHrs}h ago`;
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
}

export default function AppShell({ children }) {
  const { user, logout } = useContext(AuthContext);
  const location = useLocation();
  const navigate = useNavigate();

  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem('tp_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });
  const [mobileOpen, setMobileOpen] = useState(false);

  // Contextual header state controlled by child pages
  const [searchQuery, setSearchQuery] = useState('');
  const [searchPlaceholder, setSearchPlaceholder] = useState('Search milestones...');
  const [showHeaderSearch, setShowHeaderSearch] = useState(false);
  const [headerActions, setHeaderActions] = useState(null);

  // Notifications & Profile Menu
  const [showNotifications, setShowNotifications] = useState(false);
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [alerts, setAlerts] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [runningAlerts, setRunningAlerts] = useState(false);
  const [toast, setToast] = useState(null);

  const notifRef = useRef(null);
  const userMenuRef = useRef(null);
  const toastTimerRef = useRef(null);

  const isManager = ['faculty_mentor', 'subject_teacher'].includes(user?.role);
  const isOwnerAdmin = user?.role === 'admin';
  const roleMeta = ROLE_LABELS[user?.role] || ROLE_LABELS.team_member;

  const pushToast = (message, type = 'info') => {
    setToast({ message, type });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 4200);
  };

  useEffect(() => {
    try {
      localStorage.setItem('tp_sidebar_collapsed', String(collapsed));
    } catch (_) {}
  }, [collapsed]);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    const onDocMouseDown = (e) => {
      if (notifRef.current && !notifRef.current.contains(e.target)) {
        setShowNotifications(false);
      }
      if (userMenuRef.current && !userMenuRef.current.contains(e.target)) {
        setShowUserMenu(false);
      }
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setShowNotifications(false);
        setShowUserMenu(false);
        setMobileOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  useEffect(() => {
    const userId = user?._id || user?.id;
    if (!userId) return;
    const socket = initSocket(userId, user?.role);

    API.get('/api/tasks/alerts')
      .then((res) => {
        if (Array.isArray(res.data)) {
          setAlerts(res.data);
          setUnreadCount(res.data.filter(a => !a.read).length);
        }
      })
      .catch(err => console.error('Alerts load error:', err));

    const handleNewAlert = (alert) => {
      setAlerts(prev => [alert, ...prev]);
      setUnreadCount(prev => prev + 1);
      pushToast(alert.message, alert.type || 'approaching');
    };
    const handleTaskCreated = (task) => {
      pushToast(`New task assigned: "${task.title}"`, 'info');
    };
    const handleTaskReassigned = (task) => {
      pushToast(`Task reassigned: "${task.title}"`, 'info');
    };

    socket.on('alert:new', handleNewAlert);
    socket.on('task:created', handleTaskCreated);
    socket.on('task:reassigned', handleTaskReassigned);

    return () => {
      socket.off('alert:new', handleNewAlert);
      socket.off('task:created', handleTaskCreated);
      socket.off('task:reassigned', handleTaskReassigned);
    };
  }, [user]);

  const handleMarkAllRead = async () => {
    try {
      await API.put('/api/tasks/alerts/read-all');
      setAlerts(prev => prev.map(a => ({ ...a, read: true })));
      setUnreadCount(0);
    } catch (err) {
      console.error('Failed to mark alerts read:', err);
    }
  };

  const handleMarkOneRead = async (id, e) => {
    if (e) e.stopPropagation();
    try {
      await API.put(`/api/tasks/alerts/${id}/read`);
      setAlerts(prev => prev.map(a => (a._id === id ? { ...a, read: true } : a)));
      setUnreadCount(prev => Math.max(0, prev - 1));
    } catch (err) {
      console.error('Failed to mark alert read:', err);
    }
  };

  const handleRunReminders = async () => {
    setRunningAlerts(true);
    try {
      const res = await API.post('/api/tasks/run-reminders');
      pushToast(`Deadline scan finished: ${res.data.createdAlerts} alert(s) created.`, 'info');
      const updated = await API.get('/api/tasks/alerts');
      if (Array.isArray(updated.data)) {
        setAlerts(updated.data);
        setUnreadCount(updated.data.filter(a => !a.read).length);
      }
    } catch (err) {
      console.error('Reminder check error:', err);
    } finally {
      setRunningAlerts(false);
    }
  };

  const handleLogout = () => {
    disconnectSocket(user?._id || user?.id);
    logout();
    navigate('/login');
  };

  // Resolve active nav key & breadcrumb metadata
  const params = new URLSearchParams(location.search);
  const homeSection = params.get('section') || 'overview';
  const managerTab = params.get('tab') || 'overview';
  const settingsTab = params.get('tab') || 'profile';

  let activeKey = 'overview';
  if (location.pathname === '/') {
    activeKey = ['overview', 'tasks', 'kanban', 'schedule'].includes(homeSection) ? homeSection : 'overview';
  } else if (location.pathname === '/manager') {
    activeKey = `manager-${['overview', 'team', 'tasks', 'activities', 'reports'].includes(managerTab) ? managerTab : 'overview'}`;
  } else if (location.pathname === '/admin') {
    activeKey = `admin-${['accounts', 'groups', 'vault', 'reset'].includes(managerTab) ? managerTab : 'accounts'}`;
  } else if (location.pathname === '/settings') {
    activeKey = `settings-${['profile', 'security', 'ai', 'performance'].includes(settingsTab) ? settingsTab : 'profile'}`;
  }

  const pageMeta = ROUTE_META[activeKey] || { crumb: 'Workspace', title: 'Overview' };

  const navSections = [
    ...(!isOwnerAdmin
      ? [
          {
            heading: 'Workspace',
            items: [
              { key: 'overview', label: 'Overview', to: '/?section=overview', Icon: IconOverview },
              { key: 'tasks', label: 'My Tasks', to: '/?section=tasks', Icon: IconTasks },
              { key: 'kanban', label: 'Kanban Board', to: '/?section=kanban', Icon: IconKanban },
              { key: 'schedule', label: 'Schedule', to: '/?section=schedule', Icon: IconCalendar },
            ],
          },
        ]
      : []),
    ...(isManager
      ? [
          {
            heading: 'Management',
            items: [
              { key: 'manager-overview', label: 'Manager Dashboard', to: '/manager?tab=overview', Icon: IconDashboard },
              { key: 'manager-team', label: 'Team Members', to: '/manager?tab=team', Icon: IconUsers },
              { key: 'manager-tasks', label: 'All Tasks', to: '/manager?tab=tasks', Icon: IconTasks },
              { key: 'manager-activities', label: 'Activity Logs', to: '/manager?tab=activities', Icon: IconActivity },
              { key: 'manager-reports', label: 'Reports', to: '/manager?tab=reports', Icon: IconFileText },
            ],
          },
        ]
      : []),
    ...(isOwnerAdmin
      ? [
          {
            heading: 'Owner Console',
            items: [
              { key: 'admin-accounts', label: 'Accounts', to: '/admin?tab=accounts', Icon: IconUsers },
              { key: 'admin-groups', label: 'Classroom Groups', to: '/admin?tab=groups', Icon: IconDashboard },
              { key: 'admin-vault', label: 'Deliverable Vault', to: '/admin?tab=vault', Icon: IconFileText },
              { key: 'admin-reset', label: 'Database Reset', to: '/admin?tab=reset', Icon: IconLock },
            ],
          },
        ]
      : []),
    {
      heading: 'Preferences',
      items: [
        { key: 'settings-profile', label: 'Profile', to: '/settings?tab=profile', Icon: IconUser },
        { key: 'settings-ai', label: 'Settings', to: '/settings?tab=ai', Icon: IconSettings },
      ],
    },
  ];

  const renderSidebarBody = (isMobileDrawer = false) => {
    const isNarrow = !isMobileDrawer && collapsed;
    return (
      <div
        style={{
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          background: 'var(--bg-sidebar)',
          borderRight: '1px solid var(--border)',
        }}
      >
        {/* Brand Row */}
        <div
          style={{
            height: 64,
            padding: isNarrow ? '0 12px' : '0 16px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: isNarrow ? 'center' : 'space-between',
            borderBottom: '1px solid var(--border)',
            flexShrink: 0,
          }}
        >
          <Link
            to="/?section=overview"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              textDecoration: 'none',
              color: 'var(--text-primary)',
              minWidth: 0,
            }}
          >
            <div
              style={{
                width: 32,
                height: 32,
                borderRadius: 8,
                background: 'var(--accent-soft)',
                border: '1px solid var(--accent-border)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <IconLogo size={16} color="var(--accent)" />
            </div>
            {!isNarrow && (
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 14.5, fontWeight: 600, letterSpacing: '-0.02em', lineHeight: 1.2 }}>
                  TaskPrio AI
                </div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  Academic Studio
                </div>
              </div>
            )}
          </Link>

          {isMobileDrawer ? (
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation menu"
              style={{
                width: 30,
                height: 30,
                borderRadius: 8,
                background: 'var(--bg-elevated)',
                border: '1px solid var(--border)',
                color: 'var(--text-secondary)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
              }}
            >
              <IconX size={14} />
            </button>
          ) : (
            !isNarrow && (
              <button
                type="button"
                onClick={() => setCollapsed(true)}
                aria-label="Collapse sidebar"
                title="Collapse sidebar"
                style={{
                  width: 28,
                  height: 28,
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
                <IconChevronLeft size={15} />
              </button>
            )
          )}
        </div>

        {/* Navigation Sections */}
        <nav aria-label="Primary sidebar navigation" style={{ flex: 1, overflowY: 'auto', padding: isNarrow ? '14px 10px' : '16px 12px' }}>
          {isNarrow && (
            <button
              type="button"
              onClick={() => setCollapsed(false)}
              aria-label="Expand sidebar"
              title="Expand sidebar"
              style={{
                width: '100%',
                height: 34,
                marginBottom: 14,
                borderRadius: 8,
                background: 'var(--bg-elevated)',
                border: '1px solid var(--border)',
                color: 'var(--text-secondary)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
              }}
            >
              <IconChevronRight size={15} />
            </button>
          )}

          {navSections.map((sec, idx) => (
            <div key={sec.heading} style={{ marginTop: idx === 0 ? 0 : 20 }}>
              {!isNarrow && (
                <div
                  style={{
                    fontSize: 10.5,
                    fontWeight: 600,
                    textTransform: 'uppercase',
                    letterSpacing: '0.08em',
                    color: 'var(--text-muted)',
                    padding: '0 10px 7px',
                  }}
                >
                  {sec.heading}
                </div>
              )}
              {isNarrow && idx > 0 && (
                <div style={{ height: 1, background: 'var(--border-subtle)', margin: '0 6px 10px' }} />
              )}

              <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                {sec.items.map(({ key, label, to, Icon }) => {
                  const isActive = activeKey === key || (key === 'settings-ai' && (activeKey === 'settings-security' || activeKey === 'settings-performance'));
                  return (
                    <Link
                      key={key}
                      to={to}
                      aria-current={isActive ? 'page' : undefined}
                      className="sidebar-nav-item"
                      style={{
                        position: 'relative',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: isNarrow ? 'center' : 'flex-start',
                        gap: 10,
                        padding: isNarrow ? '9px 0' : '8px 11px',
                        borderRadius: 8,
                        textDecoration: 'none',
                        fontSize: 13,
                        fontWeight: isActive ? 600 : 500,
                        color: isActive ? 'var(--text-primary)' : 'var(--text-secondary)',
                        background: isActive ? 'var(--bg-elevated)' : 'transparent',
                        border: `1px solid ${isActive ? 'var(--border)' : 'transparent'}`,
                      }}
                    >
                      {isActive && (
                        <span
                          aria-hidden="true"
                          style={{
                            position: 'absolute',
                            left: 0,
                            top: 6,
                            bottom: 6,
                            width: 3,
                            borderRadius: '0 3px 3px 0',
                            background: 'var(--accent)',
                          }}
                        />
                      )}
                      <Icon size={16} color={isActive ? 'var(--accent)' : 'var(--text-muted)'} />
                      {!isNarrow && <span>{label}</span>}
                      {isNarrow && <span className="sidebar-tooltip">{label}</span>}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Bottom User Profile & Sign Out */}
        <div
          style={{
            padding: isNarrow ? '12px 10px' : '12px 12px',
            borderTop: '1px solid var(--border)',
            background: 'var(--bg-sidebar)',
            flexShrink: 0,
          }}
        >
          {isNarrow ? (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
              <button
                type="button"
                onClick={() => navigate('/settings?tab=profile')}
                aria-label="Open profile"
                title={`${user?.name} (${roleMeta.label})`}
                style={{ background: 'transparent', border: 'none', cursor: 'pointer', padding: 0 }}
              >
                <Avatar name={user?.name} size={34} accent />
              </button>
              <button
                type="button"
                onClick={handleLogout}
                aria-label="Sign out"
                title="Sign Out"
                style={{
                  width: 34,
                  height: 30,
                  borderRadius: 8,
                  background: 'transparent',
                  border: '1px solid var(--border)',
                  color: 'var(--text-muted)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                }}
              >
                <IconLogOut size={14} />
              </button>
            </div>
          ) : (
            <div
              style={{
                padding: '9px 10px',
                borderRadius: 10,
                background: 'var(--bg-card)',
                border: '1px solid var(--border)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
              }}
            >
              <Link
                to="/settings?tab=profile"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 9,
                  minWidth: 0,
                  textDecoration: 'none',
                  flex: 1,
                }}
              >
                <Avatar name={user?.name} size={32} accent />
                <div style={{ minWidth: 0 }}>
                  <div
                    style={{
                      fontSize: 12.5,
                      fontWeight: 600,
                      color: 'var(--text-primary)',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {user?.name}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--accent-secondary)', fontWeight: 500 }}>
                    {roleMeta.label}
                  </div>
                </div>
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                aria-label="Sign out"
                title="Sign out"
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: 7,
                  background: 'transparent',
                  border: '1px solid transparent',
                  color: 'var(--text-muted)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
              >
                <IconLogOut size={14} />
              </button>
            </div>
          )}
        </div>
      </div>
    );
  };

  const sidebarWidth = collapsed ? 68 : 248;

  return (
    <ShellContext.Provider
      value={{
        searchQuery,
        setSearchQuery,
        searchPlaceholder,
        setSearchPlaceholder,
        showHeaderSearch,
        setShowHeaderSearch,
        headerActions,
        setHeaderActions,
      }}
    >
      <div style={{ minHeight: '100vh', background: 'var(--bg-main)', color: 'var(--text-primary)' }}>
        {/* Fixed Desktop Left Sidebar */}
        <aside
          className="desktop-sidebar no-print"
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            bottom: 0,
            width: sidebarWidth,
            zIndex: 60,
            transition: 'width 200ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        >
          {renderSidebarBody(false)}
        </aside>

        {/* Mobile Slide-Out Sidebar Drawer */}
        {mobileOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Mobile navigation"
            onClick={(e) => { if (e.target === e.currentTarget) setMobileOpen(false); }}
            className="no-print"
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(6, 6, 6, 0.72)',
              backdropFilter: 'blur(4px)',
              zIndex: 99980,
              display: 'flex',
            }}
          >
            <div className="drawer-animate-left" style={{ width: 264, height: '100vh' }}>
              {renderSidebarBody(true)}
            </div>
          </div>
        )}

        {/* Right Main Content Column */}
        <div
          className="app-shell-content app-shell-main"
          style={{
            marginLeft: sidebarWidth,
            minHeight: '100vh',
            display: 'flex',
            flexDirection: 'column',
            transition: 'margin-left 200ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        >
          {/* Compact 64px Top Navigation Header */}
          <header
            className="no-print"
            style={{
              height: 64,
              position: 'sticky',
              top: 0,
              zIndex: 50,
              background: 'rgba(16, 16, 16, 0.88)',
              backdropFilter: 'blur(10px)',
              WebkitBackdropFilter: 'blur(10px)',
              borderBottom: '1px solid var(--border)',
              padding: '0 24px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 16,
            }}
          >
            {/* Left: Mobile Trigger + Breadcrumb & Page Title */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
              <button
                type="button"
                className="mobile-menu-btn"
                onClick={() => setMobileOpen(true)}
                aria-label="Open navigation menu"
                style={{
                  display: 'none',
                  width: 34,
                  height: 34,
                  borderRadius: 8,
                  background: 'var(--bg-card)',
                  border: '1px solid var(--border)',
                  color: 'var(--text-primary)',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
              >
                <IconMenu size={16} />
              </button>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                <span style={{ fontSize: 12.5, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                  {pageMeta.crumb}
                </span>
                <span style={{ fontSize: 12.5, color: 'var(--border)' }}>/</span>
                <h1
                  style={{
                    fontSize: 14.5,
                    fontWeight: 600,
                    color: 'var(--text-primary)',
                    letterSpacing: '-0.015em',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {pageMeta.title}
                </h1>
              </div>
            </div>

            {/* Right: Contextual Search, Actions, Notifications, Profile Dropdown */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              {showHeaderSearch && (
                <div className="header-search-wrap" style={{ position: 'relative', width: 220 }}>
                  <span style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none', color: 'var(--text-muted)', display: 'flex' }}>
                    <IconSearch size={13} />
                  </span>
                  <input
                    type="search"
                    aria-label="Quick search"
                    placeholder={searchPlaceholder}
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '6px 10px 6px 30px',
                      borderRadius: 8,
                      fontSize: 12.5,
                      background: 'var(--bg-card)',
                    }}
                  />
                </div>
              )}

              {headerActions}

              {/* Notification Center */}
              <div ref={notifRef} style={{ position: 'relative' }}>
                <button
                  type="button"
                  onClick={() => {
                    setShowNotifications(v => !v);
                    setShowUserMenu(false);
                  }}
                  aria-label={`Notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ''}`}
                  aria-expanded={showNotifications}
                  style={{
                    position: 'relative',
                    width: 34,
                    height: 34,
                    borderRadius: 8,
                    background: showNotifications ? 'var(--bg-elevated)' : 'var(--bg-card)',
                    border: `1px solid ${showNotifications ? 'var(--accent-border)' : 'var(--border)'}`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                    color: unreadCount > 0 ? 'var(--accent)' : 'var(--text-secondary)',
                  }}
                >
                  <IconBell size={15} />
                  {unreadCount > 0 && (
                    <span
                      className="font-mono-num"
                      style={{
                        position: 'absolute',
                        top: -4,
                        right: -4,
                        minWidth: 16,
                        height: 16,
                        padding: '0 4px',
                        borderRadius: 99,
                        background: 'var(--accent)',
                        color: 'var(--accent-ink)',
                        fontSize: 10,
                        fontWeight: 700,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        border: '2px solid var(--bg-main)',
                      }}
                    >
                      {unreadCount > 9 ? '9+' : unreadCount}
                    </span>
                  )}
                </button>

                {showNotifications && (
                  <div
                    role="region"
                    aria-label="Notification Center"
                    className="modal-animate"
                    style={{
                      position: 'absolute',
                      top: 42,
                      right: 0,
                      width: 356,
                      maxWidth: 'calc(100vw - 32px)',
                      background: 'var(--bg-card)',
                      border: '1px solid var(--border)',
                      borderRadius: 12,
                      boxShadow: 'var(--shadow-modal)',
                      zIndex: 100,
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        padding: '12px 14px',
                        borderBottom: '1px solid var(--border)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>
                          Notifications
                        </span>
                        {unreadCount > 0 && <Badge tone="accent">{unreadCount} unread</Badge>}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        {unreadCount > 0 && (
                          <button
                            type="button"
                            onClick={handleMarkAllRead}
                            style={{
                              background: 'transparent',
                              border: 'none',
                              color: 'var(--accent)',
                              fontSize: 11.5,
                              fontWeight: 600,
                              cursor: 'pointer',
                            }}
                          >
                            Mark all read
                          </button>
                        )}
                        {isManager && (
                          <button
                            type="button"
                            onClick={handleRunReminders}
                            disabled={runningAlerts}
                            style={{
                              padding: '4px 8px',
                              borderRadius: 6,
                              background: 'var(--bg-elevated)',
                              border: '1px solid var(--border)',
                              color: 'var(--text-secondary)',
                              fontSize: 11,
                              fontWeight: 500,
                              cursor: runningAlerts ? 'wait' : 'pointer',
                            }}
                          >
                            {runningAlerts ? 'Scanning...' : 'Scan Deadlines'}
                          </button>
                        )}
                      </div>
                    </div>

                    <div style={{ maxHeight: 320, overflowY: 'auto', padding: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {alerts.length === 0 ? (
                        <div style={{ padding: '32px 16px', textAlign: 'center' }}>
                          <IconCheckCircle size={20} color="var(--text-muted)" />
                          <div style={{ fontSize: 12.5, fontWeight: 500, color: 'var(--text-secondary)', marginTop: 8 }}>
                            All caught up
                          </div>
                          <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                            No deadline alerts or notifications at the moment.
                          </div>
                        </div>
                      ) : (
                        alerts.slice(0, 18).map((alert) => {
                          const iconColor =
                            alert.type === 'overdue'
                              ? 'var(--error)'
                              : alert.type === 'completed'
                              ? 'var(--success)'
                              : 'var(--warning)';
                          const AlertTypeIcon =
                            alert.type === 'overdue'
                              ? IconAlertTriangle
                              : alert.type === 'completed'
                              ? IconCheckCircle
                              : IconClock;

                          return (
                            <div
                              key={alert._id}
                              onClick={(e) => !alert.read && handleMarkOneRead(alert._id, e)}
                              style={{
                                padding: '9px 10px',
                                borderRadius: 9,
                                background: alert.read ? 'transparent' : 'var(--bg-elevated)',
                                border: `1px solid ${alert.read ? 'transparent' : 'var(--border)'}`,
                                cursor: alert.read ? 'default' : 'pointer',
                                display: 'flex',
                                alignItems: 'flex-start',
                                gap: 10,
                              }}
                            >
                              <div style={{ marginTop: 2, flexShrink: 0 }}>
                                <AlertTypeIcon size={14} color={iconColor} />
                              </div>
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <div style={{ fontSize: 12.5, color: alert.read ? 'var(--text-secondary)' : 'var(--text-primary)', fontWeight: alert.read ? 400 : 500, lineHeight: 1.4 }}>
                                  {alert.message}
                                </div>
                                <div className="font-mono-num" style={{ fontSize: 10.5, color: 'var(--text-muted)', marginTop: 3 }}>
                                  {formatAlertTime(alert.createdAt)}
                                </div>
                              </div>
                              {!alert.read && (
                                <button
                                  type="button"
                                  onClick={(e) => handleMarkOneRead(alert._id, e)}
                                  aria-label="Mark notification read"
                                  title="Mark read"
                                  style={{
                                    width: 22,
                                    height: 22,
                                    borderRadius: 6,
                                    background: 'var(--bg-card)',
                                    border: '1px solid var(--border)',
                                    color: 'var(--success)',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    cursor: 'pointer',
                                    flexShrink: 0,
                                  }}
                                >
                                  <IconCheck size={11} />
                                </button>
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Header User Profile Menu */}
              <div ref={userMenuRef} style={{ position: 'relative' }}>
                <button
                  type="button"
                  onClick={() => {
                    setShowUserMenu(v => !v);
                    setShowNotifications(false);
                  }}
                  aria-label="Account menu"
                  aria-expanded={showUserMenu}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '4px 9px 4px 4px',
                    borderRadius: 9,
                    background: showUserMenu ? 'var(--bg-elevated)' : 'var(--bg-card)',
                    border: `1px solid ${showUserMenu ? 'var(--accent-border)' : 'var(--border)'}`,
                    cursor: 'pointer',
                    color: 'var(--text-primary)',
                  }}
                >
                  <Avatar name={user?.name} size={26} accent />
                  <span style={{ fontSize: 12.5, fontWeight: 500, maxWidth: 110, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {user?.name?.split(' ')[0] || 'Account'}
                  </span>
                </button>

                {showUserMenu && (
                  <div
                    role="menu"
                    className="modal-animate"
                    style={{
                      position: 'absolute',
                      top: 42,
                      right: 0,
                      width: 226,
                      background: 'var(--bg-card)',
                      border: '1px solid var(--border)',
                      borderRadius: 12,
                      boxShadow: 'var(--shadow-modal)',
                      padding: 6,
                      zIndex: 100,
                    }}
                  >
                    <div style={{ padding: '8px 10px 10px', borderBottom: '1px solid var(--border)', marginBottom: 4 }}>
                      <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>{user?.name}</div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {user?.email}
                      </div>
                      <div style={{ marginTop: 6 }}>
                        <Badge tone={roleMeta.tone}>{roleMeta.label}</Badge>
                      </div>
                    </div>

                    {[
                      { label: 'Profile Details', to: '/settings?tab=profile', Icon: IconUser },
                      { label: 'Account Security', to: '/settings?tab=security', Icon: IconLock },
                      { label: 'AI Configuration', to: '/settings?tab=ai', Icon: IconSparkles },
                    ].map(({ label, to, Icon }) => (
                      <button
                        key={label}
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setShowUserMenu(false);
                          navigate(to);
                        }}
                        style={{
                          width: '100%',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 9,
                          padding: '8px 10px',
                          borderRadius: 7,
                          background: 'transparent',
                          border: 'none',
                          color: 'var(--text-secondary)',
                          fontSize: 12.5,
                          fontWeight: 500,
                          cursor: 'pointer',
                          textAlign: 'left',
                        }}
                      >
                        <Icon size={14} color="var(--text-muted)" />
                        <span>{label}</span>
                      </button>
                    ))}

                    <div style={{ height: 1, background: 'var(--border)', margin: '4px 0' }} />

                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleLogout}
                      style={{
                        width: '100%',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 9,
                        padding: '8px 10px',
                        borderRadius: 7,
                        background: 'transparent',
                        border: 'none',
                        color: 'var(--error)',
                        fontSize: 12.5,
                        fontWeight: 500,
                        cursor: 'pointer',
                        textAlign: 'left',
                      }}
                    >
                      <IconLogOut size={14} color="var(--error)" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </header>

          {/* Main Workspace Container */}
          <main
            className="app-main-inner"
            style={{
              flex: 1,
              width: '100%',
              maxWidth: 1340,
              margin: '0 auto',
              padding: '24px 28px 56px',
            }}
          >
            {children}
          </main>
        </div>

        {/* Real-time WebSocket Toast Notification */}
        {toast && (
          <div
            role="status"
            aria-live="polite"
            className="modal-animate no-print"
            style={{
              position: 'fixed',
              bottom: 22,
              right: 22,
              zIndex: 99999,
              background: 'var(--bg-elevated)',
              border: '1px solid var(--border)',
              borderLeft: `3px solid ${
                toast.type === 'overdue'
                  ? 'var(--error)'
                  : toast.type === 'completed'
                  ? 'var(--success)'
                  : 'var(--accent)'
              }`,
              borderRadius: 10,
              boxShadow: 'var(--shadow-modal)',
              padding: '12px 14px',
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              maxWidth: 360,
            }}
          >
            <IconBell size={15} color="var(--accent)" />
            <span style={{ fontSize: 12.5, fontWeight: 500, color: 'var(--text-primary)', flex: 1 }}>
              {toast.message}
            </span>
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label="Dismiss notification"
              style={{
                background: 'transparent',
                border: 'none',
                color: 'var(--text-muted)',
                cursor: 'pointer',
                display: 'flex',
                padding: 2,
              }}
            >
              <IconX size={14} />
            </button>
          </div>
        )}
      </div>
    </ShellContext.Provider>
  );
}
