/* In-memory design fixtures only; production requests never use this adapter. */
import { internPreview } from './previewData.js';
const day = () => new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const add = (date,n) => new Date(Date.parse(date+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
const open = t => !['completed','cancelled'].includes(t.status);
const overdue = t => open(t)&&t.due_date<day();
const enabled = import.meta.env.DEV || import.meta.env.MODE==='design-preview';
let nextId=10, nextEvent=1;
const tasks = enabled ? internPreview.tasks.map(t=>({id:t.id,title:t.title,description:t.title+' and record the outcome.',intern_user_id:1,intern_name:'Alex Morgan',department_id:1,department_name:'Artificial Intelligence',assigned_by_id:0,assigned_by_name:'Administrator',assigned_date:day(),scheduled_date:day(),due_date:add(day(),1),period:t.period.toLowerCase(),priority:'medium',status:t.status.toLowerCase().replaceAll(' ','_'),version:1,remarks:null,blocker_reason:null,completed_at:t.status==='Completed'?new Date().toISOString():null,created_at:new Date().toISOString(),updated_at:new Date().toISOString()})) : [];
const history=[];
const requests=new Map();
const publicTask=t=>({...t,overdue:overdue(t)});
const response=data=>({data:structuredClone(data),status:200});
const summary=rows=>{
  const count=status=>rows.filter(t=>t.status===status).length;
  const total=rows.length,cancelled=count('cancelled'),completed=count('completed');
  return {total,not_started:count('not_started'),in_progress:count('in_progress'),blocked:count('blocked'),completed,cancelled,
    pending:rows.filter(open).length,pending_status:count('pending'),overdue:rows.filter(overdue).length,due_soon:rows.filter(t=>open(t)&&t.due_date>=day()&&t.due_date<=add(day(),2)).length,
    completion_percentage:total>cancelled?Math.round(10000*completed/(total-cancelled))/100:0};
};
function record(t,action,previous,actor,remarks=null,blocker=null,changes={}){
  history.unshift({id:nextEvent++,task_id:t.id,intern_user_id:t.intern_user_id,actor_id:actor,actor_name:actor?'Alex Morgan':'Administrator',action,previous_status:previous,new_status:t.status,remarks,blocker_reason:blocker,changes,created_at:new Date().toISOString()});
}
for(const t of tasks)record(t,'created',null,0);
const page=(rows,p)=>{const page=Number(p.get('page')||1),page_size=Number(p.get('page_size')||20);return{items:rows.slice((page-1)*page_size,page*page_size),total:rows.length,page,page_size};};
const sort=(a,b)=>b.scheduled_date.localeCompare(a.scheduled_date)||b.period.localeCompare(a.period)||b.id-a.id;
function filter(rows,p){
  return rows.filter(t=>{
    for(const k of ['intern_user_id','department_id','period','priority','assigned_date','scheduled_date','due_date'])if(p.get(k)&&String(t[k])!==p.get(k))return false;
    const status=p.get('status');
    return (!status||(status==='open'?open(t):t.status===status))&&(!p.get('q')||t.title.toLowerCase().includes(p.get('q').toLowerCase()))&&
      (!p.get('overdue')||String(overdue(t))===p.get('overdue'))&&(!p.get('due_from')||t.due_date>=p.get('due_from'))&&(!p.get('due_to')||t.due_date<=p.get('due_to'))&&
      (p.get('view')!=='today'||t.scheduled_date===day())&&(p.get('view')!=='upcoming'||(open(t)&&t.scheduled_date>day()));
  });
}
function validateDates(t,profile){
  if(!t.title?.trim()||!t.description?.trim())throw Error('Title and description are required.');
  if(t.assigned_date>day()||t.assigned_date>t.scheduled_date||t.scheduled_date>t.due_date||t.scheduled_date<profile.joining_date||t.due_date>profile.end_date)throw Error('Dates must be ordered and within the internship.');
}
export async function previewTaskRequest(path,options,lookup,owner=1){
  if(!enabled)throw Error('Sample data disabled.');
  const url=new URL(path,'https://preview.invalid'),p=url.searchParams,match=url.pathname.match(/^\/api\/v1\/(admin|intern)\/tasks(?:\/(.*))?$/);
  if(!match)throw Error('Unsupported task request.');
  const admin=match[1]==='admin',tail=match[2]||'',method=options?.method||'GET',input=options?.body?JSON.parse(options.body):{};
  const scoped=tasks.filter(t=>admin||t.intern_user_id===owner),scopedHistory=history.filter(h=>scoped.some(t=>t.id===h.task_id)&&(admin||h.intern_user_id===owner));
  if(method==='GET'&&tail==='dashboard'){
    const today=scoped.filter(t=>t.scheduled_date===day());
    return response({organization_date:day(),summary:summary(scoped),today_summary:summary(today),today_tasks:admin?[]:today.sort(sort).slice(0,5).map(publicTask),events:scopedHistory.slice(0,30).map(({id,task_id,actor_id,action,new_status,created_at})=>({id,task_id,actor_id,action,new_status,created_at}))});
  }
  if(method==='GET'&&tail==='summary')return response(summary(filter(scoped,p)));
  if(method==='GET'&&(!tail||tail==='today'))return response(page(filter(scoped,p).filter(t=>tail!=='today'||t.scheduled_date===day()).sort(sort).map(publicTask),p));
  async function assign(fields){
    const {data:u}=await lookup('/api/v1/admin/interns/'+fields.intern_user_id);
    const {data:d}=await lookup('/api/v1/admin/departments/'+fields.department_id);
    if(!u.is_active||!d.is_active||u.intern_profile.department.id!==d.id||u.intern_profile.end_date<day())throw Error('Select an eligible intern in an active department.');
    validateDates(fields,u.intern_profile);
    return {intern_name:u.full_name,department_name:d.name};
  }
  if(admin&&!tail&&method==='POST'){
    if(requests.has(input.request_id)){const old=requests.get(input.request_id);if(old.payload!==JSON.stringify(input))throw Error('Request ID already used.');return response(publicTask(tasks.find(t=>t.id===old.id)));}
    const names=await assign(input),now=new Date().toISOString();
    const t={...input,...names,id:nextId++,assigned_by_id:0,assigned_by_name:'Administrator',status:'not_started',version:1,remarks:null,blocker_reason:null,completed_at:null,created_at:now,updated_at:now};
    tasks.push(t);requests.set(input.request_id,{id:t.id,payload:JSON.stringify(input)});record(t,'created',null,0);return response(publicTask(t));
  }
  const parts=tail.split('/'),t=scoped.find(t=>String(t.id)===parts[0]);
  if(!t)throw Error('Task not found.');
  if(method==='GET'&&parts[1]==='history')return response(page(scopedHistory.filter(h=>h.task_id===t.id).map(h=>admin?h:{...h,changes:{}}),p));
  if(method==='GET'&&!parts[1])return response(publicTask(t));
  if(method!=='PATCH'||input.version!==t.version||!open(t))throw Error('Task changed or is closed. Refresh before retrying.');
  const previous=t.status,oldBlocker=t.blocker_reason;
  if(admin&&!parts[1]){
    if(input.cancel_reason){t.status='cancelled';t.blocker_reason=null;record(t,'cancelled',previous,0,input.cancel_reason,oldBlocker);}
    else{
      const {version,...fields}=input,reassign=fields.intern_user_id!=null&&fields.intern_user_id!==t.intern_user_id;
      if(reassign&&t.status!=='not_started')throw Error('Only tasks that have not started may be reassigned.');
      if(!reassign&&fields.department_id!=null&&fields.department_id!==t.department_id)throw Error('Historical department cannot be changed.');
      const edited={...t,...fields};
      if(reassign)Object.assign(edited,await assign(edited));
      else{const {data:u}=await lookup('/api/v1/admin/interns/'+t.intern_user_id);validateDates(edited,u.intern_profile);}
      const changes=Object.fromEntries(Object.entries(fields).filter(([k,v])=>t[k]!==v).map(([k,v])=>[k,{before:t[k],after:v}]));
      if(!Object.keys(changes).length)throw Error('No task fields changed.');
      Object.assign(t,edited);if(reassign)t.remarks=null;record(t,reassign?'reassigned':'edited',previous,0,null,null,changes);
    }
  }else if(!admin&&parts[1]==='status'){
    const allowed={not_started:['in_progress','pending','completed'],in_progress:['pending','blocked','completed'],pending:['in_progress','blocked','completed'],blocked:['in_progress','pending']};
    if(input.status!==previous&&!allowed[previous]?.includes(input.status))throw Error('That transition is not permitted.');
    if(input.status==='blocked'&&input.blocker_reason?.trim().length<5||input.status==='blocked'&&!input.blocker_reason)throw Error('Provide a meaningful blocker explanation.');
    if(input.status===previous&&(!input.remarks||input.remarks===t.remarks)&&(input.blocker_reason||null)===t.blocker_reason)throw Error('No status or remarks changed.');
    t.status=input.status;t.blocker_reason=input.status==='blocked'?input.blocker_reason:null;
    if(input.remarks)t.remarks=input.remarks;
    if(t.status==='completed')t.completed_at=new Date().toISOString();
    record(t,t.status===previous?'remarked':'status_changed',previous,owner,input.remarks||null,t.blocker_reason||oldBlocker);
  }else throw Error('Unsupported task operation.');
  t.version++;t.updated_at=new Date().toISOString();return response(publicTask(t));
}
