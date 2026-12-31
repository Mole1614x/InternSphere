import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { authApi, validUser, readSessionWithWakeRetry } from '../../api/auth.js';
import { requestJson } from '../../api/client.js';

const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

export default function AuthProvider({ children }) {
  const [session, setSession] = useState({ status: 'loading', user: null });
  const generation = useRef(0);
  const initialRead = useRef(null);
  const mutating = useRef(false);
  const accept = useCallback((user) => {
    if (!validUser(user)) throw new Error('Invalid identity response.');
    setSession({ status: 'authenticated', user });
  }, []);
  const refresh = useCallback(async (initial = false) => {
    if (mutating.current) return;
    const id = ++generation.current;
    if (initial) {
      initialRead.current?.abort();
      initialRead.current = new AbortController();
      setSession({ status: 'loading', user: null, waking: false });
    }
    const controller = initial ? initialRead.current : null;
    try {
      const { data } = initial ? await readSessionWithWakeRetry(authApi.me, {
        signal: controller.signal,
        onWake: () => {
          if (id === generation.current) setSession({ status: 'loading', user: null, waking: true });
        },
      }) : await authApi.me();
      if (id === generation.current) accept(data);
    } catch (error) {
      if (id !== generation.current) return;
      if (error.status === 401) setSession({ status: 'anonymous', user: null });
      else if (initial) setSession({ status: 'unavailable', user: null });
    } finally {
      if (controller && initialRead.current === controller) initialRead.current = null;
    }
  }, [accept]);
  useEffect(() => {
    refresh(true);
    return () => { generation.current += 1; initialRead.current?.abort(); };
  }, [refresh]);
  useEffect(() => {
    if (session.status !== 'authenticated') return;
    const check = () => { refresh(); };
    const interval = window.setInterval(check, 60000);
    window.addEventListener('focus', check);
    return () => { window.clearInterval(interval); window.removeEventListener('focus', check); };
  }, [session.status, refresh]);

  const mutate = useCallback(async (operation, ending = false) => {
    if (mutating.current) throw new Error('A session action is already in progress.');
    mutating.current = true;
    generation.current += 1;
    try {
      const { data } = await operation();
      if (ending) setSession({ status: 'anonymous', user: null });
      else accept(data.user);
    } catch (error) {
      if (error.status === 401) {
        setSession({ status: 'anonymous', user: null });
        if (ending) return;
      }
      throw error;
    } finally { mutating.current = false; }
  }, [accept]);
  const request = useCallback(async (path, options) => {
    const id = generation.current;
    try { return await requestJson(path, options); }
    catch (error) {
      if (error.status === 401 && id === generation.current && !mutating.current) {
        setSession({ status: 'anonymous', user: null });
      }
      throw error;
    }
  }, []);
  return <AuthContext.Provider value={{ ...session, refresh, request,
    login: (email, password) => mutate(() => authApi.login(email, password)),
    changePassword: (current, next) => mutate(() => authApi.changePassword(current, next)),
    logout: () => mutate(authApi.logout, true),
  }}>{children}</AuthContext.Provider>;
}
