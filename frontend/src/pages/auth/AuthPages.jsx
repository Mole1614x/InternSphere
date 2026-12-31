import { useId, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { Navigate } from 'react-router-dom';
import { roleHome } from '../../api/auth.js';
import { useAuth } from '../../features/auth/AuthProvider.jsx';
import GlassCard from '../../components/ocean/GlassCard.jsx';

function PasswordField({ label, ...props }) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  return <div className="auth-field">
    <label htmlFor={id}>{label}</label>
    <div className="auth-password-input">
      <input id={id} type={visible ? 'text' : 'password'} {...props} />
      <button type="button" aria-label={({'Password':'Show password','Current password':'Reveal existing entry','New password':'Reveal replacement entry','Confirm new password':'Reveal confirmation entry'})[label]}
        aria-pressed={visible} onClick={() => setVisible(v => !v)}>
        {visible ? <EyeOff size={19} aria-hidden="true" /> : <Eye size={19} aria-hidden="true" />}
      </button>
    </div>
  </div>;
}

export function AuthShell({ children }) {
  return <main className="ocean-shell auth-shell">
    <div className="ocean-ribbons" aria-hidden="true"><i /><i /><i /><i /></div>
    <GlassCard className="auth-card">
      <div className="auth-brand"><span className="brand-mark" aria-hidden="true" /><strong>InternSphere</strong></div>
      {children}
    </GlassCard>
  </main>;
}

export function SessionStatus() {
  const { status, refresh, waking } = useAuth();
  return <AuthShell>{status === 'loading' ? <div role="status"><p>{waking ? 'Starting your workspace…' : 'Checking your session…'}</p><p className="auth-note">The server may take a moment to wake after inactivity.</p></div> :
    <><h1>Unable to connect</h1><p>We couldn't verify your session. The server may still be starting; check your connection and try again.</p><button className="ocean-button" onClick={() => refresh(true)}>Try again</button></>}</AuthShell>;
}

export function LoginPage() {
  const { status, user, login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (status === 'loading' || status === 'unavailable') return <SessionStatus />;
  if (user) return <Navigate replace to={roleHome(user)} />;
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setError('');
    try { await login(email.trim(), password); setPassword(''); }
    catch (e) {
      setError(e.status === 401 ? 'Incorrect email or password, or account unavailable.' :
        e.status === 429 ? 'Too many attempts. Please try again shortly.' :
        e.status === 422 ? 'Check your email and password.' : 'Unable to sign in. Please try again.');
    } finally { setBusy(false); }
  }
  return <AuthShell>
    <h1>Welcome back</h1><p>Sign in to your internship workspace.</p>
    <form className="auth-form" onSubmit={submit}>
      <label className="auth-field">Email address<input name="email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
      <PasswordField label="Password" name="password" autoComplete="current-password" required maxLength={128} value={password} onChange={(e) => setPassword(e.target.value)} />
      {error && <p className="auth-error" role="alert">{error}</p>}
      <button type="submit" className="ocean-button auth-submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
    </form>
    <p className="auth-note">Need an account? Contact your administrator.</p>
  </AuthShell>;
}

export function ChangePasswordPage() {
  const { status, user, changePassword, logout } = useAuth();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  if (status === 'loading' || status === 'unavailable') return <SessionStatus />;
  if (!user) return <Navigate replace to="/login" />;
  if (done && !user.must_change_password) return <Navigate replace to={roleHome(user)} />;
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setError('');
    if (next !== confirm) { setError('New passwords do not match.'); return; }
    if (current === next) { setError('Choose a different password.'); return; }
    setBusy(true);
    try { await changePassword(current, next); setDone(true); setCurrent(''); setNext(''); setConfirm(''); }
    catch (e) { setError(e.status === 400 ? 'Check your current password and choose a different new password.' : 'Unable to change your password. Please try again.'); }
    finally { setBusy(false); }
  }
  async function signOut() {
    if (busy) return;
    setBusy(true); setError('');
    try { await logout(); } catch { setError('Unable to sign out. Please try again.'); }
    finally { setBusy(false); }
  }
  return <AuthShell>
    <h1>Change your password</h1>
    <p>{user.must_change_password ? 'Set a new password before opening your workspace.' : 'Choose a new password for your account.'}</p>
    <form className="auth-form" onSubmit={submit}>
      <PasswordField label="Current password" autoComplete="current-password" required maxLength={128} value={current} onChange={(e) => setCurrent(e.target.value)} />
      <PasswordField label="New password" autoComplete="new-password" required minLength={12} maxLength={128} value={next} onChange={(e) => setNext(e.target.value)} />
      <PasswordField label="Confirm new password" autoComplete="new-password" required minLength={12} maxLength={128} value={confirm} onChange={(e) => setConfirm(e.target.value)} />
      <p className="auth-note">Use at least 12 characters.</p>
      {error && <p role="alert" className="auth-error">{error}</p>}
      <button className="ocean-button auth-submit" disabled={busy}>{busy ? 'Please wait…' : 'Update password'}</button>
    </form>
    {!user.must_change_password && <button className="text-link" disabled={busy} onClick={() => setDone(true)}>Back to workspace</button>}
    <button className="text-link" disabled={busy} onClick={signOut}>Log out</button>
  </AuthShell>;
}
