import test from 'node:test';
import assert from 'node:assert/strict';
import { activityKey, initialPresentation, peekDuration, presentationReducer } from '../src/features/island/presentation.js';

const baseline = { id: 'overview', startedAt: 0, priority: 4, type: 'internship' };
const work = { id: 'work', startedAt: 100, priority: 2, type: 'progress', progress: 50 };
const alert = { id: 'deadline', startedAt: 200, priority: 1, type: 'warning', expiresAt: 12000 };
const critical = { id: 'connection', startedAt: 0, priority: 0, type: 'connection' };
const sync = (state, events, now = 1000) => presentationReducer(state, {
  kind: 'sync', primary: events[0], keys: events.map(activityKey), now,
});
const act = (state, kind, extra = {}) => presentationReducer(state, { kind, ...extra });

test('routine overview and continuous progress do not open timed notifications', () => {
  const state = sync(initialPresentation, [work, baseline]);
  assert.equal(state.mode, 'compact');
  assert.equal(peekDuration(work), 0);
  assert.equal(peekDuration(baseline), 0);
  assert.equal(sync(state, [{ ...work, progress: 51 }, baseline]).mode, 'compact');
});

test('urgent activity expands once, automatically shrinks, and does not reopen from repeated updates', () => {
  const opened = sync(initialPresentation, [alert, work, baseline]);
  assert.equal(opened.mode, 'notification');
  assert.equal(opened.deadline, 5500);
  const updated = sync(opened, [{ ...alert, title: 'Updated title' }, work, baseline], 1500);
  assert.equal(updated.deadline, opened.deadline);
  assert.equal(updated.peekActivity.title, 'Updated title');
  const closed = act(updated, 'timeout', { deadline: 5500, now: 5501 });
  assert.equal(closed.mode, 'compact');
  assert.equal(sync(closed, [alert, work, baseline], 6000).mode, 'compact');
  assert.equal(sync(closed, [work, baseline], 13000).mode, 'compact');
});

test('critical event interrupts a lower-priority reveal; stale timeouts do not collapse it', () => {
  const first = sync(initialPresentation, [alert, work, baseline]);
  const next = sync(first, [critical, alert, work, baseline], 1500);
  assert.equal(next.peekActivity.id, 'connection');
  assert.equal(next.deadline, 8000);
  assert.equal(act(next, 'timeout', { deadline: first.deadline, now: 6000 }).mode, 'notification');
  assert.equal(sync(next, [alert, work, baseline], 2000).mode, 'compact');
});

test('manual details stay open, close never replays the same notification, and short event expiry bounds reveal', () => {
  const manual = act(initialPresentation, 'open');
  const next = sync(manual, [alert, baseline]);
  assert.equal(next.mode, 'details');
  assert.equal(sync(act(next, 'close'), [alert, baseline]).mode, 'compact');
  const short = { ...alert, expiresAt: 1250 };
  assert.equal(sync(initialPresentation, [short, baseline]).deadline, 1250);
  const notification = sync(initialPresentation, [alert, baseline]);
  assert.equal(act(notification, 'toggle').mode, 'details');
});

test('recovered connectivity can notify again on a new outage, and success displays briefly', () => {
  const first = sync(initialPresentation, [critical, baseline]);
  const recovered = sync(first, [baseline], 2000);
  assert.equal(recovered.mode, 'compact');
  assert.equal(sync(recovered, [critical, baseline], 3000).mode, 'notification');
  const success = { id: 'saved', priority: 2, type: 'success', startedAt: 3000 };
  assert.equal(sync(initialPresentation, [success, baseline], 3000).deadline, 6000);
});

test('task routine notices reveal once while progress remains compact', () => {
  assert.equal(peekDuration({source:'tasks',type:'notice',priority:3}),2500);
  assert.equal(peekDuration({source:'tasks',type:'progress',priority:4}),0);
});
