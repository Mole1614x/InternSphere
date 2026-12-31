import test from 'node:test';
import assert from 'node:assert/strict';
import {bytesLabel,fileAccept} from '../src/features/workspace/projectTransfer.js';
import {normalizeActivity,orderActivities} from '../src/features/island/activity.js';
test('project attachment display and allowlist',()=>{
  assert.equal(bytesLabel(1024),'1.0 KB');assert.equal(bytesLabel(0),'0 B');assert.ok(fileAccept.includes('.ipynb'));assert.ok(!fileAccept.includes('.html'));
});
test('project upload and review do not override critical connection activity',()=>{
  const scope='intern:1',role='intern',base={scope,role,type:'notice',title:'Test',startedAt:1};
  const project=normalizeActivity({...base,id:'project-upload',priority:3,type:'progress',source:'projects',route:'projects'},scope,role);
  const critical=normalizeActivity({...base,id:'connection',priority:0,type:'connection'},scope,role);
  const review=normalizeActivity({...base,id:'project-review',priority:1,type:'warning',route:'projects'},scope,role);
  assert.deepEqual(orderActivities([project,review,critical]).map(a=>a.id),['connection','project-review','project-upload']);
  assert.equal(normalizeActivity({...base,scope:'intern:2',id:'project-other',priority:2},scope,role),null);
});
