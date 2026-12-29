import { useCallback, useEffect, useLayoutEffect, useReducer } from 'react';
import { activityKey, initialPresentation, presentationReducer } from './presentation.js';

export default function useIslandPresentation(activities, primary, pathname) {
  const [state, dispatch] = useReducer(presentationReducer, initialPresentation);

  // A semantic signature changes only when the activity data changes, not on
  // every context rerender. No per-animation-frame React state updates.
  const keys = activities.map(activityKey);
  const signature = JSON.stringify([keys, primary]);
  useLayoutEffect(() => {
    dispatch({ kind: 'close' });
  }, [pathname]);
  useLayoutEffect(() => {
    const [activeKeys, current] = JSON.parse(signature);
    dispatch({ kind: 'sync', keys: activeKeys, primary: current, now: Date.now() });
  }, [signature]);

  useEffect(() => {
    if (state.mode !== 'notification') return undefined;
    const deadline = state.deadline;
    const expire = () => dispatch({ kind: 'timeout', deadline, now: Date.now() });
    const timer = setTimeout(expire, Math.max(0, deadline - Date.now()) + 5);
    document.addEventListener('visibilitychange', expire);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', expire);
    };
  }, [state.mode, state.deadline]);

  const close = useCallback(() => dispatch({ kind: 'close' }), []);
  const open = useCallback(() => dispatch({ kind: 'open' }), []);
  const toggle = useCallback(() => dispatch({ kind: 'toggle' }), []);
  return { state, close, open, toggle };
}
