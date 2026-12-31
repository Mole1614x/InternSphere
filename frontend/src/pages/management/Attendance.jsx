import {useState} from 'react';
import {Link,useOutletContext} from 'react-router-dom';
import {ChevronLeft,ChevronRight} from 'lucide-react';
import GlassCard from '../../components/ocean/GlassCard.jsx';
import {useIslandActivities} from '../../features/island/ActivityProvider.jsx';
import {attendanceLabel,duration} from '../../features/work/time.js';
import {RedNumber} from '../../components/ocean/WorkTimer.jsx';
import {Heading,FeedState,query,useManagementFeed} from './shared.jsx';
import {todayISO} from '../../features/work/time.js';
export function monthShift(date,amount){
  const d=new Date(date.slice(0,7)+'-01T00:00:00Z');d.setUTCMonth(d.getUTCMonth()+amount);return d.toISOString().slice(0,10);
}
export function monthEnd(date){const d=new Date(monthShift(date,1)+'T00:00:00Z');d.setUTCDate(0);return d.toISOString().slice(0,10);}
export function AttendanceTotals({summary}){
  return summary&&<div className="work-summary"><div><small>Resolved attendance</small><strong><RedNumber value={summary.attendance_percentage==null?'—':summary.attendance_percentage+'%'}/></strong></div><div><small>Present</small><strong>{summary.present}</strong></div><div><small>Absent</small><strong>{summary.absent}</strong></div><div><small>On leave</small><strong>{summary.on_leave}</strong></div></div>;
}
export default function Attendance(){
  const {base}=useOutletContext(),{work}=useIslandActivities();
  const [month,setMonth]=useState(()=>monthShift(work.snapshot?.organization_date||todayISO(),0)),[selected,setSelected]=useState(null),[retry,setRetry]=useState(0);
  const feed=useManagementFeed(query('/api/v1/intern/attendance',{month}),work.revision+retry,true);
  const rows=feed.data?.items||[],byDate=new Map(rows.map(row=>[row.attendance_date,row]));
  const offset=(new Date(month+'T00:00:00Z').getUTCDay()+6)%7;
  const days=Number(monthEnd(month).slice(-2)),title=new Intl.DateTimeFormat('en-GB',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(month+'T00:00:00Z'));
  const daily=useManagementFeed(selected?'/api/v1/intern/analytics/attendance/'+selected:null,work.revision+retry);
  const detail=daily.data||byDate.get(selected);
  return <section className="management-page">
    <Heading base={base} title="Attendance" subtitle="Your date-wise attendance and monthly performance." action={<Link className="outline-button" to={base+'/work-hours'}>Work history</Link>}/>
    <GlassCard className="management-form">
      <div className="work-calendar-heading"><button className="outline-button" aria-label="Previous month" onClick={()=>{setMonth(monthShift(month,-1));setSelected(null);}}><ChevronLeft size={18}/></button><h2>{title}</h2><button className="outline-button" aria-label="Next month" onClick={()=>{setMonth(monthShift(month,1));setSelected(null);}}><ChevronRight size={18}/></button></div>
      <AttendanceTotals summary={feed.data?.summary}/>
      <div className="work-calendar" aria-label="Monthly attendance calendar">
        {['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(d=><span className="work-calendar-weekday" key={d}>{d}</span>)}
        {Array.from({length:offset},(_,i)=><span key={'gap'+i}/>)}
        {Array.from({length:days},(_,i)=>{
          const date=month.slice(0,8)+String(i+1).padStart(2,'0'),row=byDate.get(date);
          return <button key={date} className={'work-calendar-day attendance-'+(row?.attendance_status||'outside')} type="button" aria-label={date+' '+attendanceLabel(row?.attendance_status)} aria-pressed={date===selected} disabled={!row} onClick={()=>setSelected(date)}><strong>{i+1}</strong><small>{row?attendanceLabel(row.attendance_status):'—'}</small></button>;
        })}
      </div>
      <div className="work-calendar-legend">{['present','absent','on_leave','non_working','unmarked','future'].map(s=><span key={s} className={'attendance-'+s}>{attendanceLabel(s)}</span>)}</div>
      <FeedState feed={feed} retry={()=>setRetry(r=>r+1)} empty="No internship attendance dates in this month."/>
      {detail&&<div className="work-calendar-detail"><h3>{detail.attendance_date} · {attendanceLabel(detail.attendance_status)}</h3><p>{duration(detail.productive_seconds)} productive · {duration(detail.break_seconds)} break</p><p>Target {duration(detail.target_seconds)} · {detail.final?'Past day':'Not final'}</p>{detail.correction_reason&&<p>Administrative correction: {detail.correction_reason}</p>}{detail.sessions?.map(s=><p key={s.id}>{new Date(s.check_in).toLocaleString()} → {s.check_out?new Date(s.check_out).toLocaleString():'Ongoing'} · {duration(s.productive_seconds)} productive</p>)}</div>}
      <p className="management-note">Attendance percentage = present ÷ (present + absent). Leave, non-working, unresolved and future dates are excluded; missing records are not absences.</p>
    </GlassCard>
  </section>;
}
