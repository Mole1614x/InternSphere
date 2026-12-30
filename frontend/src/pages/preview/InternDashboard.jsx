import { ArrowRight, CalendarDays, Check, Clock3, Target, ChartNoAxesColumnIncreasing, Square } from 'lucide-react';
import { Link, useOutletContext } from 'react-router-dom';
import GlassCard from '../../components/ocean/GlassCard.jsx';
import ProgressBar from '../../components/ocean/ProgressBar.jsx';
import WorkspaceDate from '../../components/ocean/WorkspaceDate.jsx';
import { percentage } from '../../features/workspace/progress.js';

function greeting() {
  const hour = new Date().getHours();
  return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
}

export default function InternDashboard() {
  const { data, base } = useOutletContext();
  const progress = data.work ? percentage(data.work.hours, data.work.target) : null;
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
              <div className="progress-label"><Link to={`${base}/work-hours`}>Working hours</Link><span><strong>{data.work?.hours ?? '—'}</strong> / {data.work?.target ?? 8} h</span></div>
              {data.work ? <ProgressBar value={progress} label="Daily productive working hours" /> : <p className="workspace-status">Work tracking is not connected yet.</p>}
              <ul className="today-tasks" aria-label="Today's tasks">
                {(data.tasks || []).map((task) => <li key={task.id} className={task.status === 'Completed' ? 'task-complete' : ''}>
                  <span className="task-mark" aria-hidden="true">{task.status === 'Completed' ? <Check size={16} /> : <Square size={21} strokeWidth={1.6} />}</span>
                  <span>{task.title}</span><span className="sr-only">{task.status}</span>
                </li>)}
              </ul>
              {!data.tasks && <p className="workspace-status">Task assignments are not connected yet.</p>}
              <Link className="text-link" to={`${base}/tasks`}>View tasks <ArrowRight size={16} aria-hidden="true" /></Link>
            </GlassCard>
            <div className="today-stats">
              <GlassCard className="stat-tile" as="div">
                <Clock3 aria-hidden="true" /><div><strong>{data.work?.hours ?? '—'} h</strong><span>Today's work</span></div>
              </GlassCard>
              <GlassCard className="stat-tile" as="div">
                <ChartNoAxesColumnIncreasing aria-hidden="true" /><div><strong>{progress === null ? '—' : Math.round(progress) + '%'}</strong><span>Daily goal</span></div>
              </GlassCard>
            </div>
          </div>
        </GlassCard>
        <GlassCard className="next-panel" aria-labelledby="next-heading">
          <div className="panel-heading">
            <CalendarDays aria-hidden="true" />
            <div><h2 id="next-heading">Next up</h2><p>Your next mandatory assessment.</p></div>
          </div>
          <GlassCard as="div" className="next-detail">
            {data.next ? <><h3>{data.next.title}</h3>
            <p><CalendarDays aria-hidden="true" />{data.next.milestone}</p>
            <p><Clock3 aria-hidden="true" />{data.next.timing}</p></> : <p className="workspace-status">No outstanding assessment scheduled.</p>}
            {data.overdueAssessments>0&&<p className="assessment-overdue-text">{data.overdueAssessments} overdue assessment(s) · View calendar</p>}
            <Link className="ocean-button" to={`${base}/assessments`}>View details <ArrowRight aria-hidden="true" size={19} /></Link>
          </GlassCard>
        </GlassCard>
      </div>
    </>
  );
}
