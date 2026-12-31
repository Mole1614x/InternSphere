import {useState} from 'react';
import GlassCard from '../../components/ocean/GlassCard.jsx';
import {useManagementFeed,useManagementRequest,query,mutation,Notice} from './shared.jsx';
import {useIslandActivities} from '../../features/island/ActivityProvider.jsx';
const root='/api/v1/admin/task-batches';
export default function BulkTasks({day,revision,reload}){
  const request=useManagementRequest(),{scope,role,publish}=useIslandActivities();
  const [dept,setDept]=useState(''),[mode,setMode]=useState('assign'),[selected,setSelected]=useState([]),[form,setForm]=useState({title:'',description:'',scheduled_date:day,due_date:day,period:'morning',priority:'medium',reason:''}),[confirmed,setConfirmed]=useState(false),[busy,setBusy]=useState(false),[feedback,setFeedback]=useState(null),[retry,setRetry]=useState(0),[requestId,setRequestId]=useState(()=>crypto.randomUUID());
  const depts=useManagementFeed('/api/v1/admin/departments?is_active=true&page_size=100',revision);
  const eligible=useManagementFeed(dept&&mode==='assign'?root+'/eligible/'+dept:null,revision);
  const tasks=useManagementFeed(dept&&mode!=='assign'?query('/api/v1/admin/tasks',{department_id:dept,view:'all',page_size:100}):null,revision);
  const past=useManagementFeed(root,revision+':'+retry);
  const choices=mode==='assign'?(eligible.data?.items||[]):(tasks.data?.items||[]).filter(t=>!['completed','cancelled'].includes(t.status));
  const reset=()=>{setSelected([]);setConfirmed(false);setRequestId(crypto.randomUUID());setFeedback(null);};
  const change=(k,v)=>{setForm(f=>({...f,[k]:v}));setConfirmed(false);setRequestId(crypto.randomUUID());};
  const choose=id=>{setSelected(ids=>ids.includes(id)?ids.filter(x=>x!==id):ids.length<100?[...ids,id]:ids);setConfirmed(false);setRequestId(crypto.randomUUID());};
  async function submit(e){e.preventDefault();if(!confirmed||!selected.length||busy)return;setBusy(true);setFeedback(null);
    const common={request_id:requestId,department_id:Number(dept),confirm:true};
    const payload=mode==='assign'?{...common,intern_user_ids:selected,title:form.title,description:form.description,scheduled_date:form.scheduled_date,due_date:form.due_date,period:form.period,priority:form.priority}:{...common,tasks:choices.filter(t=>selected.includes(t.id)).map(t=>({id:t.id,version:t.version})),operation:mode,reason:form.reason,...(mode==='deadline'?{due_date:form.due_date}:{})};
    try{const {data}=await request(root+(mode==='assign'?'':'/modify'),mutation('POST',payload));reset();setFeedback({message:data.affected+' assignments updated · batch #'+data.id,error:false});setRetry(n=>n+1);reload();publish({scope,role,id:'batch:'+data.id,source:'tasks',title:'Bulk task operation saved',description:data.affected+' assignments',type:'success',priority:2,tone:'green',route:'tasks',expiresAt:Date.now()+6000,dismissible:true});}catch(err){setFeedback({message:err.message,error:true});}finally{setBusy(false);}
  }
  return <GlassCard className="bulk-task-card"><details><summary>Bulk task management</summary><p className="management-note">Select a department, review up to 100 recipients or open assignments, and confirm the entire batch.</p><form onSubmit={submit}><div className="management-fields">
    <label>Bulk operation<select value={mode} disabled={busy} onChange={e=>{setMode(e.target.value);reset();}}><option value="assign">Assign to interns</option><option value="deadline">Change deadlines</option><option value="cancel">Cancel tasks</option></select></label>
    <label>Bulk department<select required value={dept} disabled={busy} onChange={e=>{setDept(e.target.value);reset();}}><option value="">Select department</option>{depts.data?.items.map(d=><option value={d.id} key={d.id}>{d.name}</option>)}</select></label>
    {mode==='assign'&&<><label className="field-wide">Bulk task title<input required maxLength={180} value={form.title} onChange={e=>change('title',e.target.value)}/></label><label className="field-wide">Bulk description<textarea required maxLength={10000} value={form.description} onChange={e=>change('description',e.target.value)}/></label><label>Scheduled date<input type="date" min={day} required value={form.scheduled_date} onChange={e=>change('scheduled_date',e.target.value)}/></label><label>Period<select value={form.period} onChange={e=>change('period',e.target.value)}><option>morning</option><option>evening</option></select></label><label>Priority<select value={form.priority} onChange={e=>change('priority',e.target.value)}>{['low','medium','high','urgent'].map(p=><option key={p}>{p}</option>)}</select></label></>}
    {mode!=='cancel'&&<label>Batch deadline<input type="date" required value={form.due_date} onChange={e=>change('due_date',e.target.value)}/></label>}
    {mode!=='assign'&&<label className="field-wide">Change reason<textarea required minLength={5} maxLength={1000} value={form.reason} onChange={e=>change('reason',e.target.value)}/></label>}</div>
    {dept&&<><div className="management-actions"><strong>{selected.length} selected</strong><button type="button" className="outline-button" disabled={busy} onClick={()=>{setSelected(choices.slice(0,100).map(x=>x.id));setConfirmed(false);setRequestId(crypto.randomUUID());}}>Select first {Math.min(100,choices.length)}</button><button type="button" className="text-link" disabled={busy} onClick={reset}>Clear selection</button></div>
    <div className="bulk-selection">{choices.map(x=><label className="project-check" key={x.id}><input type="checkbox" checked={selected.includes(x.id)} disabled={busy||(!selected.includes(x.id)&&selected.length>=100)} onChange={()=>choose(x.id)}/>{mode==='assign'?x.name:x.title+' · '+x.intern_name}</label>)}</div>{(eligible.error||tasks.error)&&<p role="alert">{eligible.error||tasks.error}</p>}{!choices.length&&<p>No eligible records to select.</p>}</>}
    <label className="project-check"><input type="checkbox" checked={confirmed} disabled={!selected.length||busy} onChange={e=>setConfirmed(e.target.checked)}/> I reviewed these {selected.length} selected records and confirm this operation.</label>
    <button className="ocean-button" type="submit" disabled={!confirmed||!selected.length||busy}>{busy?'Saving batch…':'Confirm bulk operation'}</button><Notice feedback={feedback}/></form>
    <h3>Recent batch receipts</h3>{past.data?.items?.slice(0,10).map(r=><p key={r.id}>#{r.id} · {r.operation} · {r.affected} assignments · {r.completed??0} completed · {r.cancelled??0} cancelled · {new Date(r.created_at).toLocaleString()}</p>)}{!past.data?.items?.length&&<p className="management-note">No batch receipts.</p>}
  </details></GlassCard>
}
