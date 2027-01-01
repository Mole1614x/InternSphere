export const label=s=>({due:'Pending (due today)',pending:'Pending (due today)',evaluation_pending:'Evaluation pending',in_progress:'In progress'}[s]||String(s||'').replaceAll('_',' ').replace(/^./,c=>c.toUpperCase()));
export function assessmentTiming(item) {
  if(!['upcoming','due','overdue'].includes(item.status)) return label(item.status);
  if(item.days_until===0) return 'Due today';
  if(item.days_until<0) return Math.abs(item.days_until)+' days overdue';
  return 'In '+item.days_until+' '+(item.days_until===1?'day':'days');
}
export function friendlyDate(date) { return new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(date+'T00:00:00Z')); }
export function nextDisplay(item) {
  if(!item)return null;
  return { title:(item.provider_mode==='demo'?'Demonstration – Assessment ':'Meriton AI – Assessment ')+String(item.sequence).padStart(2,'0'),milestone:'Day '+item.milestone_day+' · '+friendlyDate(item.scheduled_date),timing:assessmentTiming(item),...item };
}
