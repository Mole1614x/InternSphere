import { ArrowRight, UsersRound, CalendarCheck, ListTodo, Building2 } from 'lucide-react';
import { Link, useOutletContext } from 'react-router-dom';
import GlassCard from '../../components/ocean/GlassCard.jsx';
import ProgressBar from '../../components/ocean/ProgressBar.jsx';
import LiveClock from '../../components/ocean/LiveClock.jsx';
import { percentage } from '../../features/workspace/progress.js';

export default function AdminDashboard() {
  const { data, base } = useOutletContext();
  const total = data.departments.reduce((n, d) => n + d.count, 0);
  const summaries = [
    { label: 'Total interns', value: total, icon: UsersRound },
    { label: 'Present today', value: Math.round(percentage(data.present, total)) + '%', icon: CalendarCheck },
    { label: 'Tasks completed', value: `${data.completedTasks} / ${data.assignedTasks}`, icon: ListTodo },
  ];
  return (
    <>
      <header className="workspace-hero">
        <div><p className="hero-greeting">Welcome,</p><h1>Administrator</h1><p className="hero-meta">Internship management</p></div>
        <LiveClock />
      </header>
      <div className="admin-summary">
        {summaries.map(({ label, value, icon: Icon }) =>
          <GlassCard className="admin-stat" key={label}><Icon aria-hidden="true" /><div><span>{label}</span><strong>{value}</strong></div></GlassCard>)}
      </div>
      <div className="dashboard-panels admin-panels">
        <GlassCard aria-labelledby="dept-heading" className="department-panel">
          <div className="panel-heading"><Building2 aria-hidden="true" /><div><h2 id="dept-heading">Departments</h2><p>{total} interns across {data.departments.length} departments.</p></div></div>
          <div className="department-list">
            {data.departments.map((d) => <div key={d.name} className="department-row">
              <div className="progress-label"><span>{d.name}</span><strong>{d.count}</strong></div>
              <ProgressBar value={percentage(d.count, total)} label={`${d.name} share of interns`} />
            </div>)}
          </div>
          <Link className="text-link" to={`${base}/departments`}>View departments <ArrowRight size={16} aria-hidden="true" /></Link>
        </GlassCard>
        <GlassCard className="next-panel" aria-labelledby="action-heading">
          <div className="panel-heading"><ListTodo aria-hidden="true" /><div><h2 id="action-heading">Needs attention</h2><p>Upcoming work and reviews.</p></div></div>
          <div className="action-list">{data.actions.map((action) =>
            <Link key={action.title} to={`${base}/${action.destination}`} className="glass-card action-row">
              <div><strong>{action.count}</strong><span>{action.title}</span></div><ArrowRight size={19} aria-hidden="true" />
            </Link>
          )}</div>
        </GlassCard>
      </div>
    </>
  );
}
