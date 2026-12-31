import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../auth/AuthProvider.jsx';
import { previewRequest } from '../workspace/previewOrganization.js';

export function validAssessmentSnapshot(s) {
  const states=['upcoming','due','overdue','in_progress','submitted','evaluation_pending','completed','bypassed'];
  const x=s?.summary;
  return Boolean(x&&states.concat(['total','applicable','sync_failed','evaluated']).every(k=>Number.isSafeInteger(x[k])&&x[k]>=0)
    && x.total===states.reduce((n,k)=>n+x[k],0)+(x.demo_completions_excluded??0)+(x.other_provider_completions_excluded??0)&&x.applicable===x.total-x.bypassed
    && (x.completion_percentage===null||Number.isFinite(x.completion_percentage)&&x.completion_percentage>=0&&x.completion_percentage<=100)
    && ['demo','real','unavailable'].includes(s.provider_mode)&&Array.isArray(s.events)&&typeof s.organization_date==='string');

}

export default function useAssessmentSnapshot(role,scope,preview) {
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
        const {data}=await (preview?previewRequest:request)('/api/v1/'+role+'/assessments/dashboard',{signal:controller.signal});
        if(!validAssessmentSnapshot(data))throw Error('Invalid assessment snapshot.');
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
      channel.current=new BroadcastChannel('intersphere-assessments-refresh');
      channel.current.onmessage=e=>{if(e.data?.type==='refresh')run(true);};
    }
    if(!navigator.onLine)offline();else run(true);
    return()=>{stopped=true;pending?.abort();clearInterval(interval);window.removeEventListener('focus',check);window.removeEventListener('online',online);window.removeEventListener('offline',offline);document.removeEventListener('visibilitychange',check);channel.current?.close();channel.current=null;refreshRef.current=()=>{};};
  },[role,scope,preview,request]);
  return {...state,refresh,invalidate};
}
