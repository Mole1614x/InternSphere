import test from 'node:test';
import assert from 'node:assert/strict';
import { requestJson } from '../src/api/client.js';
import { roleHome, validUser } from '../src/api/auth.js';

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
