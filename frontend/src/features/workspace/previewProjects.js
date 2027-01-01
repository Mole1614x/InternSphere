// Fictional, in-memory preview only. Never persisted or sent to a real backend.
import {fileAccept} from './projectTransfer.js';
const stages=['assigned','draft','submitted','under_review','revision_required','approved'];
let nextProject=3,nextAssignment=3,nextSubmission=2,nextFile=1,nextReview=1,nextEvent=1;
let projects=[],assignments=[],events=[],files=new Map();
const addDays=(day,n)=>new Date(Date.parse(day)+n*86400000).toISOString().slice(0,10);
const iso=()=>new Date().toISOString();
const clone=data=>({data:structuredClone(data),status:200});
export function previewProjectRequest(path,options,interns,departments,today,paginated){
  const url=new URL(path,'https://preview.invalid'),p=url.searchParams,day=today(),method=options.method||'GET';
  const [role,,...parts]=url.pathname.split('/').slice(3);
  const admin=role==='admin';
  const error=message=>{throw Error(message)};
  const makeProject=(id,body)=>({...body,id,department_name:departments.find(d=>d.id===body.department_id)?.name,original_deadline:body.deadline,status:'active',version:1,created_at:iso(),updated_at:iso(),archived_at:null,history:[]});
  const makeAssignment=(project,user,id)=>({id,project_id:project.id,intern_user_id:user.id,intern_name:user.full_name,status:'assigned',version:1,deadline:project.deadline,original_deadline:project.deadline,assigned_on:day,updated_at:iso(),completed_at:null,submissions:[],history:[]});
  if(!projects.length){
    const first=interns[0];
    const seed=makeProject(1,{title:'ML classification study',description:'Build and evaluate a baseline classifier using fictional data.',objectives:'Measure model quality and document findings.',instructions:'Prepare a reproducible notebook and a short report.',deliverables:'Source code or repository link; evaluation summary.',department_id:first.intern_profile.department.id,available_on:day,deadline:addDays(day,7)});
    const reviewProject=makeProject(2,{title:'Exploratory data analysis',description:'Summarize patterns in a sample dataset.',objectives:'Explain meaningful patterns.',instructions:'Share a concise report.',deliverables:'Documentation and plots.',department_id:first.intern_profile.department.id,available_on:day,deadline:addDays(day,10)});
    projects.push(seed,reviewProject);assignments.push(makeAssignment(seed,first,1),makeAssignment(reviewProject,first,2));
    const a=assignments[1];a.status='submitted';a.submissions.push({id:1,number:1,status:'submitted',description:'Fictional exploration',note:'Sample work ready for review.',repository_url:'https://github.com/example/sample-project',submitted_at:iso(),updated_at:iso(),files:[],reviews:[],requirements_snapshot:{title:reviewProject.title,description:reviewProject.description,deadline:reviewProject.deadline}});
  }
  const body=options.body instanceof FormData?null:options.body?JSON.parse(options.body):{};
  const getProject=id=>projects.find(x=>x.id===Number(id))||error('Project not found.');
  const getAssignment=id=>{const a=assignments.find(x=>x.id===Number(id));if(!a||(!admin&&a.intern_user_id!==1))error('Assignment not found.');return a};
  const latest=a=>a.submissions.at(-1)||null;
  const shape=(a,detail=false)=>{
    const project=getProject(a.project_id),current=latest(a);
    const out={...a,project,overdue:!project.archived_at&&a.status!=='approved'&&a.deadline<day,current};
    if(admin&&current?.status==='draft')out.current={id:current.id,number:current.number,status:'draft'};
    if(detail)out.submissions=[...a.submissions].reverse().filter(s=>!admin||s.status!=='draft');else {delete out.submissions;delete out.history;}
    return out;
  };
  const check=(row,v)=>{if(Number(v)!==row.version)error('Record changed. Refresh and retry.')};
  const event=(a,action,changes={})=>{const row={id:nextEvent++,actor_id:admin?0:1,assignment_id:a.id,action,created_at:iso(),changes};a.history.unshift(row);events.unshift(row);a.updated_at=iso();};
  const open=(a)=>{if(getProject(a.project_id).archived_at)error('Archived project is read-only.')};
  if(parts[0]==='dashboard'){
    const rows=assignments.filter(a=>(admin||a.intern_user_id===1)&&!getProject(a.project_id).archived_at);
    const counts=Object.fromEntries(stages.map(s=>[s,rows.filter(a=>a.status===s).length]));
    const pending=rows.filter(a=>a.status!=='approved').sort((a,b)=>a.deadline.localeCompare(b.deadline));
    const next=pending[0];
    return clone({organization_date:day,summary:{...counts,total:rows.length,pending_reviews:counts.submitted+counts.under_review,overdue:pending.filter(a=>a.deadline<day).length,due_soon:pending.filter(a=>a.deadline>=day&&a.deadline<=addDays(day,2)).length,projects:admin?projects.filter(x=>!x.archived_at).length:rows.length},
      next:next?{id:next.id,title:getProject(next.project_id).title,deadline:next.deadline,status:next.status}:null,
      events:events.filter(e=>admin||rows.some(a=>a.id===e.assignment_id)).slice(0,50),
      storage:{configured:true,max_file_bytes:8*1024*1024,max_files:8,max_total_bytes:25*1024*1024,quarantine:false}});
  }
  if(!parts.length&&admin){
    if(method==='POST'){
      if(!body.title?.trim()||!body.department_id||body.deadline<body.available_on)error('Check project details.');
      const project=makeProject(nextProject++,body);projects.push(project);return clone(project);
    }
    return clone(paginated(projects.filter(x=>(!p.get('department_id')||String(x.department_id)===p.get('department_id'))&&(!p.get('q')||x.title.toLowerCase().includes(p.get('q').toLowerCase()))&&(!p.get('archived')||String(Boolean(x.archived_at))===p.get('archived'))),p));
  }
  if(!parts.length&&!admin&&method==='POST'){
    const user=interns.find(u=>u.id===1);
    if(!body.title?.trim()||!body.description?.trim()||body.deadline<day||body.deadline>user.intern_profile.end_date)error('Choose a title, description and eligible deadline.');
    if(projects.some(p=>p.personal&&p.title.toLowerCase()===body.title.toLowerCase()&&!p.archived_at))error('Personal project already exists.');
    const project=makeProject(nextProject++,{...body,personal:true,department_id:user.intern_profile.department.id,available_on:day,objectives:body.description,instructions:'Submit for administrative review.',deliverables:'Project files or a repository link'});
    projects.push(project);const a=makeAssignment(project,user,nextAssignment++);assignments.push(a);event(a,'assigned',{personal:true});return clone(shape(a,true));
  }
  if((!parts.length&&!admin)||(admin&&parts[0]==='assignments'&&parts.length===1)){
    const filter=(a)=>{const project=getProject(a.project_id),q=(p.get('q')||'').toLowerCase();return (admin||a.intern_user_id===1)&&(!q||(project.title+' '+a.intern_name).toLowerCase().includes(q))&&(!p.get('status')||p.get('status')===a.status)&&(!p.get('project_id')||Number(p.get('project_id'))===a.project_id)&&(!p.get('department_id')||Number(p.get('department_id'))===project.department_id)&&(!p.get('intern_user_id')||Number(p.get('intern_user_id'))===a.intern_user_id)&&(!p.get('archived')||String(Boolean(project.archived_at))===p.get('archived'));};
    return clone(paginated(assignments.filter(filter).map(a=>shape(a)),p));
  }
  if(admin&&parts[0]!=='assignments'){
    const project=getProject(parts[0]);
    if(method==='GET')return clone({...project,assignment_count:assignments.filter(a=>a.project_id===project.id).length});
    if(project.archived_at)error('Archived project is read-only.');
    check(project,body.version);
    if(parts[1]==='allocate'){
      if(project.personal)error('Personal projects cannot be allocated to other interns.');
      if(body.all_department&&!body.confirm)error('Confirm department allocation.');
      const people=interns.filter(u=>u.is_active&&u.intern_profile.department.id===project.department_id&&u.intern_profile.end_date>=project.deadline&&u.intern_profile.joining_date<=project.deadline&&(body.all_department||body.intern_user_ids.includes(u.id)));
      if(!body.all_department&&people.length!==body.intern_user_ids.length)error('Choose eligible interns.');
      let added=0;for(const user of people){if(assignments.some(a=>a.project_id===project.id&&a.intern_user_id===user.id))continue;const a=makeAssignment(project,user,nextAssignment++);assignments.push(a);event(a,'assigned');added++;}
      if(added)project.version++;return clone({added,already_assigned:people.length-added,project});
    }
    if(parts[1]==='archive'){if(!body.confirm||!body.reason)error('Reason and confirmation required.');project.archived_at=iso();project.status='archived';}
    else if(method==='PATCH'){
      if(body.deadline!==project.deadline){if(!body.confirm||!body.reason||body.deadline<project.deadline)error('Confirm a deadline extension.');for(const a of assignments.filter(a=>a.project_id===project.id&&a.status!=='approved')){a.deadline=body.deadline;a.version++;event(a,'deadline_changed');}}
      for(const key of ['title','description','objectives','instructions','deliverables','deadline'])if(body[key]!=null)project[key]=body[key];
    }
    project.version++;return clone(project);
  }
  if(parts[0]==='assignments'){
    const a=getAssignment(parts[1]),s=latest(a),action=parts[2];
    if(!action&&method==='GET')return clone(shape(a,true));
    if(action==='files'&&method==='GET'){
      const f=a.submissions.filter(s=>!admin||s.status!=='draft').flatMap(s=>s.files).find(f=>f.id===Number(parts[3]));
      if(!f||!files.has(f.id))error('Preview file unavailable.');return {data:files.get(f.id),status:200};
    }
    open(a);
    if(action==='draft'&&!admin){
      check(a,body.version);if(!['assigned','draft','revision_required'].includes(a.status))error('Draft not permitted.');
      let draft=s;if(a.status!=='draft'){draft={id:nextSubmission++,number:a.submissions.length+1,status:'draft',files:[],reviews:[],submitted_at:null,requirements_snapshot:{}};a.submissions.push(draft);}
      Object.assign(draft,{description:body.description,note:body.note,repository_url:body.repository_url,updated_at:iso()});a.status='draft';event(a,'draft_saved');
    }else if(action==='submissions'&&!admin){
      if(s?.id!==Number(parts[3])||a.status!=='draft')error('Current draft required.');
      if(method==='POST'){
        check(a,options.body.get('version'));const file=options.body.get('file');
        if(!file?.size||file.size>8*1024*1024||!fileAccept.split(',').some(ext=>file.name.toLowerCase().endsWith(ext)))error('Choose a supported, non-empty file within the size limit.');
        if(s.files.length>=8||s.files.some(f=>f.original_name===file.name&&f.size_bytes===file.size))error('Duplicate file or attachment limit reached.');
        const id=nextFile++;files.set(id,file);s.files.push({id,original_name:file.name,size_bytes:file.size,extension:'.'+file.name.split('.').at(-1).toLowerCase(),content_type:file.type,validation_status:'isolated_unscanned',downloadable:true,uploaded_at:iso()});event(a,'file_uploaded');
      }else if(method==='DELETE'){check(a,p.get('version'));const id=Number(parts[5]);s.files=s.files.filter(f=>f.id!==id);files.delete(id);event(a,'file_removed');}
    }else if(action==='submit'&&!admin){
      check(a,body.version);if(!body.confirm||a.status!=='draft'||s.id!==body.submission_id||!s.files.length&&!s.repository_url)error('Current populated draft required.');
      a.status=s.status='submitted';s.submitted_at=iso();s.requirements_snapshot={...getProject(a.project_id),deadline:a.deadline};event(a,s.number>1?'resubmitted':'submitted');
    }else if(action==='review'&&admin){
      check(a,body.version);if(!body.confirm||!['submitted','under_review'].includes(a.status)||s.id!==body.submission_id)error('Current submitted version required.');
      if(['revision_required','feedback'].includes(body.decision)&&body.feedback.trim().length<5)error('Meaningful feedback is required.');
      if(body.revised_deadline){if(!body.deadline_reason||body.revised_deadline<=a.deadline)error('Valid deadline extension required.');a.deadline=body.revised_deadline;}
      const decision=body.decision;a.status=s.status=decision==='feedback'?'under_review':decision;
      s.reviews.push({id:nextReview++,reviewer_id:0,reviewer_name:'Sample administrator',decision,feedback:body.feedback,created_at:iso(),approved_at:decision==='approved'?iso():null});
      if(decision==='approved')a.completed_at=iso();event(a,decision);
    }else if(action==='deadline'&&admin){
      check(a,body.version);if(a.status==='approved'||!body.confirm||body.deadline<=a.deadline||!body.reason)error('Valid extension required.');
      a.deadline=body.deadline;event(a,'deadline_changed',{reason:body.reason});
    }else error('Unsupported preview action.');
    a.version++;return clone(shape(a,true));
  }
  error('Unsupported preview project route.');
}
