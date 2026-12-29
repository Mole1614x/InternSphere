import { ArrowLeft } from 'lucide-react';
import { Link, useOutletContext, useParams } from 'react-router-dom';
import { internNav, adminNav } from '../../features/workspace/navigation.js';
import GlassCard from '../../components/ocean/GlassCard.jsx';
import ProgressBar from '../../components/ocean/ProgressBar.jsx';
import { percentage } from '../../features/workspace/progress.js';

export default function WorkspaceSection() {
  const { section } = useParams();
  const { role, data, base, preview } = useOutletContext();
  const config = (role === 'intern' ? internNav : adminNav).find((item) => item.path === section);
  if (!config) return <GlassCard className="secondary-panel"><h1>Page not found</h1><Link className="text-link" to={base}>Back to dashboard</Link></GlassCard>;

  if (!preview) return <section className="secondary-page">
    <Link className="text-link" to={base}><ArrowLeft size={17} aria-hidden="true" /> Dashboard</Link>
    <h1>{config.title}</h1>
    <GlassCard className="secondary-panel">
      {section === 'settings' ? <><h2>Account security</h2><p>{data.user.email}</p><Link className="ocean-button" to="/change-password">Change password</Link></> :
        section === 'profile' ? <><h2>{data.name}</h2><p>{data.user.email}</p><p>{data.department} · Intern</p>
          {data.user.intern_profile && <dl className="profile-fields">
            <dt>Joining date</dt><dd>{data.user.intern_profile.joining_date}</dd><dt>End date</dt><dd>{data.user.intern_profile.end_date}</dd>
            <dt>Duration</dt><dd>{data.user.intern_profile.duration}</dd>
          </dl>}</> :
        <p>This workspace section will be connected in its feature phase.</p>}
    </GlassCard>
  </section>;

  const intern = role === 'intern';
  const supported = intern && ['tasks', 'work-hours', 'assessments', 'profile'].includes(section)
    || !intern && section === 'departments';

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
        {!intern && section === 'departments' && <ul className="detail-list">{data.departments.map((d) => <li key={d.name}><strong>{d.name}</strong><span>{d.count} interns</span></li>)}</ul>}
      </GlassCard>
    </section>
  );
}
