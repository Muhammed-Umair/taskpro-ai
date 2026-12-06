import React, { useState } from 'react';

const VARIANT_STYLES = {
  primary: {
    base: {
      background: 'var(--accent)',
      color: 'var(--accent-ink)',
      border: '1px solid var(--accent)',
    },
    hover: {
      background: 'var(--accent-hover)',
      borderColor: 'var(--accent-hover)',
    },
  },
  secondary: {
    base: {
      background: 'var(--bg-elevated)',
      color: 'var(--text-primary)',
      border: '1px solid var(--border)',
    },
    hover: {
      background: '#2A2A28',
      borderColor: '#454542',
    },
  },
  ghost: {
    base: {
      background: 'transparent',
      color: 'var(--text-secondary)',
      border: '1px solid transparent',
    },
    hover: {
      background: 'var(--bg-hover)',
      color: 'var(--text-primary)',
    },
  },
  danger: {
    base: {
      background: 'var(--error-soft)',
      color: 'var(--error)',
      border: '1px solid var(--error-border)',
    },
    hover: {
      background: 'rgba(223, 119, 119, 0.2)',
      borderColor: 'var(--error)',
    },
  },
};

const SIZE_STYLES = {
  sm: { padding: '6px 11px', fontSize: 12, borderRadius: 8, gap: 6 },
  md: { padding: '9px 15px', fontSize: 13, borderRadius: 9, gap: 7 },
  lg: { padding: '11px 18px', fontSize: 13.5, borderRadius: 10, gap: 8 },
};

export default function Button({
  children,
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled = false,
  fullWidth = false,
  type = 'button',
  style,
  ...rest
}) {
  const [hovered, setHovered] = useState(false);
  const v = VARIANT_STYLES[variant] || VARIANT_STYLES.primary;
  const s = SIZE_STYLES[size] || SIZE_STYLES.md;
  const isDisabled = disabled || loading;

  return (
    <button
      type={type}
      disabled={isDisabled}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: fullWidth ? '100%' : undefined,
        fontWeight: 600,
        letterSpacing: '-0.01em',
        cursor: isDisabled ? 'not-allowed' : 'pointer',
        opacity: isDisabled ? 0.58 : 1,
        ...s,
        ...v.base,
        ...(hovered && !isDisabled ? v.hover : {}),
        ...style,
      }}
      {...rest}
    >
      {loading && (
        <span
          aria-hidden="true"
          style={{
            width: 13,
            height: 13,
            border: `2px solid ${variant === 'primary' ? 'rgba(16,16,16,0.28)' : 'rgba(245,240,232,0.28)'}`,
            borderTopColor: variant === 'primary' ? '#101010' : 'var(--accent)',
            borderRadius: '50%',
            animation: 'spin 0.7s linear infinite',
            flexShrink: 0,
          }}
        />
      )}
      {children}
    </button>
  );
}
