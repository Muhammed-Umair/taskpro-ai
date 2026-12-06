import React from 'react';
import { IconAlertTriangle, IconClock, IconCheckCircle, IconX } from './Icons';

const alertConfig = {
  overdue: {
    bg: 'rgba(223, 119, 119, 0.09)',
    border: 'rgba(223, 119, 119, 0.28)',
    text: '#F3D2D2',
    iconColor: '#DF7777',
    badgeBg: 'rgba(223, 119, 119, 0.16)',
    badgeText: '#DF7777',
    badge: 'OVERDUE',
    Icon: IconAlertTriangle,
  },
  approaching: {
    bg: 'rgba(217, 173, 101, 0.09)',
    border: 'rgba(217, 173, 101, 0.28)',
    text: '#F2E1C1',
    iconColor: '#D9AD65',
    badgeBg: 'rgba(217, 173, 101, 0.16)',
    badgeText: '#D9AD65',
    badge: 'DUE SOON',
    Icon: IconClock,
  },
  completed: {
    bg: 'rgba(114, 185, 154, 0.09)',
    border: 'rgba(114, 185, 154, 0.28)',
    text: '#D2EFE2',
    iconColor: '#72B99A',
    badgeBg: 'rgba(114, 185, 154, 0.16)',
    badgeText: '#72B99A',
    badge: 'COMPLETED',
    Icon: IconCheckCircle,
  },
};

export default function AlertBanner({ alert, onDismiss }) {
  const cfg = alertConfig[alert.type] || alertConfig.approaching;
  const AlertIcon = cfg.Icon;

  return (
    <div
      className="fade-in"
      style={{
        background: cfg.bg,
        border: `1px solid ${cfg.border}`,
        borderRadius: 10,
        padding: '10px 14px',
        marginBottom: 8,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
        <AlertIcon size={15} color={cfg.iconColor} />
        <span style={{
          fontSize: 10,
          fontWeight: 700,
          letterSpacing: '0.06em',
          padding: '2px 7px',
          borderRadius: 6,
          background: cfg.badgeBg,
          color: cfg.badgeText,
          border: `1px solid ${cfg.border}`,
          flexShrink: 0,
        }}>
          {cfg.badge}
        </span>
        <span style={{ color: cfg.text, fontSize: 13, fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {alert.message}
        </span>
      </div>

      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss Alert"
        title="Dismiss Alert"
        style={{
          background: 'rgba(16, 16, 16, 0.4)',
          border: `1px solid ${cfg.border}`,
          color: cfg.iconColor,
          borderRadius: 7,
          width: 26,
          height: 26,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: 'pointer',
          flexShrink: 0,
        }}
      >
        <IconX size={13} />
      </button>
    </div>
  );
}
