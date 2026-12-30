import {useCallback,useEffect,useRef,useState} from 'react';
import {useAuth} from '../auth/AuthProvider.jsx';
import {previewRequest} from '../workspace/previewOrganization.js';
import {validWorkSnapshot} from './time.js';

const pathFor=role=>'/api/v1/'+role+'/work/'+(role==='admin'?'summary':'current');

export default function useWorkSnapshot(role,scope,preview){
  const {request}=useAuth();
  const fetcher=preview?previewRequest:request;
  const [state,setState]=useState({snapshot:null,status:'loading',receivedAt:0,revision:0});
  const [busy,setBusy]=useState(false),[feedback,setFeedback]=useState(null);
  const refreshRef=useRef(()=>{}),channel=useRef(null),lock=useRef(false),generation=useRef(0),mounted=useRef(true),retry=useRef(null);
  const accept=useCallback(data=>{
    if(!validWorkSnapshot(data,role))throw Error('Invalid work snapshot.');
    if(mounted.current)setState(prev=>({snapshot:data,status:'ready',receivedAt:performance.now(),revision:prev.revision+1}));
  },[role]);
  const refresh=useCallback(()=>refreshRef.current(true),[]);
  const invalidate=useCallback(()=>{
    refreshRef.current(true);
    channel.current?.postMessage({type:'refresh'});
  },[]);
  useEffect(()=>{
    mounted.current=true;
    let stopped=false,pending=null,again=false,last=0;
    const run=async(force=false)=>{
      if(pending||lock.current){if(force)again=true;return;}
      if(stopped||document.hidden||!navigator.onLine||(!force&&Date.now()-last<3000))return;
      last=Date.now();const controller=new AbortController(),started=generation.current;pending=controller;
      const timer=setTimeout(()=>controller.abort(),10000);
      try{
        const {data}=await fetcher(pathFor(role),{signal:controller.signal});
        if(!stopped&&!controller.signal.aborted&&started===generation.current)accept(data);
      }catch{if(!stopped&&started===generation.current)setState(prev=>({...prev,status:'stale'}));}
      finally{clearTimeout(timer);pending=null;if(again&&!stopped&&!lock.current){again=false;run(true);}}
    };
    refreshRef.current=run;
    const reconnect=()=>run(true),check=()=>run(),offline=()=>setState(prev=>({...prev,status:'stale'}));
    const interval=setInterval(check,30000);
    window.addEventListener('focus',reconnect);window.addEventListener('online',reconnect);window.addEventListener('offline',offline);
    document.addEventListener('visibilitychange',reconnect);
    if(!preview&&'BroadcastChannel'in window){
      // No work records or identifiers in messages; each subscriber fetches with its own session.
      channel.current=new BroadcastChannel('intersphere-work-refresh');
      channel.current.onmessage=e=>{if(e.data?.type==='refresh')run(true);};
    }
    if(!navigator.onLine)offline();else run(true);
    return()=>{mounted.current=false;stopped=true;pending?.abort();clearInterval(interval);window.removeEventListener('focus',reconnect);window.removeEventListener('online',reconnect);window.removeEventListener('offline',offline);document.removeEventListener('visibilitychange',reconnect);channel.current?.close();channel.current=null;refreshRef.current=()=>{};};
  },[role,scope,preview,fetcher,accept]);
  const perform=async(action)=>{
    if(lock.current||state.status!=='ready'||!state.snapshot||role!=='intern'||!navigator.onLine)return;
    lock.current=true;generation.current++;setBusy(true);setFeedback(null);
    const session=state.snapshot.session;
    const signature=action+':'+(action==='check-in'?state.snapshot.organization_date+':'+state.snapshot.version+':'+(session?.id||0):session?.id+':'+session?.version);
    const request_id=retry.current?.signature===signature?retry.current.id:crypto.randomUUID();
    retry.current={signature,id:request_id};
    const payload={request_id,...(action==='check-in'?{}:{session_id:session.id,version:session.version})};
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
    try{
      const {data}=await fetcher('/api/v1/intern/work/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal:controller.signal});
      accept(data);retry.current=null;
      setFeedback({message:({'check-in':'Checked in','take-break':'Break started',resume:'Work resumed','check-out':'Checked out'})[action],error:false});
      channel.current?.postMessage({type:'refresh'});
    }catch(error){
      if(error.status&&error.status<500)retry.current=null;
      setFeedback({message:error.message||'Session update failed. Refresh before retrying.',error:true});
      setState(prev=>({...prev,status:'stale'}));
    }finally{clearTimeout(timer);lock.current=false;if(mounted.current)setBusy(false);refreshRef.current(true);}
  };
  return {...state,busy,feedback,perform,refresh,invalidate};
}
