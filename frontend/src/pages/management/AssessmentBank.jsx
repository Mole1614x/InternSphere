import {useState} from 'react';
import GlassCard from '../../components/ocean/GlassCard.jsx';
import {mutation,errorMessage,useManagementFeed,query,Pagination} from './shared.jsx';
const blankQuestion=()=>({prompt:'',options:['','','',''],correct_index:0});
const blank=(department)=>({department_id:Number(department)||'',sequence:0,title:'',duration_seconds:900,questions:[blankQuestion()]});
const root='/api/v1/admin/assessments/templates';
export default function AssessmentBank({departments,request}){
  const [dept,setDept]=useState(''),[page,setPage]=useState(1),[revision,setRevision]=useState(0),[edit,setEdit]=useState(null),[busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[error,setError]=useState(''),[historyId,setHistoryId]=useState(null);
  const feed=useManagementFeed(query(root,{department_id:dept,page,page_size:12}),revision,true);
  const audit=useManagementFeed(historyId?root+'/'+historyId+'/history':null,revision);
  const change=(k,v)=>setEdit(old=>({...old,[k]:v}));
  function changeQuestion(index,patch){setEdit(old=>({...old,questions:old.questions.map((q,i)=>i===index?{...q,...patch}:q)}))}
  async function save(e){
    e.preventDefault();if(busy)return;setBusy(true);setError('');setNotice('');
    const {id,updated_at,...body}=edit;
    try{
      await request(root+(id?'/'+id:''),mutation(id?'PUT':'POST',body));
      setNotice('Assessment definition saved. Existing attempts retain their original questions and duration.');
      setEdit(null);setRevision(v=>v+1);
    }catch(e){setError(errorMessage(e));}finally{setBusy(false);}
  }
  return <GlassCard className="management-form assessment-bank">
    <div className="management-heading"><div><h2>Demonstration question banks</h2><p>Configure department defaults or an exact 15-day milestone. Answers are administrator-only.</p></div><button type="button" className="ocean-button" onClick={()=>{setEdit(blank(dept));setError('');setNotice('');}}>New assessment</button></div>
    <label>Filter question banks<select value={dept} onChange={e=>{setDept(e.target.value);setPage(1);}}><option value="">All departments</option>{departments.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
    {notice&&<p role="status" className="management-notice">{notice}</p>}{error&&<p role="alert" className="management-error">{error}</p>}
    {feed.error&&<p role="alert">{feed.error}</p>}
    <div className="assessment-bank-list">{feed.data?.items?.map(t=><article key={t.id} className="assessment-bank-item"><div><strong>{t.title}</strong><p>{departments.find(d=>d.id===t.department_id)?.name||'Department'} · {t.sequence?'Day '+t.sequence*15:'Every milestone (default)'} · {t.questions.length} questions · {t.duration_seconds/60} min · v{t.version}</p></div><div className="assessment-actions"><button className="outline-button" type="button" onClick={()=>{setEdit(structuredClone(t));setError('');}}>Edit questions</button><button className="text-link" type="button" onClick={()=>setHistoryId(historyId===t.id?null:t.id)}>Change history</button></div></article>)}</div>
    <Pagination data={feed.data} page={page} setPage={setPage}/>
    {historyId&&<details open><summary>Definition audit history</summary>{audit.data?.length?audit.data.map(h=><p key={h.id}>Version {h.version} · Administrator #{h.actor_id} · {new Date(h.created_at).toLocaleString()}</p>):<p>No administrative changes recorded.</p>}</details>}
    {edit&&<form className="assessment-form" onSubmit={save}>
      <h3>{edit.id?'Edit assessment definition':'Create assessment definition'}</h3>
      <div className="management-fields">
        <label>Question bank department<select required disabled={Boolean(edit.id)} value={edit.department_id} onChange={e=>change('department_id',Number(e.target.value))}><option value="">Select department</option>{departments.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
        <label>Milestone number (0 = default)<input required disabled={Boolean(edit.id)} type="number" min="0" max="1000" value={edit.sequence} onChange={e=>change('sequence',Number(e.target.value))}/></label>
        <label>Assessment title<input required minLength={3} maxLength={180} value={edit.title} onChange={e=>change('title',e.target.value)}/></label>
        <label>Duration (minutes)<input required type="number" min="1" max="180" step="1" value={edit.duration_seconds/60} onChange={e=>change('duration_seconds',Number(e.target.value)*60)}/></label>
      </div>
      {edit.questions.map((q,i)=><fieldset key={i}><legend>Question {i+1}</legend><label>Question prompt<textarea required minLength={5} maxLength={1000} value={q.prompt} onChange={e=>changeQuestion(i,{prompt:e.target.value})}/></label>
        {q.options.map((o,j)=><div key={j} className="demo-option-editor"><label>Option {j+1}<input required maxLength={300} value={o} onChange={e=>changeQuestion(i,{options:q.options.map((v,k)=>k===j?e.target.value:v)})}/></label><label><input type="radio" name={'correct-'+i} checked={j===q.correct_index} onChange={()=>changeQuestion(i,{correct_index:j})}/>Correct</label>{q.options.length>2&&<button type="button" className="text-link" onClick={()=>changeQuestion(i,{options:q.options.filter((_,k)=>k!==j),correct_index:q.correct_index===j?0:q.correct_index>j?q.correct_index-1:q.correct_index})}>Remove</button>}</div>)}
        {q.options.length<6&&<button type="button" className="text-link" onClick={()=>changeQuestion(i,{options:[...q.options,'']})}>Add option</button>}
        {edit.questions.length>1&&<button type="button" className="text-link" onClick={()=>change('questions',edit.questions.filter((_,j)=>j!==i))}>Remove question</button>}
      </fieldset>)}
      <div className="assessment-actions">{edit.questions.length<60&&<button type="button" className="outline-button" onClick={()=>change('questions',[...edit.questions,blankQuestion()])}>Add question</button>}<button type="submit" className="ocean-button" disabled={busy}>{busy?'Saving…':'Save assessment'}</button><button type="button" className="outline-button" onClick={()=>setEdit(null)}>Cancel</button></div>
    </form>}
  </GlassCard>;
}
