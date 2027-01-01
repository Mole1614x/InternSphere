import {useState,useRef} from 'react';
import {useOutletContext,useSearchParams} from 'react-router-dom';
import GlassCard from '../../components/ocean/GlassCard.jsx';
import {useIslandActivities} from '../../features/island/ActivityProvider.jsx';
import {RedNumber} from '../../components/ocean/WorkTimer.jsx';
import {duration,hours,stateLabel,attendanceLabel} from '../../features/work/time.js';
import {Heading,FeedState,Pagination,Notice,query,mutation,useManagementFeed,useManagementRequest,errorMessage} from './shared.jsx';
import {SessionList,stamp} from './WorkHours.jsx';
import {todayISO} from '../../features/work/time.js';
import {AttendanceTotals,monthShift,monthEnd} from './Attendance.jsx';

const states=['not_checked_in','active','on_break','checked_out'];
const attendanceStates=['present','absent','on_leave','non_working','unmarked','future'];

function Policy({version,onChange,perform,busy}){
  const feed=useManagementFeed('/api/v1/admin/work/policy',version,true);
  const [editing,setEditing]=useState(false),[target,setTarget]=useState(480),[days,setDays]=useState([]),[reason,setReason]=useState('');
  const p=feed.data;
  return <GlassCard className="management-form"><div className="work-session-header"><h2>Work policy</h2><button type="button" className="outline-button" disabled={!p} onClick={()=>{setEditing(!editing);if(p){setTarget(p.target_minutes);setDays(p.working_days);setReason('');}}}>{editing?'Cancel':'Configure'}</button></div>
    {p&&<p className="management-note">{hours(p.target_minutes*60)} h target · {p.working_days.map(i=>['Mon','Tue','Wed','Thu','Fri','Sat','Sun'][i]).join(', ')} · {p.timezone}</p>}
    {feed.error&&<p role="alert">{feed.error}</p>}
    {editing&&<form onSubmit={e=>{e.preventDefault();perform('/api/v1/admin/work/policy','POST',{target_minutes:Number(target),working_days:days,reason},'Work policy updated',()=>{setEditing(false);onChange();});}} className="management-fields">
      <label>Daily target (minutes)<input type="number" min="1" max="1440" value={target} onChange={e=>setTarget(e.target.value)} required/></label>
      <fieldset className="work-weekdays"><legend>Working days</legend>{['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map((d,i)=><label key={d}><input type="checkbox" checked={days.includes(i)} onChange={e=>setDays(prev=>e.target.checked?[...prev,i]:prev.filter(x=>x!==i))}/>{d}</label>)}</fieldset>
      <label className="field-wide">Reason<input value={reason} onChange={e=>setReason(e.target.value)} required minLength={5} maxLength={1000}/></label>
      <button className="ocean-button" disabled={busy||!days.length||reason.trim().length<5}>Save policy</button>
      <p className="management-note">Applies to new records from today. Existing recorded daily targets remain unchanged.</p>
    </form>}
  </GlassCard>;
}

function RecordDetail({row,revision,perform,busy,onClose}){
  const feed=useManagementFeed('/api/v1/admin/work/records/'+row.intern_user_id+'/'+row.attendance_date,revision,true);
  const record=feed.data;
  const [mode,setMode]=useState(''),[editingVersion,setEditingVersion]=useState(null),[editingSession,setEditingSession]=useState(null),[reason,setReason]=useState(''),[attendance,setAttendance]=useState('present'),[productive,setProductive]=useState(0),[breaks,setBreaks]=useState(0);
  const opened=record?.sessions?.find(s=>!s.check_out);
  const startMode=mode=>{setMode(mode);setEditingVersion(record.version);setEditingSession(opened);setReason('');setAttendance(['present','absent','on_leave','non_working'].includes(record.attendance_status)?record.attendance_status:'present');setProductive(record.productive_seconds);setBreaks(record.break_seconds);};
  const submit=e=>{
    e.preventDefault();
    const request_id=crypto.randomUUID();
    const base={intern_user_id:row.intern_user_id,attendance_date:row.attendance_date,version:editingVersion,request_id,reason};
    if(['close','sign_out','activate'].includes(mode)){
      if(!window.confirm(mode==='activate'?'Start or resume productive time now for this intern?':'Close this intern’s open session?'))return;
      perform('/api/v1/admin/work/'+row.intern_user_id+'/status','POST',{status:mode==='activate'?'active':mode==='close'?'launched':'sign_out',session_id:editingSession?.id??null,version:editingSession?.version??null,request_id,reason,confirm:true},mode==='activate'?'Session activated':'Session closed',()=>setMode(''));
    }else if(mode==='hours'){
      if(!window.confirm('Save this audited duration correction?'))return;
      perform('/api/v1/admin/work/hours','PUT',{...base,productive_seconds:Number(productive),break_seconds:Number(breaks)},'Hours corrected',()=>setMode(''));
    }else{
      perform('/api/v1/admin/attendance','PUT',{...base,status:attendance},'Attendance saved',()=>setMode(''));
    }
  };
  return <GlassCard className="management-form work-record-detail"><div className="work-session-header"><h2>{row.intern_name} · {row.attendance_date}</h2><button className="outline-button" type="button" onClick={onClose}>Close details</button></div>
    {feed.loading&&!record&&<p role="status">Loading record…</p>}{feed.error&&<p role="alert">{feed.error}</p>}
    {record&&<>
      <p>{attendanceLabel(record.attendance_status)} · {stateLabel(record.status)} · {duration(record.productive_seconds)} productive</p>
      <SessionList sessions={record.sessions} timezone={record.timezone}/>
      {record.corrected_at&&<p className="management-note">Original totals: {duration(record.raw_productive_seconds)} productive, {duration(record.raw_break_seconds)} break. Latest reason: {record.correction_reason}</p>}
      <div className="work-controls">
        {opened?<><button type="button" className="outline-button" onClick={()=>startMode('close')}>Close session (Launched)</button><button type="button" className="outline-button" onClick={()=>startMode('sign_out')}>Sign Out</button>
          {opened.status==='on_break'&&!record.requires_attention&&<button type="button" className="outline-button" onClick={()=>startMode('activate')}>Set Active (resume)</button>}</>:<>
          {record.eligible&&record.working_day&&!record.corrected_at&&['present','unmarked'].includes(record.attendance_status)&&row.attendance_date===(record.organization_date||todayISO())&&<button type="button" className="outline-button" onClick={()=>startMode('activate')}>Set Active (start now)</button>}
          <button type="button" className="outline-button" onClick={()=>startMode('attendance')}>Correct attendance</button>
          {record.sessions?.length>0&&<button type="button" className="outline-button" onClick={()=>startMode('hours')}>Correct hours</button>}
        </>}
      </div>
      {mode&&<form className="management-fields" onSubmit={submit}>
        {mode==='attendance'&&<label>Attendance status<select value={attendance} onChange={e=>setAttendance(e.target.value)}>{attendanceStates.slice(0,4).map(s=><option key={s} value={s}>{attendanceLabel(s)}</option>)}</select></label>}
        {mode==='hours'&&<><label>Productive seconds<input type="number" min="0" max="90000" value={productive} onChange={e=>setProductive(e.target.value)} required/></label><label>Break seconds<input type="number" min="0" max="90000" value={breaks} onChange={e=>setBreaks(e.target.value)} required/></label></>}
        <label className="field-wide">Reason<textarea value={reason} onChange={e=>setReason(e.target.value)} minLength={5} maxLength={1000} required/></label>
        <button className="ocean-button" type="submit" disabled={busy||reason.trim().length<5}>{mode==='close'||mode==='sign_out'?'Confirm closure':mode==='activate'?'Confirm activation':mode==='hours'?'Save hours correction':'Save attendance'}</button>
        <button className="outline-button" type="button" onClick={()=>setMode('')}>Cancel</button>
      </form>}
      <h3>Audit history</h3>
      {record.history?.length?<ul className="work-audit">{record.history.map(e=><li key={e.id}><strong>{e.action.replaceAll('_',' ')}</strong><span>{e.actor_name} · {new Date(e.created_at).toLocaleString()}</span>{e.reason&&<p>{e.reason}</p>}{e.changes?.before&&<small>{JSON.stringify(e.changes.before)} → {JSON.stringify(e.changes.after)}</small>}</li>)}</ul>:<p className="management-note">No recorded changes.</p>}
    </>}
  </GlassCard>;
}

export default function AdminWork({attendance=false}){
  const {base}=useOutletContext(),{work,admin}=useIslandActivities(),request=useManagementRequest(),[search]=useSearchParams();
  const day=work.snapshot?.organization_date||todayISO();
  const [start,setStart]=useState(''),[end,setEnd]=useState(''),[month,setMonth]=useState(()=>monthShift(day,0)),[attendanceDate,setAttendanceDate]=useState('');
  const [department,setDepartment]=useState(''),[person,setPerson]=useState(''),[status,setStatus]=useState(''),[target,setTarget]=useState(''),[attention,setAttention]=useState(search.get('attention')==='true'),[page,setPage]=useState(1),[revision,setRevision]=useState(0),[selected,setSelected]=useState(null),[busy,setBusy]=useState(false),[feedback,setFeedback]=useState(null);
  const lock=useRef(false);
  const filters={start:attendance?attendanceDate||month:end?start||end:start||day,end:attendance?attendanceDate||monthEnd(month):end||start||day,department_id:department,q:person,
    [attendance?'attendance_status':'status']:status,target_met:attendance?'':target,attention:!attendance&&attention?'true':'',page,page_size:20};
  const feed=useManagementFeed(query('/api/v1/admin/work/records',filters),work.revision+revision,true);
  const snapshot=work.snapshot;
  const change=setter=>e=>{setter(e.target.value);setPage(1);setSelected(null);};
  async function perform(path,method,payload,title,after){
    if(lock.current)return;
    lock.current=true;setBusy(true);setFeedback(null);
    try{await request(path,mutation(method,payload));setFeedback({message:title,error:false});after?.();setRevision(r=>r+1);work.invalidate();}
    catch(error){setFeedback({message:errorMessage(error),error:true});work.refresh();setRevision(r=>r+1);}
    finally{lock.current=false;setBusy(false);}
  }
  return <section className="management-page">
    <Heading base={base} title={attendance?'Attendance management':'Work hours & activity'} subtitle={attendance?'Date-wise records, approved leave and audited corrections.':'Monitor working sessions and review exceptions.'}/>
    {!attendance&&snapshot&&<GlassCard className="management-form"><div className="work-summary">
      {[['Monitored',snapshot.monitored??snapshot.eligible],['Eligible',snapshot.eligible],['Active',snapshot.active],['On break',snapshot.on_break],['Not checked in',snapshot.not_checked_in],['Checked out',snapshot.checked_out],['Targets met',snapshot.targets_met],['Needs review',snapshot.attention]].map(([label,value])=><div key={label}><small>{label}</small><strong><RedNumber value={value}/></strong></div>)}
    </div>{snapshot.attention>0&&<button className="text-link" onClick={()=>{setAttention(true);setPage(1);}}>Review abandoned sessions</button>}</GlassCard>}
    {!attendance&&<Policy version={revision} onChange={()=>setRevision(r=>r+1)} perform={perform} busy={busy}/>}
    <GlassCard className="management-form"><h2>{attendance?'Monthly attendance':'Activity records'}</h2>
      <div className="management-filters">
        {attendance?<><label>Month<input type="month" value={month.slice(0,7)} onChange={e=>{if(e.target.value){setMonth(e.target.value+'-01');setAttendanceDate('');setPage(1);setSelected(null);}}}/></label><label>Specific date<input type="date" value={attendanceDate} onChange={change(setAttendanceDate)}/></label></>:<><label>From<input type="date" value={start||end||day} onChange={change(setStart)}/></label><label>To<input type="date" value={end||start||day} onChange={change(setEnd)}/></label></>}
        <label>Department<select value={department} onChange={change(setDepartment)}><option value="">All departments</option>{admin.snapshot?.departments?.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
        <label>Search intern<input value={person} placeholder="Intern name" onChange={change(setPerson)}/></label>
        <label>{attendance?'Attendance status':'Working status'}<select value={status} onChange={change(setStatus)}><option value="">All statuses</option>{(attendance?attendanceStates:states).map(s=><option key={s} value={s}>{attendance?attendanceLabel(s):stateLabel(s)}</option>)}</select></label>
        {!attendance&&<><label>Target completion<select value={target} onChange={change(setTarget)}><option value="">All</option><option value="true">Target met</option><option value="false">Below target</option></select></label><label className="work-check-label"><input type="checkbox" checked={attention} onChange={e=>{setAttention(e.target.checked);setPage(1);setSelected(null);}}/> Show abandoned open sessions</label></>}
      </div>
      {attendance&&<AttendanceTotals summary={feed.data?.summary}/>}
      <Notice feedback={feedback}/>
      <FeedState feed={feed} retry={()=>setRevision(r=>r+1)} empty="No matching records."/>
      {!!feed.data?.items?.length&&<div className="management-table-scroll"><table className="work-table"><thead><tr><th>Intern / date</th><th>{attendance?'Attendance':'Working status'}</th><th>Check in / out</th><th>Productive / break</th><th>Target</th><th>Review</th></tr></thead><tbody>{feed.data.items.map(r=><tr key={r.intern_user_id+':'+r.attendance_date}>
        <td><strong>{r.intern_name}</strong><small>{r.department_name} · {r.attendance_date}</small></td>
        <td><span className="status-chip">{attendance?attendanceLabel(r.attendance_status):r.requires_attention?'Needs closure':stateLabel(r.status)}</span></td>
        <td>{stamp(r.check_in,r.timezone)}<small>{stamp(r.check_out,r.timezone)}</small></td>
        <td>{duration(r.productive_seconds)}<small>{duration(r.break_seconds)} break</small></td>
        <td>{hours(r.target_seconds)} h<small>{r.target_met?'Met':r.target_seconds?'Below target':'Not applicable'} · {Math.floor(r.completion_percentage)}%</small></td>
        <td><button className="outline-button" type="button" onClick={()=>setSelected(r)}>Details</button></td>
      </tr>)}</tbody></table></div>}
      <Pagination data={feed.data} page={page} setPage={setPage}/>
    </GlassCard>
    {selected&&<RecordDetail key={selected.intern_user_id+':'+selected.attendance_date} row={selected} revision={revision+work.revision} perform={perform} busy={busy} onClose={()=>setSelected(null)}/>}
  </section>;
}
