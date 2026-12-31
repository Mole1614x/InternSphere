import {previewAnalyticsRequest} from './previewAnalytics.js';
import {previewProjectRequest} from './previewProjects.js';
/* Explicit design-preview-only, ephemeral fixture adapter. No real backend,
   authentication, persistence or credentials. Never used in production routes. */
import { adminPreview } from './previewData.js';
import { previewWorkRequest } from './previewWork.js';
import { previewAssessmentRequest } from './previewAssessments.js';
import { previewTaskRequest } from './previewTasks.js';
const enabled=import.meta.env.DEV || import.meta.env.MODE==='design-preview';
const listeners=new Set();
const day=86400000;
const format=d=>d.toISOString().slice(0,10);
const today=()=>format(new Date());
const dateAdd=(s,n)=>format(new Date(new Date(s+'T00:00:00Z').getTime()+n*day));
const counts=[10,6,5,8,5,4];
const durations=[
  {id:1,code:'15_days',label:'15 days',unit:'days',amount:15},
  {id:2,code:'30_days',label:'30 days',unit:'days',amount:30},
  {id:3,code:'60_days',label:'60 days',unit:'days',amount:60},
  {id:4,code:'2_months',label:'2 months',unit:'months',amount:2},
  {id:5,code:'3_months',label:'3 months',unit:'months',amount:3},
  {id:6,code:'6_months',label:'6 months',unit:'months',amount:6},
  {id:7,code:'custom_days',label:'Custom duration',unit:'custom',amount:null},
];
const departments=(enabled?adminPreview.departments:[]).map((d,i)=>({id:i+1,code:d.name.toLowerCase().replaceAll(' ','_'),name:d.name,description:null,is_active:true}));
let nextDept=7,nextUser=1;
function breakdown(join,end) {
  const total=Math.round((Date.parse(end)-Date.parse(join))/day)+1;
  const elapsed=Math.round((Date.parse(today())-Date.parse(join))/day);
  const completed=Math.max(0,Math.min(total,elapsed)), current=Math.max(0,Math.min(total,elapsed+1));
  return {joining_date:join,end_date:end,total_days:total,completed_days:completed,remaining_days:total-completed,current_day:current,
    current_week:Math.ceil(current/7),total_weeks:Math.ceil(total/7),progress_percentage:Math.round(completed/total*10000)/100,
    internship_status:elapsed<0?'upcoming':elapsed>=total?'completed':'ongoing',as_of_date:today()};
}
function durationInfo(id,join,custom) {
  const d=durations.find(x=>x.id===Number(id));
  if(!d||!join)throw Error('Select a joining date and duration.');
  let end;
  if(d.unit==='months'){
    const date=new Date(join+'T00:00:00Z'), original=date.getUTCDate();
    date.setUTCDate(1);date.setUTCMonth(date.getUTCMonth()+d.amount);
    const last=new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,0)).getUTCDate();
    date.setUTCDate(Math.min(original,last));end=dateAdd(format(date),-1);
  }else{
    const n=d.unit==='custom'?Number(custom):d.amount;
    if(!Number.isInteger(n)||n<1||n>3660)throw Error('Invalid custom duration.');
    end=dateAdd(join,n-1);
  }
  return {duration:d.label,duration_id:d.id,custom_duration_days:custom||null,...breakdown(join,end)};
}
const interns=departments.flatMap((dept,i)=>Array.from({length:adminPreview.departments[i].count},(_,n)=>{
  const id=nextUser++;return {id,full_name:id===1?'Alex Morgan':'Sample Intern '+String(id).padStart(2,'0'),email:'sample'+id+'@example.invalid',role:'intern',is_active:n<counts[i],must_change_password:false,
    intern_profile:{id,department:dept,...durationInfo(3,dateAdd(today(),-20),null)}};
}));
function rows(){return departments.map(d=>({...d,total_interns:interns.filter(u=>u.intern_profile.department.id===d.id).length,active_interns:interns.filter(u=>u.intern_profile.department.id===d.id&&u.is_active).length}));}
function getSummary(){const ds=rows();return{total_interns:interns.length,active_interns:interns.filter(u=>u.is_active).length,inactive_interns:interns.filter(u=>!u.is_active).length,departments:ds,as_of:new Date().toISOString()};}
let snapshot=getSummary();
export const subscribePreview=listener=>{listeners.add(listener);return()=>listeners.delete(listener);};
export const getPreviewSummary=()=>snapshot;
function changed(){snapshot=getSummary();listeners.forEach(fn=>fn());}
function calendar(user){const p=user.intern_profile;const result=[];for(let milestone=15;milestone<=p.total_days;milestone+=15){const scheduled=dateAdd(p.joining_date,milestone-1);const days=Math.round((Date.parse(scheduled)-Date.parse(today()))/day);result.push({id:user.id*1000+milestone,sequence:milestone/15,milestone_day:milestone,scheduled_date:scheduled,status:days<0?'overdue':days===0?'due':'upcoming',days_until:days,intern_user_id:user.id,intern_name:user.full_name,department_id:p.department.id,department_name:p.department.name});}return result;}
function paginated(items,params){const page=Number(params.get('page')||1),page_size=Number(params.get('page_size')||20);return{items:items.slice((page-1)*page_size,page*page_size),total:items.length,page,page_size};}
function match(value,filter){return !filter||String(value)===filter;}
export async function previewRequest(path,options={}){
  if(!enabled)throw Error('Sample data disabled.');
  const url=new URL(path,'https://preview.invalid'),p=url.searchParams,route=url.pathname,method=options.method||'GET';
  if (/^\/api\/v1\/(admin|intern)\/tasks(?:\/|$)/.test(url.pathname)) return previewTaskRequest(path,options,previewRequest);
  if (/^\/api\/v1\/(admin|intern)\/(work|attendance)(?:\/|$)/.test(route)) return previewWorkRequest(path,options,previewRequest);
  if (/^\/api\/v1\/(admin|intern)\/assessments(?:\/|$)/.test(route)) return previewAssessmentRequest(path,options,interns,calendar,paginated,today);
  if (/^\/api\/v1\/(admin|intern)\/projects(?:\/|$)/.test(route)) return previewProjectRequest(path,options,interns,departments,today,paginated);
  if (route.includes('/analytics')||route.startsWith('/api/v1/notifications')||route.includes('/task-batches')) return previewAnalyticsRequest(path,options,previewRequest,interns,departments,today,paginated);
  const input=options.body?JSON.parse(options.body):{};
  // Passwords are deliberately discarded, never saved in the fixture.
  delete input.password;delete input.new_password;
  const q=(p.get('q')||'').toLowerCase();
  const response=data=>({data:structuredClone(data),status:200});
  if(route==='/api/v1/admin/internship-durations')return response(durations);
  if(route==='/api/v1/admin/internship-date-preview')return response(durationInfo(input.duration_id,input.joining_date,input.custom_duration_days));
  if(route==='/api/v1/admin/departments'&&method==='GET')return response(paginated(rows().filter(d=>(d.name+' '+d.code).toLowerCase().includes(q)&&match(d.is_active,p.get('is_active'))),p));
  if(route==='/api/v1/admin/departments'&&method==='POST'){
    if(departments.some(d=>d.name.toLowerCase()===input.name.toLowerCase()||d.code===input.code))throw Error('Department name or code is already registered.');
    const d={id:nextDept++,...input};departments.push(d);changed();return response(d);
  }
  const deptMatch=route.match(/\/admin\/departments\/(\d+)$/);
  if(deptMatch){const d=departments.find(d=>d.id===Number(deptMatch[1]));if(!d)throw Error('Department not found.');if(method==='PATCH'){Object.assign(d,input);changed();}return response(rows().find(x=>x.id===d.id));}
  if(route==='/api/v1/admin/interns'&&method==='GET')return response(paginated(interns.filter(u=>(u.full_name+' '+u.email).toLowerCase().includes(q)&&match(u.is_active,p.get('is_active'))&&match(u.intern_profile.department.id,p.get('department_id'))&&match(u.intern_profile.internship_status,p.get('internship_status'))),p));
  if(route==='/api/v1/admin/interns'&&method==='POST'){
    if(interns.some(u=>u.email.toLowerCase()===input.email.toLowerCase()))throw Error('Email is already registered.');
    const dept=departments.find(d=>d.id===input.department_id&&d.is_active);if(!dept)throw Error('Select an active department.');
    const id=nextUser++,user={id,full_name:input.full_name,email:input.email,role:'intern',is_active:input.is_active,must_change_password:true,intern_profile:{id,department:dept,...durationInfo(input.duration_id,input.joining_date,input.custom_duration_days)}};interns.push(user);changed();return response(user);
  }
  const internMatch=route.match(/\/admin\/interns\/(\d+)(\/reset-password)?$/);
  if(internMatch){
    const u=interns.find(u=>u.id===Number(internMatch[1]));if(!u)throw Error('Intern not found.');
    if(internMatch[2]){u.must_change_password=true;return response(null);}
    if(method==='PATCH'){
      const p=u.intern_profile;
      if(input.department_id&&input.department_id!==p.department.id){const dept=departments.find(d=>d.id===input.department_id&&d.is_active);if(!dept)throw Error('Select an active department.');p.department=dept;}
      if(input.duration_id)Object.assign(p,durationInfo(input.duration_id,input.joining_date,input.custom_duration_days));
      for(const key of ['full_name','email','is_active'])if(key in input)u[key]=input[key];changed();
    }
    return response(u);
  }
  throw Error('Unsupported design-preview request.');
}
