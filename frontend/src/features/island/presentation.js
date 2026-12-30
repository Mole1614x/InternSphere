// Presentation decisions are separate from the activity queue. New important
// events get one short reveal; ongoing activities and snapshot updates do not
// repeatedly interrupt the user. The queue still controls priority and expiry.
export const initialPresentation = {
  mode: 'compact',
  seen: [],
  peekKey: null,
  peekActivity: null,
  deadline: null,
};

export function activityKey(activity) {
  return activity ? JSON.stringify([activity.id, activity.startedAt, activity.priority]) : null;
}

export function peekDuration(activity) {
  if (!activity || ['overview', 'internship', 'progress'].includes(activity.type)) return 0;
  if (activity.priority === 0) return 6500;
  if (activity.priority === 1) return 4500;
  if (activity.type === 'success' && activity.priority <= 2) return 3000;
  if (activity.source === 'tasks' && activity.type === 'notice' && activity.priority === 3) return 2500;
  return 0;
}

function compact(state) {
  // Retain the last notice during the exit transition. It is inert when closed.
  return { ...state, mode: 'compact', peekKey: null, deadline: null };
}

export function presentationReducer(state, action) {
  if (action.kind === 'close') return compact(state);
  if (action.kind === 'open') return { ...state, mode: 'details', peekKey: null, deadline: null };
  if (action.kind === 'toggle') return state.mode === 'details'
    ? compact(state) : { ...state, mode: 'details', peekKey: null, deadline: null };
  if (action.kind === 'timeout') {
    return state.mode === 'notification' && state.deadline === action.deadline &&
      action.now >= state.deadline ? compact(state) : state;
  }
  if (action.kind !== 'sync') return state;
  const { primary, keys, now } = action;
  const key = activityKey(primary);
  const seen = state.seen.filter((entry) => keys.includes(entry));
  const ttl = peekDuration(primary);
  const available = primary?.expiresAt == null ? ttl : Math.min(ttl, primary.expiresAt - now);
  const fresh = available > 0 && !seen.includes(key);
  if (fresh) seen.push(key);
  const next = { ...state, seen };
  // Never replace a manually opened panel or steal focus.
  if (state.mode === 'details') return next;
  if (fresh) {
    return { ...next, mode: 'notification', peekKey: key, peekActivity: primary, deadline: now + available };
  }
  if (state.mode === 'notification') {
    if (state.peekKey !== key || now >= state.deadline) return compact(next);
    // Progress/title changes to an existing notice don't reset the timer.
    return { ...next, peekActivity: primary };
  }
  return next;
}
