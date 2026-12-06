import React, { useState, useEffect, useContext } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import API from '../api';
import { AuthContext } from '../App';
import loginBackdrop from '../assets/login-background.webp';
import {
  IconLogo,
  IconEye,
  IconEyeOff,
  IconSparkles,
  IconSliders,
  IconUsers,
} from '../components/Icons';
import { Button, Input, StatusNotice } from '../components/ui';

const ROLE_OPTIONS = [
  {
    value: 'team_member',
    label: 'Student Member',
    desc: 'Execute milestones and submit deliverables',
  },
  {
    value: 'faculty_mentor',
    label: 'Faculty Mentor',
    desc: 'Supervise cohorts, grade and export reports',
  },
  {
    value: 'subject_teacher',
    label: 'Subject Teacher',
    desc: 'Monitor teams and evaluate coursework',
  },
];

export default function Login({ initialMode = 'login' }) {
  const isRegister = initialMode === 'register';
  const navigate = useNavigate();
  const { login } = useContext(AuthContext);

  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    role: 'team_member',
    facultyCode: '',
    otpCode: '',
  });
  const [requiresFacultyCode, setRequiresFacultyCode] = useState(true);
  const [requiresEmailOtp, setRequiresEmailOtp] = useState(false);
  const [otpSent, setOtpSent] = useState(false);
  const [otpSending, setOtpSending] = useState(false);
  const [otpMsg, setOtpMsg] = useState({ type: '', text: '' });
  const [fieldErrors, setFieldErrors] = useState({});
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [demoNotice, setDemoNotice] = useState('');
  const [loading, setLoading] = useState(false);
  const [bgLoaded, setBgLoaded] = useState(true);

  // Password recovery flow
  const [resetMode, setResetMode] = useState('none'); // 'none' | 'request' | 'confirm'
  const [resetEmail, setResetEmail] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [newResetPassword, setNewResetPassword] = useState('');
  const [resetMsg, setResetMsg] = useState({ type: '', text: '' });
  const [resetLoading, setResetLoading] = useState(false);

  useEffect(() => {
    setError('');
    setFieldErrors({});
    setDemoNotice('');
    setOtpSent(false);
    setOtpMsg({ type: '', text: '' });
    setResetMode('none');
    setResetMsg({ type: '', text: '' });
  }, [initialMode]);

  useEffect(() => {
    API.get('/api/auth/register-config')
      .then((res) => {
        if (typeof res.data?.requiresFacultyCode === 'boolean') {
          setRequiresFacultyCode(res.data.requiresFacultyCode);
        }
        if (typeof res.data?.requiresEmailOtp === 'boolean') {
          setRequiresEmailOtp(res.data.requiresEmailOtp);
        }
      })
      .catch(() => {});
  }, []);

  const isElevatedRole = ['faculty_mentor', 'subject_teacher'].includes(form.role);

  const validate = () => {
    const nextErrors = {};
    const cleanName = (form.name || '').trim();
    const cleanEmail = (form.email || '').trim();
    const cleanFacultyCode = (form.facultyCode || '').trim();
    const cleanOtpCode = (form.otpCode || '').trim();

    if (isRegister && !cleanName) {
      nextErrors.name = 'Full name is required.';
    }
    if (!cleanEmail) {
      nextErrors.email = 'Email address is required.';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      nextErrors.email = 'Enter a valid email address.';
    }
    if (!form.password) {
      nextErrors.password = 'Password is required.';
    } else if (form.password.length < 6) {
      nextErrors.password = 'Password must be at least 6 characters.';
    }
    if (isRegister && requiresEmailOtp && !cleanOtpCode) {
      nextErrors.otpCode = 'Enter the 6-digit verification code sent to your email.';
    }
    if (isRegister && isElevatedRole && requiresFacultyCode && !cleanFacultyCode) {
      nextErrors.facultyCode = 'Faculty Access Code is required for educator accounts.';
    }
    setFieldErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSendRegisterOtp = async () => {
    setOtpMsg({ type: '', text: '' });
    const cleanEmail = (form.email || '').trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setFieldErrors(prev => ({ ...prev, email: 'Enter a valid email address first.' }));
      return;
    }
    setOtpSending(true);
    try {
      const { data } = await API.post('/api/auth/send-register-otp', {
        email: cleanEmail,
        name: (form.name || '').trim(),
      });
      setOtpSent(true);
      const devNote = data.devOtp ? ` Demo code: ${data.devOtp}` : '';
      setOtpMsg({ type: 'success', text: `${data.message}${devNote}` });
    } catch (err) {
      setOtpMsg({
        type: 'error',
        text: err.response?.data?.message || 'Could not dispatch verification code.',
      });
    } finally {
      setOtpSending(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setDemoNotice('');
    if (!validate()) return;

    setLoading(true);
    try {
      const endpoint = isRegister ? '/api/auth/register' : '/api/auth/login';
      const payload = isRegister
        ? {
            name: (form.name || '').trim(),
            email: (form.email || '').trim(),
            password: form.password,
            role: form.role,
            ...(requiresEmailOtp ? { otpCode: (form.otpCode || '').trim() } : {}),
            ...(isElevatedRole ? { facultyCode: (form.facultyCode || '').trim() } : {}),
          }
        : {
            email: (form.email || '').trim(),
            password: form.password,
          };
      const { data } = await API.post(endpoint, payload);
      login(data.user, data.token);
      navigate(data.user?.role === 'admin' ? '/admin' : '/');
    } catch (err) {
      setError(err.response?.data?.message || 'Authentication failed. Please check your credentials.');
    } finally {
      setLoading(false);
    }
  };

  const handleDemoFill = (type) => {
    setError('');
    setFieldErrors({});
    if (type === 'mentor') {
      setForm({
        name: 'Dr. Sharma',
        email: 'mentor@college.edu',
        password: 'password123',
        role: 'faculty_mentor',
        facultyCode: '',
        otpCode: '',
      });
      setDemoNotice('Faculty Mentor credentials filled. Click Sign In to continue.');
    } else {
      setForm({
        name: 'Alex Patel',
        email: 'alex@college.edu',
        password: 'password123',
        role: 'team_member',
        facultyCode: '',
        otpCode: '',
      });
      setDemoNotice('Student Member credentials filled. Click Sign In to continue.');
    }
  };

  const handleRequestResetCode = async (e) => {
    e.preventDefault();
    setResetMsg({ type: '', text: '' });
    if (!resetEmail.trim()) {
      return setResetMsg({ type: 'error', text: 'Enter your registered email address.' });
    }
    setResetLoading(true);
    try {
      const { data } = await API.post('/api/auth/forgot-password', { email: resetEmail.trim() });
      const extraCode = data.devResetCode ? ` Demo recovery code: ${data.devResetCode}` : '';
      setResetMsg({ type: 'success', text: `${data.message}${extraCode}` });
      setResetMode('confirm');
    } catch (err) {
      setResetMsg({ type: 'error', text: err.response?.data?.message || 'Unable to request password recovery.' });
    } finally {
      setResetLoading(false);
    }
  };

  const handleConfirmReset = async (e) => {
    e.preventDefault();
    setResetMsg({ type: '', text: '' });
    if (!resetCode.trim() || newResetPassword.length < 6) {
      return setResetMsg({ type: 'error', text: 'Enter your recovery code and a new password (min 6 chars).' });
    }
    setResetLoading(true);
    try {
      const { data } = await API.post('/api/auth/reset-password', {
        email: resetEmail.trim(),
        resetCode: resetCode.trim().toUpperCase(),
        newPassword: newResetPassword,
      });
      setResetMode('none');
      setResetCode('');
      setNewResetPassword('');
      setForm(prev => ({ ...prev, email: resetEmail.trim(), password: '' }));
      setDemoNotice(data.message);
    } catch (err) {
      setResetMsg({ type: 'error', text: err.response?.data?.message || 'Could not reset password.' });
    } finally {
      setResetLoading(false);
    }
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        width: '100%',
        display: 'flex',
        background: 'var(--bg-main)',
        color: 'var(--text-primary)',
      }}
    >
      {/* Left 55% Architectural Visual Panel */}
      <aside
        className="login-visual-panel"
        aria-label="TaskPrio AI showcase"
        style={{
          width: '55%',
          minHeight: '100vh',
          position: 'relative',
          overflow: 'hidden',
          background:
            'radial-gradient(circle at 30% 25%, rgba(212, 185, 140, 0.14) 0%, transparent 55%), linear-gradient(155deg, #161513 0%, #0D0D0D 100%)',
          borderRight: '1px solid var(--border)',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '38px 46px',
        }}
      >
        {bgLoaded && (
          <img
            src={loginBackdrop}
            alt=""
            aria-hidden="true"
            onError={() => setBgLoaded(false)}
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              objectPosition: 'center center',
              zIndex: 0,
              filter: 'brightness(0.84) contrast(1.04)',
            }}
          />
        )}

        {/* Scrim overlay for typographic legibility */}
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            zIndex: 1,
            background:
              'linear-gradient(180deg, rgba(16, 16, 16, 0.72) 0%, rgba(16, 16, 16, 0.25) 45%, rgba(16, 16, 16, 0.90) 100%)',
          }}
        />

        {/* Top-left Brand Identity */}
        <div style={{ position: 'relative', zIndex: 2, display: 'flex', alignItems: 'center', gap: 11 }}>
          <div
            style={{
              width: 34,
              height: 34,
              borderRadius: 9,
              background: 'rgba(212, 185, 140, 0.14)',
              border: '1px solid var(--accent-border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <IconLogo size={17} color="var(--accent)" />
          </div>
          <span
            style={{
              fontSize: 16,
              fontWeight: 600,
              letterSpacing: '-0.02em',
              color: 'var(--text-primary)',
            }}
          >
            TaskPrio AI
          </span>
        </div>

        {/* Bottom-left Editorial Messaging */}
        <div className="fade-in" style={{ position: 'relative', zIndex: 2, maxWidth: 460 }}>
          <h1
            style={{
              fontSize: 34,
              fontWeight: 600,
              lineHeight: 1.15,
              letterSpacing: '-0.03em',
              color: 'var(--text-primary)',
              marginBottom: 10,
            }}
          >
            Focus on what matters.
          </h1>
          <p
            style={{
              fontSize: 15,
              color: 'var(--text-secondary)',
              lineHeight: 1.55,
              marginBottom: 24,
            }}
          >
            Plan smarter. Prioritize better. Achieve more.
          </p>

          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: '10px 22px',
              paddingTop: 18,
              borderTop: '1px solid rgba(245, 240, 232, 0.12)',
            }}
          >
            {[
              { Icon: IconSliders, text: 'Intelligent Prioritization' },
              { Icon: IconSparkles, text: 'AI-Powered Planning' },
              { Icon: IconUsers, text: 'Real-Time Collaboration' },
            ].map(({ Icon, text }) => (
              <div
                key={text}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 7,
                  fontSize: 12.5,
                  fontWeight: 500,
                  color: 'var(--text-secondary)',
                }}
              >
                <Icon size={13} color="var(--accent)" />
                <span>{text}</span>
              </div>
            ))}
          </div>
        </div>
      </aside>

      {/* Right 45% Solid Obsidian Authentication Section */}
      <main
        className="login-auth-panel"
        style={{
          width: '45%',
          minHeight: '100vh',
          background: 'var(--bg-main)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '28px 24px',
        }}
      >
        <div
          className="fade-in"
          style={{
            width: '100%',
            maxWidth: 408,
          }}
        >
          {/* Small Brand Indicator */}
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              marginBottom: 20,
            }}
          >
            <IconLogo size={15} color="var(--accent)" />
            <span
              className="font-mono-num"
              style={{
                fontSize: 11,
                fontWeight: 600,
                letterSpacing: '0.1em',
                color: 'var(--accent)',
                textTransform: 'uppercase',
              }}
            >
              TaskPrio AI
            </span>
          </div>

          <h2
            style={{
              fontSize: 26,
              fontWeight: 600,
              letterSpacing: '-0.025em',
              color: 'var(--text-primary)',
              marginBottom: 6,
            }}
          >
            {isRegister ? 'Create your workspace.' : 'Welcome back.'}
          </h2>
          <p
            style={{
              fontSize: 13.5,
              color: 'var(--text-secondary)',
              marginBottom: 22,
              lineHeight: 1.5,
            }}
          >
            {isRegister
              ? 'Start organizing your work with intelligent prioritization.'
              : 'Sign in to continue to your workspace.'}
          </p>

          {error && (
            <StatusNotice type="error" style={{ marginBottom: 16 }}>
              {error}
            </StatusNotice>
          )}

          {demoNotice && !error && (
            <StatusNotice type="success" style={{ marginBottom: 16 }}>
              {demoNotice}
            </StatusNotice>
          )}

          {!isRegister && resetMode !== 'none' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ padding: '12px 14px', borderRadius: 10, background: 'var(--bg-card)', border: '1px solid var(--border)' }}>
                <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 4 }}>
                  Account Password Recovery
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 12 }}>
                  {resetMode === 'request'
                    ? 'Enter your college email to receive a 6-character recovery code.'
                    : 'Enter the recovery code and choose a new password.'}
                </div>

                {resetMsg.text && (
                  <StatusNotice type={resetMsg.type} style={{ marginBottom: 12 }}>
                    {resetMsg.text}
                  </StatusNotice>
                )}

                {resetMode === 'request' ? (
                  <form onSubmit={handleRequestResetCode} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <Input
                      id="reset-email"
                      label="Registered Email"
                      type="email"
                      placeholder="name@college.edu"
                      value={resetEmail}
                      onChange={(e) => setResetEmail(e.target.value)}
                    />
                    <Button type="submit" variant="primary" size="md" fullWidth loading={resetLoading}>
                      Send Recovery Code
                    </Button>
                  </form>
                ) : (
                  <form onSubmit={handleConfirmReset} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <Input
                      id="reset-code"
                      label="6-Character Recovery Code"
                      placeholder="e.g. A4F92C"
                      value={resetCode}
                      onChange={(e) => setResetCode(e.target.value.toUpperCase())}
                      style={{ fontFamily: 'var(--font-mono)', letterSpacing: '0.1em' }}
                    />
                    <Input
                      id="reset-new-password"
                      label="New Password (Min 6 chars)"
                      type="password"
                      placeholder="Enter new password"
                      value={newResetPassword}
                      onChange={(e) => setNewResetPassword(e.target.value)}
                    />
                    <Button type="submit" variant="primary" size="md" fullWidth loading={resetLoading}>
                      Reset Password
                    </Button>
                  </form>
                )}

                <div style={{ marginTop: 12, textAlign: 'center' }}>
                  <button
                    type="button"
                    onClick={() => { setResetMode('none'); setResetMsg({ type: '', text: '' }); }}
                    style={{ background: 'transparent', border: 'none', color: 'var(--accent)', fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }}
                  >
                    Back to Sign In
                  </button>
                </div>
              </div>
            </div>
          ) : (
          <form onSubmit={handleSubmit} noValidate style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {isRegister && (
              <Input
                id="auth-name"
                label="Full Name"
                type="text"
                autoComplete="name"
                placeholder="Alex Patel"
                value={form.name}
                error={fieldErrors.name}
                onChange={(e) => {
                  setForm({ ...form, name: e.target.value });
                  if (fieldErrors.name) setFieldErrors({ ...fieldErrors, name: '' });
                }}
              />
            )}

            <Input
              id="auth-email"
              label="Email Address"
              type="email"
              autoComplete="email"
              placeholder="name@college.edu"
              value={form.email}
              error={fieldErrors.email}
              onChange={(e) => {
                setForm({ ...form, email: e.target.value, otpCode: '' });
                setOtpSent(false);
                if (fieldErrors.email) setFieldErrors({ ...fieldErrors, email: '' });
              }}
            />

            {isRegister && requiresEmailOtp && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8 }}>
                  <div style={{ flex: 1 }}>
                    <Input
                      id="auth-otp-code"
                      label="Email Verification Code"
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      placeholder="Enter 6-digit OTP"
                      value={form.otpCode}
                      error={fieldErrors.otpCode}
                      onChange={(e) => {
                        setForm({ ...form, otpCode: e.target.value });
                        if (fieldErrors.otpCode) setFieldErrors({ ...fieldErrors, otpCode: '' });
                      }}
                    />
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    size="md"
                    loading={otpSending}
                    onClick={handleSendRegisterOtp}
                    style={{ height: 40, whiteSpace: 'nowrap' }}
                  >
                    {otpSending ? 'Sending...' : otpSent ? 'Resend Code' : 'Send OTP'}
                  </Button>
                </div>
                {otpMsg.text && (
                  <div
                    role="status"
                    style={{
                      fontSize: 12,
                      color: otpMsg.type === 'error' ? 'var(--danger)' : 'var(--accent)',
                    }}
                  >
                    {otpMsg.text}
                  </div>
                )}
              </div>
            )}

            <Input
              id="auth-password"
              label="Password"
              type={showPassword ? 'text' : 'password'}
              autoComplete={isRegister ? 'new-password' : 'current-password'}
              placeholder="Minimum 6 characters"
              value={form.password}
              error={fieldErrors.password}
              onChange={(e) => {
                setForm({ ...form, password: e.target.value });
                if (fieldErrors.password) setFieldErrors({ ...fieldErrors, password: '' });
              }}
              rightElement={
                <button
                  type="button"
                  onClick={() => setShowPassword(v => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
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
                  {showPassword ? <IconEyeOff size={15} /> : <IconEye size={15} />}
                </button>
              }
            />

            {isRegister && (
              <div>
                <div
                  style={{
                    fontSize: 12.5,
                    fontWeight: 500,
                    color: 'var(--text-secondary)',
                    marginBottom: 7,
                  }}
                >
                  Workspace Role
                </div>
                <div role="radiogroup" aria-label="Workspace Role" style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                  {ROLE_OPTIONS.map((opt) => {
                    const selected = form.role === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => setForm({ ...form, role: opt.value })}
                        style={{
                          textAlign: 'left',
                          padding: '9px 12px',
                          borderRadius: 9,
                          background: selected ? 'var(--accent-soft)' : 'var(--bg-input)',
                          border: `1px solid ${selected ? 'var(--accent-border)' : 'var(--border)'}`,
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 10,
                        }}
                      >
                        <div>
                          <div
                            style={{
                              fontSize: 13,
                              fontWeight: 600,
                              color: selected ? 'var(--accent)' : 'var(--text-primary)',
                            }}
                          >
                            {opt.label}
                          </div>
                          <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 1 }}>
                            {opt.desc}
                          </div>
                        </div>
                        <span
                          aria-hidden="true"
                          style={{
                            width: 15,
                            height: 15,
                            borderRadius: '50%',
                            border: `2px solid ${selected ? 'var(--accent)' : 'var(--border)'}`,
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                          }}
                        >
                          {selected && (
                            <span
                              style={{
                                width: 7,
                                height: 7,
                                borderRadius: '50%',
                                background: 'var(--accent)',
                              }}
                            />
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {isRegister && isElevatedRole && requiresFacultyCode && (
              <Input
                id="auth-faculty-code"
                label="Faculty Access Code"
                rightHint="Required for mentor / teacher"
                type="text"
                placeholder="Enter institutional code"
                value={form.facultyCode}
                error={fieldErrors.facultyCode}
                onChange={(e) => {
                  setForm({ ...form, facultyCode: e.target.value });
                  if (fieldErrors.facultyCode) setFieldErrors({ ...fieldErrors, facultyCode: '' });
                }}
              />
            )}

            {!isRegister && (
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: -4 }}>
                <button
                  type="button"
                  onClick={() => { setResetEmail(form.email || ''); setResetMsg({ type: '', text: '' }); setResetMode('request'); }}
                  style={{ background: 'transparent', border: 'none', color: 'var(--accent)', fontSize: 12, fontWeight: 500, cursor: 'pointer', padding: 0 }}
                >
                  Forgot password?
                </button>
              </div>
            )}

            <Button
              type="submit"
              variant="primary"
              size="lg"
              fullWidth
              loading={loading}
              style={{ marginTop: 4 }}
            >
              {loading
                ? isRegister ? 'Creating workspace...' : 'Signing in...'
                : isRegister ? 'Create Account' : 'Sign In'}
            </Button>
          </form>
          )}

          {/* Switch Auth Mode */}
          <div
            style={{
              marginTop: 18,
              textAlign: 'center',
              fontSize: 13,
              color: 'var(--text-secondary)',
            }}
          >
            {isRegister ? (
              <>
                Already have an account?{' '}
                <Link
                  to="/login"
                  style={{ color: 'var(--accent)', fontWeight: 600, textDecoration: 'none' }}
                >
                  Sign in
                </Link>
              </>
            ) : (
              <>
                New to TaskPrio AI?{' '}
                <Link
                  to="/register"
                  style={{ color: 'var(--accent)', fontWeight: 600, textDecoration: 'none' }}
                >
                  Create workspace
                </Link>
              </>
            )}
          </div>

          {/* Compact Separated Demo Access Section */}
          {!isRegister && (
            <div
              style={{
                marginTop: 22,
                padding: '13px 14px',
                borderRadius: 10,
                background: 'var(--bg-card)',
                border: '1px solid var(--border)',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: 9,
                }}
              >
                <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--text-secondary)' }}>
                  Demo Evaluation Access
                </span>
                <span className="font-mono-num" style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                  pass: password123
                </span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => handleDemoFill('student')}
                >
                  Student Demo
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => handleDemoFill('mentor')}
                >
                  Faculty Mentor
                </Button>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
