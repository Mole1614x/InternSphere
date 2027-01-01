import {previewWorkRows} from './previewWork.js';
// Explicit fictional design-preview adapter. Never used by authenticated production routes.
const reply=data=>({data:structuredClone(data),status:200});
const categories=['tasks','work','assessments','projects','internship'];
const read=new Map(),prefs=new Map(),batches=[],replays=new Map();
const dateAdd=(d,n)=>new Date(Date.parse(d+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
const ratio=(n,d)=>d?Math.round(10000*n/d)/100:null;
const count=(rows,k,v)=>rows.filter(r=>r[k]===v).length;
const sum=(rows,k)=>rows.reduce((n,r)=>n+(r[k]||0),0);
function metrics(a,t,s,p,eligible){
  const applicable=a.filter(r=>r.working_day&&!['on_leave','non_working','future'].includes(r.attendance_status)),resolved=applicable.filter(r=>['present','absent'].includes(r.attendance_status)),historical=a.filter(r=>r.attendance_status!=='future'),performed=historical.filter(r=>r.id!=null),completed=count(t,'status','completed'),ass=s.filter(r=>r.status!=='bypassed'),scores=ass.filter(r=>r.status==='completed'&&r.score!=null).map(r=>r.score),approved=count(p,'status','approved');
  return {attendance:{...Object.fromEntries(['present','absent','on_leave','non_working','unmarked','future'].map(k=>[k,count(a,'attendance_status',k)])),applicable:applicable.length,resolved:resolved.length,missing:count(applicable,'attendance_status','unmarked'),attendance_percentage:resolved.length===applicable.length?ratio(count(resolved,'attendance_status','present'),applicable.length):null,resolved_attendance_percentage:ratio(count(resolved,'attendance_status','present'),resolved.length),attendance_coverage:ratio(resolved.length,applicable.length),productive_seconds:sum(historical,'productive_seconds'),break_seconds:sum(historical,'break_seconds'),target_seconds:sum(applicable,'target_seconds'),target_percentage:ratio(sum(historical,'productive_seconds'),sum(applicable,'target_seconds')),average_daily_seconds:performed.length?sum(historical,'productive_seconds')/performed.length:null,expected_working_days:historical.filter(r=>r.working_day&&r.attendance_status!=='non_working').length,recorded_attendance_days:performed.length,average_scheduled_day_seconds:applicable.length?sum(applicable,'productive_seconds')/applicable.length:null,average_recorded_day_seconds:performed.length?sum(performed,'productive_seconds')/performed.length:null,average_per_intern_seconds:eligible?sum(historical,'productive_seconds')/eligible:null,eligible_interns:eligible,attention:count(historical,'requires_attention',true)},
    tasks:{total:t.length,completed,pending:t.length-completed,pending_status:count(t,'status','pending'),blocked:count(t,'status','blocked'),overdue:count(t,'overdue',true),completion_percentage:ratio(completed,t.length)},
    assessments:{total:s.length,applicable:ass.length,completed:count(ass,'status','completed'),overdue:count(ass,'status','overdue'),evaluation_pending:count(ass,'status','evaluation_pending')+count(ass,'status','submitted'),average_percentage:scores.length?Math.round(sum(scores.map(score=>({score})),'score')/scores.length):null,highest_percentage:scores.length?Math.max(...scores):null,completion_percentage:ratio(count(ass,'status','completed'),ass.length)},
    projects:{total:p.length,approved,awaiting_review:count(p,'status','submitted')+count(p,'status','under_review'),revision_required:count(p,'status','revision_required'),overdue:count(p,'overdue',true),completion_percentage:ratio(approved,p.length)}};
}
async function all(request,path,params={}){
  let rows=[],page=1;while(page<=300){const {data}=await request(path+'?'+new URLSearchParams({...params,page,page_size:100}));const items=Array.isArray(data)?data:data.items||[];rows.push(...items);if(Array.isArray(data)||rows.length>=(data.total??rows.length)||!items.length)break;page++;}return rows;
}
export async function previewAnalyticsRequest(path,options,request,interns,departments,today,paginated){
  const url=new URL(path,'https://preview.invalid'),q=url.searchParams,r=url.pathname,method=options.method||'GET',input=options.body?JSON.parse(options.body):{},day=today();
  if(r.startsWith('/api/v1/notifications')){
    const role=q.get('preview_role')||'intern',key=role+':',ns=role==='intern'?[{id:1,category:'tasks',title:'New task assigned',message:'Review your sample assignments.',route:'tasks'},{id:2,category:'projects',title:'Project workspace available',message:'View your fictional project contributions.',route:'projects'}]:[{id:3,category:'projects',title:'Project submitted for review',message:'Fictional submission ready for review.',route:'projects'}];
    if(r.endsWith('/preferences'))return reply({items:categories.map(category=>({category,reminders_enabled:prefs.get(key+category)??true})),push_available:false});
    if(r.includes('/preferences/')){const cat=r.split('/').at(-1);prefs.set(key+cat,input.reminders_enabled);return reply(input);}
    if(r.endsWith('/read-all')){ns.forEach(n=>read.set(key+n.id,new Date().toISOString()));return reply({affected:ns.length});}
    if(r.endsWith('/read')){const id=Number(r.split('/').at(-2));if(!ns.some(n=>n.id===id))throw Error('Notification not found.');read.set(key+id,new Date().toISOString());return reply({id});}
    const rows=ns.map(n=>({...n,created_at:new Date(day+'T00:00:00Z').toISOString(),read_at:read.get(key+n.id)||null,priority:2,event_key:'sample:'+n.id})),filtered=rows.filter(n=>(!q.get('category')||q.get('category')===n.category)&&(q.get('unread')!=='true'||!n.read_at));
    return reply({...paginated(filtered,q),unread_count:rows.filter(n=>!n.read_at).length,push_available:false});
  }
  if(r.includes('/task-batches')){
    const root='/api/v1/admin/task-batches';
    if(r.includes('/eligible/')){const id=Number(r.split('/').at(-1));return reply({items:interns.filter(u=>u.is_active&&u.intern_profile.department.id===id&&u.intern_profile.end_date>=day).map(u=>({id:u.id,name:u.full_name,...u.intern_profile})),max_batch:100});}
    if(method==='GET')return reply({items:batches});
    if(replays.has(input.request_id))return reply(replays.get(input.request_id));
    const operation=input.operation||'assign',ids=[];
    if(operation==='assign'){const users=input.intern_user_ids.map(id=>interns.find(u=>u.id===id));if(!input.confirm||users.some(u=>!u||!u.is_active||u.intern_profile.department.id!==input.department_id||input.scheduled_date<u.intern_profile.joining_date||input.due_date>u.intern_profile.end_date)||input.due_date<input.scheduled_date||input.scheduled_date<day)throw Error('Invalid recipients or dates.');
      for(const id of input.intern_user_ids){const {data}=await request('/api/v1/admin/tasks',{method:'POST',body:JSON.stringify({title:input.title,description:input.description,intern_user_id:id,department_id:input.department_id,assigned_date:day,scheduled_date:input.scheduled_date,due_date:input.due_date,period:input.period,priority:input.priority,request_id:crypto.randomUUID()})});ids.push(data.id);}
    }else{const tasks=await Promise.all(input.tasks.map(async t=>(await request('/api/v1/admin/tasks/'+t.id)).data));if(!input.confirm||tasks.some((t,i)=>t.version!==input.tasks[i].version||t.department_id!==input.department_id||['completed','cancelled'].includes(t.status)))throw Error('Selection changed.');for(const t of tasks){const {data}=await request('/api/v1/admin/tasks/'+t.id,{method:'PATCH',body:JSON.stringify({version:t.version,...(operation==='cancel'?{cancel_reason:input.reason}:{due_date:input.due_date})})});ids.push(data.id);}}
    const receipt={id:batches.length+1,operation,affected:ids.length,task_ids:ids,department_id:input.department_id,created_at:new Date().toISOString(),completed:0,cancelled:operation==='cancel'?ids.length:0};batches.unshift(receipt);replays.set(input.request_id,receipt);return reply(receipt);
  }
  const admin=r.includes('/admin/'),role=admin?'admin':'intern',start=q.get('start')||day.slice(0,7)+'-01',end=q.get('end')||day,period=q.get('period')||'week';
  if(r.includes('/attendance/')){const parts=r.split('/'),id=admin?parts.at(-2):1;return request('/api/v1/admin/work/records/'+id+'/'+parts.at(-1));}
  if(start>end||(Date.parse(end)-Date.parse(start))/86400000>=92)throw Error('Select up to 92 days.');
  const users=interns.filter(u=>(admin||u.id===1)&&(!q.get('department_id')||u.intern_profile.department.id===Number(q.get('department_id')))&&(!q.get('intern_user_id')||u.id===Number(q.get('intern_user_id')))&&(!q.get('duration_id')||Number(q.get('duration_id'))===Number(u.intern_profile.duration_id||u.intern_profile.duration?.id||3))&&(!q.get('internship_status')||q.get('internship_status')==='inactive'&&!u.is_active||u.intern_profile.internship_status===q.get('internship_status')));
  const userMap=new Map(users.map(u=>[u.id,u])),selected=x=>userMap.has(x.intern_user_id),dateIn=d=>d>=start&&d<=end,root='/api/v1/'+role;
  const recordKind=q.get('record_kind'),pageSize=Number(q.get('record_page_size')||0),page=Number(q.get('record_page')||1);
  const wants=k=>!recordKind||recordKind===k;
  const work=[];if(wants('attendance'))for(let a=start;a<=end;){const b=dateAdd(a,30)<end?dateAdd(a,30):end;work.push(...previewWorkRows(users,a,b));a=dateAdd(b,1);}
  const attendance=work.filter(selected).filter(x=>!q.get('attendance_status')||x.attendance_status===q.get('attendance_status'));
  const tasks=(wants('tasks')?await all(request,root+'/tasks',{view:'all'}):[]).filter(x=>selected(x)&&dateIn(x.scheduled_date)&&x.status!=='cancelled'&&(!q.get('task_status')||x.status===q.get('task_status'))).map(x=>({...x,date:x.scheduled_date,deadline:x.due_date}));
  const assessments=(wants('assessments')?await all(request,root+'/assessments'):[]).filter(x=>selected(x)&&dateIn(x.scheduled_date)&&(!q.get('assessment_status')||x.status===q.get('assessment_status')||(q.get('assessment_status')==='pending'&&x.status==='due')||(q.get('assessment_status')==='rescheduled'&&x.scheduled_date!==x.original_scheduled_date))).map(x=>({...x,title:'Assessment '+x.sequence,date:x.scheduled_date,score:x.attempt?.result?.percentage??null,provider:x.attempt?.provider_mode??null}));
  const rawProjects=wants('projects')?await all(request,admin?root+'/projects/assignments':root+'/projects'):[];
  const projects=rawProjects.filter(x=>selected(x)&&!x.project.archived_at&&dateIn(x.deadline)&&(!q.get('project_status')||x.status===q.get('project_status'))).map(x=>({...x,title:x.project.title,date:x.deadline,department_id:x.project.department_id,submitted_versions:x.current?.submitted_at?x.current.number:0}));
  const records={attendance,tasks,assessments,projects};
  if(recordKind){const rows=records[recordKind];if(!rows||!pageSize||pageSize>100||page<1)throw Error('Invalid record page.');return reply({items:rows.slice((page-1)*pageSize,page*pageSize),total:rows.length,page,page_size:pageSize});}
  const sets=Object.values(records),summary=metrics(...sets,users.filter(u=>u.intern_profile.joining_date<=end&&u.intern_profile.end_date>=start).length);
  const profiles=users.map(u=>({...u.intern_profile,id:u.id,name:u.full_name,department:u.intern_profile.department.name,department_id:u.intern_profile.department.id,active:u.is_active}));
  const departmentRows=departments.filter(d=>profiles.some(p=>p.department_id===d.id)).map(d=>({id:d.id,name:d.name,total:count(profiles,'department_id',d.id),active:profiles.filter(p=>p.department_id===d.id&&p.active&&p.internship_status==='ongoing').length,active_accounts:profiles.filter(p=>p.department_id===d.id&&p.active).length,inactive_accounts:profiles.filter(p=>p.department_id===d.id&&!p.active).length,...metrics(...sets.map(items=>items.filter(r=>userMap.get(r.intern_user_id)?.intern_profile.department.id===d.id)),profiles.filter(p=>p.department_id===d.id&&p.joining_date<=end&&p.end_date>=start).length)}));
  const bucket=d=>period==='day'?d:period==='month'?d.slice(0,7)+'-01':dateAdd(d,-((new Date(d+'T00:00:00Z').getUTCDay()+6)%7));
  const groups=new Map();sets.forEach((rows,i)=>rows.forEach(r=>{const date=bucket(r.attendance_date||r.date);if(!groups.has(date))groups.set(date,[[],[],[],[]]);groups.get(date)[i].push(r);}));
  const trends=[...groups.keys()].sort().map(date=>({date,...metrics(...groups.get(date))}));
  const organization={total:profiles.length,active:profiles.filter(p=>p.active&&p.internship_status==='ongoing').length,active_accounts:profiles.filter(p=>p.active).length,inactive:profiles.filter(p=>!p.active).length,completed:count(profiles,'internship_status','completed'),approaching_completion:profiles.filter(p=>p.end_date>=day&&p.end_date<=dateAdd(day,7)).length};
  if(r.endsWith('/report')){const kind=q.get('kind'),rows=records[kind==='work'?'attendance':kind]||(kind==='department'?departmentRows:profiles),cols=Object.keys(rows[0]||{name:''}).filter(k=>typeof rows[0]?.[k]!=='object'),cell=v=>'"'+String(v??'').replaceAll('"','""')+'"';return {data:new Blob([[cols,...rows.map(x=>cols.map(k=>x[k]))].map(row=>row.map(cell).join(',')).join('\r\n')],{type:'text/csv'}),status:200};}
  const record_totals=Object.fromEntries(Object.entries(records).map(([key,rows])=>[key,rows.length]));
  const initialRecords=pageSize?Object.fromEntries(Object.entries(records).map(([key,rows])=>[key,rows.slice(0,pageSize)])):records;
  return reply({start,end,timezone:'Asia/Kolkata',period,score_provider:'demo',summary,records:initialRecords,record_totals,profiles,departments:departmentRows,trends,organization});
}
