import { useRef, useState } from 'react';
import { useIslandActivities } from '../../features/island/ActivityProvider.jsx';
import { errorMessage, mutation, useManagementRequest } from './shared.jsx';
export function useTaskActions(){
  const request=useManagementRequest(),{scope,role,publish,tasks}=useIslandActivities();
  const [busy,setBusy]=useState(false),[feedback,setFeedback]=useState(null);
  const lock=useRef(false);
  async function perform(path,method,payload,title,after){
    if(lock.current)return;
    lock.current=true;setBusy(true);setFeedback(null);
    try{
      const {data}=await request(path,mutation(method,payload));
      setFeedback({message:title,error:false});
      publish({scope,role,id:'task-save:'+crypto.randomUUID(),source:'tasks',type:'success',title,priority:2,tone:'green',route:'tasks',expiresAt:Date.now()+5500,dismissible:true});
      tasks.invalidate();after?.(data);
    }catch(error){
      setFeedback({message:errorMessage(error),error:true});
      publish({scope,role,id:'task-error:'+crypto.randomUUID(),source:'tasks',type:'warning',title:'Task change not saved',priority:1,tone:'amber',route:'tasks',expiresAt:Date.now()+7000,dismissible:true});
      tasks.refresh();
    }finally{lock.current=false;setBusy(false);}
  }
  return {busy,feedback,setFeedback,perform};
}
