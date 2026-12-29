import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { ArrowLeftRight, CalendarDays, Menu, X, LogOut } from 'lucide-react';
import { useAuth } from '../../features/auth/AuthProvider.jsx';
import DynamicIsland from './DynamicIsland.jsx';
import { internNav, adminNav } from '../../features/workspace/navigation.js';
import { internPreview, adminPreview } from '../../features/workspace/previewData.js';

function Sidebar({ role, base, onNavigate, preview }) {
  const { logout } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function signOut() {
    if (busy) return;
    setBusy(true); setError('');
    try { await logout(); } catch { setError('Unable to log out. Try again.'); }
    finally { setBusy(false); }
  }
  const navigation = role === 'intern' ? internNav : adminNav;
  return (
    <>
      <Link className="workspace-brand" to={base} onClick={onNavigate}>
        <span className="brand-mark" aria-hidden="true" />
        <span><strong>InternSphere</strong><small>{role === 'intern' ? 'Intern workspace' : 'Admin workspace'}</small></span>
      </Link>
      <nav className="workspace-nav" aria-label={`${role === 'intern' ? 'Intern' : 'Administrator'} workspace`}>
        {navigation.map(({ title, path, icon: Icon }) =>
          <NavLink key={title} end={!path} to={path ? `${base}/${path}` : base}
            onClick={onNavigate} className={({ isActive }) => `workspace-nav-link ${isActive ? 'nav-active' : ''}${path === 'settings' ? ' nav-settings' : ''}`}>
            <Icon size={22} strokeWidth={1.8} aria-hidden="true" /><span>{title}</span>
          </NavLink>
        )}
      </nav>
      {preview ? <div className="preview-switch">
        <span>Design preview · Sample data</span>
        <Link to={role === 'intern' ? '/preview/admin' : '/preview/intern'} onClick={onNavigate}>
          <ArrowLeftRight size={16} aria-hidden="true" /> {role === 'intern' ? 'Admin preview' : 'Intern preview'}
        </Link>
      </div> : <div className="preview-switch">
        {error && <p role="alert" className="auth-error">{error}</p>}
        <button className="text-link" type="button" disabled={busy} onClick={signOut}><LogOut size={16} /> {busy ? 'Logging out…' : 'Log out'}</button>
      </div>}
    </>
  );
}

export default function WorkspaceLayout({ role, preview = false }) {
  const { user } = useAuth();
  const base = preview ? `/preview/${role}` : `/${role}`;
  const location = useLocation();
  // A new route mounts fresh controls, so the expanded capsule cannot obscure a
  // destination page after navigation.
  const [mobileOpen, setMobileOpen] = useState(false);
  const profile = user?.intern_profile;
  const data = preview ? (role === 'intern' ? internPreview : adminPreview) : {
    name: user.full_name, department: profile?.department?.name || 'Department not assigned',
    internship: profile ? { currentDay: profile.current_day, completedDays: profile.completed_days, totalDays: profile.total_days } : null,
    work: null, tasks: null, next: null, user,
  };
  return (
    <div className="ocean-shell">
      <div className="ocean-ribbons" aria-hidden="true"><i /><i /><i /><i /></div>
      <a className="skip-link" href="#workspace-main">Skip to content</a>
      <div className="workspace-top">
        <button type="button" className="glass-icon mobile-menu"
          aria-label={mobileOpen ? 'Close navigation' : 'Open navigation'}
          aria-expanded={mobileOpen} aria-controls="workspace-sidebar"
          onClick={() => setMobileOpen((open) => !open)}>
          {mobileOpen ? <X /> : <Menu />}
        </button>
        {role === 'intern'
          ? (data.internship ? <DynamicIsland key={location.pathname} internship={data.internship} next={data.next} assessmentPath={`${base}/assessments`} /> : <div className="dynamic-island admin-island"><CalendarDays aria-hidden="true" /> <span>Internship not configured</span></div>)
          : <div className="dynamic-island admin-island"><CalendarDays aria-hidden="true" /> <span>Organization overview</span></div>}
        <Link className="glass-icon profile-link" to={role === 'intern' ? `${base}/profile` : `${base}/settings`} aria-label={role === 'intern' ? 'Your profile' : 'Admin settings'}>
          <span className="profile-initial" aria-hidden="true">{preview ? (role === 'intern' ? 'A' : 'AD') : user.full_name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()}</span>
        </Link>
      </div>
      <div className="workspace-grid">
        <aside id="workspace-sidebar" className={`workspace-sidebar ${mobileOpen ? 'mobile-open' : ''}`}>
          <Sidebar role={role} base={base} preview={preview} onNavigate={() => setMobileOpen(false)} />
        </aside>
        <main id="workspace-main" className="workspace-main" tabIndex={-1}>
          <Outlet context={{ role, data, base, preview }} />
        </main>
      </div>
    </div>
  );
}
