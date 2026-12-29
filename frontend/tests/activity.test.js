import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeActivity, orderActivities, updateActivities, nextExpiration, validAdminSnapshot } from '../src/features/island/activity.js';

const scope = 'admin:7';
function event(id, priority, extra = {}) {
  return normalizeActivity({ id, scope, role: 'admin', type: 'notice', title: id, priority, ...extra }, scope, 'admin', 100);
}

test('activities reject incorrect scope, role, invalid payloads and expired notices', () => {
  assert.equal(normalizeActivity({ ...event('test', 2), scope: 'admin:8' }, scope, 'admin', 100), null);
  assert.equal(normalizeActivity({ ...event('test', 2), role: 'intern' }, scope, 'admin', 100), null);
  assert.equal(event('invalid', 6), null);
  assert.equal(event('past', 1, { expiresAt: 99 }), null);
  assert.equal(event('progress', 2, { progress: 110 }).progress, 100);
  assert.equal(event('unsafe', 1, { route: 'https://other.test' }).route, null);
  assert.equal(normalizeActivity({ ...event('admin', 2), role: 'intern', scope: 'intern:8', route: 'departments' }, 'intern:8', 'intern', 100).route, null);
});
test('priority queue updates stable ids, orders events, restores prior event on dismiss and expires notices', () => {
  const first = event('baseline', 4), running = event('working', 2, { dismissible: true });
  const notice = event('urgent', 1, { expiresAt: 150, dismissible: true });
  let events = [first];
  for (const activity of [running, notice, notice]) {
    events = updateActivities(events, { kind: 'publish', id: activity.id, activity }, 110);
  }
  assert.deepEqual(events.map(a => a.id), ['urgent', 'working', 'baseline']);
  assert.equal(nextExpiration(events, 110), 150);
  assert.deepEqual(orderActivities(events, 150).map(a => a.id), ['working', 'baseline']);
  const dismissed = updateActivities(events, { kind: 'dismiss', id: 'urgent' }, 110);
  assert.deepEqual(dismissed.map(a => a.id), ['working', 'baseline']);
  assert.deepEqual(updateActivities(dismissed, { kind: 'dismiss', id: 'baseline' }, 110), dismissed);
  assert.deepEqual(updateActivities(dismissed, { kind: 'cancel', id: 'working' }, 110).map(a => a.id), ['baseline']);
});
test('account snapshot rejects malformed counts and exposes no fabricated department values', () => {
  const valid = { total_interns: 7, active_interns: 5, inactive_interns: 2, as_of: '2026-12-29T12:00:00Z',
    departments: [{ id: 1, code: 'ai', name: 'Artificial Intelligence', is_active: true, total_interns: 7, active_interns: 5 }] };
  assert.ok(validAdminSnapshot(valid));
  assert.ok(!validAdminSnapshot({ ...valid, active_interns: 8 }));
  assert.ok(!validAdminSnapshot({ ...valid, as_of: 'invalid' }));
  assert.ok(!validAdminSnapshot({ ...valid, departments: [{ ...valid.departments[0], active_interns: 9 }] }));
});
