import { requestJson } from './client.js';

export const roleHome = (user) => user.must_change_password ? '/change-password' : '/' + user.role;
export function validUser(user) {
  return user && Number.isInteger(user.id) && ['intern', 'admin'].includes(user.role) &&
    typeof user.full_name === 'string' && typeof user.email === 'string' &&
    typeof user.must_change_password === 'boolean' && user.is_active === true;
}
const json = (payload) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
export const authApi = {
  me: (signal) => requestJson('/api/v1/auth/me', { timeoutMs: 30000, signal }),
  login: (email, password) => requestJson('/api/v1/auth/browser/login', { ...json({ email, password }), timeoutMs: 30000 }),
  changePassword: (current_password, new_password) => requestJson('/api/v1/auth/browser/change-password', { ...json({ current_password, new_password }), timeoutMs: 30000 }),
  logout: () => requestJson('/api/v1/auth/logout', { method: 'POST', timeoutMs: 30000 }),
};


// One bounded retry for the initial, read-only session probe. Free hosts may
// return an HTML wake-up page (HTTP 200), a gateway error or time out on the
// first request. Never retry mutations or authentication denials automatically.
export async function readSessionWithWakeRetry(read, { signal, onWake = () => {}, delayMs = 1500 } = {}) {
  try { return await read(signal); }
  catch (error) {
    const transient = error instanceof TypeError ||
      [408, 502, 503, 504].includes(error?.status) ||
      (error?.status === 200 && error?.message === 'Invalid server response.');
    if (!transient || signal?.aborted) throw error;
    onWake();
    await new Promise((resolve, reject) => {
      const abort = () => { clearTimeout(timer); reject(signal.reason); };
      const timer = setTimeout(() => {
        signal?.removeEventListener('abort', abort);
        resolve();
      }, delayMs);
      if (signal?.aborted) abort();
      else signal?.addEventListener('abort', abort, { once: true });
    });
    return read(signal);
  }
}
