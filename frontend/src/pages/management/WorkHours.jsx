import {useState} from 'react';
import {Link,useOutletContext} from 'react-router-dom';
import GlassCard from '../../components/ocean/GlassCard.jsx';
import WorkTimer,{RedNumber} from '../../components/ocean/WorkTimer.jsx';
import {useIslandActivities} from '../../features/island/ActivityProvider.jsx';
import {duration,stateLabel,attendanceLabel} from '../../features/work/time.js';
import {Heading,FeedState,Pagination,query,useManagementFeed} from './shared.jsx';
export const dateAdd=(date,days)=>new Date(Date.parse(date+'T00:00:00Z')+days*86400000).toISOString().slice(0,10);
export const todayISO=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
export function stamp(value,timezone='Asia/Kolkata'){
  return value?new Date(value).toLocaleTimeString('en-IN',{timeZone:timezone,hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:true}):'—';
}
export function SessionList({sessions=[],timezone}){
  if(!sessions.length)return <p className="management-note">No work sessions recorded.</p>;
  return <div className="work-session-list">{sessions.map(s=><div className="work-session" key={s.id}>
    <div className="work-session-header"><strong>{stamp(s.check_in,timezone)} – {s.check_out?stamp(s.check_out,timezone):'Open'}</strong><span className="status-chip">{s.requires_attention?'Needs closure':stateLabel(s.status)}</span></div>
    <p>{duration(s.productive_seconds)} productive · {duration(s.break_seconds)} break</p>
    {s.breaks?.length>0&&<ul>{s.breaks.map(b=><li key={b.id}>Break · {stamp(b.started_at,timezone)} – {stamp(b.ended_at,timezone)} · {duration(b.duration_seconds)}</li>)}</ul>}
    {s.completion_reason&&<p className="management-note">{s.completion_reason}</p>}
  </div>)}</div>;
}
export default function WorkHours(){
  const {base}=useOutletContext(),{work}=useIslandActivities();
  const day=work.snapshot?.organization_date||todayISO();
  const [start,setStart]=useState(''),[end,setEnd]=useState(''),[page,setPage]=useState(1),[retry,setRetry]=useState(0);
  const feed=useManagementFeed(query('/api/v1/intern/work/history',{start:start||dateAdd(day,-6),end:end||day,page,page_size:14}),work.revision+retry,true);
  const summary=feed.data?.summary;
  return <section className="management-page">
    <Heading base={base} title="Work hours" subtitle="Manage your session, review productive time and breaks." action={<Link className="outline-button" to={base+'/attendance'}>Attendance calendar</Link>}/>
    <GlassCard className="management-form work-current-card"><h2>Current session</h2><WorkTimer base={base} detail/>
      {work.snapshot?.sessions?.length>0&&<details><summary>Today's session timeline</summary><SessionList sessions={work.snapshot.sessions} timezone={work.snapshot.timezone}/></details>}
    </GlassCard>
    <GlassCard className="management-form">
      <h2>Working history</h2>
      <div className="management-filters"><label>From<input type="date" value={start||dateAdd(day,-6)} onChange={e=>{setStart(e.target.value);setPage(1);}}/></label><label>To<input type="date" value={end||day} max={day} onChange={e=>{setEnd(e.target.value);setPage(1);}}/></label></div>
      {summary&&<div className="work-summary"><div><small>Period productive</small><strong><RedNumber value={duration(summary.productive_seconds)}/></strong></div><div><small>Total breaks</small><strong>{duration(summary.break_seconds)}</strong></div><div><small>Overtime</small><strong>{duration(summary.overtime_seconds)}</strong></div></div>}
      <FeedState feed={feed} retry={()=>setRetry(x=>x+1)} empty="No attendance or work history in this range."/>
      {feed.data?.items?.map(row=><details className="work-history-day" key={row.attendance_date}><summary><span>{row.attendance_date} · {attendanceLabel(row.attendance_status)}</span><strong>{duration(row.productive_seconds)}</strong></summary>
        <p>Target {duration(row.target_seconds)} · Shortfall {duration(row.remaining_seconds)} · Overtime {duration(row.overtime_seconds)}</p>
        <SessionList sessions={row.sessions} timezone={work.snapshot?.timezone}/>
        {row.correction_reason&&<p className="management-note">Administrative correction: {row.correction_reason}</p>}
      </details>)}
      <Pagination data={feed.data} page={page} setPage={setPage}/>
    </GlassCard>
  </section>;
}
