import { ApiError } from '../../api/client.js';

// Upload progress measures transmitted bytes, not a successful persisted submission.
export function uploadProjectFile(path,file,version,{onProgress,signal}={}){
  return new Promise((resolve,reject)=>{
    const xhr=new XMLHttpRequest();
    const cancel=()=>xhr.abort();
    if(signal?.aborted){reject(new Error('Upload cancelled.'));return;}
    xhr.open('POST',path);xhr.setRequestHeader('X-InternSphere-Request','1');
    xhr.setRequestHeader('Accept','application/json');xhr.timeout=120000;
    signal?.addEventListener('abort',cancel,{once:true});
    xhr.upload.onprogress=e=>{if(e.lengthComputable)onProgress?.(Math.min(99,Math.round(e.loaded/e.total*100)));};
    xhr.onload=()=>{
      let body;try{body=JSON.parse(xhr.responseText);}catch{}
      if(xhr.status>=200&&xhr.status<300&&body?.id){onProgress?.(100);resolve({data:body,status:xhr.status});}
      else reject(new ApiError(typeof body?.detail==='string'?body.detail:'Upload was not confirmed. Refresh before retrying.',xhr.status));
    };
    xhr.onerror=()=>reject(new Error('Connection lost. Refresh to check whether the upload persisted.'));
    xhr.ontimeout=()=>reject(new Error('Upload timed out. Refresh before retrying.'));
    xhr.onabort=()=>reject(new Error('Upload cancelled. Refresh before retrying.'));
    xhr.onloadend=()=>signal?.removeEventListener('abort',cancel);
    const payload=new FormData();payload.append('version',String(version));payload.append('file',file,file.name);
    xhr.send(payload);
  });
}

export const bytesLabel=n=>n<1024?n+' B':n<1024*1024?(n/1024).toFixed(1)+' KB':(n/1024/1024).toFixed(1)+' MB';
export const fileAccept='.pdf,.docx,.txt,.md,.py,.java,.c,.cpp,.h,.hpp,.js,.jsx,.ts,.sql,.ipynb,.csv,.xlsx,.json,.pptx,.zip,.png,.jpg,.jpeg,.mp4,.webm';
