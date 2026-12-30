import test from 'node:test';
import assert from 'node:assert/strict';
import {interpolate,duration,hours,validWorkSnapshot} from '../src/features/work/time.js';

const sample=(status='active')=>({server_time:'2026-12-30T12:00:00Z',organization_date:'2026-12-30',status,target_seconds:28800,productive_seconds:3600,break_seconds:60,remaining_seconds:25200,can_check_in:false,events:[],
  session:{id:1,status,cutoff_at:'2026-12-30T12:01:00Z',productive_seconds:3600,breaks:status==='on_break'?[{duration_seconds:60,ended_at:null}]:[]},sessions:[{id:1}]});
test('server snapshot interpolation increments only productive or break duration',()=>{
  assert.equal(interpolate(sample(),17).productive_seconds,3617);
  assert.equal(interpolate(sample('on_break'),17).productive_seconds,3600);
  assert.equal(interpolate(sample('on_break'),17).break_elapsed_seconds,77);
  assert.equal(interpolate(sample('on_break'),17).break_seconds,77);
  assert.equal(interpolate(sample('checked_out'),17).productive_seconds,3600);
});
test('cutoff caps timer, prior day never contributes to current day',()=>{
  assert.equal(interpolate(sample(),900).productive_seconds,3660);
  assert.equal(interpolate(sample(),900).requires_attention,true);
  assert.equal(interpolate({...sample(),sessions:[]},17).productive_seconds,3600);
  assert.equal(interpolate({...sample(),requires_attention:true},17).productive_seconds,3600);
});
test('work timer formatting is stable and snapshot validation rejects malformed values',()=>{
  assert.equal(duration(3600+63),'01:01:03');
  assert.equal(duration(-2),'00:00:00');
  assert.equal(hours(16200),'4.5');
  assert.equal(hours(0),'0');
  assert.equal(validWorkSnapshot(sample(),'intern'),true);
  assert.equal(validWorkSnapshot({...sample(),productive_seconds:-1},'intern'),false);
});
test('admin monitored counts cannot count abandoned sessions as idle',()=>{
  const s={server_time:'2026-12-30T12:00:00Z',organization_date:'2026-12-30',events:[],eligible:2,monitored:2,active:0,on_break:0,not_checked_in:1,checked_out:0,attention:1,targets_met:0,productive_seconds:0};
  assert.equal(validWorkSnapshot(s,'admin'),true);
  assert.equal(validWorkSnapshot({...s,not_checked_in:2},'admin'),false);
});
