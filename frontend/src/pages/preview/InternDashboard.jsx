import { ArrowRight, CalendarDays, Check, Clock3, Target, ChartNoAxesColumnIncreasing, Square } from 'lucide-react';
import { Link, useOutletContext } from 'react-router-dom';
import GlassCard from '../../components/ocean/GlassCard.jsx';
import ProgressBar from '../../components/ocean/ProgressBar.jsx';
import WorkspaceDate from '../../components/ocean/WorkspaceDate.jsx';
import { useIslandActivities } from '../../features/island/ActivityProvider.jsx';
import { useTaskActions } from '../management/taskActions.jsx';
import { nextDisplay } from '../../features/assessments/display.js';
import { Notice } from '../management/shared.jsx';
import WorkTimer, {WorkStats} from '../../components/ocean/WorkTimer.jsx';

function greeting() {
  const hour = new Date().getHours();
  return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
}

export default function InternDashboard() {
  const { data, base } = useOutletContext();
  const {tasks,assessments,projects}=useIslandActivities();
  const actions=useTaskActions();
  const todayTasks=tasks.snapshot?.today_tasks||[];
  const next=assessments.snapshot?nextDisplay(assessments.snapshot.next):data.next;
  const overdue=assessments.snapshot?.summary.overdue??data.overdueAssessments;
  const counts=tasks.snapshot?.today_summary;

  return (
    <>
      <header className="workspace-hero">
        <div>
          <p className="hero-greeting">{greeting()},</p>
          <h1>{data.name}!</h1>
          <p className="hero-meta">{data.department}<span aria-hidden="true"> · </span>Intern</p>
        </div>
        <WorkspaceDate date={data.organizationDate} timezone={data.timezone} currentWeek={data.currentWeek??Math.ceil((data.internship?.currentDay||0)/7)} totalWeeks={data.totalWeeks??Math.ceil((data.internship?.totalDays||0)/7)}/>
      </header>
      <div className="dashboard-panels">
        <GlassCard className="today-panel" aria-labelledby="today-heading">
          <div className="panel-heading">
            <Target aria-hidden="true" />
            <div><h2 id="today-heading">Today</h2><p>Your working hours and daily assignments.</p></div>
          </div>
          <div className="today-content">
            <GlassCard as="div" className="today-focus">
              <WorkTimer base={base}/>
              <ul className="today-tasks" aria-label="Today's tasks">
                {todayTasks.map(task => <li key={task.id} className={task.status === 'completed' ? 'task-complete' : ''}>
                  <button className="task-mark today-task-button" type="button" aria-label={task.status==='completed'?'Completed: '+task.title:'Complete '+task.title}
                    disabled={actions.busy||tasks.status!=='ready'||!['not_started','in_progress'].includes(task.status)}
                    onClick={()=>actions.perform('/api/v1/intern/tasks/'+task.id+'/status','PATCH',{version:task.version,status:'completed'},'Task completed')}>
                    {task.status==='completed'?<Check size={16}/>:<Square size={21} strokeWidth={1.6}/>}</button>
                  <span>{task.title} <small className="today-period">{task.period==='morning'?'Morning':'Evening'}{task.status==='blocked'?' · Blocked':task.status==='pending'?' · Pending':task.status==='in_progress'?' · In progress':''}</small></span><span className="sr-only">{task.status.replaceAll('_',' ')}</span>
                </li>)}
              </ul>
              {tasks.status==='loading'&&<p className="workspace-status">Loading assignments…</p>}
              {tasks.status==='stale'&&<p className="workspace-status">Task updates unavailable. <button className="text-link" onClick={tasks.refresh}>Retry</button></p>}
              {tasks.status==='ready'&&!todayTasks.length&&<p className="workspace-status">No assignments scheduled today.</p>}
              <Notice feedback={actions.feedback}/>
              {counts&&<div className="progress-label"><span>Today's tasks</span><strong>{counts.completed}/{counts.total-counts.cancelled}</strong></div>}
              {counts&&counts.total>counts.cancelled&&<ProgressBar value={counts.completion_percentage} label="Today’s task completion"/>}
              <Link className="text-link" to={`${base}/tasks`}>View tasks <ArrowRight size={16} aria-hidden="true" /></Link>
            </GlassCard>
            <div className="today-stats">
              <GlassCard className="stat-tile" as="div">
                <Clock3 aria-hidden="true" /><div><strong><WorkStats kind="hours"/></strong><span>Today's work</span></div>
              </GlassCard>
              <GlassCard className="stat-tile" as="div">
                <ChartNoAxesColumnIncreasing aria-hidden="true" /><div><strong><WorkStats kind="percentage"/></strong><span>Daily goal</span></div>
              </GlassCard>
            </div>
          </div>
        </GlassCard>
        <GlassCard className="next-panel" aria-labelledby="next-heading">
          <div className="panel-heading">
            <CalendarDays aria-hidden="true" />
            <div><h2 id="next-heading">Next up</h2><p>Your next mandatory assessment. <Link className="text-link" to={base+"/performance"}>My performance</Link></p></div>
          </div>
          <GlassCard as="div" className="next-detail">
            {next ? <><h3>{next.title}</h3>
            <p><CalendarDays aria-hidden="true" />{next.milestone}</p>
            <p><Clock3 aria-hidden="true" />{next.timing}</p></> : <p className="workspace-status">No outstanding assessment scheduled.</p>}
            {overdue>0&&<p className="assessment-overdue-text">{overdue} overdue assessment(s) · View calendar</p>}
            {projects.snapshot?.next&&<Link className="project-dashboard-link text-link" to={base+'/projects?assignment='+projects.snapshot.next.id}>Project: {projects.snapshot.next.title} · {projects.snapshot.next.deadline}</Link>}
            {assessments.status==='stale'&&<p className="workspace-status">Assessment updates unavailable. <button className="text-link" onClick={assessments.refresh}>Retry</button></p>}
            <Link className="ocean-button" to={`${base}/assessments${next?.id?'?assessment='+next.id:''}`}>{next?.can_launch?(next.status==='in_progress'?'Continue assessment':'Start assessment'):next?.can_sync?'Check evaluation':'View details'} <ArrowRight aria-hidden="true" size={19} /></Link>
          </GlassCard>
        </GlassCard>
      </div>
    </>
  );
}
