import {lazy} from 'react';
const Analytics = lazy(() => import('../management/Analytics.jsx'));
const Notifications = lazy(() => import('../management/Notifications.jsx'));
const WorkHours = lazy(() => import('../management/WorkHours.jsx'));
const Attendance = lazy(() => import('../management/Attendance.jsx'));
const AdminWork = lazy(() => import('../management/AdminWork.jsx'));
const Tasks = lazy(() => import('../management/Tasks.jsx'));
const Departments = lazy(() => import('../management/Departments.jsx'));
const Interns = lazy(() => import('../management/Interns.jsx'));
const Projects = lazy(() => import('../management/Projects.jsx'));
const Assessments = lazy(() => import('../management/Assessments.jsx'));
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

  if (section === 'analytics' || section === 'performance') return <Analytics/>;
  if (section === 'notifications') return <Notifications/>;
  if (section === 'work-hours') return role==='admin'?<AdminWork/>:<WorkHours/>;
  if (section === 'attendance') return role==='admin'?<AdminWork attendance/>:<Attendance/>;
  if (section === 'tasks') return <Tasks />;
  if (section === 'projects') return <Projects />;
  if (section === 'assessments') return <Assessments />;
  if (section === 'interns' && role === 'admin') return <Interns />;
  if (section === 'departments' && role === 'admin') return <Departments />;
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
