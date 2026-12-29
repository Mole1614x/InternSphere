import { Link, Navigate, Route, Routes } from 'react-router-dom';
import ConnectionPage from './pages/ConnectionPage.jsx';
import WorkspaceLayout from './components/ocean/WorkspaceLayout.jsx';
import InternDashboard from './pages/preview/InternDashboard.jsx';
import AdminDashboard from './pages/preview/AdminDashboard.jsx';
import WorkspaceSection from './pages/preview/WorkspaceSection.jsx';

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Navigate replace to="/preview/intern" />} />
      <Route path="/connection" element={<ConnectionPage />} />
      <Route path="/preview/intern" element={<WorkspaceLayout key="intern" role="intern" />}>
        <Route index element={<InternDashboard />} />
        <Route path=":section" element={<WorkspaceSection />} />
      </Route>
      <Route path="/preview/admin" element={<WorkspaceLayout key="admin" role="admin" />}>
        <Route index element={<AdminDashboard />} />
        <Route path=":section" element={<WorkspaceSection />} />
      </Route>
      <Route path="*" element={
        <main className="mx-auto max-w-xl px-6 py-16">
          <h1 className="text-3xl font-semibold">Page not found</h1>
          <Link className="mt-5 inline-block text-teal-800 underline" to="/">Return home</Link>
        </main>
      } />
    </Routes>
  );
}
