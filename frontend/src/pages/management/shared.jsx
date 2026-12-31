import { useEffect, useRef, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { previewRequest } from '../../features/workspace/previewOrganization.js';
import { ArrowLeft } from 'lucide-react';
import { useAuth } from '../../features/auth/AuthProvider.jsx';
import { useIslandActivities } from '../../features/island/ActivityProvider.jsx';

export const mutation = (method, payload) => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
export const query = (path, params) => path + '?' + new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v != null));
export const errorMessage = (error) => error.message === 'Request failed.' ? 'Unable to save changes. Try again.' : error.message || 'Unable to complete request.';

export function useManagementRequest() {
  const {request}=useAuth();
  const {preview}=useOutletContext();
  return preview ? previewRequest : request;
}

export function useManagementFeed(path, version = 0, retainOnRefresh = false) {
  const request = useManagementRequest();
  const [state, setState] = useState({ path: null, loading: true, data: null, error: '' });
  const previousPath = useRef(null);
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    const retain = retainOnRefresh && previousPath.current === path;
    previousPath.current = path;
    setState(prev => ({ path, loading: true, data: retain ? prev.data : null, error: '' }));
    request(path, { signal: controller.signal }).then(({ data }) => {
      if (!controller.signal.aborted) setState({ path, loading: false, data, error: '' });
    }).catch(error => {
      if (!controller.signal.aborted) setState({ path, loading: false, data: null, error: errorMessage(error) });
    });
    return () => controller.abort();
  }, [path, version, request, retainOnRefresh]);
  // Never expose records from the previous role, tab or filter while loading a new path.
  return state.path === path ? state : { path, loading: Boolean(path), data: null, error: '' };
}

export function useManagementActions() {
  const request = useManagementRequest();
  const { publish, scope, role, invalidate } = useIslandActivities();
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);
  async function perform(path, method, payload, title, route, after) {
    if (busy) return;
    setBusy(true); setFeedback(null);
    try {
      const { data } = await request(path, mutation(method, payload));
      setFeedback({ message: title, error: false });
      publish({ scope, role, id: 'mutation:' + crypto.randomUUID(), source: 'organization', type: 'success',
        title, priority: 2, tone: 'green', route, expiresAt: Date.now() + 5500, dismissible: true });
      invalidate();
      after?.(data);
    } catch (error) {
      const message = errorMessage(error);
      setFeedback({ message, error: true });
      publish({ scope, role, id: 'mutation-error:' + crypto.randomUUID(), source: 'organization', type: 'warning',
        title: 'Change not saved', description: message, priority: 1, tone: 'amber', route, expiresAt: Date.now() + 7000, dismissible: true });
    } finally { setBusy(false); }
  }
  return { busy, feedback, perform, setFeedback };
}

export function Heading({ base, title, subtitle, action }) {
  const {preview}=useOutletContext();
  return <><Link className="text-link" to={base}><ArrowLeft size={17} /> Dashboard</Link>
    <div className="management-heading"><div><h1>{title}</h1>{subtitle && <p>{subtitle}</p>}</div>{action}</div>{preview && <p className="management-notice">Design preview · Fictional sample records only. Changes reset when refreshed. Do not enter real credentials.</p>}</>;
}

export function Notice({ feedback }) {
  return feedback && <p className={'management-notice' + (feedback.error ? ' management-error' : '')}
    role={feedback.error ? 'alert' : 'status'}>{feedback.message}</p>;
}

export function FeedState({ feed, retry, empty }) {
  if (feed.loading) return <p role="status" className="management-note">Loading…</p>;
  if (feed.error) return <p role="alert" className="management-error">{feed.error} <button className="text-link" onClick={retry}>Retry</button></p>;
  if (!feed.data?.items?.length) return <p className="management-note">{empty}</p>;
  return null;
}

export function Pagination({ data, page, setPage }) {
  if (!data || data.total === 0) return null;
  const pages = Math.max(1, Math.ceil(data.total / data.page_size));
  return <div className="management-pagination"><span>{data.total} records · Page {page} of {pages}</span><div>
    <button className="outline-button" onClick={() => setPage(p => Math.max(1,p-1))} disabled={page <= 1}>Previous</button>
    <button className="outline-button" onClick={() => setPage(p => p+1)} disabled={page >= pages}>Next</button></div></div>;
}
