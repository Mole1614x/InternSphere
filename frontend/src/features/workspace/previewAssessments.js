// Isolated, ephemeral design-preview adapter; never called by production routes.
const states=['upcoming','due','overdue','in_progress','submitted','evaluation_pending','completed','bypassed'];
// These preview-only questions are intentionally DIFFERENT from the server's seeded bank.
// No production answer keys are shipped in the frontend bundle.
const examples=[
  ['Artificial Intelligence',[['Which method normally retrieves a resource?',['POST','GET','DELETE'],1],['Which SQL clause filters rows before grouping?',['WHERE','ORDER BY','SELECT'],0],['Which value is a Python boolean?',["'true'","42","True"],2]]],
  ['Chip Design',[['Which representation uses base two?',['Decimal','Binary','Octal'],1],['What does PCB stand for?',['Printed circuit board','Program code buffer','Parallel clock binary'],0],['Which tool verifies logic behavior?',['Spreadsheet','Browser','Simulator'],2]]],
  ['Quantum Computing',[['Which number can represent an amplitude?',['Only a date','Complex number','Only text'],1],['What is a quantum circuit composed of?',['Gates and qubits','SQL tables','Invoices'],0],['Which operation reads a classical outcome?',['Sorting','Filtering','Measurement'],2]]],
  ['Data Science',[['Which library commonly works with tabular Python data?',['CSS','Pandas','HTML'],1],['Which file often stores comma-delimited records?',['CSV','PNG','MP3'],0],['What can a model evaluation use?',['Logo','Color palette','Held-out examples'],2]]],
  ['Data Analytics',[['Which aggregate gives an arithmetic mean?',['MIN','AVG','COUNT'],1],['Which language queries relational records?',['SQL','CSS','PNG'],0],['Which item identifies a row uniquely?',['Repeated comment','Wallpaper','Primary key'],2]]],
  ['Business Development',[['Which document summarizes an offer?',['Compiler','Proposal','Pixel'],1],['What can customer interviews clarify?',['Customer needs','Memory allocation','SQL indexes'],0],['What tool can organize prospect interactions?',['Image editor','Audio player','CRM'],2]]],
];
const templates=examples.map(([title,qs],i)=>({id:i+1,department_id:i+1,sequence:0,title:title+' — sample assessment',duration_seconds:900,version:1,questions:qs.map(([prompt,options,correct_index])=>({prompt,options,correct_index}))}));
const saved=new Map(),snapshots=new Map(),changes=new Map(),events=[];let eventId=1,templateId=7;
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
    a.rescheduled=a.history.some(h=>h.action==='rescheduled');
    a.days_until=Math.round((Date.parse(a.scheduled_date)-Date.parse(date))/86400000);
    if(['upcoming','due','overdue'].includes(a.status))a.status=a.days_until<0?'overdue':a.days_until===0?'due':'upcoming';
    a.can_launch=u.is_active&&date>=u.intern_profile.joining_date&&date<=u.intern_profile.end_date&&['due','overdue','in_progress'].includes(a.status);
    a.can_sync=['submitted','evaluation_pending'].includes(a.status);a.can_exception=!a.attempt&&['upcoming','due','overdue'].includes(a.status);
    saved.set(a.id,a);return a;
  }));}
  function finalize(a,automatic=false){
    const snap=snapshots.get(a.id);
    const score=snap.answers.filter((v,i)=>v===snap.questions[i].correct_index).length;
    a.status=a.attempt.status='completed';a.attempt.version++;a.version++;
    a.attempt.submitted_at=automatic?a.attempt.deadline_at:now();a.attempt.completed_at=now();
    audit(a,'submitted',false,automatic?'Time expired; saved answers submitted automatically.':null);
    a.attempt.result={provider_mode:'demo',source:'fictional_demo',obtained_score:score,maximum_score:snap.questions.length,
      percentage:Math.round(score/snap.questions.length*10000)/100,feedback:'Demonstration score, not verified by Meriton AI.',evaluated_at:now()};
    audit(a,'completed',false,null,{provider_mode:'demo',automatic});
  }
  if(admin&&url.pathname.includes('/assessments/templates')){
    const match=url.pathname.match(/templates(?:\/(\d+))?(?:\/(history))?$/),id=Number(match?.[1]),method=options.method||'GET';
    if(match?.[2])return response(changes.get(id)||[]);
    if(method==='GET')return response(paginated(templates.filter(t=>!p.get('department_id')||String(t.department_id)===p.get('department_id')),p));
    if(!body.questions?.length||body.questions.some(q=>q.prompt.trim().length<5||q.options.some(o=>!o.trim())||new Set(q.options).size!==q.options.length||q.correct_index>=q.options.length)||body.duration_seconds<60||body.duration_seconds>10800)throw Error('Provide valid questions, options and duration.');
    const old=id?templates.find(t=>t.id===id):null;
    if(id&&(!old||old.version!==body.version))throw Error('Definition changed. Refresh and retry.');
    if(!id&&templates.some(t=>t.department_id===body.department_id&&t.sequence===body.sequence))throw Error('Definition already exists.');
    const t={...body,id:id||templateId++,version:old?old.version+1:1,updated_at:now()};if(old)templates.splice(templates.indexOf(old),1,t);else templates.push(t);
    changes.set(t.id,[{id:eventId++,actor_id:0,version:t.version,created_at:now()},...(changes.get(t.id)||[])]);
    return response(t);
  }
  const all=rows();
  for(const a of all)if(a.attempt?.status==='in_progress'&&a.attempt.deadline_at&&Date.parse(a.attempt.deadline_at)<=Date.now())finalize(a,true);
  rows();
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
    const filtered=all.filter(a=>['department_id','intern_user_id','status','sequence'].every(k=>!p.get(k)||(k==='status'&&p.get(k)==='pending'?a.status==='due':k==='status'&&p.get(k)==='rescheduled'?a.rescheduled:String(a[k])===p.get(k)))&&(!p.get('q')||a.intern_name.toLowerCase().includes(p.get('q').toLowerCase()))&&(!p.get('date_from')||a.scheduled_date>=p.get('date_from'))&&(!p.get('date_to')||a.scheduled_date<=p.get('date_to'))&&(!p.get('evaluation_status')||p.get('evaluation_status')===(a.attempt?.result?'evaluated':a.can_sync?'awaiting':'not_evaluated'))&&(!p.get('sync_status')||a.attempt?.sync_status===p.get('sync_status')));
    return response(paginated(filtered.sort((a,b)=>a.scheduled_date.localeCompare(b.scheduled_date)||a.id-b.id),p));
  }
  const a=all.find(a=>a.id===Number(match[1])),action=match[2];
  if(!a)throw Error('Assessment not found.');
  if(!action)return response({...a,attempts:a.attempt?[a.attempt]:[]});
  if(action==='launch'&&!admin&&a.can_launch){
    if(!a.attempt){
      const t=templates.find(t=>t.department_id===a.department_id&&t.sequence===a.sequence)||templates.find(t=>t.department_id===a.department_id&&t.sequence===0);
      if(!t)throw Error('No assessment definition configured.');
      snapshots.set(a.id,{questions:structuredClone(t.questions),answers:t.questions.map(()=>null)});
      a.attempt={id:a.id,number:1,status:'in_progress',version:1,provider_mode:'demo',sync_status:'ready',launched_at:now(),deadline_at:new Date(Date.now()+t.duration_seconds*1000).toISOString(),title:t.title,question_count:t.questions.length,result:null};a.status='in_progress';a.version++;audit(a,'launched',false);
    }
    const snap=snapshots.get(a.id);
    return response({assessment:a,launch_url:'/intern/assessments',questions:snap.questions.map((q,i)=>({id:i,prompt:q.prompt,options:q.options})),answers:snap.answers,server_now:now()});
  }
  if(['demo-submit','demo-save'].includes(action)&&!admin&&a.attempt?.status==='completed')return response(a);
  if(['demo-submit','demo-save'].includes(action)&&!admin&&a.attempt?.status==='in_progress'&&body.attempt_id===a.attempt.id&&body.version===a.attempt.version){
    const snap=snapshots.get(a.id);
    if(body.answers?.length!==snap.questions.length||body.answers.some((v,i)=>v!==null&&(!Number.isInteger(v)||v<0||v>=snap.questions[i].options.length)))throw Error('Invalid demonstration answers.');
    snap.answers=body.answers;
    if(action==='demo-submit')finalize(a);else a.attempt.version++;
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
