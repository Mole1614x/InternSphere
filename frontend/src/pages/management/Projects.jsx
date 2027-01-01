import {useRef,useState,useEffect} from 'react';
import {useOutletContext,useSearchParams} from 'react-router-dom';
import {FolderOpen,FileText,UploadCloud,Download,CheckCircle2,ChevronRight} from 'lucide-react';
import GlassCard from '../../components/ocean/GlassCard.jsx';
import {RedNumber} from '../../components/ocean/WorkTimer.jsx';
import {useIslandActivities} from '../../features/island/ActivityProvider.jsx';
import {Heading,Notice,FeedState,Pagination,query,mutation,useManagementFeed,useManagementRequest,errorMessage} from './shared.jsx';
import {uploadProjectFile,bytesLabel,fileAccept} from '../../features/workspace/projectTransfer.js';
import {AttachmentPreview} from "./AttachmentPreview.jsx";
import ProgressBar from '../../components/ocean/ProgressBar.jsx';

const states=['assigned','draft','submitted','under_review','revision_required','approved'];
const label=s=>({revision_required:'Revision required',under_review:'Under review'}[s]||String(s||'').replaceAll('_',' ').replace(/^./,c=>c.toUpperCase()));
const dateText=s=>s?new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeZone:'UTC'}).format(new Date(s.length===10?s+'T00:00:00Z':s)):'—';
const dateInput=(s)=>s||new Date().toISOString().slice(0,10);
const fields=['title','description','objectives','instructions','deliverables'];
const pathname=(role,id)=>'/api/v1/'+role+'/projects/assignments/'+id;
function Badge({status}){return <span className={'status-chip project-status project-status-'+status}>{label(status)}</span>}
function ProjectForm({initial,departments,today,busy,save,cancel}){
  const [values,setValues]=useState(()=>initial?Object.fromEntries([...fields,'department_id','available_on','deadline'].map(k=>[k,initial[k]])):{title:'',description:'',objectives:'',instructions:'',deliverables:'',department_id:'',available_on:dateInput(today),deadline:dateInput(today)});
  const [reason,setReason]=useState(''),[confirm,setConfirm]=useState(false);
  const change=(k,v)=>setValues(old=>({...old,[k]:v}));
  return <GlassCard className="management-form"><h2>{initial?'Edit project':'Create project'}</h2>
    <form onSubmit={e=>{e.preventDefault();save(initial?{...Object.fromEntries(fields.map(k=>[k,values[k]])),deadline:values.deadline,version:initial.version,reason:reason||null,confirm}:{...values,department_id:Number(values.department_id)});}}>
      <div className="management-fields">
      <label>Project title<input required maxLength={180} value={values.title} onChange={e=>change('title',e.target.value)}/></label>
      {!initial&&<label>Department<select aria-label="Project department" required value={values.department_id} onChange={e=>change('department_id',e.target.value)}><option value="">Select department</option>{departments.filter(d=>d.is_active).map(d=><option value={d.id} key={d.id}>{d.name}</option>)}</select></label>}
      {!initial&&<label>Available from<input type="date" required min={dateInput(today)} value={values.available_on} onChange={e=>change('available_on',e.target.value)}/></label>}
      <label>Deadline<input type="date" min={initial?.deadline||values.available_on} required value={values.deadline} onChange={e=>change('deadline',e.target.value)}/></label>
      {fields.slice(1).map(k=><label key={k} className="project-wide">{label(k)}<textarea required maxLength={10000} rows={2} value={values[k]} onChange={e=>change(k,e.target.value)}/></label>)}
      {initial&&values.deadline!==initial.deadline&&<><label className="project-wide">Reason for extension<textarea required minLength={5} maxLength={2000} value={reason} onChange={e=>setReason(e.target.value)}/></label><label className="project-check"><input type="checkbox" required checked={confirm} onChange={e=>setConfirm(e.target.checked)}/> Confirm deadline extension</label></>}
      </div><div className="project-actions"><button className="ocean-button" disabled={busy} type="submit">{initial?'Save changes':'Create project'}</button><button className="outline-button" type="button" onClick={cancel}>Cancel</button></div>
    </form></GlassCard>
}
function Allocation({p,busy,allocate,revision}){
  const [q,setQ]=useState(''),[selected,setSelected]=useState([]),[all,setAll]=useState(false),[confirmed,setConfirmed]=useState(false),[page,setPage]=useState(1);
  const candidates=useManagementFeed(query('/api/v1/admin/interns',{department_id:p.department_id,is_active:true,q,page,page_size:20}),revision);
  const eligible=(candidates.data?.items||[]).filter(u=>u.intern_profile.end_date>=p.deadline&&u.intern_profile.joining_date<=p.deadline);
  return <GlassCard className="management-form"><h2>Allocate project</h2><p className="workspace-status">Only active interns in {p.department_name} whose internship covers the deadline are eligible.</p>
    <div className="management-fields"><label>Search eligible interns<input value={q} onChange={e=>{setQ(e.target.value);setPage(1)}} placeholder="Search by name"/></label><label className="project-check"><input type="checkbox" checked={all} onChange={e=>{setAll(e.target.checked);setConfirmed(false);setSelected([])}}/> All eligible department interns</label></div>
    {!all&&<><FeedState feed={candidates} retry={()=>setPage(1)} empty="No matching interns."/><div className="project-eligible">{eligible.map(u=><label className="project-check" key={u.id}><input type="checkbox" checked={selected.includes(u.id)} onChange={e=>setSelected(old=>e.target.checked?[...old,u.id]:old.filter(x=>x!==u.id))}/>{u.full_name}</label>)}</div><Pagination data={candidates.data} page={page} setPage={setPage}/></>}
    {all&&<label className="project-check"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> Confirm allocation to all eligible interns</label>}
    <button className="ocean-button" disabled={busy||(all?!confirmed:!selected.length)} onClick={()=>allocate({version:p.version,intern_user_ids:selected,all_department:all,confirm:confirmed})}>{all?'Allocate to department':'Assign '+selected.length+' intern(s)'}</button>
  </GlassCard>
}
function PersonalProjectForm({today,busy,save,cancel}){
  const [title,setTitle]=useState(''),[description,setDescription]=useState(''),[deadline,setDeadline]=useState(dateInput(today));
  return <GlassCard className="management-form"><h2>New individual contribution</h2>
    <form onSubmit={e=>{e.preventDefault();save({title,description,deadline});}}>
      <div className="management-fields"><label>Project title<input required maxLength={180} value={title} onChange={e=>setTitle(e.target.value)}/></label>
        <label>Deadline<input required type="date" min={dateInput(today)} value={deadline} onChange={e=>setDeadline(e.target.value)}/></label>
        <label className="project-wide">Project description<textarea required maxLength={10000} rows={3} value={description} onChange={e=>setDescription(e.target.value)}/></label></div>
      <p className="management-note">Only you can submit this contribution. Your department is assigned automatically, and an administrator reviews the deliverables.</p>
      <div className="project-actions"><button className="ocean-button" disabled={busy}>Create contribution</button><button type="button" className="outline-button" onClick={cancel}>Cancel</button></div>
    </form></GlassCard>;
}
function DraftForm({a,busy,save}){
  const s=a.current?.status==='draft'?a.current:null;
  const [values,setValues]=useState({description:s?.description||'',note:s?.note||'',repository_url:s?.repository_url||''});
  const change=(k,v)=>setValues(old=>({...old,[k]:v}));
  return <form className="project-draft" onSubmit={e=>{e.preventDefault();save({...values,repository_url:values.repository_url||null,version:a.version})}}>
    <h3>{s?'Edit draft':'Prepare '+(a.status==='revision_required'?'new version':'submission')}</h3>
    <div className="management-fields"><label className="project-wide">Submission description<textarea maxLength={5000} rows={2} value={values.description} onChange={e=>change('description',e.target.value)}/></label>
      <label className="project-wide">Submission note<textarea maxLength={5000} rows={2} value={values.note} onChange={e=>change('note',e.target.value)}/></label>
      <label className="project-wide">Repository link (optional)<input type="url" maxLength={500} placeholder="https://github.com/your/repository" value={values.repository_url} onChange={e=>change('repository_url',e.target.value)}/></label></div>
    <button className="outline-button" disabled={busy} type="submit">{s?'Save draft':'Create draft'}</button>
  </form>
}
function ReviewForm({a,busy,run}){
  const [decision,setDecision]=useState('under_review'),[feedback,setFeedback]=useState(''),[confirmed,setConfirmed]=useState(false),[deadline,setDeadline]=useState(''),[reason,setReason]=useState('');
  const blocked=a.current?.files?.some(f=>!f.downloadable);
  const options=['under_review','feedback','revision_required','approved'].filter(d=>!(a.status==='under_review'&&d==='under_review')&&!(blocked&&d==='approved'));
  const current=options.includes(decision)?decision:options[0];
  return <form className="project-draft" onSubmit={e=>{e.preventDefault();run({version:a.version,submission_id:a.current.id,decision:current,feedback,confirm:true,revised_deadline:current==='revision_required'?(deadline||null):null,deadline_reason:current==='revision_required'?(reason||null):null});}}>
    <h3>Review version {a.current.number}</h3>{blocked&&<p className="management-notice">Some attachments are quarantined. Approval is disabled until security clearance.</p>}
    <div className="management-fields"><label>Review decision<select aria-label="Review decision" value={current} onChange={e=>{setDecision(e.target.value);setConfirmed(false)}}>{options.map(d=><option key={d} value={d}>{({under_review:'Begin review',feedback:'Add feedback',revision_required:'Request revision',approved:'Approve submission'})[d]}</option>)}</select></label>
    <label className="project-wide">Feedback / instructions<textarea rows={3} maxLength={5000} required={['revision_required','feedback'].includes(current)} minLength={['revision_required','feedback'].includes(current)?5:0} value={feedback} onChange={e=>setFeedback(e.target.value)}/></label>
    {current==='revision_required'&&<><label>Revised deadline (optional)<input type="date" min={a.deadline} value={deadline} onChange={e=>setDeadline(e.target.value)}/></label>{deadline&&<label>Reason for extension<input required minLength={5} value={reason} onChange={e=>setReason(e.target.value)}/></label>}</>}
    <label className="project-check"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> Confirm decision for this version</label></div>
    <button type="submit" className="ocean-button" disabled={busy||!confirmed}>{({under_review:'Begin review',feedback:'Save feedback',revision_required:'Request revision',approved:'Approve submission'})[current]}</button>
  </form>
}
function Versions({a,role,download,remove,busy,preview,request,rescan}){
  return <section className="project-versions"><h3>Submission history</h3>{!a.submissions?.length&&<p className="workspace-status">No finalized submissions yet.</p>}{a.submissions?.map(s=><article key={s.id} className="project-version">
    <div className="project-row"><div><strong>Version {s.number}{s.id===a.current?.id?' · Current':''}</strong><p className="workspace-status">{s.submitted_at?dateText(s.submitted_at):'Draft — not submitted'}</p></div><Badge status={s.status}/></div>
    {s.description&&<p>{s.description}</p>}{s.note&&<p className="project-copy">{s.note}</p>}
    {s.repository_url&&<p><a className="text-link" href={s.repository_url} target="_blank" rel="noopener noreferrer">Open repository ↗</a></p>}
    {s.files?.map(f=><div className="project-file" key={f.id}><FileText size={18}/><div><strong>{f.original_name}</strong><small>{bytesLabel(f.size_bytes)} · {label(f.validation_status)}{f.scanned_at?' · Scanned '+dateText(f.scanned_at):''}</small></div>
      {f.downloadable&&<AttachmentPreview key={a.id+':'+f.id} file={f} path={pathname(role,a.id)+'/files/'+f.id} preview={preview} request={request}/>}
      {f.downloadable&&<button className="outline-button" disabled={busy} onClick={()=>download(f)} aria-label={'Download '+f.original_name}><Download size={16}/> Download</button>}
      {rescan&&!f.downloadable&&['quarantined','cleared'].includes(f.validation_status)&&<button className="outline-button" disabled={busy} onClick={()=>rescan(f)}>Retry security scan</button>}{role==='intern'&&s.status==='draft'&&!a.project.archived_at&&<button className="text-link" disabled={busy} onClick={()=>remove(s,f)} aria-label={'Remove '+f.original_name}>Remove</button>}</div>)}
    {s.reviews?.map(r=><div key={r.id} className="project-feedback"><strong>{label(r.decision)} · {r.reviewer_name}</strong><small>{dateText(r.created_at)}</small>{r.feedback&&<p>{r.feedback}</p>}</div>)}
    {s.requirements_snapshot?.title&&<details><summary>Requirements at submission</summary>{['title','description','objectives','instructions','deliverables','deadline'].map(k=><p key={k}><strong>{label(k)}:</strong> {s.requirements_snapshot[k]}</p>)}</details>}
  </article>)}</section>
}

export default function Projects(){
  const {base,role,preview}=useOutletContext(),admin=role==='admin';
  const {projects,publish,cancel,scope}=useIslandActivities(),request=useManagementRequest();
  const [params,navigateParams]=useSearchParams(),[page,setPage]=useState(1),[revision,setRevision]=useState(0),[busy,setBusy]=useState(false),[feedback,setFeedback]=useState(null);
  const [form,setForm]=useState(''),[allocation,setAllocation]=useState(false),[archive,setArchive]=useState(false),[reason,setReason]=useState(''),[confirmed,setConfirmed]=useState(false),[deadline,setDeadline]=useState(''),[extend,setExtend]=useState(false),[submitConfirm,setSubmitConfirm]=useState(false);
  const [uploading,setUploading]=useState(null),[chosen,setChosen]=useState([]),lock=useRef(false),abort=useRef(null);
  const [detailOverride,setDetailOverride]=useState(null),[projectOverride,setProjectOverride]=useState(null);
  // React Router search-param callbacks are not queued like React state updates.
  // Preserve a pending tab change when the user immediately types in a filter.
  const renderedQuery=params.toString(),queryRef=useRef({rendered:renderedQuery,pending:renderedQuery});
  if(queryRef.current.rendered!==renderedQuery)queryRef.current={rendered:renderedQuery,pending:renderedQuery};
  function setParams(update){
    const next=new URLSearchParams(typeof update==='function'?update(new URLSearchParams(queryRef.current.pending)):update);
    queryRef.current.pending=next.toString();navigateParams(next);
  }
  const tab=admin?(params.get('tab')|| (params.get('assignment')?'assignments':'projects')):'assignments';
  const assignment=params.get('assignment'),pid=params.get('project');
  const root='/api/v1/'+role+'/projects',listPath=admin&&tab==='assignments'?root+'/assignments':root;
  const filters=Object.fromEntries(['q','status','department_id','project_id','intern_user_id','overdue','archived','deadline_from','deadline_to','submitted_from','submitted_to','sort'].map(k=>[k,params.get(k)||'']));
  const rev=revision+':'+projects.revision;
  const list=useManagementFeed(query(listPath,{...filters,page,page_size:12}),rev,true);
  const dept=useManagementFeed(admin?query('/api/v1/admin/departments',{page_size:100}):null);
  const detail=useManagementFeed(assignment?pathname(role,assignment):null,rev,true);
  const projectDetail=useManagementFeed(admin&&pid?root+'/'+pid:null,rev,true);
  const a=String(detailOverride?.id)===assignment&&(!detail.data||detailOverride.version>=detail.data.version)?detailOverride:String(detail.data?.id)===assignment?detail.data:null;
  const p=String(projectOverride?.id)===pid&&(!projectDetail.data||projectOverride.version>projectDetail.data.version)?projectOverride:String(projectDetail.data?.id)===pid?projectDetail.data:null;
  const summary=projects.snapshot?.summary,limits=projects.snapshot?.storage;
  useEffect(()=>()=>abort.current?.abort(),[]);
  function reset(){setForm('');setAllocation(false);setArchive(false);setExtend(false);setConfirmed(false);setReason('');setDeadline('');setSubmitConfirm(false);setChosen([]);setFeedback(null);setDetailOverride(null);setProjectOverride(null);}
  function param(k,v){setPage(1);setParams(old=>{const x=new URLSearchParams(old);v?x.set(k,v):x.delete(k);return x;})}
  function open(k,v){reset();setParams(old=>{const x=new URLSearchParams(old);x.delete('project');x.delete('assignment');if(v)x.set(k,v);return x;})}
  function changeTab(t){reset();setPage(1);setParams({tab:t});}
  function announce(title,priority=2,id='project-action:'+crypto.randomUUID(),extra={}){
    publish({scope,role,id,source:'projects',type:priority===1?'warning':priority===3?'progress':'success',priority,tone:priority===1?'amber':'green',title,route:'projects',expiresAt:priority===3?null:Date.now()+7000,dismissible:priority!==3,...extra});
  }
  function changed(){setRevision(v=>v+1);projects.invalidate();}
  async function act(path,method,body,title,after){
    if(lock.current)return;lock.current=true;setBusy(true);setFeedback(null);
    try{const {data}=await request(path,mutation(method,body));setFeedback({message:title,error:false});announce(title);if(data?.project&&data?.submissions)setDetailOverride(data);if(data?.department_id&&data?.title)setProjectOverride(data);after?.(data);changed();}
    catch(e){setFeedback({message:errorMessage(e),error:true});announce('Project change not saved',1);changed();}
    finally{lock.current=false;setBusy(false);}
  }
  async function upload(){
    if(lock.current||!a||!chosen.length)return;lock.current=true;setBusy(true);setFeedback(null);
    const ctl=new AbortController();abort.current=ctl;let current=a,uploaded=0;
    const eventId='project-upload:'+crypto.randomUUID();
    try{
      for(const file of chosen){
        if(ctl.signal.aborted)throw Error('Upload cancelled.');
        const path=pathname(role,a.id)+'/submissions/'+current.current.id+'/files';
        const onProgress=value=>{setUploading({name:file.name,value});announce('Uploading project file',3,eventId,{progress:value,compact:'Uploading '+value+'%'});};
        onProgress(0);
        let result;
        if(preview){const body=new FormData();body.append('file',file);body.append('version',String(current.version));result=await request(path,{method:'POST',body,signal:ctl.signal});onProgress(100);}
        else result=await uploadProjectFile(path,file,current.version,{onProgress,signal:ctl.signal});
        current=result.data;setDetailOverride(current);uploaded++;
      }
      setFeedback({message:'Attachments uploaded and saved.',error:false});announce('Project upload completed');
    }catch(e){setFeedback({message:errorMessage(e),error:true});announce('Project upload not completed',1);}
    finally{cancel(eventId);setChosen(old=>old.slice(uploaded));setUploading(null);setBusy(false);lock.current=false;abort.current=null;changed();}
  }
  async function download(f){
    const path=pathname(role,a.id)+'/files/'+f.id;
    try{
      if(preview){const {data}=await request(path);const url=URL.createObjectURL(data);const el=document.createElement('a');el.href=url;el.download=f.original_name;el.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
      else {const res=await fetch(path,{credentials:'same-origin',redirect:'error',cache:'no-store'});if(!res.ok)throw Error('File download unavailable.');const blob=await res.blob();const url=URL.createObjectURL(blob);const el=document.createElement('a');el.href=url;el.download=f.original_name;el.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
    }catch(e){setFeedback({message:errorMessage(e),error:true});announce('Download unavailable',1);}
  }
  return <section className="secondary-page project-page">
    <Heading base={base} title={admin?'Projects':'Project Workspace'} subtitle={admin?'Allocate deliverables and review submitted versions.':'Your assignments, deliverables and feedback.'} action={<button className="ocean-button" disabled={busy} onClick={()=>{open(admin?'project':'assignment',null);setForm(admin?'create':'personal')}}>{admin?'New project':'New contribution'}</button>}/>
    {summary&&<GlassCard className="project-metrics">{(admin?[['Projects',summary.projects],['Assignments',summary.total],['Pending reviews',summary.pending_reviews],['Revision required',summary.revision_required],['Approved',summary.approved],['Overdue',summary.overdue]]:[['Assigned',summary.total],['In progress',summary.draft],['Awaiting review',summary.pending_reviews],['Revision required',summary.revision_required],['Approved',summary.approved],['Overdue',summary.overdue]]).map(([k,v])=><div key={k}><small>{k}</small><strong><RedNumber value={String(v)}/></strong></div>)}</GlassCard>}
    {projects.status==='stale'&&<p role="alert" className="management-notice">Project summary unavailable. <button className="text-link" onClick={projects.refresh}>Retry</button></p>}
    <div aria-live="polite"><Notice feedback={feedback}/></div>
    {form==='personal'&&!admin&&<PersonalProjectForm today={projects.snapshot?.organization_date} busy={busy} cancel={()=>setForm('')} save={body=>act(root,'POST',body,'Contribution created',x=>{setForm('');param('assignment',x.id)})}/>}
    {form==='create'&&<ProjectForm departments={dept.data?.items||[]} today={projects.snapshot?.organization_date} busy={busy} cancel={()=>setForm('')} save={body=>act(root,'POST',body,'Project created',x=>{setForm('');param('project',x.id)})}/>}
    {admin&&<div className="appearance-options" role="group" aria-label="Project view"><button aria-pressed={tab==='projects'} disabled={busy} onClick={()=>changeTab('projects')}>Projects</button><button aria-pressed={tab==='assignments'} disabled={busy} onClick={()=>changeTab('assignments')}>Assignments & reviews</button></div>}
    <div className="management-filters project-filters">
      <label>Search<input value={filters.q} onChange={e=>param('q',e.target.value)} placeholder={admin?'Project or intern':'Project title'}/></label>
      {tab==='assignments'&&<label>Status<select aria-label="Status" value={filters.status} onChange={e=>param('status',e.target.value)}><option value="">All statuses</option>{states.map(s=><option key={s} value={s}>{label(s)}</option>)}</select></label>}
      {admin&&<label>Department<select aria-label="Filter by department" value={filters.department_id} onChange={e=>param('department_id',e.target.value)}><option value="">All departments</option>{dept.data?.items.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label>}
      <label>Archive<select aria-label="Archive" value={filters.archived} onChange={e=>param('archived',e.target.value)}><option value="">All projects</option><option value="false">Active</option><option value="true">Archived</option></select></label>
      {tab==='assignments'&&<><label>Deadline<select aria-label="Deadline filter" value={filters.overdue} onChange={e=>param('overdue',e.target.value)}><option value="">All deadlines</option><option value="true">Overdue</option><option value="false">Not overdue</option></select></label><label>Sort<select aria-label="Sort" value={filters.sort||'deadline'} onChange={e=>param('sort',e.target.value)}><option value="deadline">Deadline</option><option value="recent">Recently updated</option><option value="name">Project title</option></select></label></>}
    </div>
    {admin&&tab==='assignments'&&<details className="project-more-filters"><summary>More filters</summary><div className="management-filters">{[['project_id','Project ID','number'],['intern_user_id','Intern ID','number'],['deadline_from','Deadline from','date'],['deadline_to','Deadline to','date'],['submitted_from','Submitted from','date'],['submitted_to','Submitted to','date']].map(([key,title,type])=><label key={key}>{title}<input type={type} value={filters[key]} onChange={e=>param(key,e.target.value)}/></label>)}</div></details>}
    <FeedState feed={list} retry={()=>setRevision(v=>v+1)} empty={admin?'No projects match your filters.':'No projects assigned yet.'}/>
    <div className="project-grid">{list.data?.items.map(row=>{const item=tab==='projects'?row:row.project;return <GlassCard className="project-card" key={row.id}><div className="project-row"><FolderOpen size={22}/><Badge status={item.archived_at?'archived':row.status}/></div><h2>{item.title}</h2><p>{item.department_name}{admin&&row.intern_name?' · '+row.intern_name:''}</p><p>Due {dateText(row.deadline)}{row.overdue?' · Overdue':''}{row.current?' · Version '+row.current.number:''}</p><button disabled={busy} className="text-link" onClick={()=>open(tab==='projects'?'project':'assignment',row.id)}>View details <ChevronRight size={16}/></button></GlassCard>})}</div>
    <Pagination data={list.data} page={page} setPage={setPage}/>
    {pid&&admin&&<>{!p&&<FeedState feed={projectDetail} retry={()=>setRevision(v=>v+1)}/>}
      {p&&<GlassCard className="management-form project-detail"><div className="project-row"><h2>{p.title}</h2><button className="outline-button" disabled={busy} onClick={()=>open('project',null)}>Close</button></div><p>{p.department_name} · Due {dateText(p.deadline)}</p>
      {fields.slice(1).map(k=><div className="project-content" key={k}><h3>{label(k)}</h3><p>{p[k]}</p></div>)}
      {!p.archived_at&&<div className="project-actions">{!p.personal&&<button className="ocean-button" disabled={busy} onClick={()=>setAllocation(v=>!v)}>Allocate project</button>}<button className="outline-button" disabled={busy} onClick={()=>setForm(form==='edit'?'':'edit')}>Edit project</button><button className="outline-button" disabled={busy} onClick={()=>{setArchive(v=>!v);setConfirmed(false)}}>Archive project</button></div>}
      <button className="text-link" onClick={()=>{reset();setPage(1);setParams({tab:'assignments',project_id:p.id})}}>View assigned interns</button>
      {p.history?.length>0&&<details><summary>Project change history</summary>{p.history.map(h=><p key={h.id}>{label(h.action)} · {dateText(h.created_at)} {h.changes?.reason&&'· '+h.changes.reason}</p>)}</details>}
      {archive&&!p.archived_at&&<form className="project-draft" onSubmit={e=>{e.preventDefault();act(root+'/'+p.id+'/archive','POST',{version:p.version,reason,confirm:true},'Project archived',()=>setArchive(false))}}><label>Archive reason<input value={reason} minLength={5} required onChange={e=>setReason(e.target.value)}/></label><label className="project-check"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> Preserve history and close further changes</label><button type="submit" className="ocean-button" disabled={busy||!confirmed}>Confirm archive</button></form>}
      </GlassCard>}
      {p&&form==='edit'&&<ProjectForm key={p.id+':'+p.version} initial={p} departments={dept.data?.items||[]} busy={busy} cancel={()=>setForm('')} save={body=>act(root+'/'+p.id,'PATCH',body,'Project updated',()=>setForm(''))}/>}
      {p&&allocation&&!p.archived_at&&<Allocation key={p.id+':'+p.version} p={p} busy={busy} revision={rev} allocate={body=>act(root+'/'+p.id+'/allocate','POST',body,'Project allocation saved',data=>{setProjectOverride(data.project);setFeedback({message:data.added+' assigned · '+data.already_assigned+' already allocated',error:false});setAllocation(false)})}/>}
    </>}
    {assignment&&<>{!a&&<FeedState feed={detail} retry={()=>setRevision(v=>v+1)}/>}
      {a&&<GlassCard className="management-form project-detail"><div className="project-row"><h2>{a.project.title}</h2><button className="outline-button" disabled={busy} onClick={()=>open('assignment',null)}>Close</button></div>
      <div className="project-row"><p>{a.project.department_name}{admin?' · '+a.intern_name:''} · Due {dateText(a.deadline)}{a.overdue?' · Overdue':''}</p><Badge status={a.status}/></div>
      {a.project.archived_at&&<p className="management-notice">Archived — history remains available and read-only.</p>}
      {fields.slice(1).map(k=><div className="project-content" key={k}><h3>{label(k)}</h3><p>{a.project[k]}</p></div>)}
      {!a.project.archived_at&&!admin&&['assigned','draft','revision_required'].includes(a.status)&&<DraftForm key={a.id+':'+a.current?.id+':'+a.version} a={a} busy={busy} save={body=>act(pathname(role,a.id)+'/draft','POST',body,'Draft saved')}/>}
      {!admin&&!a.project.archived_at&&a.status==='draft'&&<div className="project-draft"><h3>Attachments</h3>
        {!limits?.configured&&<p className="management-notice" role="status">Private file storage is unavailable. You can save a draft or submit an allowed repository link.</p>}
        {limits?.configured&&<><p className="workspace-status">Up to {limits.max_files} files · {bytesLabel(limits.max_file_bytes)} each · {bytesLabel(limits.max_total_bytes)} total.{limits.quarantine?(limits.scanner_configured?' Files are scanned; failures remain quarantined.':' Files remain quarantined pending security clearance.'):''}</p>
          <label className="project-upload-zone"><UploadCloud size={22}/> Choose files<input type="file" multiple accept={fileAccept} disabled={busy} onChange={e=>{setChosen(Array.from(e.target.files||[]));e.target.value=''}}/></label>
          {chosen.length>0&&<p>{chosen.map(f=>f.name).join(', ')}</p>}
          {uploading&&<div role="status"><p>Uploading {uploading.name} · {uploading.value}%</p><ProgressBar value={uploading.value} label="Upload progress"/><button className="outline-button" onClick={()=>abort.current?.abort()}>Cancel upload</button></div>}
          <button className="outline-button" disabled={busy||!chosen.length} onClick={upload}>Upload attachments</button></>}
        <label className="project-check"><input type="checkbox" checked={submitConfirm} onChange={e=>setSubmitConfirm(e.target.checked)}/> Confirm final submission; this version will be locked.</label>
        <button className="ocean-button" disabled={busy||!submitConfirm||(!a.current.files?.length&&!a.current.repository_url)} onClick={()=>act(pathname(role,a.id)+'/submit','POST',{version:a.version,submission_id:a.current.id,confirm:true},'Project submitted',()=>setSubmitConfirm(false))}>Submit version {a.current.number}</button></div>}
      {admin&&!a.project.archived_at&&['submitted','under_review'].includes(a.status)&&<ReviewForm key={a.id+':'+a.version} a={a} busy={busy} run={body=>act(pathname(role,a.id)+'/review','POST',body,({under_review:'Review started',feedback:'Feedback saved',revision_required:'Revision requested',approved:'Project approved'})[body.decision])}/>}
      {admin&&!a.project.archived_at&&a.status!=='approved'&&<><button className="text-link" onClick={()=>{setExtend(v=>!v);setConfirmed(false);setReason('');setDeadline('')}}>Extend assignment deadline</button>{extend&&<form className="project-draft" onSubmit={e=>{e.preventDefault();act(pathname(role,a.id)+'/deadline','POST',{version:a.version,deadline,reason,confirm:true},'Deadline extended',()=>setExtend(false))}}><div className="management-fields"><label>New deadline<input required type="date" min={a.deadline} value={deadline} onChange={e=>setDeadline(e.target.value)}/></label><label>Reason<input required minLength={5} value={reason} onChange={e=>setReason(e.target.value)}/></label><label className="project-check"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> Confirm extension</label></div><button type="submit" className="ocean-button" disabled={busy||!confirmed}>Extend deadline</button></form>}</>}
      <Versions a={a} role={role} busy={busy} download={download} preview={preview} request={request} rescan={admin&&!preview&&!a.project.archived_at&&limits?.scanner_configured?f=>act(pathname(role,a.id)+'/files/'+f.id+'/rescan','POST',{version:a.version},'Security scan completed'):null} remove={(s,f)=>{if(window.confirm('Remove this draft attachment?'))act(pathname(role,a.id)+'/submissions/'+s.id+'/files/'+f.id+'?version='+a.version,'DELETE',undefined,'Attachment removed')}}/>
      {a.history?.length>0&&<details><summary>Activity history</summary>{a.history.map(h=><p key={h.id}>{label(h.action)} · {dateText(h.created_at)}{h.changes?.reason?' · '+h.changes.reason:''}</p>)}</details>}
      {a.status==='approved'&&<p className="project-approved"><CheckCircle2 size={18}/> Approved — finalized versions remain locked.</p>}
      </GlassCard>}</>}

  </section>
}
