import { useEffect, useState } from 'react';
import { useOutletContext, useSearchParams } from 'react-router-dom';
import { CalendarDays, Plus, ChevronDown, ChevronUp } from 'lucide-react';
import GlassCard from '../../components/ocean/GlassCard.jsx';
import ProgressBar from '../../components/ocean/ProgressBar.jsx';
import { useIslandActivities } from '../../features/island/ActivityProvider.jsx';
import { FeedState, Heading, Notice, Pagination, query, useManagementFeed } from './shared.jsx';
import BulkTasks from './BulkTasks.jsx';
import { useTaskActions } from './taskActions.jsx';

const statuses=['not_started','in_progress','pending','blocked','completed','cancelled'];
const priorities=['low','medium','high','urgent'];
const periods=['morning','evening'];
const label=s=>String(s||'').replaceAll('_',' ').replace(/\b\w/g,c=>c.toUpperCase());
const todayLocal=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const terminal=t=>['completed','cancelled'].includes(t.status);
function Select({name,value,change,values,all,required=false,disabled=false}){
  return <label>{name}<select aria-label={name} value={value??''} required={required} disabled={disabled} onChange={e=>change(e.target.value)}>
    <option value="">{all||'Select '+name.toLowerCase()}</option>{values.map(v=>typeof v==='string'?<option key={v} value={v}>{label(v)}</option>:<option key={v.id} value={v.id}>{v.name}</option>)}
  </select></label>;
}
function Overview({summary,admin}){
  if(!summary)return null;
  const items=admin?[['Total',summary.total],['Not started',summary.not_started],['In progress',summary.in_progress],['Pending',summary.pending_status],['Completed',summary.completed],['Blocked',summary.blocked],['Overdue',summary.overdue]]:[['Assignments',summary.total-summary.cancelled],['Completed',summary.completed],['Open',summary.pending],['Pending',summary.pending_status],['Overdue',summary.overdue]];
  return <GlassCard className="task-overview">
    <div className="task-overview-counts">{items.map(([name,n])=><div key={name}><span>{name}</span><strong>{n}</strong></div>)}</div>
    <div className="progress-label"><span>Completion · excluding cancelled tasks</span><strong>{summary.completion_percentage}%</strong></div><ProgressBar label="Task completion" value={summary.completion_percentage}/>
  </GlassCard>;
}
function AssignmentForm({task,day,busy,save,close,revision}){
  const editableOwner=!task||task.status==='not_started';
  const [form,setForm]=useState(()=>task?Object.fromEntries(['title','description','intern_user_id','department_id','assigned_date','scheduled_date','due_date','period','priority'].map(k=>[k,task[k]])):{title:'',description:'',department_id:'',intern_user_id:'',assigned_date:day,scheduled_date:day,due_date:day,period:'morning',priority:'medium'});
  const [requestId]=useState(()=>crypto.randomUUID());
  const [internSearch,setInternSearch]=useState('');
  const depts=useManagementFeed(query('/api/v1/admin/departments',{is_active:true,page_size:100}),revision);
  const interns=useManagementFeed(form.department_id?query('/api/v1/admin/interns',{department_id:form.department_id,is_active:true,q:internSearch,page_size:100}):null,revision);
  const change=(k,v)=>setForm(f=>({...f,[k]:v,...(k==='department_id'?{intern_user_id:''}:{})}));
  const choices=(interns.data?.items||[]).filter(u=>u.intern_profile.internship_status!=='completed').map(u=>({id:u.id,name:u.full_name}));
  if(task&&form.intern_user_id===task.intern_user_id&&!choices.some(u=>u.id===task.intern_user_id))choices.unshift({id:task.intern_user_id,name:task.intern_name});
  const deptChoices=(depts.data?.items||[]).map(d=>({id:d.id,name:d.name}));
  if(task&&!deptChoices.some(d=>d.id===task.department_id))deptChoices.push({id:task.department_id,name:task.department_name});
  function submit(e){
    e.preventDefault();
    const payload={...form,department_id:Number(form.department_id),intern_user_id:Number(form.intern_user_id)};
    if(task){
      const changes=Object.fromEntries(Object.entries(payload).filter(([k,v])=>v!==task[k]));
      if('intern_user_id'in changes){changes.department_id=payload.department_id;}
      save({version:task.version,...changes});
    }else save({...payload,request_id:requestId});
  }
  return <GlassCard className="management-form"><h2>{task?'Edit assignment':'Assign task'}</h2>
    <form onSubmit={submit}><div className="management-fields">
      <label className="field-wide">Task title<input required maxLength={180} value={form.title} onChange={e=>change('title',e.target.value)}/></label>
      <label className="field-wide">Description<textarea rows={4} required maxLength={10000} value={form.description} onChange={e=>change('description',e.target.value)}/></label>
      <Select name="Department" required value={form.department_id} change={v=>change('department_id',v)} values={deptChoices} disabled={!editableOwner||busy}/>
      <label>Find intern<input type="search" placeholder="Search name or email" value={internSearch} onChange={e=>setInternSearch(e.target.value)} disabled={!editableOwner||!form.department_id}/></label>
      <Select name="Intern" required value={form.intern_user_id} change={v=>change('intern_user_id',v)} values={choices} disabled={!editableOwner||!form.department_id||busy}/>
      <label>Assignment date<input type="date" required max={day} value={form.assigned_date} onChange={e=>change('assigned_date',e.target.value)}/></label>
      <label>Scheduled work date<input type="date" required min={form.assigned_date} value={form.scheduled_date} onChange={e=>change('scheduled_date',e.target.value)}/></label>
      <label>Deadline<input type="date" required min={form.scheduled_date} value={form.due_date} onChange={e=>change('due_date',e.target.value)}/></label>
      <Select name="Period" required value={form.period} change={v=>change('period',v)} values={periods}/>
      <Select name="Priority" required value={form.priority} change={v=>change('priority',v)} values={priorities}/>
    </div>
    {(depts.error||interns.error)&&<p role="alert" className="management-error">{depts.error||interns.error}</p>}
    {!editableOwner&&<p className="management-note">Started assignments cannot be reassigned.</p>}
    <div className="management-actions"><button className="ocean-button" disabled={busy||!form.intern_user_id} type="submit">{busy?'Saving…':task?'Save changes':'Assign task'}</button><button type="button" className="outline-button" disabled={busy} onClick={close}>Cancel</button></div></form>
  </GlassCard>;
}

function History({path,revision}){
  const [page,setPage]=useState(1),[retry,setRetry]=useState(0);
  const feed=useManagementFeed(query(path+'/history',{page,page_size:10}),revision+':'+retry,true);
  return <div className="task-history"><h3>Activity history</h3><FeedState feed={feed} retry={()=>setRetry(n=>n+1)} empty="No recorded changes."/>
    <ul>{feed.data?.items.map(h=><li key={h.id}><div><strong>{label(h.action)}{h.previous_status&&h.previous_status!==h.new_status?' · '+label(h.previous_status)+' → '+label(h.new_status):''}</strong><small>{h.actor_name} · {new Date(h.created_at).toLocaleString()}</small>
      {h.remarks&&<p>{h.remarks}</p>}{h.blocker_reason&&<p>Blocker: {h.blocker_reason}</p>}{Object.keys(h.changes||{}).length>0&&<details><summary>Changed fields</summary>{Object.entries(h.changes).map(([k,v])=><p key={k}>{label(k)}: {String(v.before)} → {String(v.after)}</p>)}</details>}</div></li>)}</ul>
    <Pagination data={feed.data} page={page} setPage={setPage}/>
  </div>;
}
function StatusForm({task,busy,save,close}){
  const options={not_started:['not_started','in_progress','pending','completed'],in_progress:['in_progress','pending','blocked','completed'],pending:['pending','in_progress','blocked','completed'],blocked:['blocked','in_progress','pending']};
  const [status,setStatus]=useState(task.status),[remarks,setRemarks]=useState(''),[blocker,setBlocker]=useState(task.blocker_reason||'');
  return <form className="task-update-form" onSubmit={e=>{e.preventDefault();save({version:task.version,status,...(remarks.trim()?{remarks:remarks.trim()}:{}),...(status==='blocked'?{blocker_reason:blocker.trim()}:{})});}}>
    <div className="management-fields"><Select name="Update status" values={options[task.status]} value={status} change={setStatus} required/>
      <label className="field-wide">{status==='completed'?'Completion remarks':'Progress remarks'}<textarea rows={2} maxLength={4000} value={remarks} onChange={e=>setRemarks(e.target.value)} placeholder="Optional notes on your progress"/></label>
      {status==='blocked'&&<label className="field-wide">Blocker explanation<textarea required minLength={5} maxLength={4000} rows={2} value={blocker} onChange={e=>setBlocker(e.target.value)}/></label>}
    </div><div className="management-actions"><button type="submit" className="ocean-button" disabled={busy}>{busy?'Saving…':'Save progress'}</button><button type="button" className="outline-button" onClick={close} disabled={busy}>Cancel</button></div>
  </form>;
}
function TaskRow({task:serverTask,admin,path,revision,actions,edit,reload}){
  const [confirmed,setConfirmed]=useState(null);
  const task=confirmed?.id===serverTask.id&&confirmed.version>serverTask.version?confirmed:serverTask;
  const [expanded,setExpanded]=useState(false),[update,setUpdate]=useState(false),[cancel,setCancel]=useState(false),[reason,setReason]=useState('');
  const {busy,perform}=actions;
  const saved=(record)=>{if(record?.id===task.id)setConfirmed(record);setUpdate(false);setCancel(false);setReason('');reload?.();};
  return <GlassCard className="task-row">
    <div className="task-row-head"><div className="task-row-copy"><strong>{task.title}</strong><span>{admin&&task.intern_name+' · '+task.department_name+' · '}{label(task.period)} · Due {task.due_date}</span></div>
      <div className="task-row-chips"><span className={'status-chip task-priority-'+task.priority}>{label(task.priority)}</span><span className={'status-chip task-status-'+task.status}>{label(task.status)}</span>{task.overdue&&<span className="status-chip task-overdue">Overdue</span>}</div>
      <button className="outline-button task-detail-toggle" type="button" aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)}>{expanded?'Hide details':'Details'} {expanded?<ChevronUp size={15}/>:<ChevronDown size={15}/>}</button>
    </div>
    {expanded&&<div className="task-detail">
      <p className="task-description">{task.description}</p>
      <dl className="task-fields"><div><dt>Assigned</dt><dd>{task.assigned_date}</dd></div><div><dt>Scheduled</dt><dd>{task.scheduled_date}</dd></div><div><dt>Assigned by</dt><dd>{task.assigned_by_name}</dd></div>{task.completed_at&&<div><dt>Completed</dt><dd>{new Date(task.completed_at).toLocaleString()}</dd></div>}</dl>
      {task.remarks&&<p><strong>Remarks:</strong> {task.remarks}</p>}{task.blocker_reason&&<p className="task-blocker"><strong>Blocker:</strong> {task.blocker_reason}</p>}
      {!terminal(task)&&<div className="management-actions">
        {admin?<><button className="outline-button" type="button" disabled={busy} onClick={()=>edit(task)}>Edit assignment</button><button className="outline-button task-danger" disabled={busy} type="button" onClick={()=>setCancel(v=>!v)}>Cancel assignment</button></>:<>
          {task.status==='not_started'&&<button className="ocean-button" disabled={busy} onClick={()=>perform(path+'/'+task.id+'/status','PATCH',{version:task.version,status:'in_progress'},'Task started',saved)}>Start task</button>}
          {['blocked','pending'].includes(task.status)&&<button className="ocean-button" disabled={busy} onClick={()=>perform(path+'/'+task.id+'/status','PATCH',{version:task.version,status:'in_progress'},'Task resumed',saved)}>Resume task</button>}
          <button className="outline-button" disabled={busy} onClick={()=>setUpdate(v=>!v)}>Update progress</button>
        </>}
      </div>}
      {cancel&&!terminal(task)&&<form className="task-update-form" onSubmit={e=>{e.preventDefault();if(window.confirm('Cancel this assignment? Its history will be retained.'))perform(path+'/'+task.id,'PATCH',{version:task.version,cancel_reason:reason.trim()},'Assignment cancelled',saved);}}><div className="management-fields"><label className="field-wide">Cancellation reason<textarea required maxLength={4000} rows={2} value={reason} onChange={e=>setReason(e.target.value)}/></label></div><button className="outline-button task-danger" disabled={busy} type="submit">Confirm cancellation</button></form>}
      {update&&!terminal(task)&&<StatusForm key={task.version} task={task} busy={busy} close={()=>setUpdate(false)} save={payload=>perform(path+'/'+task.id+'/status','PATCH',payload,payload.status==='completed'?'Task completed':payload.status==='blocked'?'Blocker recorded':'Progress saved',saved)}/>}
      <History path={path+'/'+task.id} revision={revision}/>
    </div>}
  </GlassCard>;
}
export default function Tasks(){
  const {base,role}=useOutletContext(),{tasks}=useIslandActivities(),admin=role==='admin',path='/api/v1/'+role+'/tasks';
  const [search]=useSearchParams();
  const initial=admin?{status:search.get('status')||'',overdue:search.get('overdue')||'',view:'all'}:{view:'today'};
  const [filters,setFilters]=useState(initial),[page,setPage]=useState(1),[local,setLocal]=useState(0),[form,setForm]=useState(null);
  const revision=tasks.revision+':'+local;
  const actions=useTaskActions();
  const feed=useManagementFeed(query(path,{...Object.fromEntries(Object.entries(filters).filter(([k])=>k!=='intern_search')),page,page_size:12}),revision,true);
  const departments=useManagementFeed(admin?query('/api/v1/admin/departments',{page_size:100}):null,revision);
  const interns=useManagementFeed(admin?query('/api/v1/admin/interns',{department_id:filters.department_id,q:filters.intern_search,page_size:100}):null,revision);
  const reload=()=>{setLocal(v=>v+1);tasks.refresh();};
  const set=(key,value)=>{setFilters(v=>({...v,[key]:value,...(key==='department_id'?{intern_user_id:''}:{})}));setPage(1);};
  const tab=(view,status='',overdue='')=>{setFilters(v=>({...v,view,status,overdue}));setPage(1);};
  useEffect(()=>{if(admin){setFilters(v=>({...v,status:search.get('status')||'',overdue:search.get('overdue')||''}));setPage(1);}},[search,admin]);
  function edit(task){setForm(task);actions.setFeedback(null);window.scrollTo({top:0,behavior:'instant'});}
  return <section className="secondary-page management-page task-page">
    <Heading base={base} title={admin?'Tasks':'My Tasks'} subtitle={admin?'Assign, monitor and review daily work.':'Your daily assignments and progress.'} action={admin&&<button className="ocean-button" disabled={actions.busy} onClick={()=>edit({})}><Plus size={17}/> Assign Task</button>}/>
    <Notice feedback={actions.feedback}/>
    {tasks.status==='stale'&&<p className="management-note" role="status">Task totals may be out of date. <button className="text-link" onClick={reload}>Retry</button></p>}
    <Overview summary={tasks.snapshot?.summary} admin={admin}/>
    {admin&&form&&<AssignmentForm key={form.id||'new'} task={form.id?form:null} day={tasks.snapshot?.organization_date||todayLocal()} busy={actions.busy} revision={revision} close={()=>setForm(null)} save={payload=>actions.perform(form.id?path+'/'+form.id:path,form.id?'PATCH':'POST',payload,form.id?'Assignment updated':'Task assigned',()=>{setForm(null);})}/>}
    {admin&&<BulkTasks day={tasks.snapshot?.organization_date||todayLocal()} revision={revision} reload={reload}/>}
    {!admin&&<div className="task-tabs" role="group" aria-label="Task view">{[['Today','today','',''],['Upcoming','upcoming','',''],['Completed','all','completed',''],['Pending','all','pending',''],['Blocked','all','blocked',''],['Overdue','all','','true'],['All','all','','']].map(([name,view,status,overdue])=><button className="outline-button" aria-pressed={filters.view===view&&(filters.status||'')===status&&(filters.overdue||'')===overdue} key={name} onClick={()=>tab(view,status,overdue)}>{name}</button>)}</div>}
    <div className="management-filters task-filters">
      <label>Search tasks<input type="search" placeholder="Task title" value={filters.q||''} onChange={e=>set('q',e.target.value)}/></label>
      {admin&&<><Select name="Department filter" values={(departments.data?.items||[]).map(d=>({id:d.id,name:d.name}))} value={filters.department_id} change={v=>set('department_id',v)} all="All departments"/>
      <label>Find intern<input type="search" placeholder="Name or email" value={filters.intern_search||''} onChange={e=>set('intern_search',e.target.value)}/></label>
      <Select name="Intern filter" values={(interns.data?.items||[]).map(u=>({id:u.id,name:u.full_name}))} value={filters.intern_user_id} change={v=>set('intern_user_id',v)} all="All interns"/>
      <Select name="Status" values={[...statuses,'open']} value={filters.status} change={v=>set('status',v)} all="All statuses"/>
      <label>Assignment date<input type="date" value={filters.assigned_date||''} onChange={e=>set('assigned_date',e.target.value)}/></label>
      <label>Deadline<input type="date" value={filters.due_date||''} onChange={e=>set('due_date',e.target.value)}/></label>
      <label>Overdue<select value={filters.overdue||''} onChange={e=>set('overdue',e.target.value)}><option value="">All deadlines</option><option value="true">Overdue only</option><option value="false">Not overdue</option></select></label></>}
      <Select name="Priority filter" values={priorities} value={filters.priority} change={v=>set('priority',v)} all="All priorities"/>
      <Select name="Morning / evening" values={periods} value={filters.period} change={v=>set('period',v)} all="All periods"/>
    </div>
    <FeedState feed={feed} retry={reload} empty="No assignments match your filters."/>
    <div className="task-list">{(!admin&&filters.view==='today'?periods:['all']).map(period=>{
      const rows=(feed.data?.items||[]).filter(t=>period==='all'||t.period===period);
      return rows.length>0&&<div key={period} className="task-group">{period!=='all'&&<h2><CalendarDays size={17}/>{label(period)} assignments</h2>}{rows.map(task=><TaskRow key={task.id} task={task} admin={admin} path={path} revision={revision} actions={actions} edit={edit} reload={reload}/>)}</div>;
    })}</div>
    <Pagination data={feed.data} page={page} setPage={setPage}/>
  </section>;
}
