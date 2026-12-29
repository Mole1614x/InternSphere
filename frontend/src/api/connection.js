import { requestJson } from './client.js';

const validService = (data) => data?.service === 'InternSphere';

export async function checkConnection(options = {}) {
  // Bound slow database/network checks; a discarded render cancels both calls.
  const timeout = AbortSignal.timeout(10000);
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
  const request = { ...options, signal };
  const [health, readiness] = await Promise.allSettled([
    requestJson('/health', request),
    requestJson('/ready', { ...request, acceptedStatuses: [503] }),
  ]);

  const apiOnline = health.status === 'fulfilled'
    && health.value.status === 200
    && validService(health.value.data) && health.value.data.status === 'ok';
  let database = 'unknown';

  if (readiness.status === 'fulfilled' && validService(readiness.value.data)) {
    const { data, status } = readiness.value;
    if (status === 200 && data.status === 'ready' && data.database === 'connected') {
      database = 'connected';
    } else if (status === 503 && data.status === 'unavailable' && data.database === 'unavailable') {
      database = 'unavailable';
    }
  }

  return { api: apiOnline ? 'online' : 'unavailable', database };
}
