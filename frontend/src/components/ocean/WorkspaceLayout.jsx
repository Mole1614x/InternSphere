import {Suspense} from 'react';
import { useLayoutEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { ArrowLeftRight, Menu, X, LogOut } from 'lucide-react';
import { useAuth } from '../../features/auth/AuthProvider.jsx';
import DynamicIsland from './DynamicIsland.jsx';
import { nextDisplay } from '../../features/assessments/display.js';
import ActivityProvider, {useIslandActivities} from '../../features/island/ActivityProvider.jsx';
import { internNav, adminNav } from '../../features/workspace/navigation.js';
import { internPreview, adminPreview } from '../../features/workspace/previewData.js';

function Sidebar({ role, base, onNavigate, preview }) {
  const { logout } = useAuth();
  const {notifications}=useIslandActivities();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function signOut() {
    if (busy) return;
    setBusy(true); setError('');
    try { await logout(); } catch { setError('Unable to log out. Try again.'); }
    finally { setBusy(false); }
  }
  const navigation = role === 'intern' ? internNav : adminNav;
  const navRef = useRef(null);
  const selectionRef = useRef(null);
  const { pathname } = useLocation();

  // Measure only when the route or navigation size changes, never per frame.
  // CSS interpolates the stable selection surface on the browser's compositor.
  useLayoutEffect(() => {
    const nav = navRef.current;
    const selection = selectionRef.current;
    const active = nav?.querySelector('[aria-current="page"]');
    if (!nav || !selection || !active) {
      if (nav) delete nav.dataset.selectionReady;
      return undefined;
    }
    function alignSelection() {
      const bounds = nav.getBoundingClientRect();
      const target = active.getBoundingClientRect();
      if (!bounds.width || !target.width || !target.height) {
        delete nav.dataset.selectionReady;
        return;
      }
      selection.style.width = `${target.width}px`;
      selection.style.height = `${target.height}px`;
      selection.style.transform = `translate3d(${target.left - bounds.left}px, ${target.top - bounds.top}px, 0)`;
      nav.dataset.selectionReady = 'true';
    }
    alignSelection();
    const observer = new ResizeObserver(alignSelection);
    observer.observe(nav);
    observer.observe(active);
    return () => observer.disconnect();
  }, [pathname, role]);
  return (
    <>
      <Link className="workspace-brand" to={base} onClick={onNavigate}>
        <span className="brand-mark" aria-hidden="true" />
        <span><strong>InternSphere</strong><small>{role === 'intern' ? 'Intern workspace' : 'Admin workspace'}</small></span>
      </Link>
      <nav ref={navRef} className="workspace-nav" aria-label={`${role === 'intern' ? 'Intern' : 'Administrator'} workspace`}>
        <span ref={selectionRef} className="nav-selection" aria-hidden="true" />
        {navigation.map(({ title, path, icon: Icon }) =>
          <NavLink key={title} end={!path} to={path ? `${base}/${path}` : base}
            onClick={onNavigate} className={({ isActive }) => `workspace-nav-link ${isActive ? 'nav-active' : ''}${path === 'settings' ? ' nav-settings' : ''}`}>
            <Icon size={22} strokeWidth={1.8} aria-hidden="true" /><span>{title}</span>{path==='notifications'&&notifications.snapshot?.unread_count>0&&<span className="notification-count" aria-label={notifications.snapshot.unread_count+' unread'}>{Math.min(99,notifications.snapshot.unread_count)}</span>}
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

  const profile = user?.intern_profile;
  const data = preview ? (role === 'intern' ? internPreview : adminPreview) : {
    name: user.full_name, department: profile?.department?.name || 'Department not assigned',
    internship: profile ? { currentDay: profile.current_day, completedDays: profile.completed_days, totalDays: profile.total_days } : null,
    work: null, tasks: null, next: nextDisplay(profile?.next_assessment), user,
    organizationDate: profile?.as_of_date, timezone:profile?.organization_timezone,
    currentWeek: profile?.current_week, totalWeeks: profile?.total_weeks, overdueAssessments:profile?.overdue_assessment_count||0,
  };
  const scope = preview ? 'preview:' + role : role + ':' + user.id;
  return <ActivityProvider key={scope} role={role} scope={scope} preview={preview} data={data}>
    <WorkspaceShell role={role} preview={preview} data={data} base={base} user={user} />
  </ActivityProvider>;
}

function WorkspaceShell({ role, preview, data, base, user }) {
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [theme, setTheme] = useState(() => {
    try { return localStorage.getItem('intersphere-appearance') === 'dark' ? 'dark' : 'light'; }
    catch { return 'light'; }
  });
  function changeTheme(value) {
    setTheme(value);
    try { localStorage.setItem('intersphere-appearance', value); } catch { /* preference only */ }
  }
  return (
    <div className="ocean-shell" data-theme={theme}>
      <div className="ocean-ribbons" aria-hidden="true"><i /><i /><i /><i /></div>
      <a className="skip-link" href="#workspace-main">Skip to content</a>
      <div className="workspace-top">
        <button type="button" className="glass-icon mobile-menu"
          aria-label={mobileOpen ? 'Close navigation' : 'Open navigation'}
          aria-expanded={mobileOpen} aria-controls="workspace-sidebar"
          onClick={() => setMobileOpen((open) => !open)}>
          {mobileOpen ? <X /> : <Menu />}
        </button>
        <DynamicIsland data={data} base={base} />
        <Link className="glass-icon profile-link" to={role === 'intern' ? `${base}/profile` : `${base}/settings`} aria-label={role === 'intern' ? 'Your profile' : 'Admin settings'}>
          <span className="profile-initial" aria-hidden="true">{preview ? (role === 'intern' ? 'A' : 'AD') : user.full_name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()}</span>
        </Link>
      </div>
      <div className="workspace-grid">
        <aside id="workspace-sidebar" className={`workspace-sidebar ${mobileOpen ? 'mobile-open' : ''}`}>
          <Sidebar role={role} base={base} preview={preview} onNavigate={() => setMobileOpen(false)} />
        </aside>
        <main id="workspace-main" className="workspace-main" tabIndex={-1}>
          <div className="workspace-content" key={location.pathname}>
            <Suspense fallback={<section className="secondary-page"><p role="status">Loading section…</p></section>}><Outlet context={{ role, data, base, preview, theme, changeTheme }} /></Suspense>
          </div>
        </main>
      </div>
    </div>
  );
}
