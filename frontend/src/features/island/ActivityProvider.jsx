import useNotificationSnapshot from './useNotificationSnapshot.js';
import { createContext, useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import useWorkSnapshot from '../work/useWorkSnapshot.js';
import {duration} from '../work/time.js';
import useProjectSnapshot from './useProjectSnapshot.js';
import useAssessmentSnapshot from './useAssessmentSnapshot.js';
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
  const assessments = useAssessmentSnapshot(role, scope, preview);
  const projects = useProjectSnapshot(role, scope, preview);
  const work = useWorkSnapshot(role, scope, preview);
  const notifications = useNotificationSnapshot(role,scope,preview);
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
  const assessmentSeen=useRef(null);
  useEffect(()=>{
    if(assessments.status!=='ready'||!assessments.snapshot)return;
    const {summary,events:history,organization_date:day}=assessments.snapshot;
    const key='intersphere-assessment-seen:'+scope;
    if(assessmentSeen.current===null){
      let remembered=[];
      try{remembered=JSON.parse(sessionStorage.getItem(key)||'[]');}catch{}
      assessmentSeen.current=new Set(Array.isArray(remembered)?remembered:[]);
    }
    const seen=assessmentSeen.current;
    const labels={launched:'Assessment started',submitted:'Assessment submitted',evaluation_pending:'Evaluation pending',completed:'Assessment result available',provider_failure:'Assessment provider unavailable',rescheduled:'Assessment rescheduled',bypassed:'Assessment bypassed'};
    const fresh=history.filter(e=>!seen.has('event:'+e.id)&&labels[e.action]&&(Date.now()-Date.parse(e.created_at)<120000||['rescheduled','bypassed','completed','provider_failure'].includes(e.action)));
    for(const e of history)seen.add('event:'+e.id);
    for(const e of fresh.slice(0,3)){
      const urgent=['provider_failure','rescheduled','bypassed'].includes(e.action);
      publish({scope,role,id:'assessment-event:'+e.id,source:'assessment',type:urgent?'warning':'success',priority:urgent?1:2,
        tone:urgent?'amber':'green',title:labels[e.action],route:'assessments',expiresAt:Date.now()+8000,dismissible:true});
    }
    const urgent=summary.sync_failed?['sync',summary.sync_failed+' assessment sync failure(s)']:summary.overdue?['overdue',summary.overdue+' overdue assessment(s)']:summary.due?['due',summary.due+' assessment(s) due today']:role==='intern'&&assessments.snapshot.next?.days_until>0&&assessments.snapshot.next.days_until<=2?['upcoming','Upcoming assessment']:null;
    if(urgent&&!preview&&!seen.has(urgent[0]+':'+day)){seen.add(urgent[0]+':'+day);publish({scope,role,id:'assessment-'+urgent[0]+':'+day,source:'assessment',type:'warning',priority:1,tone:'amber',title:urgent[1],route:'assessments',expiresAt:Date.now()+12000,dismissible:true});}
    if(seen.size)try{sessionStorage.setItem(key,JSON.stringify([...seen].slice(-200)));}catch{}
  },[assessments.snapshot,assessments.status,scope,role,publish,preview]);
  const projectSeen=useRef(null);
  useEffect(()=>{
    if(projects.status!=='ready'||!projects.snapshot)return;
    const {summary,events:history,organization_date:day}=projects.snapshot;
    const key='intersphere-project-seen:'+scope;
    if(projectSeen.current===null){
      let remembered=[];try{remembered=JSON.parse(sessionStorage.getItem(key)||'[]');}catch{}
      projectSeen.current=new Set([...(Array.isArray(remembered)?remembered:[]),...history.map(e=>'event:'+e.id)]);
    }
    const seen=projectSeen.current,actor=preview?(role==='admin'?0:1):Number(scope.split(':')[1]);
    const labels=role==='intern'?{assigned:'New project assigned',requirements_updated:'Project requirements updated',deadline_changed:'Project deadline changed',project_archived:'Project archived',under_review:'Project under review',feedback:'Project feedback received',revision_required:'Project revision required',approved:'Project approved'}:{submitted:'New project submission',resubmitted:'Project resubmitted'};
    const fresh=history.filter(e=>!seen.has('event:'+e.id)&&e.actor_id!==actor&&labels[e.action]);
    for(const e of history)seen.add('event:'+e.id);
    for(const e of fresh.slice(0,3)){
      const urgent=e.action==='revision_required'||e.action==='deadline_changed';
      publish({scope,role,id:'project-event:'+e.id,source:'projects',type:urgent?'warning':'success',priority:urgent?1:2,
        tone:urgent?'amber':'green',title:labels[e.action],route:'projects',expiresAt:Date.now()+9000,dismissible:true});
    }
    const urgent=summary.overdue?['overdue',summary.overdue+' overdue project(s)']:
      role==='intern'&&summary.revision_required?['revision','Project revision required']:
      summary.due_soon?['deadline',summary.due_soon+' project deadline(s) approaching']:null;
    if(urgent&&!preview&&!seen.has(urgent[0]+':'+day)){
      seen.add(urgent[0]+':'+day);publish({scope,role,id:'project-'+urgent[0]+':'+day,source:'projects',type:'warning',priority:1,tone:'amber',title:urgent[1],route:'projects',expiresAt:Date.now()+12000,dismissible:true});
    }
    if(role==='admin'&&summary.pending_reviews&&!preview&&!seen.has('review:'+day)){
      seen.add('review:'+day);publish({scope,role,id:'project-review:'+day,source:'projects',type:'notice',priority:2,tone:'neutral',title:summary.pending_reviews+' project review(s) pending',route:'projects',expiresAt:Date.now()+9000,dismissible:true});
    }
    if(!preview)try{sessionStorage.setItem(key,JSON.stringify([...seen].slice(-200)));}catch{}
  },[projects.snapshot,projects.status,scope,role,publish,preview]);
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
  // Authoritative work snapshots share the existing priority queue, without a
  // separate island timer or per-second event publication.
  const workSeen=useRef(null), priorWork=useRef(null);
  useEffect(()=>{
    const snapshot=work.snapshot;
    if(work.status!=='ready'||!snapshot)return;
    const history=snapshot.events;
    if(workSeen.current===null)workSeen.current=new Set(history.map(e=>e.id));
    const fresh=history.filter(e=>!workSeen.current.has(e.id));
    for(const e of history)workSeen.current.add(e.id);
    const previous=priorWork.current, day=snapshot.organization_date;
    const target=role==='intern'?snapshot.target_met:snapshot.targets_met;
    const targetKey='intersphere-work-target:'+scope+':'+day;
    let remembered=false;
    try{remembered=sessionStorage.getItem(targetKey)==='1';}catch{}
    if(role==='intern'&&target&&previous?.day===day&&!previous.target&&!remembered){
      try{sessionStorage.setItem(targetKey,'1');}catch{}
      publish({scope,role,id:'work-target:'+day,source:'work',type:'success',priority:2,tone:'green',title:'Daily working target achieved',description:'Your productive hours reached today’s target.',route:'work-hours',expiresAt:Date.now()+8000,dismissible:true});
    }
    if(role==='admin'&&previous?.day===day&&snapshot.targets_met>previous.target)
      publish({scope,role,id:'work-targets:'+day+':'+snapshot.targets_met,source:'work',type:'success',priority:2,tone:'green',title:(snapshot.targets_met-previous.target)+' intern(s) reached their target',route:'work-hours',expiresAt:Date.now()+6500,dismissible:true});
    if(fresh.length){
      const newest=fresh[0];
      const labels={check_in:'Checked in',take_break:'Break started',resume:'Work resumed',check_out:'Checked out',force_close:'Session closed by admin',attendance_correct:'Attendance corrected',hours_correct:'Work hours corrected'};
      const exceptional=fresh.filter(e=>['force_close','attendance_correct','hours_correct'].includes(e.action));
      const title=role==='intern'?labels[newest.action]:exceptional.length?exceptional.length+' work record update(s)':fresh.length===1?'Intern '+(labels[newest.action]||'activity updated').toLowerCase():fresh.length+' intern activity updates';
      publish({scope,role,id:'work-event:'+newest.id,source:'work',type:exceptional.length?'notice':'success',priority:exceptional.length?1:2,tone:exceptional.length?'amber':'green',title:title||'Work session updated',route:'work-hours',description:role==='intern'&&newest.action==='check_out'?duration(snapshot.productive_seconds)+' productive today':'',expiresAt:Date.now()+6500,dismissible:true});
    }
    const attention=role==='admin'?snapshot.attention:snapshot.requires_attention?1:0;
    const absent=role==='admin'?snapshot.attendance?.absent||0:0;
    if(attention&&attention!==previous?.attention)
      publish({scope,role,id:'work-attention:'+day+':'+attention,source:'work',type:'warning',priority:1,tone:'amber',title:role==='admin'?attention+' session(s) require closure':'Session requires closure',route:'work-hours',expiresAt:Date.now()+15000,dismissible:true});
    if(absent&&absent!==previous?.absent)
      publish({scope,role,id:'attendance-attention:'+day+':'+absent,source:'work',type:'warning',priority:1,tone:'amber',title:absent+' attendance record(s) marked absent',route:'attendance',expiresAt:Date.now()+10000,dismissible:true});
    priorWork.current={day,target,attention,absent};
  },[work.snapshot,work.status,role,scope,publish]);
  const progress = data.internship ? internshipProgress(data.internship) : null;
  const baseline = role === 'admin'
    ? { id: 'overview', type: 'overview', priority: 4,
      title: admin.snapshot ? `${admin.snapshot.active_interns} active accounts` : admin.status === 'stale' ? 'Accounts unavailable' : 'Loading accounts',
      tone: admin.status === 'ready' ? 'green' : 'neutral', source: 'identity' }
    : { id: 'overview', type: 'internship', priority: 4, title: progress ? `Internship Day: ${progress.currentDay} / ${progress.totalDays}` : 'Internship not configured',
      tone: 'green', progress: progress?.progress, source: 'profile' };
  const baseActivity = normalizeActivity({ ...baseline, role, scope, startedAt: 0 }, scope, role);
  const connectivity = !online || (role === 'admin' && !preview && admin.status === 'stale') || (!preview && (work.status === 'stale' || assessments.status === 'stale'))
    ? normalizeActivity({ id: 'connection', scope, role, type: 'connection', priority: 0, tone: 'amber',
        title: !online ? 'Connection lost' : 'Updates unavailable',
        description: !online ? 'Reconnect to refresh your workspace.' : 'Account counts may be out of date. Retry when connected.',
        source: 'network', startedAt: 0 }, scope, role) : null;
  const taskCounts = tasks.status === 'ready' ? (role==='intern' ? tasks.snapshot?.today_summary : tasks.snapshot?.summary) : null;
  const taskProgress = taskCounts && taskCounts.total > taskCounts.cancelled
    ? normalizeActivity({scope,role,id:'task-progress',type:'progress',priority:4,source:'tasks',title:role==='intern'?'Today’s task progress':'Assignment progress',compact:taskCounts.completed+'/'+(taskCounts.total-taskCounts.cancelled)+' tasks',progress:taskCounts.completion_percentage,tone:'green',route:'tasks',startedAt:1},scope,role) : null;
  const working = role==='intern'&&work.status==='ready'&&['active','on_break'].includes(work.snapshot?.status)&&!work.snapshot.requires_attention
    ? normalizeActivity({scope,role,id:'work-current',source:'work',type:'progress',priority:3,tone:work.snapshot.status==='on_break'?'amber':'green',title:work.snapshot.status==='on_break'?'On break':'Working session active',compact:work.snapshot.status==='on_break'?'On break':'Working',route:'work-hours',startedAt:0},scope,role) : null;
  const ongoingAssessment=role==='intern'&&assessments.status==='ready'&&['in_progress','submitted','evaluation_pending'].includes(assessments.snapshot?.next?.status) ? normalizeActivity({scope,role,id:'assessment-current',source:'assessment',type:'progress',priority:3,tone:'green',title:assessments.snapshot.next.status==='in_progress'?'Assessment in progress':'Assessment evaluation pending',route:'assessments',startedAt:1},scope,role):null;
  const activities = orderActivities([baseActivity, ...(working?[working]:[]), ...events, ...(ongoingAssessment?[ongoingAssessment]:[]), ...(taskProgress?[taskProgress]:[]), ...(connectivity ? [connectivity] : [])]);
  const notificationSeen=useRef(null);
  useEffect(()=>{
    if(!notifications.snapshot)return;
    const items=notifications.snapshot.items||[];
    if(notificationSeen.current===null){notificationSeen.current=new Set(items.map(n=>n.id));return;}
    const unseen=items.filter(n=>!n.read_at&&!notificationSeen.current.has(n.id));
    items.forEach(n=>notificationSeen.current.add(n.id));
    // Existing domain events already receive island notices. Reuse their stable IDs.
    const n=unseen.sort((a,b)=>a.priority-b.priority)[0];
    if(n){
      const parts=n.event_key.split(':');
      const prefix={tasks:'task-event',assessments:'assessment-event',projects:'project-event',work:'work-event'}[parts[0]];
      const id=prefix&&parts.length===2?prefix+':'+parts[1]:'notification:'+n.id;
      publish({scope,role,id,source:'notifications',type:n.priority===1?'warning':'success',priority:n.priority,tone:n.priority===1?'amber':'green',title:n.title,route:n.route,expiresAt:Date.now()+9000,dismissible:true});
    }
  },[notifications.snapshot,publish,role,scope]);
  const value = { role, scope, preview, activities, primary: activities[0], secondary: activities[1] ?? null,
    progress, admin, tasks, work, assessments, projects, notifications, publish, dismiss, cancel, invalidate: admin.invalidate };
  return <ActivityContext.Provider value={value}>{children}</ActivityContext.Provider>;
}
