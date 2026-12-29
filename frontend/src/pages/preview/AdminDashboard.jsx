import { useEffect, useState } from 'react';
import { useAuth } from '../../features/auth/AuthProvider.jsx';
import { ArrowRight, UsersRound, CalendarCheck, ListTodo, Building2 } from 'lucide-react';
import { Link, useOutletContext } from 'react-router-dom';
import GlassCard from '../../components/ocean/GlassCard.jsx';
import ProgressBar from '../../components/ocean/ProgressBar.jsx';
import LiveClock from '../../components/ocean/LiveClock.jsx';
import { percentage } from '../../features/workspace/progress.js';

export default function AdminDashboard() {
  const { data, base, preview } = useOutletContext();
  const { request } = useAuth();
  const [summary, setSummary] = useState(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (preview) return;
    const controller = new AbortController();
    setFailed(false);
    request('/api/v1/admin/summary', { signal: controller.signal }).then(({ data }) => {
      if (!controller.signal.aborted) setSummary(data);
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [preview, request, attempt]);
  const total = (data.departments || []).reduce((n, d) => n + d.count, 0);
  const summaries = preview ? [
    { label: 'Total interns', value: total, icon: UsersRound },
    { label: 'Present today', value: Math.round(percentage(data.present, total)) + '%', icon: CalendarCheck },
    { label: 'Tasks completed', value: `${data.completedTasks} / ${data.assignedTasks}`, icon: ListTodo },
  ] : [
    { label: 'Total interns', value: summary?.total_interns ?? '—', icon: UsersRound },
    { label: 'Active accounts', value: summary?.active_interns ?? '—', icon: CalendarCheck },
    { label: 'Inactive accounts', value: summary?.inactive_interns ?? '—', icon: ListTodo },
  ];
  return (
    <>
      <header className="workspace-hero">
        <div><p className="hero-greeting">Welcome,</p><h1>{preview ? 'Administrator' : data.name}</h1><p className="hero-meta">Internship management</p></div>
        <LiveClock />
      </header>
      {!preview && !summary && (failed ? <p role="alert" className="workspace-status">Unable to load account totals. <button className="text-link" onClick={() => setAttempt((n) => n + 1)}>Retry</button></p> : <p role="status" className="workspace-status">Loading account totals…</p>)}
      <div className="admin-summary">
        {summaries.map(({ label, value, icon: Icon }) =>
          <GlassCard className="admin-stat" key={label}><Icon aria-hidden="true" /><div><span>{label}</span><strong>{value}</strong></div></GlassCard>)}
      </div>
      <div className="dashboard-panels admin-panels">
        <GlassCard aria-labelledby="dept-heading" className="department-panel">
          <div className="panel-heading"><Building2 aria-hidden="true" /><div><h2 id="dept-heading">Departments</h2><p>{preview ? `${total} interns across ${data.departments.length} departments.` : 'Department statistics will be available after department management is connected.'}</p></div></div>
          <div className="department-list">
            {(data.departments || []).map((d) => <div key={d.name} className="department-row">
              <div className="progress-label"><span>{d.name}</span><strong>{d.count}</strong></div>
              <ProgressBar value={percentage(d.count, total)} label={`${d.name} share of interns`} />
            </div>)}
          </div>
          <Link className="text-link" to={`${base}/departments`}>View departments <ArrowRight size={16} aria-hidden="true" /></Link>
        </GlassCard>
        <GlassCard className="next-panel" aria-labelledby="action-heading">
          <div className="panel-heading"><ListTodo aria-hidden="true" /><div><h2 id="action-heading">Needs attention</h2><p>Upcoming work and reviews.</p></div></div>
          <div className="action-list">{!preview && <p className="workspace-status">Work and review modules are not connected yet.</p>}{(data.actions || []).map((action) =>
            <Link key={action.title} to={`${base}/${action.destination}`} className="glass-card action-row">
              <div><strong>{action.count}</strong><span>{action.title}</span></div><ArrowRight size={19} aria-hidden="true" />
            </Link>
          )}</div>
        </GlassCard>
      </div>
    </>
  );
}
