// Presentation values only. Authoritative internship dates and worked time will
// come from the authenticated REST API in their respective feature phases.
export function percentage(value, total) {
  if (!Number.isFinite(value) || !Number.isFinite(total) || total <= 0) return 0;
  return Math.max(0, Math.min(100, value / total * 100));
}

export function internshipProgress({ currentDay, totalDays, completedDays }) {
  if (!Number.isInteger(totalDays) || totalDays <= 0) {
    return { currentDay: 0, totalDays: 0, completedDays: 0, remainingDays: 0, progress: 0 };
  }
  const clamp = (value) => Number.isFinite(value)
    ? Math.min(totalDays, Math.max(0, Math.trunc(value))) : 0;
  const completed = clamp(completedDays);
  return {
    currentDay: clamp(currentDay),
    totalDays,
    completedDays: completed,
    remainingDays: totalDays - completed,
    progress: percentage(completed, totalDays),
  };
}
