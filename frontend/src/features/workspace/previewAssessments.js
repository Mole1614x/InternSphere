// Isolated, ephemeral design-preview adapter; never called by production routes.
const states=['upcoming','due','overdue','in_progress','submitted','evaluation_pending','completed','bypassed'];
const questions=[
  {id:0,prompt:'Which HTTP method normally retrieves a resource?',options:['POST','GET','DELETE']},
  {id:1,prompt:'Which SQL clause filters rows before grouping?',options:['WHERE','ORDER BY','SELECT']},
  {id:2,prompt:'Which value is a Python boolean?',options:["'true'","42","True"]},
];
const saved=new Map(),events=[];let eventId=1;
const now=()=>new Date().toISOString();
const response=data=>({data:structuredClone(data),status:200});
function audit(a,action,admin,reason=null,changes={}){
  const e={id:eventId++,schedule_id:a.id,action,actor_id:admin?0:a.intern_user_id,actor_name:admin?'Sample Administrator':a.intern_name,created_at:now(),reason,changes};
  events.unshift(e);a.history.unshift(e);
}
export function previewAssessmentRequest(path,options,interns,calendar,paginated,today,personalId=1){
  const url=new URL(path,'https://preview.invalid'),p=url.searchParams,admin=url.pathname.includes('/admin/');
  const body=options.body?JSON.parse(options.body):{},date=today();
  const scope=admin?interns:interns.filter(u=>u.id===personalId);
  function rows(){return scope.flatMap(u=>calendar(u).map(x=>{
    const a=saved.get(x.id)||{...x,original_scheduled_date:x.scheduled_date,version:1,history:[],attempt:null,provider_mode:'demo',provider_available:true};
    Object.assign(a,{intern_name:u.full_name,department_name:u.intern_profile.department.name,department_id:u.intern_profile.department.id});
    a.days_until=Math.round((Date.parse(a.scheduled_date)-Date.parse(date))/86400000);
    if(['upcoming','due','overdue'].includes(a.status))a.status=a.days_until<0?'overdue':a.days_until===0?'due':'upcoming';
    a.can_launch=u.is_active&&date>=u.intern_profile.joining_date&&date<=u.intern_profile.end_date&&['due','overdue','in_progress'].includes(a.status);
    a.can_sync=['submitted','evaluation_pending'].includes(a.status);a.can_exception=!a.attempt&&['upcoming','due','overdue'].includes(a.status);
    saved.set(a.id,a);return a;
  }));}
  const all=rows();
  if(url.pathname.endsWith('/dashboard')){
    const x=Object.fromEntries(states.map(s=>[s,all.filter(a=>a.status===s).length])),applicable=all.length-x.bypassed;
    const scores=all.flatMap(a=>a.attempt?.result?[a.attempt.result.percentage]:[]);
    const next=all.filter(a=>!['completed','bypassed'].includes(a.status)).sort((a,b)=>{
      const rank=a=>['in_progress','submitted','evaluation_pending'].includes(a.status)?0:a.days_until>=0?1:2;
      return rank(a)-rank(b)||a.scheduled_date.localeCompare(b.scheduled_date);
    })[0]||null;
    return response({organization_date:date,provider_mode:'demo',summary:{...x,total:all.length,applicable,completion_percentage:applicable?Math.round(x.completed/applicable*10000)/100:null,evaluated:scores.length,average_percentage:scores.length?Math.round(scores.reduce((n,s)=>n+s,0)/scores.length*100)/100:null,highest_percentage:scores.length?Math.max(...scores):null,score_provider:'demo',sync_failed:0},next:admin?null:next,events:events.filter(e=>all.some(a=>a.id===e.schedule_id)).slice(0,50)});
  }
  const match=url.pathname.match(/\/assessments\/(\d+)(?:\/([a-z-]+))?$/);
  if(!match){
    if(!admin)return response(all);
    const filtered=all.filter(a=>['department_id','intern_user_id','status','sequence'].every(k=>!p.get(k)||String(a[k])===p.get(k))&&(!p.get('q')||a.intern_name.toLowerCase().includes(p.get('q').toLowerCase()))&&(!p.get('date_from')||a.scheduled_date>=p.get('date_from'))&&(!p.get('date_to')||a.scheduled_date<=p.get('date_to'))&&(!p.get('evaluation_status')||p.get('evaluation_status')===(a.attempt?.result?'evaluated':a.can_sync?'awaiting':'not_evaluated'))&&(!p.get('sync_status')||a.attempt?.sync_status===p.get('sync_status')));
    return response(paginated(filtered.sort((a,b)=>a.scheduled_date.localeCompare(b.scheduled_date)||a.id-b.id),p));
  }
  const a=all.find(a=>a.id===Number(match[1])),action=match[2];
  if(!a)throw Error('Assessment not found.');
  if(!action)return response({...a,attempts:a.attempt?[a.attempt]:[]});
  if(action==='launch'&&!admin&&a.can_launch){
    if(!a.attempt){a.attempt={id:a.id,number:1,status:'in_progress',version:1,provider_mode:'demo',sync_status:'ready',launched_at:now(),result:null};a.status='in_progress';a.version++;audit(a,'launched',false);}
    return response({assessment:a,launch_url:'/intern/assessments',questions});
  }
  if(action==='demo-submit'&&!admin&&a.attempt?.status==='in_progress'&&body.attempt_id===a.attempt.id&&body.version===a.attempt.version&&body.answers?.length===3&&body.answers.every(i=>Number.isInteger(i)&&i>=0&&i<=2)){
    a.demoScore=body.answers.filter((v,i)=>v===[1,0,2][i]).length;a.status=a.attempt.status='submitted';a.attempt.version++;a.version++;audit(a,'submitted',false);
  }else if(action==='sync'&&a.can_sync){
    if(a.status==='submitted'){a.status=a.attempt.status='evaluation_pending';audit(a,'evaluation_pending',admin);}
    else{a.status=a.attempt.status='completed';a.attempt.result={provider_mode:'demo',obtained_score:a.demoScore,maximum_score:3,percentage:Math.round(a.demoScore/3*10000)/100,feedback:'Fictional demonstration evaluation. Not a Meriton AI result.',evaluated_at:now()};audit(a,'completed',admin);}
    a.version++;a.attempt.version++;
  }else if(admin&&['reschedule','bypass'].includes(action)&&a.can_exception&&body.version===a.version&&body.confirmed&&body.reason?.trim().length>=5){
    const u=interns.find(u=>u.id===a.intern_user_id),old=a.scheduled_date;
    if(action==='reschedule'){
      if(!body.scheduled_date||body.scheduled_date===old||body.scheduled_date<date||body.scheduled_date<u.intern_profile.joining_date||body.scheduled_date>u.intern_profile.end_date)throw Error('Choose a different date inside the internship.');
      a.scheduled_date=body.scheduled_date;
    }else a.status='bypassed';
    a.version++;audit(a,action==='reschedule'?'rescheduled':'bypassed',true,body.reason,{previous_date:old,revised_date:action==='reschedule'?a.scheduled_date:null});
  }else throw Error('Assessment state has changed. Refresh and retry.');
  rows();return response(a);
}
