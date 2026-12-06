import React, { useState, useEffect, useContext } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import API from '../api';
import { AuthContext } from '../App';
import {
  IconUser,
  IconLock,
  IconSparkles,
  IconActivity,
  IconEye,
  IconEyeOff,
  IconTasks,
  IconCheckCircle,
  IconClock,
} from '../components/Icons';
import {
  Card,
  Avatar,
  Badge,
  Button,
  Input,
  StatCard,
  ProgressBar,
  StatusNotice,
} from '../components/ui';

const SETTINGS_TABS = [
  { key: 'profile', label: 'Personal Information', Icon: IconUser },
  { key: 'security', label: 'Account Security', Icon: IconLock },
  { key: 'ai', label: 'AI Configuration', Icon: IconSparkles },
  { key: 'performance', label: 'Personal Performance', Icon: IconActivity },
];

const ROLE_LABELS = {
  faculty_mentor: 'Faculty Mentor',
  subject_teacher: 'Subject Teacher',
  team_member: 'Student Member',
};

export default function Settings() {
  const { user, login } = useContext(AuthContext);
  const location = useLocation();
  const navigate = useNavigate();

  const params = new URLSearchParams(location.search);
  const urlTab = params.get('tab') || 'profile';
  const activeTab = SETTINGS_TABS.some(t => t.key === urlTab) ? urlTab : 'profile';

  // Profile
  const [name, setName] = useState(user?.name || '');
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileMsg, setProfileMsg] = useState({ type: '', text: '' });

  // Performance stats
  const [stats, setStats] = useState(null);

  // Security
  const [passwordForm, setPasswordForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);
  const [pwLoading, setPwLoading] = useState(false);
  const [pwMsg, setPwMsg] = useState({ type: '', text: '' });

  // AI Configuration
  const [geminiKey, setGeminiKey] = useState(() => localStorage.getItem('tp_gemini_key') || '');
  const [showKey, setShowKey] = useState(false);
  const [testingKey, setTestingKey] = useState(false);
  const [aiMsg, setAiMsg] = useState({ type: '', text: '' });
  const [hasSavedKey, setHasSavedKey] = useState(() => Boolean(localStorage.getItem('tp_gemini_key')));

  useEffect(() => {
    API.get('/api/auth/me')
      .then((res) => {
        if (res.data?.stats) setStats(res.data.stats);
        if (res.data?.user?.name) setName(res.data.user.name);
      })
      .catch(err => console.error('Failed to load account metadata:', err));
  }, []);

  const switchTab = (key) => {
    setProfileMsg({ type: '', text: '' });
    setPwMsg({ type: '', text: '' });
    setAiMsg({ type: '', text: '' });
    navigate(`/settings?tab=${key}`);
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setProfileMsg({ type: '', text: '' });
    if (!name.trim()) {
      return setProfileMsg({ type: 'error', text: 'Display name cannot be empty.' });
    }
    setProfileLoading(true);
    try {
      const { data } = await API.put('/api/auth/profile', { name: name.trim() });
      const tok = localStorage.getItem('tp_token');
      login(data.user, tok);
      setProfileMsg({ type: 'success', text: 'Profile display name updated.' });
    } catch (err) {
      setProfileMsg({ type: 'error', text: err.response?.data?.message || 'Could not update profile.' });
    } finally {
      setProfileLoading(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setPwMsg({ type: '', text: '' });

    if (!passwordForm.currentPassword || !passwordForm.newPassword || !passwordForm.confirmPassword) {
      return setPwMsg({ type: 'error', text: 'All password fields are required.' });
    }
    if (passwordForm.newPassword.length < 6) {
      return setPwMsg({ type: 'error', text: 'New password must be at least 6 characters.' });
    }
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      return setPwMsg({ type: 'error', text: 'New password and confirmation do not match.' });
    }

    setPwLoading(true);
    try {
      const { data } = await API.put('/api/auth/change-password', {
        currentPassword: passwordForm.currentPassword,
        newPassword: passwordForm.newPassword,
      });
      setPwMsg({ type: 'success', text: data.message || 'Password changed cleanly.' });
      setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
    } catch (err) {
      setPwMsg({ type: 'error', text: err.response?.data?.message || 'Password update failed.' });
    } finally {
      setPwLoading(false);
    }
  };

  const handleSaveAiKey = (e) => {
    e.preventDefault();
    const trimmed = geminiKey.trim();
    if (trimmed) {
      localStorage.setItem('tp_gemini_key', trimmed);
      setHasSavedKey(true);
      setAiMsg({ type: 'success', text: 'Custom Gemini API key saved locally in browser storage.' });
    } else {
      localStorage.removeItem('tp_gemini_key');
      setHasSavedKey(false);
      setAiMsg({ type: 'success', text: 'API key cleared. Using built-in Academic Heuristic Engine.' });
    }
  };

  const handleTestAiKey = async () => {
    const trimmed = geminiKey.trim();
    if (!trimmed) {
      return setAiMsg({ type: 'error', text: 'Enter a Google Gemini API key before testing.' });
    }
    setTestingKey(true);
    setAiMsg({ type: '', text: '' });
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${trimmed}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ contents: [{ parts: [{ text: 'Ping' }] }] }),
        }
      );
      if (res.ok) {
        localStorage.setItem('tp_gemini_key', trimmed);
        setHasSavedKey(true);
        setAiMsg({ type: 'success', text: 'Connected to Google Gemini 2.5 Flash successfully.' });
      } else {
        const errData = await res.json().catch(() => ({}));
        setAiMsg({ type: 'error', text: errData.error?.message || 'Gemini rejected the key or quota is exhausted.' });
      }
    } catch (err) {
      setAiMsg({ type: 'error', text: 'Network connection test failed.' });
    } finally {
      setTestingKey(false);
    }
  };

  const handleClearAiKey = () => {
    setGeminiKey('');
    localStorage.removeItem('tp_gemini_key');
    setHasSavedKey(false);
    setAiMsg({ type: 'success', text: 'Reverted to built-in Academic Heuristic Rules Engine.' });
  };

  const renderEyeButton = (shown, toggle, label) => (
    <button
      type="button"
      onClick={toggle}
      aria-label={shown ? `Hide ${label}` : `Show ${label}`}
      style={{
        background: 'transparent',
        border: 'none',
        color: 'var(--text-muted)',
        cursor: 'pointer',
        padding: 4,
        display: 'flex',
        alignItems: 'center',
      }}
    >
      {shown ? <IconEyeOff size={15} /> : <IconEye size={15} />}
    </button>
  );

  return (
    <div className="fade-in settings-layout" style={{ display: 'grid', gridTemplateColumns: '236px 1fr', gap: 20, alignItems: 'start' }}>
      {/* Settings Sidebar Navigation */}
      <Card padding={10}>
        <div style={{ padding: '8px 10px 12px', borderBottom: '1px solid var(--border-subtle)', marginBottom: 8 }}>
          <div style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--text-primary)' }}>
            Account Settings
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
            Manage profile, password & AI engine
          </div>
        </div>
        <nav aria-label="Settings sections" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {SETTINGS_TABS.map(({ key, label, Icon }) => {
            const active = activeTab === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => switchTab(key)}
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 9,
                  padding: '9px 10px',
                  borderRadius: 8,
                  border: `1px solid ${active ? 'var(--accent-border)' : 'transparent'}`,
                  background: active ? 'var(--accent-soft)' : 'transparent',
                  color: active ? 'var(--accent)' : 'var(--text-secondary)',
                  fontSize: 13,
                  fontWeight: active ? 600 : 500,
                  cursor: 'pointer',
                  textAlign: 'left',
                }}
              >
                <Icon size={15} color={active ? 'var(--accent)' : 'var(--text-muted)'} />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>
      </Card>

      {/* Main Settings Content Panel */}
      <div>
        {activeTab === 'profile' && (
          <Card padding={24}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 16, paddingBottom: 20, borderBottom: '1px solid var(--border)', marginBottom: 22 }}>
              <Avatar name={user?.name} size={56} accent />
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <h2 style={{ fontSize: 18, fontWeight: 600, color: 'var(--text-primary)' }}>
                    {user?.name}
                  </h2>
                  <Badge tone="accent">{ROLE_LABELS[user?.role] || 'Student Member'}</Badge>
                </div>
                <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 3 }}>
                  {user?.email}
                </div>
              </div>
            </div>

            {profileMsg.text && (
              <StatusNotice type={profileMsg.type} style={{ marginBottom: 16 }}>
                {profileMsg.text}
              </StatusNotice>
            )}

            <form onSubmit={handleSaveProfile} style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 460 }}>
              <Input
                id="settings-display-name"
                label="Display Name"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />

              <Input
                id="settings-email"
                label="Institutional Email"
                rightHint="Read-only"
                value={user?.email || ''}
                disabled
                style={{ opacity: 0.7, cursor: 'not-allowed' }}
              />

              <Input
                id="settings-role"
                label="Assigned Role"
                rightHint="Managed by workspace RBAC"
                value={ROLE_LABELS[user?.role] || 'Student Member'}
                disabled
                style={{ opacity: 0.7, cursor: 'not-allowed' }}
              />

              <div style={{ paddingTop: 4 }}>
                <Button type="submit" variant="primary" loading={profileLoading}>
                  Save Profile Changes
                </Button>
              </div>
            </form>
          </Card>
        )}

        {activeTab === 'security' && (
          <Card padding={24}>
            <h2 style={{ fontSize: 17, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 4 }}>
              Account Security
            </h2>
            <p style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginBottom: 20 }}>
              Verify your existing password before setting a new credential.
            </p>

            {pwMsg.text && (
              <StatusNotice type={pwMsg.type} style={{ marginBottom: 16 }}>
                {pwMsg.text}
              </StatusNotice>
            )}

            <form onSubmit={handleChangePassword} style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 440 }}>
              <Input
                id="sec-current-pw"
                label="Current Password"
                type={showCurrentPw ? 'text' : 'password'}
                placeholder="Enter current password"
                value={passwordForm.currentPassword}
                onChange={(e) => setPasswordForm({ ...passwordForm, currentPassword: e.target.value })}
                rightElement={renderEyeButton(showCurrentPw, () => setShowCurrentPw(v => !v), 'current password')}
              />

              <Input
                id="sec-new-pw"
                label="New Password"
                rightHint="Minimum 6 characters"
                type={showNewPw ? 'text' : 'password'}
                placeholder="Create strong password"
                value={passwordForm.newPassword}
                onChange={(e) => setPasswordForm({ ...passwordForm, newPassword: e.target.value })}
                rightElement={renderEyeButton(showNewPw, () => setShowNewPw(v => !v), 'new password')}
              />

              <Input
                id="sec-confirm-pw"
                label="Confirm New Password"
                type={showConfirmPw ? 'text' : 'password'}
                placeholder="Re-enter new password"
                value={passwordForm.confirmPassword}
                onChange={(e) => setPasswordForm({ ...passwordForm, confirmPassword: e.target.value })}
                rightElement={renderEyeButton(showConfirmPw, () => setShowConfirmPw(v => !v), 'confirm password')}
              />

              <div style={{ paddingTop: 4 }}>
                <Button type="submit" variant="primary" loading={pwLoading}>
                  Update Password
                </Button>
              </div>
            </form>
          </Card>
        )}

        {activeTab === 'ai' && (
          <Card padding={24}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginBottom: 18 }}>
              <div>
                <h2 style={{ fontSize: 17, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 4 }}>
                  AI Configuration
                </h2>
                <p style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                  Configure an optional personal Google Gemini API key stored locally in your browser.
                </p>
              </div>
              <Badge tone={hasSavedKey ? 'success' : 'neutral'} showDot>
                {hasSavedKey ? 'Custom Gemini Key Active' : 'Built-in Heuristic Engine'}
              </Badge>
            </div>

            {aiMsg.text && (
              <StatusNotice type={aiMsg.type} style={{ marginBottom: 16 }}>
                {aiMsg.text}
              </StatusNotice>
            )}

            <form onSubmit={handleSaveAiKey} style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 500 }}>
              <Input
                id="ai-gemini-key"
                label="Google Gemini API Key"
                rightHint="Sent via x-gemini-key header"
                type={showKey ? 'text' : 'password'}
                placeholder="AIza..."
                value={geminiKey}
                onChange={(e) => setGeminiKey(e.target.value)}
                rightElement={renderEyeButton(showKey, () => setShowKey(v => !v), 'API key')}
              />

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                <Button type="submit" variant="primary">
                  Save Configuration
                </Button>
                <Button type="button" variant="secondary" loading={testingKey} onClick={handleTestAiKey}>
                  Test Connection
                </Button>
                {hasSavedKey && (
                  <Button type="button" variant="danger" onClick={handleClearAiKey}>
                    Clear Key
                  </Button>
                )}
              </div>

              <div style={{ padding: '12px 14px', borderRadius: 10, background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                Your API key stays inside your browser session and is never stored unmasked on screen logs or notifications. If omitted, TaskPrio AI automatically uses its Academic Heuristic Rules Engine.
              </div>
            </form>
          </Card>
        )}

        {activeTab === 'performance' && (
          <Card padding={24}>
            <h2 style={{ fontSize: 17, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 4 }}>
              Personal Performance
            </h2>
            <p style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginBottom: 20 }}>
              Live milestone execution statistics for your account.
            </p>

            <div className="stat-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 12, marginBottom: 22 }}>
              <StatCard label="Assigned Tasks" value={stats ? stats.total : '-'} icon={IconTasks} />
              <StatCard label="Active Queue" value={stats ? stats.active : '-'} icon={IconClock} tone="accent" />
              <StatCard label="Completed" value={stats ? stats.completed : '-'} icon={IconCheckCircle} tone="success" />
              <StatCard label="Completion Velocity" value={stats ? `${stats.completionRate}%` : '-'} icon={IconActivity} tone="accent" />
            </div>

            <div style={{ padding: '16px 18px', borderRadius: 10, background: 'var(--bg-input)', border: '1px solid var(--border)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, marginBottom: 8 }}>
                <span style={{ color: 'var(--text-secondary)' }}>Overall Completion Progress</span>
                <span className="font-mono-num" style={{ color: 'var(--accent)', fontWeight: 600 }}>
                  {stats ? `${stats.completionRate}%` : '-'}
                </span>
              </div>
              <ProgressBar value={stats?.completionRate || 0} height={8} />
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}
