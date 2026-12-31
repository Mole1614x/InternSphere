import {lazy, Suspense} from 'react';
import { Link, Navigate, Route, Routes } from 'react-router-dom';
const ConnectionPage = lazy(() => import('./pages/ConnectionPage.jsx'));
const WorkspaceLayout = lazy(() => import('./components/ocean/WorkspaceLayout.jsx'));
const InternDashboard = lazy(() => import('./pages/preview/InternDashboard.jsx'));
const AdminDashboard = lazy(() => import('./pages/preview/AdminDashboard.jsx'));
const WorkspaceSection = lazy(() => import('./pages/preview/WorkspaceSection.jsx'));
import AuthProvider, { useAuth } from './features/auth/AuthProvider.jsx';
import { LoginPage, ChangePasswordPage, SessionStatus } from './pages/auth/AuthPages.jsx';
import { roleHome } from './api/auth.js';

function RequireRole({ role, children }) {
  const { status, user } = useAuth();
  if (status === 'loading' || status === 'unavailable') return <SessionStatus />;
  if (!user) return <Navigate replace to="/login" />;
  if (user.must_change_password || user.role !== role) return <Navigate replace to={roleHome(user)} />;
  return children;
}
const previewsEnabled = import.meta.env.DEV || import.meta.env.MODE === 'design-preview';

export default function App() {
  return <AuthProvider><Suspense fallback={<main className="ocean-shell auth-shell"><p role="status">Loading workspace…</p></main>}><Routes>
    <Route path="/" element={<Navigate replace to="/login" />} />
    <Route path="/login" element={<LoginPage />} />
    <Route path="/change-password" element={<ChangePasswordPage />} />
    <Route path="/connection" element={<ConnectionPage />} />
    {['intern', 'admin'].map((role) => <Route key={role} path={'/' + role} element={<RequireRole role={role}><WorkspaceLayout key={role} role={role} /></RequireRole>}>
      <Route index element={role === 'intern' ? <InternDashboard /> : <AdminDashboard />} />
      <Route path=":section" element={<WorkspaceSection />} />
    </Route>)}
    {previewsEnabled && ['intern', 'admin'].map((role) => <Route key={'preview-' + role} path={'/preview/' + role} element={<WorkspaceLayout key={'preview-' + role} role={role} preview />}>
      <Route index element={role === 'intern' ? <InternDashboard /> : <AdminDashboard />} />
      <Route path=":section" element={<WorkspaceSection />} />
    </Route>)}
    <Route path="*" element={<main className="mx-auto max-w-xl px-6 py-16">
      <h1 className="text-3xl font-semibold">Page not found</h1>
      <Link className="mt-5 inline-block text-teal-800 underline" to="/">Return home</Link>
    </main>} />
  </Routes></Suspense></AuthProvider>;
}
