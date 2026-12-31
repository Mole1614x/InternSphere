import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ApiError, requestJson } from '../src/api/client.js';
import { checkConnection } from '../src/api/connection.js';

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json' },
});
const health = () => json({ status: 'ok', service: 'InternSphere' });
const ready = () => json({ status: 'ready', service: 'InternSphere', database: 'connected' });
const unavailable = () => json({ status: 'unavailable', service: 'InternSphere', database: 'unavailable' }, 503);

test('both services connected using same-origin requests', async () => {
  const calls = [];
  const result = await checkConnection({ fetcher: async (path, options) => {
    calls.push(path);
    assert.equal(options.credentials, 'same-origin');
    assert.equal(options.cache, 'no-store');
    return path === '/health' ? health() : ready();
  } });
  assert.deepEqual(calls.sort(), ['/health', '/ready']);
  assert.deepEqual(result, { api: 'online', database: 'connected' });
});

test('database readiness can fail while API remains online', async () => {
  const result = await checkConnection({ fetcher: async (path) => path === '/health' ? health() : unavailable() });
  assert.deepEqual(result, { api: 'online', database: 'unavailable' });
});

test('network failure is not reported as database outage', async () => {
  const result = await checkConnection({ fetcher: async () => { throw new TypeError('Network error'); } });
  assert.deepEqual(result, { api: 'unavailable', database: 'unknown' });
});

test('wrong service and malformed readiness payloads are rejected', async () => {
  const result = await checkConnection({ fetcher: async (path) => path === '/health'
    ? json({ status: 'ok', service: 'Other' })
    : json({ status: 'ready', service: 'InternSphere', database: 'connected' }, 503) });
  assert.deepEqual(result, { api: 'unavailable', database: 'unknown' });
});

test('HTML fallback cannot be mistaken for API health', async () => {
  const result = await checkConnection({ fetcher: async () => new Response('<html></html>') });
  assert.deepEqual(result, { api: 'unavailable', database: 'unknown' });
});

test('request helper rejects unexpected HTTP status', async () => {
  await assert.rejects(requestJson('/api/v1/example', {
    fetcher: async () => json({ detail: 'unauthorized' }, 401),
  }), (error) => error instanceof ApiError && error.status === 401);
});

test('request helper rejects external origins', async () => {
  await assert.rejects(requestJson('https://example.com/api/v1'), TypeError);
  await assert.rejects(requestJson('//example.com/api/v1'), TypeError);
});

test('request helper rejects out-of-scope relative paths', async () => {
  await assert.rejects(requestJson('/health-not-a-probe'), TypeError);
  await assert.rejects(requestJson('/api/v1/../../not-an-api'), TypeError);
});

test('request helper forwards caller headers and validates JSON', async () => {
  const headers = new Headers({ 'X-Test': 'example' });
  const data = await requestJson('/api/v1/example', {
    headers,
    fetcher: async (path, options) => {
      assert.equal(options.headers.get('X-Test'), 'example');
      assert.equal(options.headers.get('Accept'), 'application/json');
      return json({ ok: true });
    },
  });
  assert.deepEqual(data, { data: { ok: true }, status: 200 });
  await assert.rejects(requestJson('/health', {
    fetcher: async () => new Response('not json', { headers: { 'Content-Type': 'application/json' } }),
  }), ApiError);
});

test('slow reads have a bounded timeout and are not retried', async () => {
  let calls = 0;
  await assert.rejects(requestJson('/health', { timeoutMs: 10, fetcher: (_, {signal}) => {
    calls++;
    return new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason), {once: true}));
  }}), error => error instanceof ApiError && error.status === 408);
  assert.equal(calls, 1);
});

test('caller cancellation remains distinguishable from a read timeout', async () => {
  const controller = new AbortController();
  const request = requestJson('/health', {signal: controller.signal, fetcher: (_, {signal}) =>
    new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason), {once: true}))});
  controller.abort();
  await assert.rejects(request, error => error.name === 'AbortError');
});
