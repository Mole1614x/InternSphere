import { useState } from 'react';
import { Link,useOutletContext,useSearchParams } from 'react-router-dom';
import { CalendarDays } from 'lucide-react';
import GlassCard from '../../components/ocean/GlassCard.jsx';
import { Heading, FeedState, Pagination, query, useManagementFeed } from './shared.jsx';

export function assessmentTiming(item) {
  if(item.status==='completed') return 'Completed';
  if(item.days_until===0) return 'Due today';
  if(item.days_until<0) return Math.abs(item.days_until)+' days overdue';
  return 'In '+item.days_until+' '+(item.days_until===1?'day':'days');
}
export function friendlyDate(date) { return new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(date+'T00:00:00Z')); }
export function nextDisplay(item) {
  if(!item)return null;
  return { title:'Meriton AI – Assessment '+String(item.sequence).padStart(2,'0'),milestone:'Day '+item.milestone_day+' · '+friendlyDate(item.scheduled_date),timing:assessmentTiming(item),...item };
}

export default function Assessments() {
  const {base,role,preview}=useOutletContext();
  const [params,setParams]=useSearchParams();
  const [department,setDepartment]=useState(''),[status,setStatus]=useState(''),[from,setFrom]=useState(''),[to,setTo]=useState(''),[page,setPage]=useState(1),[version,setVersion]=useState(0);
  const isAdmin=role==='admin';
  const filterIntern=params.get('intern');
  const departments=useManagementFeed(isAdmin?query('/api/v1/admin/departments',{page_size:100}):null);
  const feed=useManagementFeed(isAdmin?query('/api/v1/admin/assessments',{department_id:department,intern_user_id:filterIntern,status,date_from:from,date_to:to,page,page_size:20}):'/api/v1/intern/assessments',version);
  const list=isAdmin?feed:{...feed,data:feed.data?{items:feed.data,total:feed.data.length,page:1,page_size:feed.data.length||1}:null};
  const setFilter=(setter)=>(e)=>{setter(e.target.value);setPage(1);};
  return <section className="secondary-page management-page">
    <Heading base={base} title={isAdmin?'Assessment schedules':'Assessment calendar'} subtitle="Mandatory Meriton AI milestones at 15-day intervals."/>
    {isAdmin&&<><div className="management-filters">
      <label>Department<select value={department} onChange={setFilter(setDepartment)}><option value="">All departments</option>{departments.data?.items?.map(d=><option value={d.id} key={d.id}>{d.name}</option>)}</select></label>
      <label>Status<select value={status} onChange={setFilter(setStatus)}><option value="">All statuses</option>{['upcoming','due','overdue','completed'].map(s=><option key={s} value={s}>{s[0].toUpperCase()+s.slice(1)}</option>)}</select></label>
      <label>From date<input type="date" value={from} onChange={setFilter(setFrom)}/></label><label>To date<input type="date" value={to} onChange={setFilter(setTo)}/></label>
    </div>{filterIntern&&<button className="text-link" onClick={()=>{setParams({});setPage(1);}}>Clear intern filter</button>}</>}
    <FeedState feed={list} retry={()=>setVersion(n=>n+1)} empty="No scheduled assessments match this view."/>
    <div className="assessment-list">{list.data?.items?.map(a=><GlassCard key={a.id} className="assessment-card">
      <div className="assessment-icon"><CalendarDays size={24}/></div>
      <div className="assessment-copy"><h2>Assessment {String(a.sequence).padStart(2,'0')}</h2><p>{friendlyDate(a.scheduled_date)} · Day {a.milestone_day}</p>{isAdmin&&<p><Link className="text-link" to={base+'/interns?q='+encodeURIComponent(a.intern_name)}>{a.intern_name}</Link> · {a.department_name}</p>}</div>
      <div className="assessment-state"><span className={'status-chip assessment-'+a.status}>{a.status[0].toUpperCase()+a.status.slice(1)}</span><small>{assessmentTiming(a)}</small></div>
    </GlassCard>)}</div>
    {isAdmin&&<Pagination data={list.data} page={page} setPage={setPage}/>}
    <p className="management-note">Assessment launching, results, and audited exceptions will be connected in Phase 5. {preview ? "This preview schedule uses fictional data." : "The displayed schedule is stored in PostgreSQL."}</p>
  </section>;
}
