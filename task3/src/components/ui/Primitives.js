import React from 'react';
import { IconEmptyFolder } from '../Icons';

export function Card({ children, style, className = '', padding = 20, ...rest }) {
  return (
    <div
      className={`obsidian-card ${className}`}
      style={{ padding, ...style }}
      {...rest}
    >
      {children}
    </div>
  );
}

const BADGE_TONES = {
  critical: { color: 'var(--error)', bg: 'var(--error-soft)', border: 'var(--error-border)', dot: '#DF7777' },
  high: { color: 'var(--warning)', bg: 'var(--warning-soft)', border: 'var(--warning-border)', dot: '#D9AD65' },
  medium: { color: 'var(--accent)', bg: 'var(--accent-soft)', border: 'var(--accent-border)', dot: '#D4B98C' },
  low: { color: 'var(--success)', bg: 'var(--success-soft)', border: 'var(--success-border)', dot: '#72B99A' },
  success: { color: 'var(--success)', bg: 'var(--success-soft)', border: 'var(--success-border)', dot: '#72B99A' },
  warning: { color: 'var(--warning)', bg: 'var(--warning-soft)', border: 'var(--warning-border)', dot: '#D9AD65' },
  error: { color: 'var(--error)', bg: 'var(--error-soft)', border: 'var(--error-border)', dot: '#DF7777' },
  accent: { color: 'var(--accent)', bg: 'var(--accent-soft)', border: 'var(--accent-border)', dot: '#D4B98C' },
  neutral: { color: 'var(--text-secondary)', bg: 'rgba(245, 240, 232, 0.05)', border: 'var(--border)', dot: '#827E77' },
};

export function Badge({ children, tone = 'neutral', showDot = false, style }) {
  const t = BADGE_TONES[tone] || BADGE_TONES.neutral;
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        fontSize: 11,
        fontWeight: 600,
        padding: '3px 8px',
        borderRadius: 7,
        background: t.bg,
        color: t.color,
        border: `1px solid ${t.border}`,
        lineHeight: 1.25,
        whiteSpace: 'nowrap',
        ...style,
      }}
    >
      {showDot && (
        <span
          aria-hidden="true"
          style={{ width: 6, height: 6, borderRadius: '50%', background: t.dot, flexShrink: 0 }}
        />
      )}
      {children}
    </span>
  );
}

export function Avatar({ name = 'User', size = 32, accent = false, style }) {
  const initials = (name || 'U')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map(p => p.charAt(0).toUpperCase())
    .join('') || 'U';

  return (
    <div
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        borderRadius: Math.max(8, Math.round(size * 0.28)),
        background: accent ? 'var(--accent-soft)' : 'var(--bg-elevated)',
        border: `1px solid ${accent ? 'var(--accent-border)' : 'var(--border)'}`,
        color: accent ? 'var(--accent)' : 'var(--text-primary)',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: Math.max(10, Math.round(size * 0.36)),
        fontWeight: 600,
        letterSpacing: '-0.02em',
        flexShrink: 0,
        ...style,
      }}
    >
      {initials}
    </div>
  );
}

export function ProgressBar({ value = 0, height = 6, color = 'var(--accent)', style }) {
  const pct = Math.max(0, Math.min(100, Number(value) || 0));
  return (
    <div
      role="progressbar"
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
      style={{
        width: '100%',
        height,
        borderRadius: 999,
        background: '#242422',
        overflow: 'hidden',
        ...style,
      }}
    >
      <div
        style={{
          width: `${pct}%`,
          height: '100%',
          background: color,
          borderRadius: 999,
          transition: 'width 240ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      />
    </div>
  );
}

export function StatCard({ label, value, sublabel, icon: Icon, tone = 'neutral', onClick, active = false }) {
  const accentColor =
    tone === 'accent' ? 'var(--accent)'
    : tone === 'success' ? 'var(--success)'
    : tone === 'warning' ? 'var(--warning)'
    : tone === 'error' ? 'var(--error)'
    : 'var(--text-secondary)';

  return (
    <div
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={onClick ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(); } } : undefined}
      className="obsidian-card"
      style={{
        padding: '16px 18px',
        cursor: onClick ? 'pointer' : 'default',
        borderColor: active ? 'var(--accent)' : 'var(--border)',
        background: active ? '#1F1E1A' : 'var(--bg-card)',
        transition: 'border-color 160ms ease, background-color 160ms ease, transform 160ms ease',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
        <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--text-secondary)' }}>{label}</span>
        {Icon && (
          <div style={{
            width: 28,
            height: 28,
            borderRadius: 8,
            background: 'var(--bg-elevated)',
            border: '1px solid var(--border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}>
            <Icon size={14} color={accentColor} />
          </div>
        )}
      </div>
      <div
        className="font-mono-num"
        style={{
          fontSize: 26,
          fontWeight: 600,
          letterSpacing: '-0.03em',
          color: tone === 'accent' ? 'var(--accent)' : 'var(--text-primary)',
          lineHeight: 1.15,
        }}
      >
        {value}
      </div>
      {sublabel && (
        <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 6 }}>
          {sublabel}
        </div>
      )}
    </div>
  );
}

export function EmptyState({ icon: Icon = IconEmptyFolder, title, description, action }) {
  return (
    <div
      style={{
        padding: '44px 24px',
        textAlign: 'center',
        border: '1px dashed var(--border)',
        borderRadius: 12,
        background: 'rgba(26, 26, 26, 0.45)',
      }}
    >
      <div style={{
        width: 48,
        height: 48,
        margin: '0 auto 14px',
        borderRadius: 12,
        background: 'var(--bg-elevated)',
        border: '1px solid var(--border)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: 'var(--text-muted)',
      }}>
        <Icon size={22} color="var(--accent-secondary)" />
      </div>
      <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 6 }}>
        {title}
      </div>
      {description && (
        <div style={{ fontSize: 13, color: 'var(--text-secondary)', maxWidth: 380, margin: '0 auto', lineHeight: 1.55 }}>
          {description}
        </div>
      )}
      {action && <div style={{ marginTop: 18 }}>{action}</div>}
    </div>
  );
}

export function Skeleton({ width = '100%', height = 16, radius = 8, style }) {
  return (
    <div
      aria-hidden="true"
      className="skeleton-shimmer"
      style={{
        width,
        height,
        borderRadius: radius,
        border: '1px solid rgba(48, 48, 46, 0.35)',
        ...style,
      }}
    />
  );
}

export function DashboardSkeleton() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div className="stat-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 14 }}>
        {[1, 2, 3, 4].map(n => (
          <div key={n} className="obsidian-card" style={{ padding: 18 }}>
            <Skeleton width="55%" height={12} style={{ marginBottom: 14 }} />
            <Skeleton width="35%" height={26} style={{ marginBottom: 10 }} />
            <Skeleton width="70%" height={11} />
          </div>
        ))}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 14 }}>
        {[1, 2, 3].map(n => (
          <div key={n} className="obsidian-card" style={{ padding: 18 }}>
            <Skeleton width="30%" height={18} style={{ marginBottom: 12 }} />
            <Skeleton width="85%" height={16} style={{ marginBottom: 8 }} />
            <Skeleton width="65%" height={12} style={{ marginBottom: 18 }} />
            <Skeleton width="100%" height={6} />
          </div>
        ))}
      </div>
    </div>
  );
}
