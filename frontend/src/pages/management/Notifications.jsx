import {useState} from 'react';
import {Link,useOutletContext} from 'react-router-dom';
import GlassCard from '../../components/ocean/GlassCard.jsx';
import {useIslandActivities} from '../../features/island/ActivityProvider.jsx';
import {Heading,FeedState,Pagination,query,useManagementFeed,useManagementRequest,mutation,Notice} from './shared.jsx';
export default function Notifications(){
  const {role,base,preview}=useOutletContext(),{notifications}=useIslandActivities(),request=useManagementRequest();
  const [category,setCategory]=useState(''),[unread,setUnread]=useState(false),[page,setPage]=useState(1),[rev,setRev]=useState(0),[busy,setBusy]=useState(false),[feedback,setFeedback]=useState(null);
  const root='/api/v1/notifications',suffix=preview?'?preview_role='+role:'';
  const feed=useManagementFeed(query(root,{category,unread,page,page_size:20,preview_role:preview?role:undefined}),rev+notifications.revision);
  const prefs=useManagementFeed(root+'/preferences'+suffix,rev);
  async function act(path,method='POST',payload){
    if(busy)return;setBusy(true);setFeedback(null);
    try{await request(path+suffix,payload?mutation(method,payload):{method});setRev(n=>n+1);notifications.invalidate();}
    catch(e){setFeedback({message:e.message,error:true});}finally{setBusy(false);}
  }
  return <section className="management-page"><Heading base={base} title="Notifications" subtitle="Persistent workspace activity and important reminders." action={<button className="outline-button" disabled={busy||!feed.data?.unread_count} onClick={()=>act(root+'/read-all')}>Mark all as read</button>}/>
    <Notice feedback={feedback}/><GlassCard className="management-form"><p aria-live="polite"><strong>{feed.data?.unread_count??'—'} unread</strong></p><div className="management-fields"><label>Category<select value={category} onChange={e=>{setCategory(e.target.value);setPage(1);}}><option value="">All categories</option>{['tasks','work','assessments','projects','internship'].map(c=><option key={c}>{c}</option>)}</select></label><label className="project-check"><input type="checkbox" checked={unread} onChange={e=>{setUnread(e.target.checked);setPage(1);}}/> Unread only</label></div></GlassCard>
    <FeedState feed={feed} retry={()=>setRev(n=>n+1)} empty="No notifications match your selection."/>
    <div className="notification-list">{feed.data?.items?.map(n=><GlassCard key={n.id} className={'notification-row '+(!n.read_at?'notification-unread':'')}><div><strong>{n.title}</strong><p>{n.message}</p><small>{n.category} · {new Date(n.created_at).toLocaleString()} · {n.read_at?'Read':'Unread'}</small></div><div className="project-actions"><Link className="text-link" to={base+'/'+n.route} onClick={()=>{if(!n.read_at)act(root+'/'+n.id+'/read');}}>Open</Link>{!n.read_at&&<button className="outline-button" disabled={busy} onClick={()=>act(root+'/'+n.id+'/read')}>Mark as read</button>}</div></GlassCard>)}</div><Pagination data={feed.data} page={page} setPage={setPage}/>
    <GlassCard className="management-form"><h2>Reminder preferences</h2><p>Optional deadline reminders can be turned off. Important updates remain enabled. Browser push is not configured.</p>{prefs.data?.items?.map(p=><label className="project-check" key={p.category}><input type="checkbox" checked={p.reminders_enabled} disabled={busy} onChange={e=>act(root+'/preferences/'+p.category,'PUT',{reminders_enabled:e.target.checked})}/>{p.category} reminders</label>)}</GlassCard>
  </section>
}
