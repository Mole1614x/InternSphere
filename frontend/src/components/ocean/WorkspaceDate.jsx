import { useEffect,useState } from 'react';

function calendarDate(now, timeZone) {
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
  const value=k=>parts.find(p=>p.type===k)?.value;
  return value('year')+'-'+value('month')+'-'+value('day');
}

export default function WorkspaceDate({date,timezone='Asia/Kolkata',currentWeek,totalWeeks}) {
  const [today,setToday]=useState(()=>calendarDate(new Date(),timezone));
  useEffect(()=>{
    const tick=()=>setToday(calendarDate(new Date(),timezone));
    tick();
    const timer=setInterval(()=>{if(!document.hidden)tick();},30000);
    document.addEventListener('visibilitychange',tick);
    return()=>{clearInterval(timer);document.removeEventListener('visibilitychange',tick);};
  },[timezone]);
  const value=date||today;
  const parsed=new Date(value+'T00:00:00Z');
  const format=options=>new Intl.DateTimeFormat('en-GB',{timeZone:'UTC',...options}).format(parsed);
  const dayLabel=format({day:'2-digit',month:'short'});
  return <time className="workspace-date" dateTime={value}>
    <span className="workspace-date-weekday">{format({weekday:'long'})}</span>
    <strong className="workspace-date-day"><span className="workspace-date-accent clock-accent">{dayLabel[0]}</span>{dayLabel.slice(1)}</strong>
    <span className="workspace-date-meta">{format({year:'numeric'})}{totalWeeks>0&&<>{' · '}{currentWeek>0?'Week '+currentWeek+' of '+totalWeeks:'Not started'}</>}</span>
  </time>;
}
