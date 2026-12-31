import test from 'node:test';
import assert from 'node:assert/strict';
import { requestJson, ApiError } from '../src/api/client.js';
import { roleHome, validUser, readSessionWithWakeRetry } from '../src/api/auth.js';

test('protected routing uses server identity and mandatory password gate', () => {
  assert.equal(roleHome({ role: 'intern', must_change_password: true }), '/change-password');
  assert.equal(roleHome({ role: 'admin', must_change_password: false }), '/admin');
  assert.equal(roleHome({ role: 'intern', must_change_password: false }), '/intern');
  assert.ok(!validUser({ role: 'admin' }));
  assert.ok(validUser({ id: 1, role: 'intern', full_name: 'Test', email: 'test@example.com', is_active: true, must_change_password: true }));
});
test('central client sends cookie-safe mutation header and accepts empty logout', async () => {
  const result = await requestJson('/api/v1/auth/logout', {
    method: 'POST', fetcher: async (path, options) => {
      assert.equal(options.credentials, 'same-origin');
      assert.equal(options.headers.get('X-InternSphere-Request'), '1');
      assert.equal(options.redirect, 'error');
      return new Response(null, { status: 204 });
    },
  });
  assert.deepEqual(result, { data: null, status: 204 });
});


test('initial session read retries one Render wake page or timeout, never a 401', async () => {
  for (const error of [new ApiError('Invalid server response.', 200), new ApiError('timeout', 408), new ApiError('unavailable', 503)]) {
    let calls = 0, woke = 0;
    const got = await readSessionWithWakeRetry(async () => {
      if (++calls === 1) throw error;
      return { data: 'verified' };
    }, { delayMs: 0, onWake: () => { woke++; } });
    assert.deepEqual(got, { data: 'verified' });
    assert.equal(calls, 2);
    assert.equal(woke, 1);
  }
  let calls = 0;
  await assert.rejects(readSessionWithWakeRetry(async () => {
    calls++; throw new ApiError('denied', 401);
  }, { delayMs: 0 }), { status: 401 });
  assert.equal(calls, 1);
});

test('wake retry stops after second failure and abort cancels before retry', async () => {
  let calls = 0;
  await assert.rejects(readSessionWithWakeRetry(async () => {
    calls++; throw new ApiError('gateway', 503);
  }, { delayMs: 0 }), { status: 503 });
  assert.equal(calls, 2);
  const controller = new AbortController();
  calls = 0;
  await assert.rejects(readSessionWithWakeRetry(async () => {
    calls++; throw new ApiError('gateway', 503);
  }, { delayMs: 1000, signal: controller.signal, onWake: () => controller.abort() }), { name: 'AbortError' });
  assert.equal(calls, 1);
});
