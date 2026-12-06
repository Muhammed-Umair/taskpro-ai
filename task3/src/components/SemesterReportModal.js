import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { IconPrinter, IconX } from './Icons';
import { Button } from './ui';

export default function SemesterReportModal({ isOpen, onClose, data, teamName, mentorUser }) {
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && isOpen) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const currentDate = new Date().toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  const totalTasks = data?.summary?.total ?? 0;
  const completedTasks = data?.summary?.completed ?? 0;
  const pendingTasks = Math.max(0, totalTasks - completedTasks);
  const overdueTasks = data?.summary?.overdue ?? 0;
  const teamVelocity = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;
  const workload = data?.workload || [];

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Semester Progress Report Preview"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(6, 6, 6, 0.78)',
        backdropFilter: 'blur(4px)',
        WebkitBackdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 99996,
        padding: 16,
      }}
    >
      <div
        className="modal-animate"
        style={{
          width: '100%',
          maxWidth: 860,
          maxHeight: '92vh',
          background: 'var(--bg-card)',
          border: '1px solid var(--border)',
          borderRadius: 14,
          display: 'flex',
          flexDirection: 'column',
          boxShadow: 'var(--shadow-modal)',
          overflow: 'hidden',
        }}
      >
        {/* Obsidian Control Bar (Hidden in print) */}
        <div
          className="no-print"
          style={{
            padding: '13px 20px',
            background: 'var(--bg-sidebar)',
            borderBottom: '1px solid var(--border)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
          }}
        >
          <div>
            <div style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--text-primary)' }}>
              Semester Progress Report Preview
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
              Formatted cleanly on white institutional sheets when printed or saved as PDF
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Button variant="primary" size="sm" onClick={() => window.print()}>
              <IconPrinter size={13} />
              <span>Print / Save PDF</span>
            </Button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close report preview"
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
          </div>
        </div>

        {/* Clean Crisp Printable Sheet Preview */}
        <div style={{ overflowY: 'auto', padding: 20, background: '#171717' }}>
          <div
            id="printable-report"
            style={{
              background: '#FFFFFF',
              color: '#171717',
              padding: '34px 38px',
              borderRadius: 8,
              border: '1px solid #E5E7EB',
              maxWidth: 780,
              margin: '0 auto',
            }}
          >
            <div style={{ textAlign: 'center', borderBottom: '2px solid #171717', paddingBottom: 16, marginBottom: 22 }}>
              <div style={{ fontSize: 10.5, letterSpacing: '0.12em', color: '#8C6D3F', fontWeight: 700, textTransform: 'uppercase' }}>
                Academic Project Evaluation Summary
              </div>
              <h1 style={{ fontSize: 21, fontWeight: 700, margin: '6px 0 4px', color: '#111111' }}>
                Department of Computer Applications
              </h1>
              <div style={{ fontSize: 13, fontWeight: 500, color: '#4B5563' }}>
                Semester Project & Milestone Velocity Progress Report
              </div>
            </div>

            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(2, 1fr)',
              gap: 10,
              padding: 14,
              background: '#F9FAFB',
              border: '1px solid #E5E7EB',
              borderRadius: 6,
              marginBottom: 22,
              fontSize: 12,
              color: '#111111',
            }}>
              <div><span style={{ color: '#6B7280' }}>Workspace Scope: </span><strong>{teamName || 'Capstone Project Group'}</strong></div>
              <div><span style={{ color: '#6B7280' }}>Generated On: </span><strong>{currentDate}</strong></div>
              <div><span style={{ color: '#6B7280' }}>Faculty Evaluator: </span><strong>{mentorUser?.name || 'Faculty Mentor'} ({mentorUser?.role?.replace('_', ' ') || 'Mentor'})</strong></div>
              <div><span style={{ color: '#6B7280' }}>Evaluator Email: </span><strong>{mentorUser?.email || 'mentor@college.edu'}</strong></div>
            </div>

            <div style={{ marginBottom: 24 }}>
              <h2 style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#111111', marginBottom: 10 }}>
                1. Executive Milestone Summary
              </h2>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 8 }}>
                {[
                  { label: 'Total Tasks', value: totalTasks },
                  { label: 'Completed', value: completedTasks },
                  { label: 'Pending', value: pendingTasks },
                  { label: 'Overdue', value: overdueTasks },
                  { label: 'Velocity', value: `${teamVelocity}%` },
                ].map(stat => (
                  <div key={stat.label} style={{ padding: 10, background: '#F9FAFB', border: '1px solid #E5E7EB', borderRadius: 6, textAlign: 'center' }}>
                    <div style={{ fontSize: 10, color: '#6B7280', textTransform: 'uppercase', fontWeight: 600, marginBottom: 4 }}>
                      {stat.label}
                    </div>
                    <div className="font-mono-num" style={{ fontSize: 18, fontWeight: 700, color: '#111111' }}>
                      {stat.value}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div style={{ marginBottom: 26 }}>
              <h2 style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#111111', marginBottom: 10 }}>
                2. Student Performance Breakdown
              </h2>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                <thead>
                  <tr style={{ background: '#F3F4F6', borderBottom: '1.5px solid #9CA3AF' }}>
                    <th style={{ textAlign: 'left', padding: '9px 10px', color: '#111111' }}>Student Member</th>
                    <th style={{ textAlign: 'left', padding: '9px 10px', color: '#111111' }}>Email</th>
                    <th style={{ textAlign: 'center', padding: '9px 8px', color: '#111111' }}>Total</th>
                    <th style={{ textAlign: 'center', padding: '9px 8px', color: '#111111' }}>Done</th>
                    <th style={{ textAlign: 'center', padding: '9px 8px', color: '#111111' }}>Pending</th>
                    <th style={{ textAlign: 'center', padding: '9px 8px', color: '#111111' }}>Avg Grade</th>
                    <th style={{ textAlign: 'center', padding: '9px 8px', color: '#111111' }}>Velocity</th>
                  </tr>
                </thead>
                <tbody>
                  {workload.length === 0 ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', padding: 16, color: '#6B7280' }}>No members listed for this report scope.</td>
                    </tr>
                  ) : (
                    workload.map((mem, i) => (
                      <tr key={mem.user?._id || i} style={{ borderBottom: '1px solid #E5E7EB' }}>
                        <td style={{ padding: '9px 10px', fontWeight: 600, color: '#111111' }}>{mem.user?.name || '-'}</td>
                        <td style={{ padding: '9px 10px', color: '#4B5563' }}>{mem.user?.email || '-'}</td>
                        <td className="font-mono-num" style={{ padding: '9px 8px', textAlign: 'center', color: '#111111' }}>{mem.total ?? 0}</td>
                        <td className="font-mono-num" style={{ padding: '9px 8px', textAlign: 'center', color: '#111111', fontWeight: 600 }}>{mem.done ?? 0}</td>
                        <td className="font-mono-num" style={{ padding: '9px 8px', textAlign: 'center', color: '#4B5563' }}>{mem.pending ?? 0}</td>
                        <td className="font-mono-num" style={{ padding: '9px 8px', textAlign: 'center', color: '#111111' }}>{mem.avgGradePct != null ? `${mem.avgGradePct}%` : '-'}</td>
                        <td className="font-mono-num" style={{ padding: '9px 8px', textAlign: 'center', fontWeight: 700, color: '#111111' }}>{mem.completionRate ?? 0}%</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div style={{ padding: 16, background: '#F9FAFB', border: '1px solid #E5E7EB', borderRadius: 6 }}>
              <h2 style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#111111', marginBottom: 12 }}>
                3. Faculty Evaluator Assessment & Sign-Off
              </h2>
              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 20, alignItems: 'flex-start' }}>
                <div>
                  <div style={{ fontSize: 11, color: '#6B7280', marginBottom: 6 }}>Evaluator Qualitative Comments:</div>
                  <div style={{ minHeight: 56, border: '1px dashed #D1D5DB', borderRadius: 5, padding: 10, fontSize: 12, color: '#374151', background: '#FFFFFF' }}>
                    Milestones and deliverables reviewed against departmental completion standards.
                  </div>
                </div>
                <div style={{ borderLeft: '1px solid #E5E7EB', paddingLeft: 16 }}>
                  <div style={{ fontSize: 11, color: '#6B7280', marginBottom: 30 }}>Signature & Stamp:</div>
                  <div style={{ borderBottom: '1px solid #111111', width: '100%', marginBottom: 6 }} />
                  <div style={{ fontSize: 12, fontWeight: 700, color: '#111111' }}>{mentorUser?.name || 'Faculty Evaluator'}</div>
                  <div style={{ fontSize: 10.5, color: '#4B5563' }}>
                    {mentorUser?.role === 'subject_teacher' ? 'Subject Teacher' : 'Faculty Mentor'}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
