// No event payload grants permissions. Producers are trusted application modules;
// each backend operation still authorizes its own authenticated user.
const TYPES = new Set(['overview', 'internship', 'notice', 'progress', 'connection', 'success', 'warning', 'error']);
const TONES = new Set(['neutral', 'green', 'amber', 'red']);
const ROUTES = new Set(['interns', 'departments', 'tasks', 'work-hours', 'attendance', 'assessments', 'projects', 'profile', 'settings', 'analytics', 'notifications', 'performance']);
const INTERN_ROUTES = new Set(['tasks', 'work-hours', 'attendance', 'assessments', 'projects', 'profile', 'settings', 'notifications', 'performance']);
const validId = (value) => typeof value === 'string' && /^[\w:-]{1,100}$/.test(value);

export function normalizeActivity(input, scope, role, now = Date.now()) {
  if (!['admin', 'intern'].includes(role) || !input || input.scope !== scope || input.role !== role || !validId(input.id) ||
      !TYPES.has(input.type) || !Number.isInteger(input.priority) || input.priority < 0 || input.priority > 4 ||
      typeof input.title !== 'string' || !input.title.trim() || input.title.length > 130) return null;
  const expiresAt = input.expiresAt == null ? null : input.expiresAt;
  if (expiresAt !== null && (!Number.isFinite(expiresAt) || expiresAt <= now)) return null;
  const route = ROUTES.has(input.route) && (role === 'admin' || INTERN_ROUTES.has(input.route)) ? input.route : null;
  return {
    id: input.id, scope, role, type: input.type, priority: input.priority,
    title: input.title.trim(), compact: typeof input.compact === 'string' ? input.compact.trim().slice(0, 70) : input.title.trim(),
    description: typeof input.description === 'string' ? input.description.slice(0, 240) : '',
    tone: TONES.has(input.tone) ? input.tone : 'neutral',
    progress: Number.isFinite(input.progress) ? Math.max(0, Math.min(100, input.progress)) : null,
    startedAt: Number.isFinite(input.startedAt) ? input.startedAt : now,
    expiresAt, dismissible: input.dismissible === true,
    route, source: validId(input.source) ? input.source : 'workspace',
  };
}

export function orderActivities(activities, now = Date.now()) {
  return activities.filter((a) => a.expiresAt === null || a.expiresAt > now)
    .sort((a, b) => a.priority - b.priority || a.startedAt - b.startedAt || a.id.localeCompare(b.id));
}

export function updateActivities(activities, event, now = Date.now()) {
  const existing = activities.find((a) => a.id === event.id);
  const next = activities.filter((a) => a.id !== event.id && (a.expiresAt === null || a.expiresAt > now));
  if (event.kind === 'cancel') return next;
  if (event.kind === 'dismiss') return existing?.dismissible ? next : activities;
  if (event.kind === 'publish' && event.activity) {
    const activity = { ...event.activity, startedAt: existing?.startedAt ?? event.activity.startedAt };
    // Preserve at most fifty highest-priority events. Repeated stable ids update rather than stack.
    return orderActivities([...next, activity], now).slice(0, 50);
  }
  return activities;
}

export function nextExpiration(activities, now = Date.now()) {
  return activities.reduce((min, a) => a.expiresAt !== null && a.expiresAt > now
    ? Math.min(min, a.expiresAt) : min, Infinity);
}

export function validAdminSnapshot(data) {
  const count = (value) => Number.isSafeInteger(value) && value >= 0;
  return data && count(data.total_interns) && count(data.active_interns) && count(data.inactive_interns) &&
    data.total_interns === data.active_interns + data.inactive_interns &&
    typeof data.as_of === 'string' && Number.isFinite(Date.parse(data.as_of)) &&
    Array.isArray(data.departments) && data.departments.every((d) =>
      Number.isSafeInteger(d.id) && d.id > 0 && typeof d.name === 'string' && typeof d.code === 'string' &&
      typeof d.is_active === 'boolean' && count(d.total_interns) && count(d.active_interns) && d.active_interns <= d.total_interns);
}
