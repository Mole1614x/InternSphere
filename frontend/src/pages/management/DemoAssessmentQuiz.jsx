import {useEffect,useRef,useState} from 'react';
import {Clock3} from 'lucide-react';
import ProgressBar from '../../components/ocean/ProgressBar.jsx';
import {mutation,errorMessage} from './shared.jsx';

export default function DemoAssessmentQuiz({initial,request,path,onFinish,disabled}){
  const [attempt,setAttempt]=useState(initial.assessment.attempt);
  const [answers,setAnswers]=useState(initial.answers||initial.questions.map(()=>null));
  const [saving,setSaving]=useState(false),[error,setError]=useState('');
  const locked=useRef(false),expiredOnce=useRef(false),live=useRef(true),saved=useRef(initial.answers||initial.questions.map(()=>null));
  const deadline=initial.assessment.attempt.deadline_at;
  const anchor=useRef({server:Date.parse(initial.server_now||new Date().toISOString()),local:performance.now()});
  const remaining=()=>deadline?Math.max(0,Math.ceil((Date.parse(deadline)-(anchor.current.server+performance.now()-anchor.current.local))/1000)):null;
  const [seconds,setSeconds]=useState(remaining);
  useEffect(()=>{live.current=true;const id=setInterval(()=>setSeconds(remaining()),250);return()=>{live.current=false;clearInterval(id);}},[]);
  const questions=initial.questions,answered=answers.filter(a=>a!=null).length;
  const format=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
  async function send(action,next=answers){
    if(locked.current)return;
    locked.current=true;setSaving(true);setError('');if(action==='demo-save')setAnswers(next);
    try{
      const {data}=await request(path+'/'+action,mutation('POST',{attempt_id:attempt.id,version:attempt.version,answers:next}));
      if(!live.current)return;
      if(data.status!=='in_progress'){onFinish(data);return;}
      setAttempt(data.attempt);saved.current=next;setAnswers(next);
    }catch(e){
      if(live.current){setAnswers(saved.current);setError(errorMessage(e)+' Your latest unsaved selection was not confirmed. Resume to recover server-saved answers.');}
    }finally{locked.current=false;if(live.current)setSaving(false);}
  }
  useEffect(()=>{
    if(seconds===0&&!saving&&!expiredOnce.current){expiredOnce.current=true;send('demo-submit');}
  },[seconds,saving]);
  const timed=Boolean(deadline),expired=seconds===0;
  return <form className="assessment-form demo-quiz" onSubmit={e=>{e.preventDefault();send('demo-submit');}}>
    <div className="demo-quiz-header"><div><h3>Demonstration assessment</h3><p>{attempt.title||'Historical demonstration quiz'} · Not Meriton AI verified</p></div>
      {timed&&<div className={'demo-countdown '+(seconds<=60?'demo-countdown-low':'')} role="timer" aria-label="Assessment time remaining"><Clock3 size={18} aria-hidden="true"/><strong>{format(seconds)}</strong><small>Remaining</small></div>}</div>
    <div className="progress-label"><span>{answered} / {questions.length} answered</span><span>{saving?'Saving…':'Saved to server'}</span></div>
    <ProgressBar label="Questions answered" value={100*answered/questions.length}/>
    {expired&&<p role="status">Time has expired. Your latest server-saved answers will be submitted automatically.</p>}
    {error&&<p role="alert" className="management-error">{error} <button type="button" className="text-link" onClick={()=>onFinish(null)}>Resume from server</button></p>}
    {questions.map((q,index)=><fieldset key={q.id} disabled={saving||expired||disabled}><legend>{index+1}. {q.prompt}</legend>{q.options.map((o,i)=><label key={i}><input type="radio" name={'question-'+q.id} checked={answers[index]===i} onChange={()=>{const next=answers.slice();next[index]=i;if(timed)send('demo-save',next);else setAnswers(next);}}/>{o}</label>)}</fieldset>)}
    <p className="workspace-status">Unanswered questions receive zero marks. Your attempt and timer continue if you close this page.</p>
    <button className="ocean-button" disabled={saving||expired||disabled||(!timed&&answered!==questions.length)}>Submit demonstration</button>
    {expired&&error&&<button type="button" className="outline-button" disabled={saving} onClick={()=>send('demo-submit')}>Check expired result</button>}
  </form>;
}
