/**
 * Multi-factor AI Priority Scoring Engine
 * Score = (impact * 0.4) + (urgency * 0.4) + (effort_inverse * 0.2) + overdueBoost
 * Urgency scales from 1 (30+ days out) to 10 (due today), with bounded overdue escalation
 */
function calculatePriorityScore(task) {
  const now = new Date();
  const deadline = new Date(task.deadline);
  const diffDays = (deadline - now) / (1000 * 60 * 60 * 24);
  const daysLeft = Math.max(diffDays, 0);

  // Urgency: 10 if due today, scales down to 1 at 30+ days
  const urgency = Math.max(10 - daysLeft / 3, 1);

  // Effort inverse: low effort = higher priority (easier wins)
  const effortInverse = 11 - (Number(task.effort) || 5);

  // Bounded overdue escalation (up to +1.5) for incomplete slipped deadlines
  let overdueBoost = 0;
  if (diffDays < 0 && task.status !== 'done') {
    overdueBoost = Math.min(Math.abs(diffDays) * 0.2, 1.5);
  }

  const rawScore = (Number(task.impact || 5) * 0.4) + (urgency * 0.4) + (effortInverse * 0.2) + overdueBoost;
  const boundedScore = Math.min(10, rawScore);

  return Math.round(boundedScore * 10) / 10; // one decimal
}

function getScoreLabel(score) {
  if (score >= 8) return 'Critical';
  if (score >= 6) return 'High';
  if (score >= 4) return 'Medium';
  return 'Low';
}

module.exports = { calculatePriorityScore, getScoreLabel };
