import { useIslandActivities } from '../../features/island/ActivityProvider.jsx';
import { ArrowRight, UsersRound, CalendarCheck, ListTodo, Building2 } from 'lucide-react';
import { Link, useOutletContext } from 'react-router-dom';
import GlassCard from '../../components/ocean/GlassCard.jsx';
import ProgressBar from '../../components/ocean/ProgressBar.jsx';
import WorkspaceDate from '../../components/ocean/WorkspaceDate.jsx';
import { percentage } from '../../features/workspace/progress.js';

export default function AdminDashboard() {
  const { data, base, preview } = useOutletContext();
  const { admin, tasks, work, assessments, projects } = useIslandActivities();
  const summary = admin.snapshot;
  const taskSummary=tasks.snapshot?.summary;
  const departments = (summary?.departments || []).map((d) => ({ name: d.name, count: d.total_interns }));
  const total = summary?.total_interns ?? 0;
  const summaries = preview ? [
    { label: 'Total interns', value: total, icon: UsersRound },
    { label: 'Active accounts', value: summary?.active_interns ?? '—', icon: CalendarCheck },
    { label: 'Inactive accounts', value: summary?.inactive_interns ?? '—', icon: ListTodo },
  ] : [
    { label: 'Total interns', value: summary?.total_interns ?? '—', icon: UsersRound },
    { label: 'Active accounts', value: summary?.active_interns ?? '—', icon: CalendarCheck },
    { label: 'Inactive accounts', value: summary?.inactive_interns ?? '—', icon: ListTodo },
  ];
  return (
    <>
      <header className="workspace-hero">
        <div><p className="hero-greeting">Welcome,</p><h1>{preview ? 'Administrator' : data.name}</h1><p className="hero-meta">Internship management</p></div>
        <WorkspaceDate date={summary?.organization_date} timezone={summary?.organization_timezone}/>
      </header>
      {!preview && admin.status === 'stale' && <p role="status" className="workspace-status">{summary ? 'Showing last known account totals.' : 'Unable to load account totals.'} <button className="text-link" onClick={admin.refresh}>Retry</button></p>}
      {!preview && !summary && admin.status === 'loading' && <p role="status" className="workspace-status">Loading account totals…</p>}
      <div className="admin-summary">
        {summaries.map(({ label, value, icon: Icon }) =>
          <GlassCard className="admin-stat" key={label}><Icon aria-hidden="true" /><div><span>{label}</span><strong>{value}</strong></div></GlassCard>)}
      </div>
      <div className="dashboard-panels admin-panels">
        <GlassCard aria-labelledby="dept-heading" className="department-panel">
          <div className="panel-heading"><Building2 aria-hidden="true" /><div><h2 id="dept-heading">Departments</h2><p>{summary ? `${departments.reduce((n,d) => n + d.count,0)} assigned interns across ${departments.length} departments.` : 'Department statistics unavailable.'}</p></div></div>
          <div className="department-list">
            {departments.map((d) => <div key={d.name} className="department-row">
              <div className="progress-label"><span>{d.name}</span><strong>{d.count}</strong></div>
              <ProgressBar value={percentage(d.count, total)} label={`${d.name} share of interns`} />
            </div>)}
          </div>
          <Link className="text-link" to={`${base}/departments`}>View departments <ArrowRight size={16} aria-hidden="true" /></Link>
        </GlassCard>
        <GlassCard className="next-panel" aria-labelledby="action-heading">
          <div className="panel-heading"><ListTodo aria-hidden="true" /><div><h2 id="action-heading">Needs attention</h2><p>Work activity, assignments and assessments. <Link className="text-link" to={base+"/analytics"}>View analytics</Link></p></div></div>
          <div className="action-list">
          {work.snapshot&&<Link className="glass-card action-row" to={base+'/work-hours'}><div><strong>{work.snapshot.active} working · {work.snapshot.on_break} on break</strong><span>{work.snapshot.attention} sessions need review · {work.snapshot.targets_met} targets met · {work.snapshot.attendance?.unmarked??0} unmarked</span></div><ArrowRight size={19}/></Link>}
          {work.status==='stale'&&<p className="workspace-status">Work updates unavailable. <button className="text-link" onClick={work.refresh}>Retry</button></p>}
          {taskSummary&&<div><div className="progress-label"><span>Task completion</span><strong>{taskSummary.completed}/{taskSummary.total-taskSummary.cancelled}</strong></div><ProgressBar value={taskSummary.completion_percentage} label="Organization task completion"/><p className="workspace-status">{taskSummary.total} assigned · {taskSummary.pending} open · {taskSummary.pending_status} pending · {taskSummary.cancelled} cancelled</p></div>}
          {tasks.status==='stale'&&<p className="workspace-status">Task data unavailable. <button className="text-link" onClick={tasks.refresh}>Retry</button></p>}
          {taskSummary&&<><Link className="glass-card action-row" to={base+'/tasks?status=blocked'}><div><strong>{taskSummary.blocked}</strong><span>Blocked tasks</span></div><ArrowRight size={19}/></Link><Link className="glass-card action-row" to={base+'/tasks?overdue=true'}><div><strong>{taskSummary.overdue}</strong><span>Overdue tasks</span></div><ArrowRight size={19}/></Link></>}
{!preview && summary && <p className="workspace-status">{summary.ongoing_internships??0} ongoing · {summary.upcoming_internships??0} upcoming · {summary.completed_internships??0} completed internships</p>}{assessments.status==='stale'&&<p className="workspace-status">Assessment updates unavailable. <button className="text-link" onClick={assessments.refresh}>Retry</button></p>}
          {projects.snapshot?.summary.total>0&&<Link className="glass-card action-row" to={base+"/projects?tab=assignments"}><div><strong>{projects.snapshot.summary.pending_reviews} pending project reviews</strong><span>{projects.snapshot.summary.overdue} overdue assignments</span></div><ArrowRight size={19}/></Link>}
          {(assessments.snapshot ? [
            {title:'Upcoming assessments',count:assessments.snapshot.summary.upcoming,destination:'assessments?status=upcoming'},
            {title:'Assessments due today',count:assessments.snapshot.summary.due,destination:'assessments?status=due'},
            {title:'Overdue assessments',count:assessments.snapshot.summary.overdue,destination:'assessments?status=overdue'},
            {title:'Awaiting evaluation',count:assessments.snapshot.summary.submitted+assessments.snapshot.summary.evaluation_pending,destination:'assessments?evaluation_status=awaiting'},
            {title:'Assessment sync failures',count:assessments.snapshot.summary.sync_failed,destination:'assessments?sync_status=failed'},
          ] : []).map((action) =>
            <Link key={action.title} to={`${base}/${action.destination}`} className="glass-card action-row">
              <div><strong>{action.count}</strong><span>{action.title}</span></div><ArrowRight size={19} aria-hidden="true" />
            </Link>
          )}</div>
        </GlassCard>
      </div>
    </>
  );
}
