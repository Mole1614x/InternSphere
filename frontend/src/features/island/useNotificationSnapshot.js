import {useEffect,useState,useCallback,useRef} from 'react';
import {useAuth} from '../auth/AuthProvider.jsx';
import {previewRequest} from '../workspace/previewOrganization.js';
export default function useNotificationSnapshot(role,scope,preview){
  const {request:remote}=useAuth(),request=preview?previewRequest:remote;
  const [snapshot,setSnapshot]=useState(null),[status,setStatus]=useState('loading'),[revision,setRevision]=useState(0);
  const channel=useRef(null),refresh=useCallback(()=>setRevision(n=>n+1),[]);
  useEffect(()=>{if(!('BroadcastChannel' in window))return;const c=new BroadcastChannel('intersphere-notifications-'+scope);channel.current=c;c.onmessage=refresh;return()=>{c.close();channel.current=null;};},[scope,refresh]);
  const invalidate=useCallback(()=>{refresh();channel.current?.postMessage('refresh');},[refresh]);
  useEffect(()=>{let active=true,controller=null;async function load(){if(controller||document.hidden)return;controller=new AbortController();try{
      const {data}=await request('/api/v1/notifications?page_size=25'+(preview?'&preview_role='+role:''),{signal:controller.signal});if(active){setSnapshot(data);setStatus('ready');}
    }catch{if(active)setStatus('stale');}finally{controller=null;}}
    load();const timer=setInterval(load,20000);window.addEventListener('focus',load);window.addEventListener('online',load);document.addEventListener('visibilitychange',load);
    return()=>{active=false;controller?.abort();clearInterval(timer);window.removeEventListener('focus',load);window.removeEventListener('online',load);document.removeEventListener('visibilitychange',load);};
  },[request,role,scope,preview,revision]);
  return {snapshot,status,revision,refresh,invalidate};
}
