import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { ArrowLeftRight, CalendarDays, Menu, X } from 'lucide-react';
import DynamicIsland from './DynamicIsland.jsx';
import { internNav, adminNav } from '../../features/workspace/navigation.js';
import { internPreview, adminPreview } from '../../features/workspace/previewData.js';

function Sidebar({ role, base, onNavigate }) {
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
      <div className="preview-switch">
        <span>Design preview · Sample data</span>
        <Link to={role === 'intern' ? '/preview/admin' : '/preview/intern'} onClick={onNavigate}>
          <ArrowLeftRight size={16} aria-hidden="true" /> {role === 'intern' ? 'Admin preview' : 'Intern preview'}
        </Link>
      </div>
    </>
  );
}

export default function WorkspaceLayout({ role }) {
  const base = `/preview/${role}`;
  const location = useLocation();
  // A new route mounts fresh controls, so the expanded capsule cannot obscure a
  // destination page after navigation.
  const [mobileOpen, setMobileOpen] = useState(false);
  const data = role === 'intern' ? internPreview : adminPreview;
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
          ? <DynamicIsland key={location.pathname} internship={data.internship} next={data.next} assessmentPath={`${base}/assessments`} />
          : <div className="dynamic-island admin-island"><CalendarDays aria-hidden="true" /> <span>Organization overview</span></div>}
        <Link className="glass-icon profile-link" to={role === 'intern' ? `${base}/profile` : `${base}/settings`} aria-label={role === 'intern' ? 'Your profile' : 'Admin settings'}>
          <span className="profile-initial" aria-hidden="true">{role === 'intern' ? 'A' : 'AD'}</span>
        </Link>
      </div>
      <div className="workspace-grid">
        <aside id="workspace-sidebar" className={`workspace-sidebar ${mobileOpen ? 'mobile-open' : ''}`}>
          <Sidebar role={role} base={base} onNavigate={() => setMobileOpen(false)} />
        </aside>
        <main id="workspace-main" className="workspace-main" tabIndex={-1}>
          <Outlet context={{ role, data, base }} />
        </main>
      </div>
    </div>
  );
}
