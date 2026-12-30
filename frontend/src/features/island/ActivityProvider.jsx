import { createContext, useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import useTaskSnapshot from './useTaskSnapshot.js';
import { getPreviewSummary, subscribePreview } from '../workspace/previewOrganization.js';
import { useAuth } from '../auth/AuthProvider.jsx';
import { internshipProgress } from '../workspace/progress.js';
import { normalizeActivity, orderActivities, updateActivities, nextExpiration, validAdminSnapshot } from './activity.js';

const ActivityContext = createContext(null);
export const useIslandActivities = () => useContext(ActivityContext);
const REFRESH_MS = 45000;

function useAdminSnapshot(enabled, scope) {
  const { request } = useAuth();
  const [state, setState] = useState({ snapshot: null, status: 'loading' });
  const refreshRef = useRef(() => {});
  const channelRef = useRef(null);
  const refresh = useCallback(() => refreshRef.current(true), []);
  const invalidate = useCallback(() => {
    refreshRef.current(true);
    channelRef.current?.postMessage({ type: 'refresh' }); // invalidation only; no identities or records
  }, []);
  useEffect(() => {
    if (!enabled) return undefined;
    let stopped = false;
    let pending = null;
    let refreshAgain = false;
    let lastStarted = -Infinity;
    const run = async (force = false) => {
      if (pending && force) { refreshAgain = true; return; }
      if (stopped || pending || document.hidden || (!navigator.onLine) ||
          (!force && Date.now() - lastStarted < 3000)) return;
      lastStarted = Date.now();
      const controller = new AbortController();
      pending = controller;
      const timeout = setTimeout(() => controller.abort(), 10000);
      try {
        const { data } = await request('/api/v1/admin/summary', { signal: controller.signal });
        if (!validAdminSnapshot(data)) throw new Error('Invalid account overview.');
        if (!stopped && !controller.signal.aborted) setState({ snapshot: data, status: 'ready' });
      } catch {
        if (!stopped) setState((prev) => ({ ...prev, status: 'stale' }));
      } finally {
        clearTimeout(timeout);
        if (pending === controller) pending = null;
        if (refreshAgain && !stopped) { refreshAgain = false; run(true); }
      }
    };
    refreshRef.current = run;
    const check = () => run();
    const offline = () => setState((prev) => ({ ...prev, status: 'stale' }));
    const online = () => run(true);
    const interval = setInterval(check, REFRESH_MS);
    window.addEventListener('focus', check);
    window.addEventListener('online', online);
    window.addEventListener('offline', offline);
    document.addEventListener('visibilitychange', check);
    if ('BroadcastChannel' in window) {
      const channel = new BroadcastChannel('intersphere-activity-refresh-' + scope);
      channel.onmessage = (event) => { if (event.data?.type === 'refresh') run(); };
      channelRef.current = channel;
    }
    if (!navigator.onLine) offline();
    run(true);
    return () => {
      stopped = true;
      pending?.abort();
      clearInterval(interval);
      window.removeEventListener('focus', check);
      window.removeEventListener('online', online);
      window.removeEventListener('offline', offline);
      document.removeEventListener('visibilitychange', check);
      channelRef.current?.close();
      channelRef.current = null;
      refreshRef.current = () => {};
    };
  }, [enabled, request, scope]);
  return { ...state, refresh, invalidate };
}

export default function ActivityProvider({ role, scope, preview, data, children }) {
  const [events, setEvents] = useState([]);
  const [online, setOnline] = useState(() => navigator.onLine);
  const tasks = useTaskSnapshot(role, scope, preview);
  const remoteAdmin = useAdminSnapshot(role === 'admin' && !preview, scope);
  const previewSummary = useSyncExternalStore(subscribePreview,getPreviewSummary);
  const sample = role === "admin" && preview ? previewSummary : null;
  const admin = sample ? { snapshot: sample, status: 'ready', refresh: () => {}, invalidate: () => {} } : remoteAdmin;
  const publish = useCallback((input) => {
    const activity = normalizeActivity(input, scope, role);
    if (activity && !['overview', 'connection'].includes(activity.id)) setEvents((prev) => updateActivities(prev, { kind: 'publish', id: activity.id, activity }));
    return Boolean(activity && !['overview', 'connection'].includes(activity.id));
  }, [role, scope]);
  const dismiss = useCallback((id) => setEvents((prev) => updateActivities(prev, { kind: 'dismiss', id })), []);
  const cancel = useCallback((id) => setEvents((prev) => updateActivities(prev, { kind: 'cancel', id })), []);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  useEffect(() => {
    const expires = nextExpiration(events);
    if (!Number.isFinite(expires)) return undefined;
    const timer = setTimeout(() => setEvents((prev) => orderActivities(prev)), Math.min(2147483647, Math.max(0, expires - Date.now()) + 5));
    return () => clearTimeout(timer);
  }, [events]);
  const profileSignature = !preview && role === 'intern' && data.user?.intern_profile
    ? JSON.stringify([data.user.full_name,data.user.intern_profile.department.id,data.user.intern_profile.department.name,data.user.intern_profile.joining_date,data.user.intern_profile.end_date]) : null;
  const lastProfile = useRef(null);
  useEffect(() => {
    if (profileSignature && lastProfile.current && lastProfile.current !== profileSignature) {
      publish({scope,role,id:'profile-update:'+Date.now(),source:'profile',type:'success',priority:2,tone:'green',
        title:'Internship profile updated',route:'profile',expiresAt:Date.now()+5500,dismissible:true});
    }
    lastProfile.current=profileSignature;
  },[profileSignature,scope,role,publish]);
  const assessmentId = !preview && role==='intern' && data.next && data.next.days_until>=0 && data.next.days_until<=2 ? data.next.id : null;
  const dueCount = !preview && role==='admin' ? admin.snapshot?.due_assessments || 0 : 0;
  const reminderDay=admin.snapshot?.organization_date;
  useEffect(() => {
    if (assessmentId) publish({scope,role,id:'assessment-reminder:'+assessmentId,source:'assessment',type:'warning',priority:1,
      title:data.next.days_until===0?'Assessment due today':'Upcoming assessment',compact:'Assessment reminder',
      description:data.next.milestone+' · '+data.next.timing,tone:'amber',route:'assessments',expiresAt:Date.now()+15000,dismissible:true});
  },[assessmentId,publish,scope,role]);
  useEffect(() => {
    if (dueCount) publish({scope,role,id:'assessments-due:'+reminderDay,source:'assessment',type:'warning',priority:1,
      title:dueCount+' assessments due today',tone:'amber',route:'assessments',expiresAt:Date.now()+15000,dismissible:true});
  },[dueCount,reminderDay,publish,scope,role]);
  const seenTaskEvents = useRef(null);
  const priorDaily = useRef(null);
  useEffect(() => {
    if (tasks.status !== 'ready' || !tasks.snapshot) return;
    const {events: history, summary, today_summary, organization_date} = tasks.snapshot;
    const key = 'intersphere-task-seen:' + scope;
    if (seenTaskEvents.current === null) {
      let remembered = [];
      if (!preview) { try { remembered = JSON.parse(sessionStorage.getItem(key) || '[]'); } catch {} }
      seenTaskEvents.current = new Set([...(Array.isArray(remembered)?remembered:[]), ...history.map(e => 'event:'+e.id)]);
    }
    const seen = seenTaskEvents.current;
    const dailyDone=today_summary.total>today_summary.cancelled&&today_summary.completed===today_summary.total-today_summary.cancelled;
    if(role==='intern'&&dailyDone&&priorDaily.current?.date===organization_date&&!priorDaily.current.done){
      publish({scope,role,id:'all-tasks:'+organization_date,source:'tasks',title:'All daily tasks completed',type:'success',priority:2,tone:'green',route:'tasks',expiresAt:Date.now()+8000,dismissible:true});
    }
    priorDaily.current={date:organization_date,done:dailyDone};
    const actor = preview ? (role==='admin'?0:1) : Number(scope.split(':')[1]);
    const fresh = history.filter(e => !seen.has('event:'+e.id));
    for (const e of history) seen.add('event:'+e.id);
    // Consolidate a batch of unseen events; compact labels never include private remarks.
    const relevant = fresh.filter(e => e.actor_id !== actor && (role==='intern'
      ? ['created','reassigned','edited','cancelled'].includes(e.action)
      : e.action==='status_changed' && ['blocked','completed'].includes(e.new_status)));
    const blocked = relevant.filter(e => e.new_status==='blocked');
    const completed = relevant.filter(e => e.new_status==='completed');
    const notice = role==='admin' ? blocked.length ? [blocked.length+' task(s) blocked','warning',1,'amber'] :
      completed.length ? [completed.length+' task(s) completed','success',2,'green'] : null
      : relevant.length ? [relevant.length===1 ? ({created:'New assignment',reassigned:'Assignment received',edited:'Assignment updated',cancelled:'Assignment cancelled'}[relevant[0].action]) : relevant.length+' assignment updates','notice',3,'neutral'] : null;
    if(notice)publish({scope,role,id:'task-event:'+relevant[0].id,source:'tasks',title:notice[0],type:notice[1],priority:notice[2],tone:notice[3],route:'tasks',expiresAt:Date.now()+10000,dismissible:true});
    const urgent = summary.overdue ? [summary.overdue+' overdue task(s)','overdue'] : summary.due_soon ? [summary.due_soon+' task deadline(s) approaching','due'] : null;
    if (urgent && !preview) {
      const id='task-'+urgent[1]+':'+organization_date;
      if(!seen.has(id)){seen.add(id);publish({scope,role,id,source:'tasks',type:'warning',priority:1,title:urgent[0],tone:'amber',route:'tasks',expiresAt:Date.now()+12000,dismissible:true});}
    }
    if(!preview){try{sessionStorage.setItem(key,JSON.stringify([...seen].slice(-200)));}catch{}}
  },[tasks.snapshot,tasks.status,scope,role,preview,publish]);
  const progress = data.internship ? internshipProgress(data.internship) : null;
  const baseline = role === 'admin'
    ? { id: 'overview', type: 'overview', priority: 4,
      title: admin.snapshot ? `${admin.snapshot.active_interns} active accounts` : admin.status === 'stale' ? 'Accounts unavailable' : 'Loading accounts',
      tone: admin.status === 'ready' ? 'green' : 'neutral', source: 'identity' }
    : { id: 'overview', type: 'internship', priority: 4, title: progress ? `Internship Day: ${progress.currentDay} / ${progress.totalDays}` : 'Internship not configured',
      tone: 'green', progress: progress?.progress, source: 'profile' };
  const baseActivity = normalizeActivity({ ...baseline, role, scope, startedAt: 0 }, scope, role);
  const connectivity = !online || (role === 'admin' && !preview && admin.status === 'stale')
    ? normalizeActivity({ id: 'connection', scope, role, type: 'connection', priority: 0, tone: 'amber',
        title: !online ? 'Connection lost' : 'Updates unavailable',
        description: !online ? 'Reconnect to refresh your workspace.' : 'Account counts may be out of date. Retry when connected.',
        source: 'network', startedAt: 0 }, scope, role) : null;
  const taskCounts = tasks.status === 'ready' ? (role==='intern' ? tasks.snapshot?.today_summary : tasks.snapshot?.summary) : null;
  const taskProgress = taskCounts && taskCounts.total > taskCounts.cancelled
    ? normalizeActivity({scope,role,id:'task-progress',type:'progress',priority:4,source:'tasks',title:role==='intern'?'Today’s task progress':'Assignment progress',compact:taskCounts.completed+'/'+(taskCounts.total-taskCounts.cancelled)+' tasks',progress:taskCounts.completion_percentage,tone:'green',route:'tasks',startedAt:1},scope,role) : null;
  const activities = orderActivities([baseActivity, ...events, ...(taskProgress?[taskProgress]:[]), ...(connectivity ? [connectivity] : [])]);
  const value = { role, scope, preview, activities, primary: activities[0], secondary: activities[1] ?? null,
    progress, admin, tasks, publish, dismiss, cancel, invalidate: admin.invalidate };
  return <ActivityContext.Provider value={value}>{children}</ActivityContext.Provider>;
}
