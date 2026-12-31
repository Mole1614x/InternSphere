import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../auth/AuthProvider.jsx';
import { previewRequest } from '../workspace/previewOrganization.js';

export function validTaskSnapshot(s) {
  const valid = x => x && ['total','not_started','in_progress','blocked','completed','cancelled','pending','pending_status','overdue','due_soon'].every(k=>Number.isSafeInteger(x[k])&&x[k]>=0)
    && x.total===x.not_started+x.in_progress+x.pending_status+x.blocked+x.completed+x.cancelled
    && Number.isFinite(x.completion_percentage)&&x.completion_percentage>=0&&x.completion_percentage<=100;
  return s&&valid(s.summary)&&valid(s.today_summary)&&Array.isArray(s.today_tasks)&&Array.isArray(s.events)&&
    typeof s.organization_date==='string'&&s.events.every(e=>Number.isSafeInteger(e.id)&&Number.isSafeInteger(e.task_id)&&typeof e.action==='string');
}

export default function useTaskSnapshot(role,scope,preview) {
  const {request}=useAuth();
  const [state,setState]=useState({snapshot:null,status:'loading',revision:0});
  const refreshRef=useRef(()=>{}),channel=useRef(null);
  const refresh=useCallback(()=>refreshRef.current(true),[]);
  const invalidate=useCallback(()=>{
    refreshRef.current(true);
    channel.current?.postMessage({type:'refresh'});
  },[]);
  useEffect(()=>{
    let stopped=false,pending=null,again=false,last=0;
    const run=async(force=false)=>{
      if(pending){if(force)again=true;return;}
      if(stopped||document.hidden||!navigator.onLine||(!force&&Date.now()-last<3000))return;
      last=Date.now();const controller=new AbortController();pending=controller;
      const timer=setTimeout(()=>controller.abort(),10000);
      try{
        const {data}=await (preview?previewRequest:request)('/api/v1/'+role+'/tasks/dashboard',{signal:controller.signal});
        if(!validTaskSnapshot(data))throw Error('Invalid task snapshot.');
        if(!stopped&&!controller.signal.aborted)setState(prev=>({
          snapshot:data,status:'ready',revision:prev.revision+(JSON.stringify(prev.snapshot)!==JSON.stringify(data)?1:0)
        }));
      }catch{if(!stopped)setState(prev=>({...prev,status:'stale'}));}
      finally{clearTimeout(timer);pending=null;if(again&&!stopped){again=false;run(true);}}
    };
    refreshRef.current=run;
    const check=()=>run(),online=()=>run(true),offline=()=>setState(prev=>({...prev,status:'stale'}));
    const interval=setInterval(check,45000);
    window.addEventListener('focus',check);window.addEventListener('online',online);window.addEventListener('offline',offline);
    document.addEventListener('visibilitychange',check);
    if(!preview&&'BroadcastChannel'in window){
      channel.current=new BroadcastChannel('intersphere-tasks-'+scope);
      channel.current.onmessage=e=>{if(e.data?.type==='refresh')run(true);};
    }
    if(!navigator.onLine)offline();else run(true);
    return()=>{stopped=true;pending?.abort();clearInterval(interval);window.removeEventListener('focus',check);window.removeEventListener('online',online);window.removeEventListener('offline',offline);document.removeEventListener('visibilitychange',check);channel.current?.close();channel.current=null;refreshRef.current=()=>{};};
  },[role,scope,preview,request]);
  return {...state,refresh,invalidate};
}
