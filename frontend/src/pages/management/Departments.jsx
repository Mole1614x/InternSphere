import { useState } from 'react';
import { Link, useOutletContext, useSearchParams } from 'react-router-dom';
import { Building2, Plus } from 'lucide-react';
import { useIslandActivities } from '../../features/island/ActivityProvider.jsx';
import GlassCard from '../../components/ocean/GlassCard.jsx';
import { FeedState, Heading, Notice, Pagination, query, useManagementActions, useManagementFeed } from './shared.jsx';

const path='/api/v1/admin/departments';
const initial = { name: '', code: '', description: '', is_active: true };
function DepartmentForm({ selected, busy, save, cancel }) {
  const [form,setForm] = useState(selected ? {name:selected.name, code:selected.code, description:selected.description || '', is_active:selected.is_active} : initial);
  const change = (key, value) => setForm(prev => ({...prev,[key]:value}));
  return <GlassCard className="management-form"><h2>{selected ? 'Edit department' : 'New department'}</h2>
    <form onSubmit={e=>{e.preventDefault();save({...form,description:form.description || null});}}>
      <div className="management-fields">
        <label>Department name<input required maxLength={120} value={form.name} onChange={e=>change('name',e.target.value)} /></label>
        <label>Department code<input required pattern="[a-zA-Z][a-zA-Z0-9_]*" maxLength={40} value={form.code} onChange={e=>change('code',e.target.value)} /></label>
        <label className="field-wide">Description<textarea maxLength={2000} rows={3} value={form.description} onChange={e=>change('description',e.target.value)} /></label>
      </div>
      <div className="management-actions"><button type="submit" className="ocean-button" disabled={busy}>{busy ? 'Saving…' : selected ? 'Save department' : 'Create department'}</button><button type="button" className="outline-button" disabled={busy} onClick={cancel}>Cancel</button></div>
    </form>
  </GlassCard>;
}

export default function Departments() {
  const {base}=useOutletContext();
  const {admin}=useIslandActivities();
  const [searchParams,setSearchParams]=useSearchParams();
  const selected=searchParams.get('department');
  const [q,setQ]=useState(''), [status,setStatus]=useState(''), [page,setPage]=useState(1), [version,setVersion]=useState(0), [form,setForm]=useState(null);
  const feed=useManagementFeed(selected ? path+'/'+encodeURIComponent(selected) : query(path,{q,is_active:status,page,page_size:12}),version+":"+admin.snapshot?.active_interns+":"+admin.snapshot?.total_interns);
  const list=selected && feed.data ? {...feed,data:{items:[feed.data],total:1,page:1,page_size:1}} : feed;
  const {busy,feedback,perform,setFeedback}=useManagementActions();
  const reload=()=>setVersion(n=>n+1);
  function save(payload) {
    perform(form.id ? path+'/'+form.id : path,form.id?'PATCH':'POST',payload,form.id?'Department updated':'Department created','departments',()=>{setForm(null);reload();});
  }
  return <section className="secondary-page management-page">
    <Heading base={base} title="Departments" subtitle="Manage departments and assigned intern accounts." action={<button className="ocean-button" onClick={()=>{setForm({});setFeedback(null);}}><Plus size={17}/> Add department</button>}/>
    <Notice feedback={feedback}/>
    {form!==null && <DepartmentForm key={form.id || 'new'} selected={form.id ? form : null} busy={busy} save={save} cancel={()=>setForm(null)}/>}
    {!selected ? <div className="management-filters"><label>Search departments<input type="search" placeholder="Name or code" value={q} onChange={e=>{setQ(e.target.value);setPage(1);}}/></label>
      <label>Status<select value={status} onChange={e=>{setStatus(e.target.value);setPage(1);}}><option value="">All departments</option><option value="true">Active</option><option value="false">Inactive</option></select></label></div> :
      <button className="text-link" onClick={()=>setSearchParams({})}>All departments</button>}
    <FeedState feed={list} retry={reload} empty="No departments match your filters."/>
    <div className="department-management-grid">{list.data?.items?.map(d=><GlassCard key={d.id} className="management-tile">
      <div className="management-tile-head"><Building2 size={24}/><span className="status-chip">{d.is_active?'Active':'Inactive'}</span></div>
      <h2>{d.name}</h2>{d.description&&<p>{d.description}</p>}
      <div className="management-metrics"><div><strong>{d.total_interns}</strong><span>Assigned interns</span></div><div><strong>{d.active_interns}</strong><span>Active accounts</span></div></div>
      <Link className="text-link" to={base+'/interns?department='+d.id}>View interns</Link>
      <div className="management-actions"><button className="outline-button" disabled={busy} onClick={()=>{setForm(d);setFeedback(null);}}>Edit</button>
        <button className="outline-button" disabled={busy} onClick={()=>{if(window.confirm((d.is_active?'Deactivate ':'Activate ')+d.name+'? Existing intern history is retained.')) perform(path+'/'+d.id,'PATCH',{is_active:!d.is_active},d.is_active?'Department deactivated':'Department activated','departments',reload);}}>{d.is_active?'Deactivate':'Activate'}</button></div>
    </GlassCard>)}</div>
    {!selected&&<Pagination data={list.data} page={page} setPage={setPage}/>}
  </section>;
}
