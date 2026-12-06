import React, { useState, useEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { IconAlertCircle, IconCheckCircle, IconCheck } from '../Icons';

export function FieldLabel({ htmlFor, children, rightHint }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
      <label
        htmlFor={htmlFor}
        style={{
          fontSize: 12.5,
          fontWeight: 500,
          color: 'var(--text-secondary)',
          letterSpacing: '-0.005em',
        }}
      >
        {children}
      </label>
      {rightHint && (
        <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{rightHint}</span>
      )}
    </div>
  );
}

export function Input({
  id,
  label,
  rightHint,
  error,
  rightElement,
  style,
  containerStyle,
  ...rest
}) {
  return (
    <div style={containerStyle}>
      {label && <FieldLabel htmlFor={id} rightHint={rightHint}>{label}</FieldLabel>}
      <div style={{ position: 'relative' }}>
        <input
          id={id}
          style={{
            width: '100%',
            padding: rightElement ? '10px 40px 10px 12px' : '10px 12px',
            borderRadius: 9,
            fontSize: 13.5,
            borderColor: error ? 'var(--error)' : undefined,
            ...style,
          }}
          {...rest}
        />
        {rightElement && (
          <div style={{
            position: 'absolute',
            right: 8,
            top: '50%',
            transform: 'translateY(-50%)',
            display: 'flex',
            alignItems: 'center',
          }}>
            {rightElement}
          </div>
        )}
      </div>
      {error && (
        <div role="alert" style={{ fontSize: 11.5, color: 'var(--error)', marginTop: 5 }}>
          {error}
        </div>
      )}
    </div>
  );
}

const SELECT_SIZES = {
  xs: { padding: '4px 26px 4px 9px', fontSize: 11.5, borderRadius: 7, minHeight: 27 },
  sm: { padding: '6px 28px 6px 10px', fontSize: 12, borderRadius: 8, minHeight: 33 },
  md: { padding: '9px 32px 9px 12px', fontSize: 13, borderRadius: 9, minHeight: 39 },
};

export function Select({
  id,
  label,
  rightHint,
  children,
  options: optionsProp,
  value,
  onChange,
  size = 'md',
  disabled = false,
  fullWidth,
  style,
  containerStyle,
  'aria-label': ariaLabel,
}) {
  const [open, setOpen] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [highlightIndex, setHighlightIndex] = useState(-1);
  const [coords, setCoords] = useState({ top: 0, left: 0, width: 180, openUp: false });

  const triggerRef = useRef(null);
  const menuRef = useRef(null);

  const items = useMemo(() => {
    if (Array.isArray(optionsProp)) {
      return optionsProp.map(o => ({
        value: o.value ?? '',
        label: o.label ?? String(o.value ?? ''),
        disabled: Boolean(o.disabled),
      }));
    }
    const parsed = [];
    React.Children.forEach(children, (child) => {
      if (!React.isValidElement(child)) return;
      if (child.type === 'option') {
        const val = child.props.value !== undefined ? String(child.props.value) : String(child.props.children ?? '');
        parsed.push({
          value: val,
          label: child.props.children,
          disabled: Boolean(child.props.disabled),
        });
      }
    });
    return parsed;
  }, [optionsProp, children]);

  const selectedItem = items.find(i => String(i.value) === String(value ?? '')) || items[0];
  const sz = SELECT_SIZES[size] || SELECT_SIZES.md;

  const updatePosition = () => {
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const estimatedHeight = Math.min(items.length * 36 + 12, 260);
    const openUp = spaceBelow < estimatedHeight && rect.top > spaceBelow;
    const menuWidth = Math.max(rect.width, size === 'xs' ? 148 : 170);
    const maxLeft = Math.max(12, window.innerWidth - menuWidth - 12);

    setCoords({
      top: openUp ? rect.top - 6 : rect.bottom + 6,
      left: Math.min(rect.left, maxLeft),
      width: menuWidth,
      openUp,
    });
  };

  useEffect(() => {
    if (!open) return;
    updatePosition();
    const curIdx = items.findIndex(i => String(i.value) === String(value ?? ''));
    setHighlightIndex(curIdx >= 0 ? curIdx : 0);

    const onMouseDown = (e) => {
      if (
        triggerRef.current &&
        !triggerRef.current.contains(e.target) &&
        menuRef.current &&
        !menuRef.current.contains(e.target)
      ) {
        setOpen(false);
      }
    };
    const onReposition = () => updatePosition();

    document.addEventListener('mousedown', onMouseDown);
    window.addEventListener('resize', onReposition);
    window.addEventListener('scroll', onReposition, true);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('resize', onReposition);
      window.removeEventListener('scroll', onReposition, true);
    };
  }, [open, items.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const commitValue = (nextVal) => {
    setOpen(false);
    if (onChange) {
      onChange({ target: { value: nextVal } });
    }
  };

  const handleKeyDown = (e) => {
    if (disabled) return;
    if (!open) {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        setOpen(true);
      }
      return;
    }

    if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
      triggerRef.current?.focus();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightIndex(prev => (prev + 1) % Math.max(items.length, 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightIndex(prev => (prev - 1 + Math.max(items.length, 1)) % Math.max(items.length, 1));
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const targetItem = items[highlightIndex];
      if (targetItem && !targetItem.disabled) {
        commitValue(targetItem.value);
      }
    }
  };

  const useFull = fullWidth !== undefined ? fullWidth : Boolean(label);

  return (
    <div style={{ display: useFull ? 'block' : 'inline-block', width: useFull ? '100%' : undefined, ...containerStyle }}>
      {label && <FieldLabel htmlFor={id} rightHint={rightHint}>{label}</FieldLabel>}

      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel || label}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => !disabled && setOpen(v => !v)}
        onKeyDown={handleKeyDown}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        style={{
          position: 'relative',
          width: useFull ? '100%' : undefined,
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          textAlign: 'left',
          background: 'var(--bg-input)',
          border: `1px solid ${open ? 'var(--accent)' : hovered ? '#4A4944' : 'var(--border)'}`,
          boxShadow: open ? '0 0 0 3px rgba(212, 185, 140, 0.14)' : 'none',
          color: 'var(--text-primary)',
          fontWeight: 500,
          cursor: disabled ? 'not-allowed' : 'pointer',
          opacity: disabled ? 0.6 : 1,
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          ...sz,
          ...style,
        }}
      >
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {selectedItem ? selectedItem.label : 'Select...'}
        </span>

        <svg
          aria-hidden="true"
          width={13}
          height={13}
          viewBox="0 0 24 24"
          fill="none"
          stroke={open ? '#D4B98C' : '#A39D94'}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          style={{
            position: 'absolute',
            right: size === 'xs' ? 7 : 9,
            top: '50%',
            transform: `translateY(-50%) rotate(${open ? 180 : 0}deg)`,
            transition: 'transform 160ms ease, stroke 160ms ease',
            pointerEvents: 'none',
          }}
        >
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>

      {open && createPortal(
        <div
          ref={menuRef}
          role="listbox"
          aria-label={ariaLabel || label || 'Options'}
          className="modal-animate"
          style={{
            position: 'fixed',
            top: coords.top,
            left: coords.left,
            width: coords.width,
            transform: coords.openUp ? 'translateY(-100%)' : undefined,
            maxHeight: 260,
            overflowY: 'auto',
            background: '#181817',
            border: '1px solid #353430',
            borderRadius: 10,
            padding: 5,
            boxShadow: '0 18px 44px -8px rgba(0, 0, 0, 0.82), 0 0 0 1px rgba(212, 185, 140, 0.08)',
            zIndex: 999999,
            display: 'flex',
            flexDirection: 'column',
            gap: 2,
          }}
        >
          {items.map((item, idx) => {
            const isSelected = String(item.value) === String(value ?? '');
            const isHighlighted = idx === highlightIndex;
            return (
              <button
                key={`${item.value}-${idx}`}
                type="button"
                role="option"
                aria-selected={isSelected}
                disabled={item.disabled}
                onMouseEnter={() => setHighlightIndex(idx)}
                onClick={() => !item.disabled && commitValue(item.value)}
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  padding: '7px 10px',
                  borderRadius: 7,
                  border: 'none',
                  textAlign: 'left',
                  fontSize: 12.5,
                  fontWeight: isSelected ? 600 : 400,
                  cursor: item.disabled ? 'not-allowed' : 'pointer',
                  background: isSelected
                    ? 'rgba(212, 185, 140, 0.14)'
                    : isHighlighted
                    ? '#232321'
                    : 'transparent',
                  color: isSelected
                    ? '#D4B98C'
                    : item.disabled
                    ? '#827E77'
                    : '#F5F0E8',
                }}
              >
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {item.label}
                </span>
                {isSelected && <IconCheck size={12} color="#D4B98C" />}
              </button>
            );
          })}
        </div>,
        document.body
      )}
    </div>
  );
}

export function Textarea({ id, label, rightHint, style, containerStyle, ...rest }) {
  return (
    <div style={containerStyle}>
      {label && <FieldLabel htmlFor={id} rightHint={rightHint}>{label}</FieldLabel>}
      <textarea
        id={id}
        style={{
          width: '100%',
          padding: '10px 12px',
          borderRadius: 9,
          fontSize: 13,
          resize: 'vertical',
          lineHeight: 1.5,
          ...style,
        }}
        {...rest}
      />
    </div>
  );
}

export function StatusNotice({ type = 'error', children, style }) {
  if (!children) return null;
  const isSuccess = type === 'success';
  const isWarning = type === 'warning';
  const color = isSuccess ? 'var(--success)' : isWarning ? 'var(--warning)' : 'var(--error)';
  const bg = isSuccess ? 'var(--success-soft)' : isWarning ? 'var(--warning-soft)' : 'var(--error-soft)';
  const border = isSuccess ? 'var(--success-border)' : isWarning ? 'var(--warning-border)' : 'var(--error-border)';

  return (
    <div
      role="status"
      style={{
        display: 'flex',
        alignItems: 'flex-start',
        gap: 9,
        padding: '10px 12px',
        borderRadius: 9,
        background: bg,
        border: `1px solid ${border}`,
        color,
        fontSize: 12.5,
        fontWeight: 500,
        lineHeight: 1.45,
        ...style,
      }}
    >
      <span style={{ marginTop: 1, flexShrink: 0 }}>
        {isSuccess ? <IconCheckCircle size={15} color={color} /> : <IconAlertCircle size={15} color={color} />}
      </span>
      <span style={{ flex: 1 }}>{children}</span>
    </div>
  );
}
