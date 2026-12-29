import { requestJson } from './client.js';

export const roleHome = (user) => user.must_change_password ? '/change-password' : '/' + user.role;
export function validUser(user) {
  return user && Number.isInteger(user.id) && ['intern', 'admin'].includes(user.role) &&
    typeof user.full_name === 'string' && typeof user.email === 'string' &&
    typeof user.must_change_password === 'boolean' && user.is_active === true;
}
const json = (payload) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
export const authApi = {
  me: () => requestJson('/api/v1/auth/me', { signal: AbortSignal.timeout(10000) }),
  login: (email, password) => requestJson('/api/v1/auth/browser/login', { ...json({ email, password }), signal: AbortSignal.timeout(10000) }),
  changePassword: (current_password, new_password) => requestJson('/api/v1/auth/browser/change-password', { ...json({ current_password, new_password }), signal: AbortSignal.timeout(10000) }),
  logout: () => requestJson('/api/v1/auth/logout', { method: 'POST', signal: AbortSignal.timeout(10000) }),
};
