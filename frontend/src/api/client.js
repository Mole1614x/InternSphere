// Same-origin JSON client shared by authentication and feature modules.
export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export async function requestJson(path, {
  fetcher = globalThis.fetch,
  signal,
  acceptedStatuses = [],
  timeoutMs,
  ...options
} = {}) {
  // Only same-origin API routes. Never accept arbitrary external URLs here.
  if (typeof path !== 'string' || !/^\/(?:health(?:[?]|$)|ready(?:[?]|$)|api\/[^/])/.test(path) ||
      path.includes('\\') || /[\s#]/.test(path)) {
    throw new TypeError('Expected a relative InternSphere API path.');
  }
  const parsed = new URL(path, 'https://intersphere.invalid');
  if (parsed.origin !== 'https://intersphere.invalid' ||
      !(/^\/api\//.test(parsed.pathname) || ['/health', '/ready'].includes(parsed.pathname))) {
    throw new TypeError('Expected a relative InternSphere API path.');
  }
  const headers = new Headers(options.headers);
  if (!['GET', 'HEAD', 'OPTIONS'].includes((options.method || 'GET').toUpperCase())) headers.set('X-InternSphere-Request', '1');
  if (!headers.has('Accept')) headers.set('Accept', 'application/json');

  // Portable cancellation: do not require AbortSignal.any/timeout support.
  const readOnly = ['GET', 'HEAD', 'OPTIONS'].includes((options.method || 'GET').toUpperCase());
  const controller = new AbortController();
  let timedOut = false;
  const abort = () => controller.abort(signal.reason);
  if (signal?.aborted) abort();
  else signal?.addEventListener('abort', abort, { once: true });
  const deadline = timeoutMs ?? (readOnly ? 30000 : 0);
  const timer = deadline > 0 ? setTimeout(() => {
    timedOut = true; controller.abort();
  }, deadline) : null;
  try {
  const response = await fetcher(path, {
    ...options,
    headers,
    signal: controller.signal,
    credentials: 'same-origin',
    cache: 'no-store',
    redirect: 'error',
  });

  if (!response.ok && !acceptedStatuses.includes(response.status)) {
    let message = 'Request failed.';
    if (response.headers.get('content-type')?.includes('application/json')) {
      try {
        const { detail } = await response.json();
        if (typeof detail === 'string' && detail.length <= 300) message = detail;
        else if (response.status === 422 && Array.isArray(detail)) {
          const fields = detail.map(item => item.loc?.at(-1)).filter(field => typeof field === 'string');
          if (fields.length) message = 'Invalid or missing fields: ' + [...new Set(fields)].join(', ').replaceAll('_', ' ');
        }
      } catch { /* generic error for malformed responses */ }
    }
    throw new ApiError(message, response.status);
  }
  if (response.status === 204) return { data: null, status: 204 };
  if (!response.headers.get('content-type')?.includes('application/json')) {
    throw new ApiError('Invalid server response.', response.status);
  }
  try {
    return { data: await response.json(), status: response.status };
  } catch {
    if (controller.signal.aborted) throw controller.signal.reason;
    throw new ApiError('Invalid server response.', response.status);
  }
  } catch (error) {
    if (timedOut) throw new ApiError(readOnly ? 'Request timed out. Please try again.' : 'Request timed out. Check whether the action completed before retrying.', 408);
    if (controller.signal.aborted) throw controller.signal.reason;
    throw error;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}
