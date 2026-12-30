import {Link} from 'react-router-dom';
import {useIslandActivities} from '../../features/island/ActivityProvider.jsx';
import useWorkTime from '../../features/work/useWorkTime.js';
import {duration,hours,stateLabel} from '../../features/work/time.js';
import ProgressBar from './ProgressBar.jsx';

export function RedNumber({value,className=''}) {
  const text=String(value);
  return <span className={'work-number '+className}><span className="clock-accent">{text[0]}</span>{text.slice(1)}</span>;
}
export function WorkControls({compact=false}){
  const {work}=useIslandActivities(),s=work.snapshot;
  if(!s)return null;
  const disabled=work.busy||work.status!=='ready';
  const action=async(name)=>{
    if(name==='check-out'&&!window.confirm('Check out and finish this working session?'))return;
    await work.perform(name);
  };
  return <div className={'work-controls'+(compact?' work-controls-compact':'')}>
    {['not_checked_in','checked_out'].includes(s.status)?<button type="button" className="ocean-button" disabled={disabled||!s.can_check_in} onClick={()=>action('check-in')}>Check in</button>:<>
      {!s.requires_attention&&<button type="button" className="ocean-button" disabled={disabled} onClick={()=>action(s.status==='on_break'?'resume':'take-break')}>{s.status==='on_break'?'Resume work':'Take break'}</button>}
      <button type="button" className="outline-button" disabled={disabled} onClick={()=>action('check-out')}>Check out</button>
    </>}
    {work.busy&&<span role="status" className="workspace-status">Saving…</span>}
  </div>;
}
export function WorkCompactTime(){
  const {work}=useIslandActivities(),s=useWorkTime(work);
  return s?<span className="work-number">{s.status==='on_break'?'Break':'Working'} · <RedNumber value={duration(s.status==='on_break'?s.break_elapsed_seconds:s.session_elapsed_seconds)}/></span>:null;
}
export function WorkStats({kind}){
  const {work}=useIslandActivities(),s=useWorkTime(work);
  return <RedNumber value={s?(kind==='hours'?hours(s.productive_seconds)+' h':Math.floor(s.completion_percentage)+'%'):'—'}/>;
}
export default function WorkTimer({base,compact=false,detail=false}){
  const {work}=useIslandActivities(),s=useWorkTime(work);
  if(!s)return <p role="status" className="workspace-status">{work.status==='stale'?'Work tracking unavailable.':'Loading working hours…'} {work.status==='stale'&&<button className="text-link" onClick={work.refresh}>Retry</button>}</p>;
  return <div className={'work-timer'+(compact?' work-timer-compact':'')}>
    <div className="progress-label"><Link to={base+'/work-hours'}>Working hours</Link><span className={'work-state state-'+s.status} role="status">{s.requires_attention?'Needs closure':stateLabel(s.status)}</span></div>
    <div className="work-timer-value"><RedNumber value={duration(s.productive_seconds)}/><small> / {hours(s.target_seconds)} h</small></div>
    <ProgressBar value={s.completion_percentage} label={compact?"Island productive working hours":"Daily productive working hours"}/>
    <div className="progress-label work-remaining"><span>{duration(s.remaining_seconds)} remaining</span><strong>{Math.floor(s.completion_percentage)}%</strong></div>
    {detail&&<p className="workspace-status">Breaks: {duration(s.break_seconds)} · Overtime: {duration(s.overtime_seconds)}</p>}
    {s.requires_attention&&<p className="management-note">The prior day’s session reached its cutoff. Check out before starting again.</p>}
    {s.eligibility_reason&&!s.can_check_in&&['checked_out','not_checked_in'].includes(s.status)&&<p className="management-note">{s.eligibility_reason}</p>}
    {work.status==='stale'&&<p className="management-note" role="status">Last known time · updates paused. <button type="button" className="text-link" onClick={work.refresh}>Reconnect</button></p>}
    <WorkControls compact={compact}/>
    {work.feedback&&<p className={'workspace-status'+(work.feedback.error?' management-error':'')} role={work.feedback.error?'alert':'status'}>{work.feedback.message}</p>}
    {detail&&s.session&&<p className="workspace-status">Session: {new Date(s.session.check_in).toLocaleString('en-IN',{timeZone:s.timezone})}{s.session.check_out?' – '+new Date(s.session.check_out).toLocaleTimeString('en-IN',{timeZone:s.timezone}):''}</p>}
  </div>;
}
