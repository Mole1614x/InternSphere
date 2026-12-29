import { useEffect, useState } from 'react';
import { checkConnection } from '../api/connection.js';

const labels = {
  checking: 'Checking…',
  online: 'Online',
  connected: 'Connected',
  unavailable: 'Unavailable',
  unknown: 'Unable to verify',
};

function StatusRow({ name, status }) {
  const healthy = status === 'online' || status === 'connected';
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 py-4">
      <dt className="font-medium">{name}</dt>
      <dd className={`rounded-full px-3 py-1 text-sm font-medium ${
        healthy ? 'bg-teal-100 text-teal-900' : 'bg-slate-100 text-slate-700'
      }`}>{labels[status]}</dd>
    </div>
  );
}

export default function ConnectionPage() {
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState({ api: 'checking', database: 'checking' });
  const loading = result.api === 'checking';

  useEffect(() => {
    const controller = new AbortController();
    checkConnection({ signal: controller.signal }).then((status) => {
      if (!controller.signal.aborted) setResult(status);
    }).catch(() => {
      if (!controller.signal.aborted) setResult({ api: 'unavailable', database: 'unknown' });
    });
    return () => controller.abort();
  }, [revision]);

  function refresh() {
    setResult({ api: 'checking', database: 'checking' });
    setRevision((value) => value + 1);
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center px-6 py-12">
      <h1 className="text-4xl font-semibold tracking-tight">InternSphere</h1>
      <p className="mt-3 text-slate-700">Development connection check</p>
      <section aria-labelledby="connection-title" className="mt-8 rounded-3xl border border-white bg-white/80 p-6 shadow-sm">
        <h2 id="connection-title" className="text-lg font-semibold">Service status</h2>
        <dl aria-live="polite" aria-busy={loading} className="mt-3 divide-y divide-slate-200">
          <StatusRow name="FastAPI" status={result.api} />
          <StatusRow name="PostgreSQL" status={result.database} />
        </dl>
        {!loading && (result.api !== 'online' || result.database !== 'connected') && (
          <p className="my-3 text-sm text-slate-700">
            Check that the backend and database are running and the database environment is configured.
          </p>
        )}
        <button type="button" disabled={loading} onClick={refresh}
          className="mt-4 rounded-full bg-teal-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-900 disabled:cursor-wait disabled:opacity-50">
          {loading ? 'Checking…' : 'Check again'}
        </button>
      </section>
    </main>
  );
}
