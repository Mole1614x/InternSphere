// Fictional, memory-only demo records. Production requests never use this adapter.
const dayFormatter=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'});
const dateKey=d=>dayFormatter.format(d);
const now=()=>new Date(),today=()=>dateKey(now()),iso=t=>new Date(t).toISOString(),seconds=(a,b)=>Math.max(0,Math.floor((Date.parse(b)-Date.parse(a))/1000));
const add=(d,n)=>iso(Date.parse(d+'T00:00:00Z')+n*86400000).slice(0,10);
let policy={id:1,target_minutes:480,working_days:[0,1,2,3,4,5,6],timezone:'Asia/Kolkata',effective_date:'2000-01-01',reason:'Demo policy'};
const records=new Map(),events=[],requests=new Map();
let nextId=1,nextEvent=1,initialized=false;
const key=(id,day)=>id+':'+day;
const cutoff=day=>iso(Date.parse(add(day,1)+'T00:00:00+05:30'));
function initialize(){
  if(initialized)return;initialized=true;
  const day=today(),end=now().getTime(),check_in=iso(end-5*3600000),check_out=iso(end);
  records.set(key(1,day),{id:nextId++,attendance_date:day,version:1,attendance_status:'present',target_seconds:28800,sessions:[
    {id:nextId++,version:1,status:'checked_out',check_in,check_out,cutoff_at:cutoff(day),completion_reason:'Completed sample session',breaks:[{id:nextId++,started_at:iso(end-3*3600000),ended_at:iso(end-2.5*3600000),break_type:'break'}]}],history:[]});
}
function publicSession(s){
  const end=s.check_out||iso(Math.min(now().getTime(),Date.parse(s.cutoff_at)));
  const breaks=s.breaks.map(b=>({...b,duration_seconds:seconds(b.started_at,b.ended_at||end)}));
  const break_seconds=breaks.reduce((n,b)=>n+b.duration_seconds,0);
  return {...s,breaks,break_seconds,productive_seconds:Math.max(0,seconds(s.check_in,end)-break_seconds),requires_attention:!s.check_out&&Date.parse(s.cutoff_at)<=now().getTime()};
}
function row(user,day,detail=false,organizationDay=today()){
  const record=records.get(key(user.id,day)),p=user.intern_profile,inPeriod=day>=p.joining_date&&day<=p.end_date;
  const weekday=(new Date(day+'T00:00:00Z').getUTCDay()+6)%7,working=policy.working_days.includes(weekday);
  const sessions=(record?.sessions||[]).map(publicSession),last=sessions.at(-1);
  const raw_productive_seconds=sessions.reduce((n,s)=>n+s.productive_seconds,0),raw_break_seconds=sessions.reduce((n,s)=>n+s.break_seconds,0);
  const target_seconds=record?.target_seconds??(working?policy.target_minutes*60:0);
  const attendance_status=record?.attendance_status||(!working?'non_working':day>organizationDay?'future':'unmarked');
  const productive_seconds=record?.corrected_productive_seconds??raw_productive_seconds,break_seconds=record?.corrected_break_seconds??raw_break_seconds;
  return {id:record?.id??null,version:record?.version||0,intern_user_id:user.id,intern_name:user.full_name,department_id:p.department.id,department_name:p.department.name,
    attendance_date:day,attendance_status,working_day:target_seconds>0,eligible:inPeriod&&user.is_active&&day<=organizationDay,final:day<organizationDay&&!last?.requires_attention,
    target_seconds,productive_seconds,break_seconds,raw_productive_seconds,raw_break_seconds,remaining_seconds:Math.max(0,target_seconds-productive_seconds),
    overtime_seconds:target_seconds?Math.max(0,productive_seconds-target_seconds):0,completion_percentage:target_seconds?productive_seconds*100/target_seconds:0,
    target_met:!!target_seconds&&productive_seconds>=target_seconds,status:last?.status||'not_checked_in',requires_attention:!!last?.requires_attention,
    check_in:sessions[0]?.check_in||null,check_out:last?.check_out||null,session_count:sessions.length,correction_reason:record?.correction_reason||null,corrected_at:record?.corrected_at||null,
    ...(detail?{sessions,history:record?.history||[]}:{}),account_active:user.is_active};
}
function getCurrent(user){
  const r=row(user,today(),true),session=r.sessions.at(-1)||null;
  return {...r,session,server_time:now().toISOString(),organization_date:today(),timezone:policy.timezone,
    can_check_in:!['active','on_break'].includes(r.status)&&r.eligible&&r.working_day&&!['absent','on_leave','non_working'].includes(r.attendance_status)&&!r.corrected_at,
    eligibility_reason:r.eligible?null:'Sample internship not eligible.',events:events.filter(e=>e.intern_user_id===user.id).slice(0,50)};
}
function summary(rows){
  const result=Object.fromEntries(['present','absent','on_leave','non_working','unmarked','future'].map(s=>[s,rows.filter(r=>r.attendance_status===s).length]));
  return {...result,attendance_percentage:result.present+result.absent?Math.round(10000*result.present/(result.present+result.absent))/100:null,
    ...Object.fromEntries(['productive_seconds','break_seconds','overtime_seconds'].map(k=>[k,rows.reduce((n,r)=>n+r[k],0)]))};
}
function getRows(users,start,end,detail=false){
  if(start>end||seconds(start+'T00:00:00Z',end+'T00:00:00Z')>30*86400)throw Error('Select up to 31 days.');
  const rows=[],organizationDay=today();
  for(let d=end;d>=start;d=add(d,-1))for(const user of users){
    if(d>=user.intern_profile.joining_date&&d<=user.intern_profile.end_date)rows.push(row(user,d,detail,organizationDay));
  }
  return rows;
}
// Aggregate the same authoritative fictional rows once, without list pagination.
export function previewWorkRows(users,start,end){
  initialize();
  return getRows(users,start,end);
}
function page(rows,p){const page=Number(p.get('page')||1),page_size=Number(p.get('page_size')||20);return {items:rows.slice((page-1)*page_size,page*page_size),page,page_size,total:rows.length,summary:summary(rows),server_time:now().toISOString()};}
function newRecord(id,day,status='present'){
  const weekday=(new Date(day+'T00:00:00Z').getUTCDay()+6)%7;
  const r={id:nextId++,attendance_date:day,version:1,attendance_status:status,target_seconds:policy.working_days.includes(weekday)?policy.target_minutes*60:0,sessions:[],history:[]};records.set(key(id,day),r);return r;
}
function audit(record,id,action,actor,old,newState,reason=null,changes={}){
  const e={id:nextEvent++,actor_id:actor,actor_name:actor===0?'Sample Administrator':'Alex Morgan',intern_user_id:id,action,previous_state:old,new_state:newState,created_at:now().toISOString(),reason,changes};
  events.unshift(e);record.history.unshift(e);
}
export async function previewWorkRequest(path,options,organizationRequest){
  initialize();
  const url=new URL(path,'https://preview.invalid'),p=url.searchParams,route=url.pathname,method=options.method||'GET',input=options.body?JSON.parse(options.body):{};
  const {data:users}=await organizationRequest('/api/v1/admin/interns?page_size=100');
  const all=users.items,me=all.find(u=>u.id===1),response=data=>({data:structuredClone(data),status:200});
  if(route==='/api/v1/intern/work/current')return response(getCurrent(me));
  if(route==='/api/v1/intern/work/history')return response(page(getRows([me],p.get('start')||add(today(),-6),p.get('end')||today(),true),p));
  if(route==='/api/v1/intern/attendance'){
    const start=(p.get('month')||today()).slice(0,7)+'-01',d=new Date(start+'T00:00:00Z');d.setUTCMonth(d.getUTCMonth()+1);d.setUTCDate(0);
    const rows=getRows([me],start,iso(d).slice(0,10));return response({month:start,organization_date:today(),items:rows,summary:summary(rows)});
  }
  if(route==='/api/v1/admin/work/summary'){
    const rows=getRows(all,today(),today()),eligible=rows.filter(r=>r.eligible&&r.working_day&&!['on_leave','absent'].includes(r.attendance_status));
    const open=[...records.entries()].flatMap(([key,r])=>r.sessions.filter(s=>!s.check_out).map(s=>({uid:Number(key.split(':')[0]),...publicSession(s)})));
    const openIds=new Set(open.map(s=>s.uid)),idle=eligible.filter(r=>!openIds.has(r.intern_user_id));
    return response({organization_date:today(),server_time:now().toISOString(),eligible:eligible.length,monitored:new Set([...eligible.map(r=>r.intern_user_id),...openIds]).size,active:open.filter(r=>r.status==='active'&&!r.requires_attention).length,on_break:open.filter(r=>r.status==='on_break'&&!r.requires_attention).length,
      not_checked_in:idle.filter(r=>r.status==='not_checked_in').length,checked_out:idle.filter(r=>r.status==='checked_out').length,attention:open.filter(r=>r.requires_attention).length,
      targets_met:eligible.filter(r=>r.target_met).length,productive_seconds:rows.reduce((n,r)=>n+r.productive_seconds,0),attendance:summary(rows),events:events.slice(0,50)});
  }
  if(route==='/api/v1/admin/work/records'){
    const selected=all.filter(u=>(!p.get('department_id')||String(u.intern_profile.department.id)===p.get('department_id'))&&(!p.get('q')||u.full_name.toLowerCase().includes(p.get('q').toLowerCase())));
    const rows=getRows(selected,p.get('start')||today(),p.get('end')||today()).filter(r=>(!p.get('status')||p.get('status')===r.status)&&(!p.get('attendance_status')||p.get('attendance_status')===r.attendance_status)&&(!p.get('target_met')||p.get('target_met')===String(r.target_met))&&(!p.get('attention')||r.requires_attention));
    return response(page(rows,p));
  }
  const detail=route.match(/\/admin\/work\/records\/(\d+)\/(\d{4}-\d{2}-\d{2})$/);
  if(detail)return response(row(all.find(u=>u.id===Number(detail[1])),detail[2],true));
  if(route==='/api/v1/admin/work/policy'){
    if(method==='POST')policy={...policy,id:policy.id+1,...input,effective_date:today()};
    return response(policy);
  }
  if(route==='/api/v1/admin/attendance'||route==='/api/v1/admin/work/hours'){
    const user=all.find(u=>u.id===input.intern_user_id),day=input.attendance_date;
    let record=records.get(key(user.id,day));
    if((record?.version||0)!==input.version)throw Error('Record changed. Refresh.');
    if(record?.sessions.some(s=>!s.check_out))throw Error('Close the session first.');
    record=record||newRecord(user.id,day,input.status);
    const before=row(user,day);
    if(route.endsWith('/hours')){record.corrected_productive_seconds=input.productive_seconds;record.corrected_break_seconds=input.break_seconds;}
    else record.attendance_status=input.status;
    record.correction_reason=input.reason;record.corrected_at=now().toISOString();record.version++;
    audit(record,user.id,route.endsWith('/hours')?'hours_correct':'attendance_correct',0,before.attendance_status,record.attendance_status,input.reason);
    return response(row(user,day,true));
  }
  const force=route.match(/\/admin\/work\/(\d+)\/(force-close|status)$/);
  const action=force?(force[2]==='force-close'||input.status==='launched'?'force_close':input.status==='sign_out'?'check_out':input.status==='active'?(input.session_id?'resume':'check_in'):'invalid'):route.split('/').at(-1).replaceAll('-','_');
  const user=force?all.find(u=>u.id===Number(force[1])):me;
  if(!['check_in','take_break','resume','check_out','force_close'].includes(action))throw Error('Unsupported preview work request.');
  if(requests.has(input.request_id))return response(getCurrent(user));
  let record=records.get(key(user.id,today())),session=record?.sessions.at(-1),old=session?.status||'not_checked_in';
  if(action==='check_in'){
    if(!getCurrent(user).can_check_in)throw Error('A new session cannot start.');
    record=record||newRecord(user.id,today());
    record.attendance_status='present';session={id:nextId++,version:1,status:'active',check_in:now().toISOString(),check_out:null,cutoff_at:cutoff(today()),breaks:[]};record.sessions.push(session);
  }else{
    if(!session||session.check_out||session.id!==input.session_id||session.version!==input.version)throw Error('Session changed. Refresh.');
    if(action==='take_break'&&old==='active'){session.status='on_break';session.breaks.push({id:nextId++,started_at:now().toISOString(),ended_at:null,break_type:'break'});}
    else if(action==='resume'&&old==='on_break'){session.status='active';session.breaks.at(-1).ended_at=now().toISOString();}
    else if(['check_out','force_close'].includes(action)){session.status='checked_out';session.check_out=now().toISOString();if(session.breaks.at(-1)&&!session.breaks.at(-1).ended_at)session.breaks.at(-1).ended_at=session.check_out;session.completion_reason=input.reason||'Checked out';}
    else throw Error('Invalid session transition.');
    session.version++;
  }
  record.version++;requests.set(input.request_id,true);audit(record,user.id,action,force?0:user.id,old,session.status,input.reason||null);
  return response(getCurrent(user));
}
