import {useEffect,useState} from 'react';
const MIME={'.pdf':'application/pdf','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.mp4':'video/mp4','.webm':'video/webm'};
const TEXT=new Set(['.txt','.md','.py','.java','.c','.cpp','.h','.hpp','.js','.jsx','.ts','.sql','.csv','.json','.ipynb']);
const MAX=8*1024*1024;
export function previewKind(file){
  const ext=file.extension||'.'+String(file.original_name||'').split('.').at(-1).toLowerCase();
  return TEXT.has(ext)?'text/plain':MIME[ext];
}
export function AttachmentPreview({file,path,preview,request}){
  const kind=previewKind(file),[opened,setOpened]=useState(false),[content,setContent]=useState(null),[error,setError]=useState('');
  useEffect(()=>{
    if(!opened)return;
    let stopped=false,url;const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),30000);
    setContent(null);setError('');
    (async()=>{
      let blob,truncated=false;
      if(preview){const r=await request(path);blob=r.data;}
      else{
        const r=await fetch(path+'/preview',{credentials:'same-origin',redirect:'error',cache:'no-store',signal:controller.signal});
        if(!r.ok)throw Error('Preview unavailable. Use the authorized download.');
        if(r.headers.get('content-type')?.split(';')[0]!==kind)throw Error('Unexpected preview format.');
        truncated=r.headers.get('x-preview-truncated')==='true';blob=await r.blob();
      }
      if(!(blob instanceof Blob)||blob.size>MAX)throw Error('Preview is too large or unavailable.');
      if(stopped)return;
      if(kind==='text/plain'){
        const text=await blob.slice(0,128*1024).text();
        if(!stopped)setContent({text,truncated:truncated||blob.size>128*1024});
      }else{
        // Only known static media types; do not create navigable HTML or SVG URLs.
        url=URL.createObjectURL(new Blob([blob],{type:kind}));
        if(!stopped)setContent({url});
      }
    })().catch(e=>{if(!stopped)setError(controller.signal.aborted?'Preview timed out. Use download.':e.message);}).finally(()=>clearTimeout(timer));
    return()=>{stopped=true;clearTimeout(timer);controller.abort();if(url)URL.revokeObjectURL(url);};
  },[opened,path,kind,preview,request]);
  if(!kind||file.size_bytes>MAX)return <small>Preview unavailable</small>;
  return <div className="attachment-preview"><button type="button" className="outline-button" aria-expanded={opened} onClick={()=>setOpened(v=>!v)} aria-label={(opened?'Close preview ':'Preview ')+file.original_name}>{opened?'Close preview':'Preview'}</button>
    {opened&&<div className="attachment-preview-body">
      {error?<p role="alert">{error}</p>:!content?<p role="status">Loading secure preview…</p>:kind==='text/plain'?<><pre aria-label="File text">{content.text}</pre>{content.truncated&&<small>Preview limited to the first 128 KiB.</small>}</>:kind.startsWith('image/')?<img alt={'Preview of '+file.original_name} src={content.url}/>:kind.startsWith('video/')?<video aria-label={'Preview of '+file.original_name} controls preload="metadata" src={content.url}/>:<><iframe title={'PDF preview of '+file.original_name} sandbox="" src={content.url}/><small>If your browser blocks embedded PDFs, use Download.</small></>}
    </div>}
  </div>;
}
