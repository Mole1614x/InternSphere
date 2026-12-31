import { useEffect,useRef,useState } from 'react';
import { Link,useOutletContext,useSearchParams } from 'react-router-dom';
import { CalendarDays } from 'lucide-react';
import GlassCard from '../../components/ocean/GlassCard.jsx';
import ProgressBar from '../../components/ocean/ProgressBar.jsx';
import { RedNumber } from '../../components/ocean/WorkTimer.jsx';
import { useIslandActivities } from '../../features/island/ActivityProvider.jsx';
import { Heading, FeedState, Pagination, query, useManagementFeed,useManagementRequest,mutation,Notice,errorMessage } from './shared.jsx';

const states=['upcoming','due','overdue','in_progress','submitted','evaluation_pending','completed','bypassed'];
const label=s=>({due:'Due today',evaluation_pending:'Evaluation pending',in_progress:'In progress'}[s]||String(s||'').replaceAll('_',' ').replace(/^./,c=>c.toUpperCase()));
export function assessmentTiming(item) {
  if(!['upcoming','due','overdue'].includes(item.status)) return label(item.status);
  if(item.days_until===0) return 'Due today';
  if(item.days_until<0) return Math.abs(item.days_until)+' days overdue';
  return 'In '+item.days_until+' '+(item.days_until===1?'day':'days');
}
export function friendlyDate(date) { return new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(date+'T00:00:00Z')); }
export function nextDisplay(item) {
  if(!item)return null;
  return { title:'Meriton AI – Assessment '+String(item.sequence).padStart(2,'0'),milestone:'Day '+item.milestone_day+' · '+friendlyDate(item.scheduled_date),timing:assessmentTiming(item),...item };
}
function Score({result}) {
  if(!result)return null;
  return <div className="assessment-result"><strong>{result.provider_mode==='demo'?'Fictional demo result':'Provider result'}</strong>
    <div className="assessment-score"><RedNumber value={result.percentage==null?'—':result.percentage+'%'}/></div>
    {result.obtained_score!=null&&<p>Score: {result.obtained_score}{result.maximum_score!=null?' / '+result.maximum_score:''}</p>}
    {result.outcome&&<p>Outcome: {result.outcome}</p>}{result.feedback&&<p>{result.feedback}</p>}
    <small>Evaluated {new Date(result.evaluated_at).toLocaleString()}</small></div>;
}
export default function Assessments() {
  const {base,role}=useOutletContext(), isAdmin=role==='admin';
  const {assessments,admin,publish,scope}=useIslandActivities();
  const [params,setParams]=useSearchParams(), request=useManagementRequest();
  const [page,setPage]=useState(1),[version,setVersion]=useState(0),[busy,setBusy]=useState(false),[feedback,setFeedback]=useState(null);
  const [questions,setQuestions]=useState([]),[answers,setAnswers]=useState({}),[exception,setException]=useState(''),[reason,setReason]=useState(''),[revised,setRevised]=useState(''),[confirmed,setConfirmed]=useState(false);
  const lock=useRef(false),selected=params.get('assessment'),path='/api/v1/'+role+'/assessments';
  const depart=useManagementFeed(isAdmin?query('/api/v1/admin/departments',{page_size:100}):null);
  const filters=Object.fromEntries(['department_id','intern_user_id','q','sequence','status','date_from','date_to','evaluation_status','sync_status'].map(k=>[k,params.get(k)||'']));
  if(params.get('intern'))filters.intern_user_id=params.get('intern');
  const revision=version+':'+assessments.revision;
  const feed=useManagementFeed(isAdmin?query(path,{...filters,page,page_size:20}):path,revision,true);
  const list=isAdmin?feed:{...feed,data:feed.data?{items:feed.data,total:feed.data.length,page:1,page_size:feed.data.length||1}:null};
  const detail=useManagementFeed(selected?path+'/'+selected:null,revision,true);
  const a=selected&&String(detail.data?.id)===selected?detail.data:null;
  const summary=assessments.snapshot?.summary;
  const setParam=(key,value)=>{setPage(1);setParams(old=>{const p=new URLSearchParams(old);if(value)p.set(key,value);else p.delete(key);return p;});};
  const select=id=>{setQuestions([]);setAnswers({});setException('');setFeedback(null);setParam('assessment',id?String(id):'');};
  useEffect(()=>{setQuestions([]);setAnswers({});setException('');setFeedback(null);},[selected]);
  const refresh=()=>{setVersion(n=>n+1);assessments.invalidate();admin.invalidate();};
  async function perform(action,payload={}){
    if(lock.current||!a||assessments.status!=='ready'||!navigator.onLine)return;
    lock.current=true;setBusy(true);setFeedback(null);
    try{
      const {data}=await request(path+'/'+a.id+'/'+action,mutation('POST',payload));
      if(action==='launch'){
        if(data.assessment.provider_mode==='demo'){setQuestions(data.questions);setAnswers({});}
        // Real launch is intentionally unavailable until an official contract is implemented.
      }else{setQuestions([]);setAnswers({});setException('');setConfirmed(false);}
      setFeedback({message:action==='sync'?(data.status==='completed'?'Result is available.':'Evaluation pending. Check again later.'):action==='launch'?'Assessment ready.':action==='demo-submit'?'Submission received. Check evaluation when ready.':action==='bypass'?'Assessment bypassed.':'Assessment rescheduled.',error:false});
    }catch(e){setFeedback({message:errorMessage(e),error:true});publish({scope,role,id:'assessment-error:'+Date.now(),source:'assessment',type:'warning',priority:1,tone:'amber',title:'Assessment action unavailable',route:'assessments',expiresAt:Date.now()+7000,dismissible:true});}
    finally{lock.current=false;setBusy(false);refresh();}
  }
  const disabled=busy||assessments.status!=='ready'||detail.loading;
  const filter=(key,title,options)=> <label>{title}<select aria-label={title} value={filters[key]} onChange={e=>setParam(key,e.target.value)}><option value="">All</option>{options.map(([v,t])=><option key={v} value={v}>{t}</option>)}</select></label>;
  return <section className="secondary-page management-page">
    <Heading base={base} title={isAdmin?'Assessment schedules':'Assessment calendar'} subtitle="Mandatory Meriton AI milestones at 15-day intervals."/>
    {assessments.snapshot?.provider_mode==='unavailable'&&<p className="management-notice">Meriton AI connection unavailable. Schedules and administrative exceptions are available; launching and results require an authorized provider.</p>}
    {assessments.snapshot?.provider_mode==='demo'&&<p className="management-notice">Fictional demonstration provider · Not connected to Meriton AI. Scores are demonstration results only.</p>}
    {assessments.status==='stale'&&<p role="alert" className="management-error">Assessment data may be out of date. <button className="text-link" onClick={assessments.refresh}>Retry</button></p>}
    {summary&&<GlassCard className="assessment-overview">
      {summary.demo_completions_excluded>0&&<p role="status" className="management-notice">{summary.demo_completions_excluded} historical fictional completion(s) excluded from operational statistics. Administrative remediation required.</p>}<div className="assessment-metrics">{[['Completed',summary.completed+'/'+summary.applicable],['Upcoming',summary.upcoming],['Overdue',summary.overdue],['Awaiting evaluation',summary.submitted+summary.evaluation_pending],['Bypassed',summary.bypassed],['Sync failures',summary.sync_failed],[(summary.score_provider==='demo'?'Demo average':'Average score'),summary.average_percentage==null?'—':summary.average_percentage+'%'],['Highest score',summary.highest_percentage==null?'—':summary.highest_percentage+'%']].map(([title,value])=><div key={title}><small>{title}</small><strong><RedNumber value={value}/></strong></div>)}</div>
      {isAdmin&&<p className="workspace-status">{summary.due} due today · {summary.in_progress} in progress · {summary.submitted} submitted · {summary.evaluation_pending} evaluation pending</p>}
      {summary.completion_percentage!=null&&<><div className="progress-label"><span>Applicable milestone completion</span><strong>{summary.completion_percentage}%</strong></div><ProgressBar label="Assessment completion" value={summary.completion_percentage}/></>}
    </GlassCard>}
    {isAdmin&&<><div className="management-filters">
      {filter('department_id','Department',(depart.data?.items||[]).map(d=>[d.id,d.name]))}
      {filter('status','Status',states.map(s=>[s,label(s)]))}
      <label>Search intern<input value={filters.q} onChange={e=>setParam('q',e.target.value)}/></label>
      <label>Milestone number<input type="number" min="1" value={filters.sequence} onChange={e=>setParam('sequence',e.target.value)}/></label>
      <label>From date<input type="date" value={filters.date_from} onChange={e=>setParam('date_from',e.target.value)}/></label>
      <label>To date<input type="date" value={filters.date_to} onChange={e=>setParam('date_to',e.target.value)}/></label>
      {filter('evaluation_status','Evaluation',[['awaiting','Awaiting'],['evaluated','Evaluated'],['not_evaluated','Not evaluated']])}
      {filter('sync_status','Sync status',[['ready','Ready'],['failed','Failed']])}
    </div>{filters.intern_user_id&&<button className="text-link" onClick={()=>{setParams({});setPage(1);}}>Clear intern filter</button>}</>}
    <FeedState feed={list} retry={refresh} empty="No scheduled assessments match this view."/>
    {selected&&<GlassCard className="assessment-detail" aria-label="Assessment details">
      <div className="management-heading"><h2>Assessment details</h2><button className="outline-button" onClick={()=>select(null)}>Close details</button></div>
      <Notice feedback={feedback}/>{detail.error&&<p role="alert">{detail.error} <button className="text-link" onClick={refresh}>Retry</button></p>}
      {!a&&!detail.error&&<p role="status">Loading details…</p>}
      {a&&<>
        <h3>Meriton AI – Assessment {String(a.sequence).padStart(2,'0')} · Day {a.milestone_day}</h3>
        <p>{friendlyDate(a.scheduled_date)} · {label(a.status)}{a.original_scheduled_date!==a.scheduled_date?' · Originally '+friendlyDate(a.original_scheduled_date):''}</p>
        {a.attempt&&<p>Attempt {a.attempt.number} · {a.attempt.provider_mode==='demo'?'Fictional demo':label(a.attempt.provider_mode)} · {label(a.attempt.sync_status)}{a.attempt.sync_error?' — '+a.attempt.sync_error:''}</p>}
        <Score result={a.attempt?.result}/>
        <div className="assessment-actions">
          {!isAdmin&&a.can_launch&&!questions.length&&<button className="ocean-button" disabled={disabled} onClick={()=>perform('launch')}>{a.status==='in_progress'?'Resume assessment':'Start assessment'}</button>}
          {a.can_sync&&<button className="ocean-button" disabled={disabled} onClick={()=>perform('sync')}>Check evaluation</button>}
          {isAdmin&&a.can_exception&&<><button className="outline-button" disabled={disabled} onClick={()=>{setException('reschedule');setConfirmed(false);}}>Reschedule</button><button className="outline-button" disabled={disabled} onClick={()=>{setException('bypass');setConfirmed(false);}}>Bypass</button></>}
        </div>
        {questions.length>0&&a.attempt?.status==='in_progress'&&<form className="assessment-form" onSubmit={e=>{e.preventDefault();perform('demo-submit',{attempt_id:a.attempt.id,version:a.attempt.version,answers:questions.map(q=>answers[q.id])});}}><h3>Fictional demonstration quiz</h3>{questions.map(q=><fieldset key={q.id}><legend>{q.prompt}</legend>{q.options.map((o,i)=><label key={i}><input type="radio" name={'question-'+q.id} checked={answers[q.id]===i} onChange={()=>setAnswers(old=>({...old,[q.id]:i}))} required/>{o}</label>)}</fieldset>)}<button className="ocean-button" disabled={disabled||questions.some(q=>answers[q.id]===undefined)}>Submit demonstration</button></form>}
        {exception&&<form className="assessment-form" onSubmit={e=>{e.preventDefault();perform(exception,{version:a.version,reason,confirmed,...(exception==='reschedule'?{scheduled_date:revised}:{})});}}>
          <h3>{label(exception)} assessment</h3>{exception==='reschedule'&&<label>Revised date<input type="date" min={assessments.snapshot?.organization_date} value={revised} onChange={e=>setRevised(e.target.value)} required/></label>}
          <label>Reason<textarea value={reason} minLength={5} maxLength={1000} onChange={e=>setReason(e.target.value)} required/></label>
          <label className="assessment-confirm"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)} required/> I confirm this audited administrative exception.</label>
          <div className="assessment-actions"><button className="ocean-button" disabled={disabled||!confirmed||reason.trim().length<5}>Confirm {exception}</button><button type="button" className="outline-button" onClick={()=>setException('')}>Cancel</button></div>
        </form>}
        <h3>Assessment history</h3>{a.history?.length?<ol className="assessment-history">{a.history.map(h=><li key={h.id}><strong>{label(h.action)}</strong> · {new Date(h.created_at).toLocaleString()} {h.actor_name&&' · '+h.actor_name}{h.reason&&<p>{h.reason}</p>}{h.changes?.previous_date&&<p>{h.changes.previous_date} → {h.changes.revised_date||'Bypassed'}</p>}</li>)}</ol>:<p>No recorded changes.</p>}
      </>}
    </GlassCard>}
    <div className="assessment-list">{list.data?.items?.map(a=><GlassCard key={a.id} className="assessment-card">
      <div className="assessment-icon"><CalendarDays size={24}/></div>
      <div className="assessment-copy"><h2>Assessment {String(a.sequence).padStart(2,'0')}</h2><p>{friendlyDate(a.scheduled_date)} · Day {a.milestone_day}</p>{a.original_scheduled_date&&a.original_scheduled_date!==a.scheduled_date&&<p>Originally {friendlyDate(a.original_scheduled_date)}</p>}{isAdmin&&<p><Link className="text-link" to={base+'/interns?q='+encodeURIComponent(a.intern_name)}>{a.intern_name}</Link> · {a.department_name}</p>}{a.attempt&&<p>Attempt {a.attempt.number} · {label(a.attempt.status)}</p>}{a.attempt?.result&&<p>{a.attempt.result.provider_mode==='demo'?'Demo score':'Score'}: {a.attempt.result.percentage??'—'}{a.attempt.result.percentage!=null?'%':''} · {new Date(a.attempt.result.evaluated_at).toLocaleDateString()}</p>}</div>
      <div className="assessment-state"><span className={'status-chip assessment-'+a.status}>{label(a.status)}</span><small>{assessmentTiming(a)}</small><button className="text-link" onClick={()=>select(a.id)}>View details</button></div>
    </GlassCard>)}</div>
    {!isAdmin&&list.data?.items.filter(a=>a.attempt?.result?.percentage!=null).length>=2&&<GlassCard className="assessment-overview"><h2>Evaluated score history</h2>{list.data.items.filter(a=>a.attempt?.result?.percentage!=null).map(a=><div key={a.id}><div className="progress-label"><span>Assessment {a.sequence} · {a.attempt.result.provider_mode==='demo'?'Demo':'Provider'}</span><strong>{a.attempt.result.percentage}%</strong></div><ProgressBar value={a.attempt.result.percentage} label={'Assessment '+a.sequence+' evaluated score'}/></div>)}</GlassCard>}
    {isAdmin&&<Pagination data={list.data} page={page} setPage={setPage}/>}
  </section>;
}
