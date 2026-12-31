// Pure interpolation from an authoritative server snapshot. Time is never sent back.
export const stateLabel = status => ({not_checked_in:'Not checked in',active:'Active',on_break:'On break',checked_out:'Checked out'}[status] || 'Unavailable');
export const attendanceLabel = status => ({present:'Present',absent:'Absent',on_leave:'On leave',non_working:'Non-working',unmarked:'Unmarked',future:'Upcoming'}[status] || 'Not applicable');
export function duration(value=0) {
  const s=Math.max(0,Math.floor(Number(value)||0));
  return [Math.floor(s/3600),Math.floor(s%3600/60),s%60].map(n=>String(n).padStart(2,'0')).join(':');
}
export const hours = seconds => (Math.max(0,Number(seconds)||0)/3600).toFixed(2).replace(/\.?0+$/,'');
export function interpolate(snapshot, elapsedSeconds=0) {
  if (!snapshot) return null;
  const s=snapshot.session;
  const remainingBeforeCutoff=s ? Math.max(0,Math.floor((Date.parse(s.cutoff_at)-Date.parse(snapshot.server_time))/1000)) : 0;
  const elapsed=snapshot.requires_attention||!s||!['active','on_break'].includes(s.status) ? 0 : Math.min(remainingBeforeCutoff,Math.max(0,Math.floor(elapsedSeconds)));
  // An abandoned session from yesterday never contributes time to today's totals.
  const belongsToday=s && snapshot.sessions?.some(row=>row.id===s.id);
  const productive=snapshot.productive_seconds+(belongsToday&&s.status==='active'?elapsed:0);
  const breaks=snapshot.break_seconds+(belongsToday&&s.status==='on_break'?elapsed:0);
  const breakNow=s?.breaks?.find(b=>!b.ended_at);
  return {...snapshot, productive_seconds:productive,break_seconds:breaks,
    remaining_seconds:Math.max(0,snapshot.target_seconds-productive),
    overtime_seconds:snapshot.target_seconds?Math.max(0,productive-snapshot.target_seconds):0,
    completion_percentage:snapshot.target_seconds?productive*100/snapshot.target_seconds:0,
    break_elapsed_seconds:breakNow?(breakNow.duration_seconds||0)+(s.status==='on_break'?elapsed:0):0,
    session_elapsed_seconds:s?(s.productive_seconds||0)+(s.status==='active'?elapsed:0):0,
    requires_attention:snapshot.requires_attention||Boolean(s&&['active','on_break'].includes(s.status)&&remainingBeforeCutoff<=Math.floor(elapsedSeconds))};
}
export function validWorkSnapshot(s, role) {
  const count=n=>Number.isSafeInteger(n)&&n>=0;
  if (!s||!Number.isFinite(Date.parse(s.server_time))||typeof s.organization_date!=='string'||!Array.isArray(s.events))return false;
  return role==='admin'?['eligible','active','on_break','not_checked_in','checked_out','attention','targets_met','productive_seconds'].every(k=>count(s[k])) && (s.monitored==null||(count(s.monitored)&&s.eligible<=s.monitored&&s.monitored===s.active+s.on_break+s.not_checked_in+s.checked_out+s.attention))
    : ['productive_seconds','break_seconds','target_seconds','remaining_seconds'].every(k=>count(s[k]))&&['not_checked_in','active','on_break','checked_out'].includes(s.status)&&Array.isArray(s.sessions)&&typeof s.can_check_in==='boolean';
}

export const dateAdd=(date,days)=>new Date(Date.parse(date+'T00:00:00Z')+days*86400000).toISOString().slice(0,10);
export const todayISO=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
