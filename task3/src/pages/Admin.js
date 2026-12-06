import React, { useState, useEffect, useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import API from '../api';
import {
  IconUsers,
  IconTasks,
  IconAlertTriangle,
  IconFileText,
  IconTrash,
  IconSearch,
  IconLock,
} from '../components/Icons';
import {
  Button,
  Card,
  StatCard,
  Badge,
  EmptyState,
  DashboardSkeleton,
  Input,
  Select,
  Modal,
  StatusNotice,
} from '../components/ui';

function formatBytes(bytes) {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function Admin() {
  const location = useLocation();
  const navigate = useNavigate();

  const tabParam = new URLSearchParams(location.search).get('tab') || 'accounts';
  const activeTab = ['overview', 'accounts', 'groups', 'vault', 'reset'].includes(tabParam)
    ? (tabParam === 'overview' ? 'accounts' : tabParam)
    : 'accounts';

  const switchTab = (nextTab) => navigate(`/admin?tab=${nextTab}`);

  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState({ type: '', text: '' });
  const [overview, setOverview] = useState({ counts: {}, recentActivities: [], ownerEmail: '' });
  const [users, setUsers] = useState([]);
  const [groups, setGroups] = useState([]);
  const [uploads, setUploads] = useState({ files: [], totalBytes: 0, orphanCount: 0 });

  const [userSearch, setUserSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');

  // Password-verified action modal state (Delete Account / Delete Group / Prune Vault)
  const [authModal, setAuthModal] = useState(null); // { type: 'delete-user'|'delete-group'|'prune-orphans'|'delete-file', targetId, label }
  const [modalPassword, setModalPassword] = useState('');
  const [modalBusy, setModalBusy] = useState(false);
  const [modalError, setModalError] = useState('');

  // Full System Reset state
  const [resetMode, setResetMode] = useState('empty_owner_only');
  const [resetPhrase, setResetPhrase] = useState('');
  const [resetPassword, setResetPassword] = useState('');
  const [resetFeedback, setResetFeedback] = useState({ type: '', text: '' });
  const [resetting, setResetting] = useState(false);

  const loadAdminWorkspace = useCallback(async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      const [ovRes, usrRes, grpRes, upRes] = await Promise.all([
        API.post('/api/admin/overview', {}),
        API.post('/api/admin/users/list', { search: userSearch, role: roleFilter }),
        API.post('/api/admin/groups/list', {}),
        API.post('/api/admin/uploads/list', {}),
      ]);
      setOverview(ovRes.data || {});
      setUsers(usrRes.data?.users || []);
      setGroups(grpRes.data?.groups || []);
      setUploads(upRes.data || { files: [], totalBytes: 0, orphanCount: 0 });
    } catch (err) {
      setBanner({
        type: 'error',
        text: err.response?.data?.message || 'Unable to load Owner Admin workspace.',
      });
    } finally {
      if (!silent) setLoading(false);
    }
  }, [userSearch, roleFilter]);

  useEffect(() => {
    loadAdminWorkspace();
  }, [loadAdminWorkspace]);

  const openPasswordAction = (cfg) => {
    setAuthModal(cfg);
    setModalPassword('');
    setModalError('');
  };

  const handleConfirmPasswordAction = async (e) => {
    e.preventDefault();
    if (!authModal) return;
    if (!modalPassword) {
      return setModalError('Enter your Owner Admin password to authorize this operation.');
    }
    setModalBusy(true);
    setModalError('');
    try {
      let res;
      if (authModal.type === 'delete-user') {
        res = await API.post('/api/admin/users/delete', {
          userId: authModal.targetId,
          adminPassword: modalPassword,
        });
      } else if (authModal.type === 'delete-group') {
        res = await API.post('/api/admin/groups/delete', {
          teamId: authModal.targetId,
          adminPassword: modalPassword,
        });
      } else if (authModal.type === 'prune-orphans') {
        res = await API.post('/api/admin/uploads/prune', {
          target: 'orphans',
          adminPassword: modalPassword,
        });
      } else if (authModal.type === 'delete-file') {
        res = await API.post('/api/admin/uploads/prune', {
          target: 'file',
          filename: authModal.targetId,
          adminPassword: modalPassword,
        });
      }
      setAuthModal(null);
      setBanner({ type: 'success', text: res?.data?.message || 'Operation completed cleanly.' });
      await loadAdminWorkspace(true);
    } catch (err) {
      setModalError(err.response?.data?.message || 'Verification failed or action rejected.');
    } finally {
      setModalBusy(false);
    }
  };

  const handleChangeUserRole = async (userId, nextRole) => {
    setBanner({ type: '', text: '' });
    try {
      await API.post('/api/admin/users/role', { userId, role: nextRole });
      setBanner({ type: 'success', text: `Updated account role to ${nextRole.replace('_', ' ')}.` });
      loadAdminWorkspace(true);
    } catch (err) {
      setBanner({ type: 'error', text: err.response?.data?.message || 'Failed to update account role.' });
    }
  };

  const handleSystemReset = async (e) => {
    e.preventDefault();
    setBanner({ type: '', text: '' });
    setResetFeedback({ type: '', text: '' });
    const normalizedPhrase = resetPhrase.trim().toUpperCase().replace(/\s+/g, ' ');
    if (normalizedPhrase !== 'RESET ALL DATA') {
      const msg = 'Confirmation phrase must match "RESET ALL DATA".';
      setBanner({ type: 'error', text: msg });
      return setResetFeedback({ type: 'error', text: msg });
    }
    if (!resetPassword) {
      const msg = 'Owner Admin password is required to execute database reset.';
      setBanner({ type: 'error', text: msg });
      return setResetFeedback({ type: 'error', text: msg });
    }
    setResetting(true);
    try {
      const { data } = await API.post('/api/admin/system/reset', {
        mode: resetMode,
        confirmPhrase: normalizedPhrase,
        adminPassword: resetPassword,
      });
      setResetPhrase('');
      setResetPassword('');
      setBanner({ type: 'success', text: data.message });
      setResetFeedback({ type: 'success', text: data.message });
      await loadAdminWorkspace(true);
    } catch (err) {
      const errMsg = err.response?.data?.message || 'System reset rejected.';
      setBanner({ type: 'error', text: errMsg });
      setResetFeedback({ type: 'error', text: errMsg });
    } finally {
      setResetting(false);
    }
  };

  if (loading) {
    return <DashboardSkeleton />;
  }

  const counts = overview.counts || {};

  return (
    <div className="fade-in" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Security Identity Banner */}
      <Card padding={22} style={{ borderColor: 'var(--accent-border)' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 14 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <h1 style={{ fontSize: 21, fontWeight: 600, letterSpacing: '-0.02em', color: 'var(--text-primary)' }}>
                Owner Security &amp; Data Console
              </h1>
              <Badge tone="accent" showDot>POST-Only Verified API</Badge>
            </div>
            <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 4 }}>
              Exclusive administration workspace for <strong style={{ color: 'var(--accent)' }}>{overview.ownerEmail}</strong>. All destructive changes verify your Owner password server-side.
            </p>
          </div>
          <Button variant="secondary" size="sm" onClick={() => loadAdminWorkspace(true)}>
            Refresh Telemetry
          </Button>
        </div>
      </Card>

      {banner.text && (
        <StatusNotice type={banner.type}>{banner.text}</StatusNotice>
      )}

      {/* Telemetry KPI Strip */}
      <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
        <StatCard
          label="Platform Accounts"
          value={counts.users ?? 0}
          sublabel={`${counts.students ?? 0} students | ${counts.educators ?? 0} faculty`}
          icon={IconUsers}
          onClick={() => switchTab('accounts')}
        />
        <StatCard
          label="Classroom Groups"
          value={counts.groups ?? 0}
          sublabel="Active supervised batches"
          icon={IconTasks}
          onClick={() => switchTab('groups')}
        />
        <StatCard
          label="Total Milestones"
          value={counts.tasks ?? 0}
          sublabel={`${counts.overdueTasks ?? 0} currently overdue`}
          icon={IconAlertTriangle}
          tone={counts.overdueTasks > 0 ? 'warning' : 'neutral'}
        />
        <StatCard
          label="Deliverable Vault"
          value={counts.uploadFiles ?? 0}
          sublabel={`${formatBytes(counts.uploadBytes)} | ${counts.orphanFiles ?? 0} orphaned`}
          icon={IconFileText}
          onClick={() => switchTab('vault')}
        />
      </section>

      {/* Navigation Tabs */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, borderBottom: '1px solid var(--border)', paddingBottom: 12 }}>
        {[
          { key: 'accounts', label: `Accounts (${users.length})` },
          { key: 'groups', label: `Classroom Groups (${groups.length})` },
          { key: 'vault', label: `Deliverable Vault (${uploads.files?.length || 0})` },
          { key: 'reset', label: 'Database Reset' },
        ].map(t => {
          const active = activeTab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => switchTab(t.key)}
              style={{
                padding: '7px 14px',
                borderRadius: 8,
                fontSize: 12.5,
                fontWeight: 600,
                cursor: 'pointer',
                border: `1px solid ${active ? 'var(--accent-border)' : 'var(--border)'}`,
                background: active ? 'var(--accent-soft)' : 'var(--bg-card)',
                color: active ? 'var(--accent)' : (t.key === 'reset' ? 'var(--error)' : 'var(--text-secondary)'),
              }}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Tab 1: Accounts Management */}
      {activeTab === 'accounts' && (
        <Card padding={20}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 16 }}>
            <div>
              <h2 style={{ fontSize: 15.5, fontWeight: 600, color: 'var(--text-primary)' }}>All Registered Accounts</h2>
              <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                Change academic roles or permanently cascade-delete accounts (clears associated tasks, groups, and upload files).
              </p>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <div style={{ position: 'relative' }}>
                <span style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', display: 'flex' }}>
                  <IconSearch size={13} />
                </span>
                <input
                  type="search"
                  placeholder="Search name or email..."
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  style={{ padding: '7px 10px 7px 30px', borderRadius: 8, fontSize: 12.5, width: 210 }}
                />
              </div>
              <Select size="sm" value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} style={{ minWidth: 145 }}>
                <option value="all">All Roles</option>
                <option value="team_member">Students</option>
                <option value="faculty_mentor">Faculty Mentors</option>
                <option value="subject_teacher">Subject Teachers</option>
                <option value="admin">Platform Owner</option>
              </Select>
            </div>
          </div>

          {users.length === 0 ? (
            <EmptyState title="No matching accounts" description="Adjust your search or role filter." />
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border)', color: 'var(--text-muted)', fontSize: 11.5, textTransform: 'uppercase' }}>
                    <th style={{ textAlign: 'left', padding: '10px 12px' }}>Account</th>
                    <th style={{ textAlign: 'left', padding: '10px 10px' }}>Role</th>
                    <th style={{ textAlign: 'center', padding: '10px 10px' }}>Groups</th>
                    <th style={{ textAlign: 'center', padding: '10px 10px' }}>Tasks</th>
                    <th style={{ textAlign: 'right', padding: '10px 12px' }}>Owner Action</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map(u => (
                    <tr key={u._id} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                      <td style={{ padding: '12px' }}>
                        <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{u.name}</div>
                        <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{u.email}</div>
                      </td>
                      <td style={{ padding: '12px 10px' }}>
                        {u.isOwner ? (
                          <Badge tone="accent" showDot>Platform Owner</Badge>
                        ) : (
                          <Select
                            size="sm"
                            aria-label={`Role for ${u.name}`}
                            value={u.role}
                            onChange={(e) => handleChangeUserRole(u._id, e.target.value)}
                            style={{ minWidth: 150 }}
                          >
                            <option value="team_member">Student Member</option>
                            <option value="faculty_mentor">Faculty Mentor</option>
                            <option value="subject_teacher">Subject Teacher</option>
                          </Select>
                        )}
                      </td>
                      <td className="font-mono-num" style={{ textAlign: 'center', padding: '12px 10px', color: 'var(--text-secondary)' }}>
                        {u.managedGroupsCount + u.joinedGroupsCount}
                      </td>
                      <td className="font-mono-num" style={{ textAlign: 'center', padding: '12px 10px', color: 'var(--text-secondary)' }}>
                        {u.assignedTasksCount}
                      </td>
                      <td style={{ textAlign: 'right', padding: '12px' }}>
                        {u.isOwner ? (
                          <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Protected</span>
                        ) : (
                          <Button
                            variant="danger"
                            size="sm"
                            onClick={() => openPasswordAction({
                              type: 'delete-user',
                              targetId: u._id,
                              label: `Cascade-delete "${u.name}" (${u.email}) and remove their tasks, owned groups, and uploaded deliverables?`,
                            })}
                          >
                            <IconTrash size={12} />
                            <span>Remove Account</span>
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* Tab 2: Classroom Groups */}
      {activeTab === 'groups' && (
        <Card padding={20}>
          <div style={{ marginBottom: 14 }}>
            <h2 style={{ fontSize: 15.5, fontWeight: 600, color: 'var(--text-primary)' }}>All Classroom Groups</h2>
            <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
              Inspect and moderate faculty-created groups across the platform.
            </p>
          </div>
          {groups.length === 0 ? (
            <EmptyState title="No Classroom groups" description="No faculty groups are currently present in the database." />
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 12 }}>
              {groups.map(g => (
                <div
                  key={g._id}
                  style={{
                    padding: 15,
                    borderRadius: 11,
                    background: 'var(--bg-input)',
                    border: '1px solid var(--border)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-primary)' }}>{g.name}</div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                        Owner: {g.manager?.name || 'Unknown'} ({g.manager?.email || '-'})
                      </div>
                    </div>
                    <Badge tone="neutral">{g.joinCode}</Badge>
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <Badge tone={g.joinMode === 'approval' ? 'warning' : 'success'}>
                      {g.joinMode === 'approval' ? 'Approval Mode' : 'Auto-Join'}
                    </Badge>
                    <Badge tone={g.allowStudentTasks ? 'accent' : 'neutral'}>
                      {g.allowStudentTasks ? 'Student Tasks Allowed' : 'Faculty-Assigned Only'}
                    </Badge>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 8, borderTop: '1px solid var(--border-subtle)', fontSize: 12, color: 'var(--text-secondary)' }}>
                    <span className="font-mono-num">{g.membersCount} members | {g.tasksCount} tasks</span>
                    <Button
                      variant="danger"
                      size="sm"
                      onClick={() => openPasswordAction({
                        type: 'delete-group',
                        targetId: g._id,
                        label: `Delete Classroom group "${g.name}" along with all ${g.tasksCount} tasks and deliverables inside it?`,
                      })}
                    >
                      <IconTrash size={12} />
                      <span>Delete Group</span>
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {/* Tab 3: Deliverable Vault */}
      {activeTab === 'vault' && (
        <Card padding={20}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
            <div>
              <h2 style={{ fontSize: 15.5, fontWeight: 600, color: 'var(--text-primary)' }}>Deliverable Vault Storage</h2>
              <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                Files stored in backend/uploads ({formatBytes(uploads.totalBytes)} across {uploads.files?.length || 0} file(s))
              </p>
            </div>
            {(uploads.orphanCount || 0) > 0 && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => openPasswordAction({
                  type: 'prune-orphans',
                  targetId: 'orphans',
                  label: `Remove ${uploads.orphanCount} orphaned file(s) no longer linked to any task?`,
                })}
              >
                Prune {uploads.orphanCount} Orphan File(s)
              </Button>
            )}
          </div>

          {!uploads.files || uploads.files.length === 0 ? (
            <EmptyState title="Deliverable Vault is empty" description="No uploaded files currently reside on disk." />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {uploads.files.map(f => (
                <div
                  key={f.filename}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    padding: '10px 12px',
                    borderRadius: 9,
                    background: 'var(--bg-input)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {f.filename}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                      {formatBytes(f.sizeBytes)} | {f.isOrphan ? 'Orphaned (not attached to any active task)' : `Linked to: ${f.linkedTaskTitle}`}
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                    <Badge tone={f.isOrphan ? 'warning' : 'success'}>{f.isOrphan ? 'Orphaned' : 'Linked'}</Badge>
                    <Button
                      variant="danger"
                      size="sm"
                      onClick={() => openPasswordAction({
                        type: 'delete-file',
                        targetId: f.filename,
                        label: `Permanently delete uploaded file "${f.filename}" from server storage?`,
                      })}
                    >
                      <IconTrash size={12} />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {/* Tab 4: Database Reset Danger Zone */}
      {activeTab === 'reset' && (
        <Card padding={22} style={{ borderColor: 'var(--error-border)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
            <IconLock size={16} color="var(--error)" />
            <h2 style={{ fontSize: 16, fontWeight: 600, color: 'var(--error)' }}>Full Project Data Reset</h2>
          </div>
          <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.55, marginBottom: 16 }}>
            Permanently wipes all student/faculty accounts, Classroom groups, tasks, discussion threads, alerts, activity logs, and uploaded files in <code style={{ color: 'var(--accent)' }}>backend/uploads</code>. Your Owner Admin account stays intact.
          </p>

          <form onSubmit={handleSystemReset} style={{ display: 'flex', flexDirection: 'column', gap: 14, maxWidth: 520 }}>
            {resetFeedback.text && (
              <StatusNotice type={resetFeedback.type}>{resetFeedback.text}</StatusNotice>
            )}

            <Select
              id="admin-reset-mode"
              label="Reset Mode"
              value={resetMode}
              onChange={(e) => setResetMode(e.target.value)}
            >
              <option value="empty_owner_only">Complete Wipe (Blank Database - 0 Students, 0 Groups, 0 Tasks)</option>
              <option value="clean_seed">Wipe All &amp; Re-Seed Clean Demo Cohort (mentor, teacher, alex + 2 sample groups)</option>
            </Select>

            <Input
              id="admin-reset-phrase"
              label="Confirmation Phrase *"
              rightHint="Type RESET ALL DATA"
              placeholder="RESET ALL DATA"
              value={resetPhrase}
              onChange={(e) => setResetPhrase(e.target.value.toUpperCase())}
              style={{ fontFamily: 'var(--font-mono)', letterSpacing: '0.06em' }}
            />

            <Input
              id="admin-reset-password"
              label="Owner Admin Password *"
              type="password"
              placeholder="Re-enter Owner password"
              value={resetPassword}
              onChange={(e) => setResetPassword(e.target.value)}
            />

            <div style={{ display: 'flex', justifyContent: 'flex-start', marginTop: 4 }}>
              <Button type="submit" variant="danger" loading={resetting}>
                <IconAlertTriangle size={13} />
                <span>Execute Full Data Reset</span>
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* Password-Verified Confirmation Modal for Account / Group / File Deletion */}
      <Modal
        isOpen={Boolean(authModal)}
        onClose={() => setAuthModal(null)}
        title="Verify Owner Password"
        subtitle={authModal?.label || ''}
        maxWidth={440}
      >
        <form onSubmit={handleConfirmPasswordAction} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {modalError && <StatusNotice type="error">{modalError}</StatusNotice>}
          <Input
            id="admin-verify-password"
            label="Owner Admin Password *"
            type="password"
            placeholder="Enter Owner password to confirm"
            value={modalPassword}
            onChange={(e) => setModalPassword(e.target.value)}
            autoFocus
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <Button type="button" variant="secondary" onClick={() => setAuthModal(null)}>Cancel</Button>
            <Button type="submit" variant="danger" loading={modalBusy}>
              Confirm Delete
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
