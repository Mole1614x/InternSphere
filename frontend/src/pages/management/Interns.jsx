import { useEffect, useState } from 'react';
import { Link, useOutletContext, useSearchParams } from 'react-router-dom';
import { Plus, UserRound } from 'lucide-react';
import GlassCard from '../../components/ocean/GlassCard.jsx';
import ProgressBar from '../../components/ocean/ProgressBar.jsx';
import { useAuth } from '../../features/auth/AuthProvider.jsx';
import { FeedState, Heading, Notice, Pagination, mutation, query, useManagementActions, useManagementFeed } from './shared.jsx';

const path='/api/v1/admin/interns';
const departmentPath='/api/v1/admin/departments';
function DateEstimate({ duration, joining, custom }) {
  const {request}=useAuth();
  const [info,setInfo]=useState(null);
  useEffect(()=>{
    setInfo(null);
    if (!duration || !joining || (duration.unit==='custom' && !custom)) return;
    const controller=new AbortController();
    const timer=setTimeout(()=>{
      request('/api/v1/admin/internship-date-preview',{...mutation('POST',{duration_id:duration.id,joining_date:joining,custom_duration_days:duration.unit==='custom'?Number(custom):null}),signal:controller.signal})
        .then(({data})=>{if(!controller.signal.aborted)setInfo(data);})
        .catch(error=>{if(!controller.signal.aborted)setInfo({error:error.message});});
    },250);
    return()=>{clearTimeout(timer);controller.abort();};
  },[duration?.id,duration?.unit,joining,custom,request]);
  return <div className="field-wide date-estimate" aria-live="polite">{info?.error ? info.error : info ? <>Calculated end date: <strong>{info.end_date}</strong> · {info.total_days} calendar days</> : 'End date will be calculated from joining date and duration.'}</div>;
}

function InternForm({selected,busy,save,cancel,durations}) {
  const p=selected?.intern_profile;
  const [form,setForm]=useState({full_name:selected?.full_name||'',email:selected?.email||'', department_id:p?.department?.id||'', duration_id:p?.duration_id||'', joining_date:p?.joining_date||'',custom_duration_days:p?.custom_duration_days||'',password:'',is_active:selected?.is_active??true});
  const [deptSearch,setDeptSearch]=useState('');
  const depts=useManagementFeed(query(departmentPath,{q:deptSearch,is_active:true,page_size:100}));
  const change=(key,value)=>setForm(prev=>({...prev,[key]:value}));
  const duration=durations.find(d=>d.id===Number(form.duration_id));
  const options=[...(depts.data?.items||[])];
  if(p?.department && !options.some(d=>d.id===p.department.id)) options.push(p.department);
  // Keep the chosen option visible if the department filter changes.
  const [chosen,setChosen]=useState(p?.department||null);
  const departmentOptions=chosen&&!options.some(d=>d.id===chosen.id)?[chosen,...options]:options;
  function submit(e) {
    e.preventDefault();
    const payload={...form,department_id:Number(form.department_id),duration_id:Number(form.duration_id),
      custom_duration_days:duration?.unit==='custom'?Number(form.custom_duration_days):null};
    if (selected) delete payload.password;
    save(payload);
  }
  return <GlassCard className="management-form"><h2>{selected?'Edit intern':'Register intern'}</h2>
    <form onSubmit={submit}><div className="management-fields">
      <label>Full name<input required maxLength={150} value={form.full_name} onChange={e=>change('full_name',e.target.value)}/></label>
      <label>Email address<input type="email" required maxLength={254} value={form.email} onChange={e=>change('email',e.target.value)}/></label>
      <label>Find department<input type="search" placeholder="Search active departments" value={deptSearch} onChange={e=>setDeptSearch(e.target.value)}/></label>
      <label>Department<select required value={form.department_id} onChange={e=>{change('department_id',e.target.value);setChosen(departmentOptions.find(d=>d.id===Number(e.target.value)));}}><option value="">Select department</option>{departmentOptions.map(d=><option value={d.id} key={d.id}>{d.name}{d.is_active===false?' (inactive)':''}</option>)}</select></label>
      {depts.error&&<p role="alert">{depts.error}</p>}
      <label>Joining date<input type="date" required value={form.joining_date} onChange={e=>change('joining_date',e.target.value)}/></label>
      <label>Internship duration<select required value={form.duration_id} onChange={e=>{change('duration_id',e.target.value);change('custom_duration_days','');}}><option value="">Select duration</option>{durations.map(d=><option value={d.id} key={d.id}>{d.label}</option>)}</select></label>
      {duration?.unit==='custom'&&<label>Custom duration (days)<input type="number" required min="1" max="3660" value={form.custom_duration_days} onChange={e=>change('custom_duration_days',e.target.value)}/></label>}
      <DateEstimate duration={duration} joining={form.joining_date} custom={form.custom_duration_days}/>
      {!selected&&<label>Temporary password<input type="password" required minLength={12} maxLength={128} autoComplete="new-password" value={form.password} onChange={e=>change('password',e.target.value)}/><small>At least 12 characters. Share securely; first login requires a change.</small></label>}
      <label>Account status<select value={String(form.is_active)} onChange={e=>change('is_active',e.target.value==='true')}><option value="true">Active</option><option value="false">Inactive</option></select></label>
    </div><div className="management-actions"><button className="ocean-button" disabled={busy||!durations.length} type="submit">{busy?'Saving…':selected?'Save changes':'Register intern'}</button><button type="button" className="outline-button" disabled={busy} onClick={cancel}>Cancel</button></div></form>
  </GlassCard>;
}

function ResetForm({target,cancel,save,busy}) {
  const [password,setPassword]=useState('');
  return <GlassCard className="management-form"><h2>Reset password · {target.full_name}</h2><p>Existing sessions will be revoked. The intern must change the new password on sign-in.</p>
    <form onSubmit={e=>{e.preventDefault();save(password);}}><div className="management-fields"><label>New temporary password<input type="password" value={password} minLength={12} maxLength={128} required autoComplete="new-password" onChange={e=>setPassword(e.target.value)}/></label></div><div className="management-actions"><button type="submit" disabled={busy} className="ocean-button">Reset password</button><button type="button" disabled={busy} className="outline-button" onClick={cancel}>Cancel</button></div></form>
  </GlassCard>;
}

export default function Interns() {
  const {base}=useOutletContext();
  const [params,setParams]=useSearchParams();
  const [q,setQ]=useState(params.get('q')||''), [account,setAccount]=useState(''), [status,setStatus]=useState(''),[page,setPage]=useState(1),[version,setVersion]=useState(0),[form,setForm]=useState(null),[reset,setReset]=useState(null),[details,setDetails]=useState(null);
  const department=params.get('department')||'';
  const feed=useManagementFeed(query(path,{q,department_id:department,is_active:account,internship_status:status,page,page_size:12}),version);
  const depts=useManagementFeed(query(departmentPath,{page_size:100}),version);
  const durations=useManagementFeed('/api/v1/admin/internship-durations');
  const {busy,perform,feedback,setFeedback}=useManagementActions();
  const reload=()=>setVersion(v=>v+1);
  function save(payload){
    if(form.id&&payload.is_active!==form.is_active&&!window.confirm('Change account status? Existing sessions will be revoked.'))return;
    perform(form.id?path+'/'+form.id:path,form.id?'PATCH':'POST',payload,form.id?'Intern updated':'Intern registered','interns',()=>{setForm(null);setDetails(null);reload();});
  }
  return <section className="secondary-page management-page">
    <Heading base={base} title="Interns" subtitle="Manage onboarding, internship timelines and account access." action={<button className="ocean-button" onClick={()=>{setForm({});setReset(null);setFeedback(null);}}><Plus size={17}/> Add intern</button>}/>
    <Notice feedback={feedback}/>
    {durations.error&&<p role="alert">{durations.error}</p>}
    {form!==null&&<InternForm key={form.id||'new'} selected={form.id?form:null} busy={busy} save={save} cancel={()=>setForm(null)} durations={durations.data||[]}/>}
    {reset&&<ResetForm key={reset.id} target={reset} busy={busy} cancel={()=>setReset(null)} save={password=>{if(window.confirm('Reset password and revoke all sessions?'))perform(path+'/'+reset.id+'/reset-password','POST',{new_password:password},'Password reset','interns',()=>{setReset(null);reload();});}}/>}
    <div className="management-filters">
      <label>Search interns<input type="search" placeholder="Name or email" value={q} onChange={e=>{setQ(e.target.value);setPage(1);}}/></label>
      <label>Department<select value={department} onChange={e=>{setParams(e.target.value?{department:e.target.value}:{});setPage(1);}}><option value="">All departments</option>{depts.data?.items?.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
      <label>Account status<select value={account} onChange={e=>{setAccount(e.target.value);setPage(1);}}><option value="">All accounts</option><option value="true">Active</option><option value="false">Inactive</option></select></label>
      <label>Internship status<select value={status} onChange={e=>{setStatus(e.target.value);setPage(1);}}><option value="">All internships</option><option value="upcoming">Upcoming</option><option value="ongoing">Ongoing</option><option value="completed">Completed</option></select></label>
    </div>
    <FeedState feed={feed} retry={reload} empty="No interns match your filters."/>
    {feed.data?.items?.length>0&&<GlassCard className="management-table"><div className="management-table-scroll"><table><thead><tr><th>Intern</th><th>Department</th><th>Internship</th><th>Account</th><th>Actions</th></tr></thead><tbody>{feed.data.items.map(u=>{
      const p=u.intern_profile;
      return <tr key={u.id}><td><div className="intern-identity"><span className="intern-avatar"><UserRound size={19}/></span><div><strong>{u.full_name}</strong><small>{u.email}</small></div></div></td><td>{p.department.name}</td>
        <td><strong>{p.duration}</strong><small>{p.joining_date} · {p.internship_status}</small><ProgressBar value={p.progress_percentage} label={u.full_name+' internship progress'}/><small>Day {p.current_day} / {p.total_days}</small></td>
        <td><span className="status-chip">{u.is_active?'Active':'Inactive'}</span>{u.must_change_password&&<small>Password change due</small>}</td>
        <td><div className="management-row-actions"><button className="text-link" onClick={()=>setDetails(details?.id===u.id?null:u)}>Details</button><button className="text-link" onClick={()=>{setForm(u);setReset(null);setFeedback(null);window.scrollTo({top:0,behavior:'smooth'});}}>Edit</button><button className="text-link" onClick={()=>{setReset(u);setForm(null);setFeedback(null);window.scrollTo({top:0,behavior:'smooth'});}}>Reset password</button><button className="text-link" disabled={busy} onClick={()=>{if(window.confirm((u.is_active?'Deactivate ':'Activate ')+u.full_name+'?'))perform(path+'/'+u.id,'PATCH',{is_active:!u.is_active},u.is_active?'Account deactivated':'Account activated','interns',()=>{setDetails(null);reload();});}}>{u.is_active?'Deactivate':'Activate'}</button></div></td></tr>;
    })}</tbody></table></div></GlassCard>}
    {details&&<GlassCard className="management-form"><h2>{details.full_name}</h2><dl className="profile-fields"><dt>Email</dt><dd>{details.email}</dd><dt>Department</dt><dd>{details.intern_profile.department.name}</dd><dt>Joining date</dt><dd>{details.intern_profile.joining_date}</dd><dt>End date</dt><dd>{details.intern_profile.end_date}</dd><dt>Completed days</dt><dd>{details.intern_profile.completed_days}</dd><dt>Remaining days</dt><dd>{details.intern_profile.remaining_days}</dd></dl><Link className="text-link" to={base+'/assessments?intern='+details.id}>View assessments</Link></GlassCard>}
    <Pagination data={feed.data} page={page} setPage={setPage}/>
  </section>;
}
