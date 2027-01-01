import {useState,lazy,Suspense} from 'react';
const HoursChart=lazy(()=>import('./HoursChart.jsx'));
import {Link,useOutletContext} from 'react-router-dom';
import GlassCard from '../../components/ocean/GlassCard.jsx';
import {Heading,query,useManagementFeed,useManagementRequest,Notice} from './shared.jsx';
import {useIslandActivities} from '../../features/island/ActivityProvider.jsx';
import {RedNumber} from '../../components/ocean/WorkTimer.jsx';
import {duration} from '../../features/work/time.js';
import {todayISO} from '../../features/work/time.js';

const pct=v=>v==null?'—':v+'%';
const label=s=>String(s??'—').replaceAll('_',' ');
const hours=n=>n==null?'—':(n/3600).toFixed(1)+' h';
const kinds=['attendance','work','tasks','assessments','projects','intern','department','completion'];
const states={attendance_status:['present','absent','on_leave','non_working','unmarked','future'],task_status:['not_started','in_progress','pending','blocked','completed'],
  assessment_status:['upcoming','pending','overdue','in_progress','submitted','evaluation_pending','completed','bypassed','rescheduled'],
  project_status:['assigned','draft','submitted','under_review','revision_required','approved']};
function Metric({title,value,note}){return <div className="analytics-metric"><small>{title}</small><strong>{value==='—'?value:<RedNumber value={String(value)}/>}</strong><span>{note}</span></div>}
function Select({title,value,change,options}){return <label>{title}<select aria-label={title} value={value||''} onChange={e=>change(e.target.value)}>{options.map(o=><option value={o[0]} key={o[0]}>{o[1]}</option>)}</select></label>}
const PAGE_SIZE=20;
function DataTable({rows,columns,total,page:serverPage,onPageChange,loading=false,error='',onRetry}){
  const [localPage,setLocalPage]=useState(0),remote=typeof total==='number';
  const count=remote?total:rows.length,pages=Math.max(1,Math.ceil(count/PAGE_SIZE)),p=Math.min(remote?serverPage:localPage,pages-1);
  const visible=remote?rows:rows.slice(p*PAGE_SIZE,(p+1)*PAGE_SIZE),change=remote?onPageChange:setLocalPage;
  return <>{loading?<p role="status">Loading activity records…</p>:error?<p role="alert" className="management-error">{error} <button className="text-link" onClick={onRetry}>Retry</button></p>:visible.length?<div className="analytics-table-scroll"><table className="analytics-table"><thead><tr>{columns.map((c,i)=><th key={i} scope="col">{c[1]}</th>)}</tr></thead><tbody>{visible.map((r,i)=><tr key={r.id??i}>{columns.map(([key,title,format],i)=><td key={i}>{format?format(r[key],r):label(r[key])}</td>)}</tr>)}</tbody></table></div>:<p className="management-note">No records in this period.</p>}
    {count>0&&<div className="management-pagination"><span>{count} records · Page {p+1} of {pages}</span><div><button className="outline-button" disabled={!p||loading} onClick={()=>change(p-1)}>Previous</button><button className="outline-button" disabled={p>=pages-1||loading} onClick={()=>change(p+1)}>Next</button></div></div>}
  </>;
}
function Trend({rows}){
  const chart=rows.map(r=>({date:r.date,productive:r.attendance.productive_seconds/3600,target:r.attendance.target_seconds/3600}));
  return <GlassCard className="management-form"><h2>Productive hours and target</h2>{rows.length?<><div className="analytics-legend"><span><i/> Productive time</span><span><i/> Target</span></div>
    <div className="analytics-chart-scroll" role="group" aria-label="Working hours by reporting period" style={{overflowX:'auto'}}>
      <Suspense fallback={<p role="status">Loading chart…</p>}><HoursChart chart={chart}/></Suspense>
    </div><details><summary>Period totals and completion trends</summary><DataTable rows={rows} columns={[["date","Period start"],["attendance","Work",a=>hours(a.productive_seconds)],["attendance","Target",a=>hours(a.target_seconds)],["tasks","Tasks",a=>pct(a.completion_percentage)],["assessments","Assessments",a=>pct(a.completion_percentage)],["assessments","Avg score",a=>pct(a.average_percentage)],["projects","Projects",a=>pct(a.completion_percentage)]]}/></details></>:<p>No historical data in this period.</p>}</GlassCard>
}
export default function Analytics(){
  const {role,base,preview}=useOutletContext(),admin=role==='admin';const {scope,publish}=useIslandActivities(),request=useManagementRequest();
  const today=todayISO(),[draft,setDraft]=useState({start:today.slice(0,7)+'-01',end:today,period:'week'}),[filters,setFilters]=useState(draft),[rev,setRev]=useState(0);
  const [kind,setKind]=useState(admin?'department':'intern'),[format,setFormat]=useState('csv'),[busy,setBusy]=useState(false),[feedback,setFeedback]=useState(null),[tab,setTab]=useState('attendance');
  const [recordPage,setRecordPage]=useState(0),[recordRev,setRecordRev]=useState(0);
  const root='/api/v1/'+role+'/analytics',path=query(root,{...filters,record_page_size:PAGE_SIZE}),feed=useManagementFeed(path,rev),data=feed.data;
  const paged=Boolean(data?.record_totals),needsPage=paged&&recordPage>0;
  const recordFeed=useManagementFeed(needsPage?query(root,{...filters,record_kind:tab,record_page_size:PAGE_SIZE,record_page:recordPage+1}):null,recordRev);
  const recordRows=needsPage?(recordFeed.data?.items||[]):(data?.records?.[tab]||[]);
  const durations=useManagementFeed(admin?'/api/v1/admin/internship-durations':null);
  const departments=useManagementFeed(admin?'/api/v1/admin/departments?page_size=100':null);
  const interns=useManagementFeed(admin?query('/api/v1/admin/interns',{department_id:draft.department_id,page_size:100}):null);
  const change=(k,v)=>setDraft(d=>({...d,[k]:v,...(k==='department_id'?{intern_user_id:''}:{})}));
  const [selected,setSelected]=useState(null);
  const detail=useManagementFeed(selected?(admin?root+'/attendance/'+selected.intern_user_id+'/'+selected.attendance_date:root+'/attendance/'+selected.attendance_date):null);
  async function download(){
    if(busy)return;setBusy(true);setFeedback(null);const id='report:'+crypto.randomUUID();
    try{
      let blob;
      if(preview){const res=await request(query(root+'/report',{...filters,kind,format}));blob=res.data;}
      else {const r=await fetch(query(root+'/report',{...filters,kind,format}),{credentials:'same-origin',cache:'no-store',redirect:'error'});if(!r.ok){const msg=await r.json().catch(()=>null);throw Error(typeof msg?.detail==='string'?msg.detail:'Report unavailable.');}blob=await r.blob();}
      if(!(blob instanceof Blob))throw Error('Report unavailable.');
      const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='intersphere-'+kind+'-'+filters.start+'.'+format;a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);
      setFeedback({message:'Report generated',error:false});publish({scope,role,id,source:'reports',type:'success',priority:2,tone:'green',title:'Report generated',route:admin?'analytics':'performance',expiresAt:Date.now()+6000,dismissible:true});
    }catch(e){setFeedback({message:e.message,error:true});}finally{setBusy(false);}
  }
  const s=data?.summary,profile=data?.profiles?.length===1?data.profiles[0]:null;
  return <section className="secondary-page management-page analytics-page"><Heading base={base} title={admin?'Analytics':'My Performance'} subtitle="Review measured internship activity and export the selected period."/>
    <GlassCard className="management-form"><form onSubmit={e=>{e.preventDefault();setSelected(null);setRecordPage(0);setFilters({...draft});setRev(n=>n+1);}}>
      <div className="management-fields analytics-filters"><label>Start date<input required type="date" value={draft.start} onChange={e=>change('start',e.target.value)}/></label><label>End date<input required type="date" min={draft.start} value={draft.end} onChange={e=>change('end',e.target.value)}/></label>
        <Select title="Group by" value={draft.period} change={v=>change('period',v)} options={['day','week','month'].map(v=>[v,label(v)])}/>
        {admin&&<><Select title="Department" value={draft.department_id} change={v=>change('department_id',v)} options={[[ '', 'All departments'],...(departments.data?.items||[]).map(d=>[String(d.id),d.name])]}/><Select title="Intern" value={draft.intern_user_id} change={v=>change('intern_user_id',v)} options={[[ '', 'All interns'],...(interns.data?.items||[]).map(u=>[String(u.id),u.full_name])]}/><Select title="Internship status" value={draft.internship_status} change={v=>change('internship_status',v)} options={[[ '', 'All statuses'],...['ongoing','completed','upcoming','inactive'].map(v=>[v,label(v)])]}/><Select title="Internship duration" value={draft.duration_id} change={v=>change('duration_id',v)} options={[[ '', 'All durations'],...(durations.data||[]).map(d=>[String(d.id),d.label])]}/></>}
      </div><details className="analytics-more"><summary>Activity status filters</summary><div className="management-fields">{Object.entries(states).map(([key,values])=><Select key={key} title={label(key)} value={draft[key]} change={v=>change(key,v)} options={[[ '', 'All statuses'],...values.map(v=>[v,label(v)])]}/>)}</div></details>
      <button type="submit" className="ocean-button">Apply filters</button>
    </form></GlassCard>
    {feed.loading&&!data&&<p role="status">Loading analytics…</p>}{feed.error&&<p role="alert" className="management-error">{feed.error} <button className="text-link" onClick={()=>setRev(n=>n+1)}>Retry</button></p>}
    {data&&s&&<><p className="management-note">Reporting period: {data.start} to {data.end} · {data.timezone} · Current status of period cohorts. {preview&&'Fictional preview only.'}</p>
      {admin&&<GlassCard className="analytics-metrics"><Metric title="Total interns" value={data.organization.total}/><Metric title="Active internships" value={data.organization.active} note={data.organization.active_accounts+' active accounts · '+data.organization.inactive+' inactive'}/><Metric title="Completed internships" value={data.organization.completed}/><Metric title="Approaching completion" value={data.organization.approaching_completion} note="Within 7 days"/></GlassCard>}
      <GlassCard className="analytics-metrics"><Metric title="Attendance" value={pct(s.attendance.attendance_percentage)} note={s.attendance.resolved+' / '+s.attendance.applicable+' resolved · resolved rate '+pct(s.attendance.resolved_attendance_percentage)}/><Metric title="Coverage" value={pct(s.attendance.attendance_coverage)} note={s.attendance.missing+' unresolved days'}/><Metric title="Productive hours" value={hours(s.attendance.productive_seconds)} note={'Break '+hours(s.attendance.break_seconds)+' · '+s.attendance.expected_working_days+' scheduled days'}/><Metric title="Working target" value={pct(s.attendance.target_percentage)} note={hours(s.attendance.target_seconds)+' target'}/><Metric title="Tasks completed" value={pct(s.tasks.completion_percentage)} note={s.tasks.completed+' / '+s.tasks.total}/><Metric title="Assessments" value={pct(s.assessments.completion_percentage)} note={s.assessments.completed+' / '+s.assessments.applicable+' · '+(s.assessments.upcoming??0)+' upcoming'}/><Metric title={data.score_provider==='demo'?'Demonstration average':'Average score'} value={pct(s.assessments.average_percentage)} note={'Highest '+pct(s.assessments.highest_percentage)+' · '+data.score_provider}/><Metric title="Projects approved" value={pct(s.projects.completion_percentage)} note={s.projects.approved+' / '+s.projects.total}/></GlassCard>
      {profile&&<GlassCard className="management-form"><h2>{profile.name} · {profile.department}</h2><p>Internship day {profile.current_day} / {profile.total_days} · {profile.remaining_days} remaining · {pct(profile.progress_percentage)} elapsed</p><Link className="text-link" to={base+(admin?'/interns':'/attendance')}>{admin?'View intern management':'Monthly attendance calendar'}</Link></GlassCard>}
      <GlassCard className="analytics-metrics"><Metric title="Pending tasks" value={s.tasks.pending_status} note={s.tasks.pending+' open · '+s.tasks.overdue+' overdue · '+s.tasks.blocked+' blocked'}/><Metric title="Overdue assessments" value={s.assessments.overdue} note={s.assessments.evaluation_pending+' evaluation pending'}/><Metric title="Project reviews" value={s.projects.awaiting_review} note={s.projects.revision_required+' revisions · '+s.projects.overdue+' overdue'}/><Metric title="Attendance attention" value={s.attendance.missing} note={s.attendance.attention+' unresolved sessions'}/></GlassCard>
      <GlassCard className="management-form"><details><summary>Working-hour averages and attendance counts</summary><dl className="task-fields"><div><dt>Average per intern (period total)</dt><dd>{hours(s.attendance.average_per_intern_seconds)}</dd></div><div><dt>Average scheduled working day</dt><dd>{hours(s.attendance.average_scheduled_day_seconds)}</dd></div><div><dt>Average recorded attendance day</dt><dd>{hours(s.attendance.average_recorded_day_seconds)}</dd></div><div><dt>Present / absent / leave</dt><dd>{s.attendance.present} / {s.attendance.absent} / {s.attendance.on_leave}</dd></div></dl><p className="management-note">Population includes selected internships overlapping the reporting period. Unrecorded scheduled days remain in the scheduled-day denominator; leave is excluded.</p></details></GlassCard>
      <Trend rows={data.trends}/>
      {admin&&<GlassCard className="management-form"><h2>Department performance</h2><DataTable rows={data.departments} columns={[[ "name","Department"],["total","Interns"],["attendance","Attendance",v=>pct(v.attendance_percentage)],["attendance","Work",v=>hours(v.productive_seconds)],["tasks","Tasks",v=>pct(v.completion_percentage)],["assessments","Assessments",v=>pct(v.completion_percentage)],["projects","Projects",v=>pct(v.completion_percentage)]]}/></GlassCard>}
      <GlassCard className="management-form"><h2>Activity records</h2><div className="appearance-options" role="group" aria-label="Activity records">{['attendance','tasks','assessments','projects'].map(v=><button key={v} aria-pressed={tab===v} onClick={()=>{setTab(v);setSelected(null);setRecordPage(0);}}>{label(v)}</button>)}</div>
        <DataTable key={tab+path} rows={recordRows} total={paged?(recordFeed.data?.total??data.record_totals[tab]):undefined} page={recordPage} onPageChange={p=>{setSelected(null);setRecordPage(p);}} loading={needsPage&&recordFeed.loading} error={needsPage?recordFeed.error:undefined} onRetry={()=>setRecordRev(n=>n+1)} columns={tab==='attendance'?[[ "attendance_date","Date"],["intern_name","Intern"],["attendance_status","Status"],["productive_seconds","Work",hours],["break_seconds","Break",hours],["final","Record",v=>v?'Final':'Partial'],["attendance_date","Details",(v,r)=><button className="text-link" onClick={()=>setSelected(r)}>View day</button>]]:[[ "title","Activity"],["intern_name","Intern"],["date","Date"],["status","Status"],...(tab==='assessments'?[["score","Score",pct],["provider","Provider"]]:tab==='projects'?[["submitted_versions","Versions"]]:[["deadline","Deadline"]])]} />
        {selected&&detail.data&&<div className="work-calendar-detail"><h3>{detail.data.attendance_date} · {label(detail.data.attendance_status)}</h3><p>{duration(detail.data.productive_seconds)} productive · {duration(detail.data.break_seconds)} break · {duration(detail.data.target_seconds)} target</p><p>{detail.data.correction_reason||'No administrative correction recorded.'}</p>{detail.data.sessions?.map(r=><p key={r.id}>{new Date(r.check_in).toLocaleString()} → {r.check_out?new Date(r.check_out).toLocaleString():'Ongoing'} · {duration(r.productive_seconds)} productive</p>)}<button className="text-link" onClick={()=>setSelected(null)}>Close</button></div>}
      </GlassCard>
      <GlassCard className="management-form"><h2>Export report</h2><p>Uses the applied filters above. Exports contain authorized records only.</p><div className="management-fields"><Select title="Report type" value={kind} change={setKind} options={kinds.filter(k=>admin||k!=='department').map(k=>[k,label(k)])}/><Select title="Format" value={format} change={setFormat} options={(preview?['csv']:['csv','xlsx','pdf']).map(k=>[k,k.toUpperCase()])}/></div><button className="ocean-button" disabled={busy} onClick={download}>{busy?'Generating…':'Download report'}</button><Notice feedback={feedback}/></GlassCard>
    </>}
  </section>
}
