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

  const response = await fetcher(path, {
    ...options,
    headers,
    signal,
    credentials: 'same-origin',
    cache: 'no-store',
    redirect: 'error',
  });

  if (!response.ok && !acceptedStatuses.includes(response.status)) {
    throw new ApiError('Request failed.', response.status);
  }
  if (response.status === 204) return { data: null, status: 204 };
  if (!response.headers.get('content-type')?.includes('application/json')) {
    throw new ApiError('Invalid server response.', response.status);
  }
  try {
    return { data: await response.json(), status: response.status };
  } catch {
    throw new ApiError('Invalid server response.', response.status);
  }
}
