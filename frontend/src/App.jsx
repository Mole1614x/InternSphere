import { Link, Route, Routes } from 'react-router-dom';
import ConnectionPage from './pages/ConnectionPage.jsx';

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<ConnectionPage />} />
      <Route path="*" element={
        <main className="mx-auto max-w-xl px-6 py-16">
          <h1 className="text-3xl font-semibold">Page not found</h1>
          <Link className="mt-5 inline-block text-teal-800 underline" to="/">Return home</Link>
        </main>
      } />
    </Routes>
  );
}
