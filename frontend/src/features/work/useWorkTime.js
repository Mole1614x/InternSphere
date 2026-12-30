import {useSyncExternalStore} from 'react';
import {interpolate} from './time.js';

// One ticker per document, subscribed only by timer displays. No provider or shell
// rerender on each second; elapsed time is measured with a monotonic clock.
const subscribers=new Set();
let timer=null,tick=0;
function update(){tick=performance.now();subscribers.forEach(fn=>fn());}
function subscribe(fn){
  subscribers.add(fn);
  if(!timer){tick=performance.now();timer=setInterval(update,1000);document.addEventListener('visibilitychange',update);}
  return()=>{subscribers.delete(fn);if(!subscribers.size){clearInterval(timer);timer=null;document.removeEventListener('visibilitychange',update);}};
}
const noop=()=>()=>{};
const getTick=()=>tick;
const zero=()=>0;
export default function useWorkTime(work){
  const running=work.status==='ready'&&['active','on_break'].includes(work.snapshot?.status)&&!work.snapshot.requires_attention;
  const now=useSyncExternalStore(running?subscribe:noop,running?getTick:zero);
  return interpolate(work.snapshot,running?Math.max(0,(now-work.receivedAt)/1000):0);
}
