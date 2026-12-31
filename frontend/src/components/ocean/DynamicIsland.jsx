import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Activity, AlertTriangle, CalendarDays, Check, ChevronRight, UsersRound, WifiOff, X } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { useIslandActivities } from '../../features/island/ActivityProvider.jsx';
import useIslandPresentation from '../../features/island/useIslandPresentation.js';
import { activityKey } from '../../features/island/presentation.js';
import { percentage } from '../../features/workspace/progress.js';
import ProgressBar from './ProgressBar.jsx';
import WorkTimer, {WorkCompactTime} from './WorkTimer.jsx';
import { nextDisplay } from '../../features/assessments/display.js';
import LiveClock from './LiveClock.jsx';

const icons = { overview: UsersRound, internship: CalendarDays, notice: AlertTriangle,
  progress: Activity, connection: WifiOff, success: Check, warning: AlertTriangle, error: AlertTriangle };
const formatUpdated = (time) => new Date(time).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: true });

function ActivityIcon({ activity }) {
  const Icon = icons[activity.type] || Activity;
  return <Icon aria-hidden="true" className={'island-activity-icon tone-' + activity.tone} strokeWidth={1.9} />;
}

function ActivityList({ items, base, close, dismiss }) {
  if (!items.length) return null;
  return <ul className="island-event-list">
    {items.map((item) => <li key={item.id} data-activity-id={item.id}>
      <ActivityIcon activity={item} />
      <div className="island-event-copy">
        {item.route ? <Link to={base + '/' + item.route} onClick={close}>{item.title}</Link> : <strong>{item.title}</strong>}
        {item.description && <small>{item.description}</small>}
        {item.progress !== null && <ProgressBar value={item.progress} label={item.title + ' progress'} />}
        {item.type === 'progress' && item.progress === null && <div className="island-indeterminate" role="progressbar" aria-label={item.title} />}
      </div>
      {item.dismissible && <button className="island-dismiss" aria-label={'Dismiss ' + item.title} type="button" onClick={() => dismiss(item.id)}><X size={16} aria-hidden="true" /></button>}
    </li>)}
  </ul>;
}

function AdminDetails({ base, close, startSample }) {
  const { admin, work, assessments, preview, scope, role, activities, publish, dismiss, cancel } = useIslandActivities();
  const snapshot = admin.snapshot;
  const alerts = activities.filter((a) => a.id !== 'overview');
  function demonstrate() {
    const now = Date.now();
    // Explicitly invoked, fictional fixture events; never use in authenticated mode.
    startSample();
    cancel('demo-deadline');
    cancel('demo-review');
    publish({ scope, role, id: 'demo-review', source: 'preview', type: 'notice', priority: 2,
      title: '6 project reviews pending', compact: '6 reviews pending', description: 'Sample review queue', tone: 'neutral', dismissible: true, route: 'projects' });
    publish({ scope, role, id: 'demo-deadline', source: 'preview', type: 'warning', priority: 1,
      title: '4 assessment deadlines', compact: '4 assessments due', description: 'Sample temporary alert · expires in 12 seconds',
      tone: 'amber', dismissible: true, route: 'assessments', expiresAt: now + 12000 });
  }
  return <>
    <div className="island-detail-grid admin-island-metrics">
      <div><span>Registered</span><strong>{snapshot?.total_interns ?? '—'}</strong></div>
      <div><span>Enabled accounts</span><strong>{snapshot?.active_interns ?? '—'}</strong></div>
      <div><span>Inactive accounts</span><strong>{snapshot?.inactive_interns ?? '—'}</strong></div>
    </div>
    <div className="island-freshness">
      {preview ? 'Design preview · Sample data' : snapshot ? `${admin.status === 'stale' ? 'Last known snapshot' : 'Updated'} ${formatUpdated(snapshot.as_of)}` : 'No account snapshot yet'}
      {!preview && <button type="button" onClick={admin.invalidate} className="island-inline-action">Refresh</button>}
    </div>
    {work.snapshot&&<section className="island-section" aria-label="Current work activity">
      <div className="island-section-title"><h3>Work activity</h3><Link to={base+'/work-hours'} onClick={close}>Monitor <ChevronRight size={13}/></Link></div>
      <p className="island-muted">{work.snapshot.active} working · {work.snapshot.on_break} on break · {work.snapshot.attention} need review</p>
    </section>}
    <section className="island-section" aria-label="Departments">
      <div className="island-section-title"><h3>Departments</h3><Link to={base + '/departments'} onClick={close}>View all <ChevronRight size={13} /></Link></div>
      {snapshot?.departments.length ? <div className="island-department-list">{snapshot.departments.map((d) =>
        <div key={d.id} className="island-department-row">
          <div className="progress-label"><Link to={base + '/departments?department=' + d.id} onClick={close}>{d.name}{!d.is_active ? ' (inactive)' : ''}</Link><strong>{d.active_interns}/{d.total_interns}</strong></div>
          <ProgressBar value={percentage(d.active_interns, d.total_interns)} label={d.name + ' enabled accounts'} />
        </div>)}</div> : <p className="island-muted">{snapshot ? 'No departments configured.' : 'Department data unavailable.'}</p>}
      <p className="island-muted">Account activity, not attendance or live work sessions.</p>
    </section>
    {assessments.snapshot && <section className="island-section" aria-label="Assessment milestones"><div className="island-section-title"><h3>Assessments</h3><Link to={base+'/assessments'} onClick={close}>Calendar <ChevronRight size={13}/></Link></div><p className="island-muted">{assessments.snapshot.summary.upcoming} upcoming · {assessments.snapshot.summary.due} due today · {assessments.snapshot.summary.overdue} overdue · {assessments.snapshot.summary.evaluation_pending+assessments.snapshot.summary.submitted} awaiting evaluation</p></section>}
    <section className="island-section" aria-label="Alerts">
      <div className="island-section-title"><h3>Alerts</h3>{preview && <button type="button" className="island-inline-action" onClick={demonstrate}>Try sample activities</button>}</div>
      <ActivityList items={alerts} base={base} close={close} dismiss={dismiss} />
      {!alerts.length && <p className="island-muted">No current island alerts.</p>}
    </section>
    <section className="island-section" aria-label="Quick actions">
      <h3>Quick actions</h3>
      <div className="island-quick-actions">
        <Link to={base + '/interns'} onClick={close}>Interns <ChevronRight size={14} /></Link><Link to={base + '/departments'} onClick={close}>Departments <ChevronRight size={14} /></Link>
        <Link to={base + '/settings'} onClick={close}>Settings <ChevronRight size={14} /></Link>
      </div>
    </section>
  </>;
}

function InternDetails({ data, base, close, startSample }) {
  const { progress, activities, assessments, dismiss, preview, scope, role, publish, cancel } = useIslandActivities();
  const next=assessments.snapshot?nextDisplay(assessments.snapshot.next):data.next;
  function demonstrate() {
    const now = Date.now();
    startSample();
    cancel('demo-assessment');
    cancel('demo-work');
    publish({ scope, role, id: 'demo-work', source: 'preview', type: 'progress', priority: 2,
      title: 'Sample working hours', compact: 'Working · 4.5 / 8 h', description: 'Sample productive work progress',
      tone: 'green', progress: 56, dismissible: true, route: 'work-hours' });
    publish({ scope, role, id: 'demo-assessment', source: 'preview', type: 'warning', priority: 1,
      title: 'Upcoming assessment', compact: 'Assessment due', description: 'Sample demonstration assessment reminder · Day 30',
      tone: 'amber', dismissible: true, route: 'assessments', expiresAt: now + 12000 });
  }
  return <>
    {progress ? <>
      <div className="island-detail-grid">
        <div><span>Completed days</span><strong>{progress.completedDays}</strong></div>
        <div><span>Remaining days</span><strong>{progress.remainingDays}</strong></div>
      </div>
      <div className="progress-label"><span>Internship progress</span><strong>{Math.round(progress.progress)}%</strong></div>
      <ProgressBar value={progress.progress} label="Overall internship progress" />
      <section className="island-section" aria-label="Working session"><WorkTimer base={base} compact/></section>
      {next && <div className="island-next">
        <span>Next assessment</span>
        <Link to={base + '/assessments'} onClick={close}>{next.title}</Link>
        <small>{next.milestone} · {next.timing}</small>
      </div>}
      {!preview && <Link className="island-profile-link" to={base + '/profile'} onClick={close}>Internship profile <ChevronRight size={15} /></Link>}
    </> : <p className="island-muted">Internship profile not configured. Contact your administrator.</p>}
    {preview && <div className="island-section">
      <button type="button" className="island-inline-action" onClick={demonstrate}>Try sample activities</button>
    </div>}
    <ActivityList items={activities.filter((a) => a.id !== 'overview')} base={base} close={close} dismiss={dismiss} />
  </>;
}

export default function DynamicIsland({ data, base }) {
  const { role, primary, secondary, activities } = useIslandActivities();
  const { pathname } = useLocation();
  const { state: presentation, close, open, toggle } = useIslandPresentation(activities, primary, pathname);
  const expanded = presentation.mode === 'details';
  const peeking = presentation.mode === 'notification';
  const peek = presentation.peekActivity;
  const [lastSatellite, setLastSatellite] = useState(null);
  const satelliteVisible = Boolean(secondary && !expanded && !peeking);
  const satellite = secondary ?? lastSatellite;
  useEffect(() => {
    if (secondary) setLastSatellite(secondary);
  }, [secondary?.id, secondary?.title, secondary?.type, secondary?.tone]);
  const root = useRef(null);
  const trigger = useRef(null);
  const content = useRef(null);
  const surface = useRef(null);
  const panelId = useId();
  function startSample() {
    close();
    trigger.current?.focus();
  }

  useLayoutEffect(() => {
    const node = content.current;
    const shell = surface.current;
    if (!node || !shell) return undefined;
    const measure = () => {
      // Measure intrinsic content on change, not on animation frames.
      const padding = getComputedStyle(trigger.current);
      const width = node.offsetWidth + parseFloat(padding.paddingLeft) + parseFloat(padding.paddingRight) + 2;
      shell.style.setProperty('--island-compact-width', `${Math.ceil(width)}px`);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [primary.id, primary.compact]);

  useEffect(() => {
    if (!expanded && !peeking) return undefined;
    function outside(event) {
      if (root.current && !root.current.contains(event.target)) close();
    }
    function keydown(event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        close();
        if (expanded) trigger.current?.focus();
      }
    }
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', keydown);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', keydown);
    };
  }, [expanded, peeking, close]);

  return <div className="island-wrap" data-presentation={presentation.mode} ref={root}>
    <div className={'island-surface' + (expanded ? ' island-expanded' : peeking ? ' island-peeking' : '')}
      data-urgency={peek?.priority === 0 ? 'critical' : peek?.type === 'success' ? 'success' : 'normal'} ref={surface}>
      <button className="dynamic-island" type="button" ref={trigger}
        aria-label={primary.title} aria-expanded={expanded} aria-controls={panelId}
        onClick={toggle}>
        <span className="island-head-content" ref={content}>
          <span className="island-icon-slot" key={activityKey(primary)}><ActivityIcon activity={primary} /></span>
          <span className="island-activity-text" key={primary.id + primary.compact}>{primary.id==='work-current'?<WorkCompactTime/>:primary.compact}</span>
          <span className="island-clock-divider" aria-hidden="true" />
          <LiveClock compact />
        </span>
      </button>
      {/* A short, non-interactive reveal. The main trigger opens the full panel;
          timed notices never move focus to content that may disappear. */}
      <div className={'island-notification' + (peeking ? ' island-notification-open' : '')} aria-hidden="true" inert>
        <div className="island-notification-clip">
          {peek && <div className="island-notification-copy" key={activityKey(peek)}>
            <strong>{peek.title}</strong>
            {peek.description && <p>{peek.description}</p>}
            {peek.progress !== null && <ProgressBar value={peek.progress} label={peek.title + ' progress'} />}
          </div>}
        </div>
      </div>
      <div id={panelId} role="region" aria-label={role === 'admin' ? 'Organization activity' : 'Internship activity'}
        className={`island-panel ${expanded ? 'island-open' : ''}`} inert={!expanded} aria-hidden={!expanded}>
        <div className="island-inner">
          <div className="island-details">
            {role === 'admin' ? <AdminDetails base={base} close={close} startSample={startSample} /> :
              <InternDetails data={data} base={base} close={close} startSample={startSample} />}
          </div>
        </div>
      </div>
    </div>
    {/* One secondary bubble; remaining events are available in the expanded region. */}
    {satellite && <button type="button" className={'island-satellite' + (!satelliteVisible ? ' island-satellite-hidden' : '')}
      aria-label={'More activity: ' + satellite.title} aria-expanded={expanded} aria-controls={panelId}
      tabIndex={satelliteVisible ? 0 : -1} aria-hidden={!satelliteVisible} onClick={() => { open(); trigger.current?.focus(); }}>
      <ActivityIcon activity={satellite} /><span>{Math.max(1, activities.length - 1)}</span>
    </button>}
    <span role="status" className="sr-only">{primary.title}{peeking && peek?.description ? ` · ${peek.description}` : ''}</span>
  </div>;
}
