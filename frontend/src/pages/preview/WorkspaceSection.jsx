import Departments from '../management/Departments.jsx';
import Interns from '../management/Interns.jsx';
import Assessments from '../management/Assessments.jsx';
import { ArrowLeft } from 'lucide-react';
import { Link, useOutletContext, useParams, useSearchParams } from 'react-router-dom';
import { internNav, adminNav } from '../../features/workspace/navigation.js';
import GlassCard from '../../components/ocean/GlassCard.jsx';
import ProgressBar from '../../components/ocean/ProgressBar.jsx';
import { percentage } from '../../features/workspace/progress.js';
import { useIslandActivities } from '../../features/island/ActivityProvider.jsx';

export default function WorkspaceSection() {
  const { section } = useParams();
  const { role, data, base, preview, theme, changeTheme } = useOutletContext();
  const { admin } = useIslandActivities();
  const [search] = useSearchParams();
  const config = (role === 'intern' ? internNav : adminNav).find((item) => item.path === section);
  if (!config) return <GlassCard className="secondary-panel"><h1>Page not found</h1><Link className="text-link" to={base}>Back to dashboard</Link></GlassCard>;

  if (section === 'assessments' && !preview) return <Assessments />;
  if (section === 'interns' && role === 'admin' && !preview) return <Interns />;
  if (section === 'departments' && role === 'admin' && !preview) return <Departments />;
  if (section === 'departments' && role === 'admin') {
    const all = admin.snapshot?.departments || [];
    const selected = search.get('department');
    const departments = selected === null ? all : all.filter((d) => String(d.id) === selected);
    return <section className="secondary-page">
      <Link className="text-link" to={base}><ArrowLeft size={17} aria-hidden="true" /> Dashboard</Link>
      <h1>Departments</h1>
      <GlassCard className="secondary-panel">
        {selected !== null && <Link className="text-link" to={base + '/departments'}>All departments</Link>}
        {preview && <p className="detail-note">Design preview · Sample data</p>}
        {admin.status === 'stale' && <p role="status">Account data may be outdated. <button className="text-link" onClick={admin.refresh}>Retry</button></p>}
        <ul className="detail-list">{departments.map((d) => <li key={d.id}><div><strong>{d.name}</strong><span>{d.active_interns} enabled accounts{!d.is_active ? ' · Inactive department' : ''}</span></div><span>{d.total_interns} interns</span></li>)}</ul>
        {!departments.length && <p>{admin.snapshot ? 'No matching departments.' : 'Department data unavailable.'}</p>}
        {!preview && <p className="detail-note">Account counts are read-only. Department management controls arrive in Phase 2.</p>}
      </GlassCard>
    </section>;
  }

  if (section === 'settings') return <section className="secondary-page">
    <Link className="text-link" to={base}><ArrowLeft size={17} aria-hidden="true" /> Dashboard</Link>
    <h1>Settings</h1>
    <GlassCard className="secondary-panel">
      <h2>Appearance</h2>
      <div className="appearance-options" role="group" aria-label="Workspace appearance">
        <button type="button" aria-pressed={theme === 'light'} onClick={() => changeTheme('light')}>Ocean Light</button>
        <button type="button" aria-pressed={theme === 'dark'} onClick={() => changeTheme('dark')}>Ocean Dark</button>
      </div>
      {!preview && <div className="island-section"><h2>Account security</h2><p>{data.user.email}</p><Link className="ocean-button" to="/change-password">Change password</Link></div>}
    </GlassCard>
  </section>;

  if (!preview) return <section className="secondary-page">
    <Link className="text-link" to={base}><ArrowLeft size={17} aria-hidden="true" /> Dashboard</Link>
    <h1>{config.title}</h1>
    <GlassCard className="secondary-panel">
      {section === 'profile' ? <><h2>{data.name}</h2><p>{data.user.email}</p><p>{data.department} · Intern</p>
          {data.user.intern_profile && <dl className="profile-fields">
            <dt>Joining date</dt><dd>{data.user.intern_profile.joining_date}</dd><dt>End date</dt><dd>{data.user.intern_profile.end_date}</dd>
            <dt>Duration</dt><dd>{data.user.intern_profile.duration}</dd>
            <dt>Calendar day</dt><dd>{data.user.intern_profile.current_day} / {data.user.intern_profile.total_days}</dd>
            <dt>Completed days</dt><dd>{data.user.intern_profile.completed_days}</dd><dt>Remaining days</dt><dd>{data.user.intern_profile.remaining_days}</dd>
            <dt>Internship status</dt><dd>{data.user.intern_profile.internship_status}</dd>
            <dt>Calendar progress</dt><dd>{data.user.intern_profile.progress_percentage}%</dd>
          </dl>}{data.user.intern_profile&&<><ProgressBar value={data.user.intern_profile.progress_percentage} label="Calendar progress"/><Link className="text-link" to={base+"/assessments"}>View assessment calendar</Link></>}</> :
        <p>This workspace section will be connected in its feature phase.</p>}
    </GlassCard>
  </section>;

  const intern = role === 'intern';
  const supported = intern && ['tasks', 'work-hours', 'assessments', 'profile'].includes(section);

  return (
    <section className="secondary-page">
      <Link className="text-link" to={base}><ArrowLeft size={17} aria-hidden="true" /> Dashboard</Link>
      <h1>{config.title}</h1>
      <GlassCard className="secondary-panel">
        {!supported && <p>This workspace section will be connected to the backend in its feature phase.</p>}
        {intern && section === 'tasks' && <ul className="detail-list">{data.tasks.map((task) =>
          <li key={task.id}><div><strong>{task.title}</strong><span>{task.period}</span></div><span className="status-chip">{task.status}</span></li>)}</ul>}
        {intern && section === 'work-hours' && <>
          <h2>Today's productive hours</h2><p className="large-metric">{data.work.hours} / {data.work.target} h</p>
          <ProgressBar value={percentage(data.work.hours, data.work.target)} label="Today's productive hours" />
          <p className="detail-note">Start, lunch and sign-out controls will be enabled when server-authoritative time tracking is implemented.</p>
        </>}
        {intern && section === 'assessments' && <>
          <h2>{data.next.title}</h2><p>{data.next.milestone} · {data.next.timing}</p>
          <p className="detail-note">Assessment scheduling and Meriton AI launching will be connected in the assessment module.</p>
        </>}
        {intern && section === 'profile' && <><h2>{data.name}</h2><p>{data.department} · Intern</p><p className="detail-note">This is a fictional account for the design preview.</p></>}
      </GlassCard>
    </section>
  );
}
