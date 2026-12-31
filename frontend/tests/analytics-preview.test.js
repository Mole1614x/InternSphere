import {test} from 'node:test';
import assert from 'node:assert/strict';
import {previewAnalyticsRequest} from '../src/features/workspace/previewAnalytics.js';

test('analytics builds attendance once, returns small pages, and preserves full-scope metrics',async()=>{
  const users=Array.from({length:38},(_,i)=>({id:i+1,full_name:'Sample '+(i+1),is_active:true,intern_profile:{joining_date:'2025-01-01',end_date:'2027-12-31',department:{id:1,name:'AI'}}}));
  let calls=[];
  const request=async path=>{calls.push(path);return {data:{items:[],total:0}};};
  const root='/api/v1/admin/analytics?start=2025-08-01&end=2025-08-31';
  const get=async path=>(await previewAnalyticsRequest(path,{},request,users,[{id:1,name:'AI'}],()=> '2025-08-31',()=>{})).data;
  const full=await get(root),paged=await get(root+'&record_page_size=20');
  assert.equal(full.records.attendance.length,1178);
  assert.equal(paged.records.attendance.length,20);
  assert.equal(paged.record_totals.attendance,1178);
  assert.deepEqual(paged.summary,full.summary);
  assert.deepEqual(paged.trends,full.trends);
  assert.deepEqual(paged.departments,full.departments);
  assert.equal(calls.filter(p=>p.includes('/work/')).length,0,'no redundant work-list page requests');
  calls=[];
  const second=await get(root+'&record_page_size=20&record_kind=attendance&record_page=2');
  assert.deepEqual(second.items,full.records.attendance.slice(20,40));
  assert.equal(second.total,1178);
  assert.deepEqual(calls,[],'attendance page must not fetch unrelated activities');
  const filtered=await get(root+'&record_page_size=20&intern_user_id=7');
  assert.equal(filtered.record_totals.attendance,31);
  assert.ok(filtered.records.attendance.every(r=>r.intern_user_id===7));
  const intern=await get(root.replace('/admin/','/intern/')+'&record_page_size=20&record_kind=attendance&record_page=2');
  assert.ok(intern.items.every(r=>r.intern_user_id===1));
});
