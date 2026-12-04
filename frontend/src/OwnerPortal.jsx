import { useCallback, useEffect, useState } from 'react';
import { ArrowRight, Eye, EyeOff, KeyRound, LockKeyhole, Mail, ShieldCheck } from 'lucide-react';
import API_BASE_URL, { fetchWithTimeout } from './api';
import useToast from './useToast';
import SuperAdminDashboard from './SuperAdminDashboard';
import './ownerPortal.css';

const OWNER_URL = `${API_BASE_URL}/owner`;
const OWNER_TOKEN_KEY = 'educoreOwnerToken';

function OwnerPortal() {
  const toast = useToast();
  const [user, setUser] = useState(null);
  const [checking, setChecking] = useState(
    () => Boolean(localStorage.getItem(OWNER_TOKEN_KEY))
  );
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  useEffect(() => {
    let active = true;
    const token = localStorage.getItem(OWNER_TOKEN_KEY);
    if (!token) {
      return () => { active = false; };
    }

    fetchWithTimeout(`${OWNER_URL}/me`, {
      headers: { Authorization: `Bearer ${token}` }
    })
      .then(async response => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.message || 'Owner session expired.');
        if (active) setUser(data.user);
      })
      .catch(() => {
        localStorage.removeItem(OWNER_TOKEN_KEY);
        if (active) toast.warning('Owner session unavailable', 'Sign in again to continue.');
      })
      .finally(() => {
        if (active) setChecking(false);
      });

    return () => { active = false; };
  }, [toast]);

  const signIn = async event => {
    event.preventDefault();
    setLoading(true);
    try {
      const response = await fetchWithTimeout(`${OWNER_URL}/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || 'Owner sign-in failed.');
      if (!data.token || data.user?.role !== 'super_admin') {
        throw new Error('The server returned an invalid owner session.');
      }
      localStorage.setItem(OWNER_TOKEN_KEY, data.token);
      setUser(data.user);
      setPassword('');
      toast.success('Owner sign-in successful', 'Welcome to EDUCORE Owner Control.');
    } catch (loginError) {
      toast.error(
        'Owner sign-in failed',
        loginError.name === 'TimeoutError'
          ? 'Sign-in timed out. Check your connection and try again.'
          : loginError.name === 'TypeError'
            ? 'Could not reach EDUCORE. Check your connection and try again.'
            : loginError.message || 'Owner sign-in failed.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSessionExpired = useCallback(() => {
    localStorage.removeItem(OWNER_TOKEN_KEY);
    setUser(null);
    toast.warning('Owner session expired', 'Sign in again to continue.');
  }, [toast]);

  const endSession = async () => {
    const token = localStorage.getItem(OWNER_TOKEN_KEY);
    let logoutError = '';
    try {
      if (token) {
        const response = await fetchWithTimeout(`${OWNER_URL}/logout`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` }
        });
        if (!response.ok && response.status !== 401) {
          logoutError = 'Owner access was removed from this device, but the server could not revoke the session.';
        }
      }
    } catch {
      logoutError = 'Owner access was removed from this device, but the server could not be reached to revoke the session.';
    } finally {
      localStorage.removeItem(OWNER_TOKEN_KEY);
      setUser(null);
      if (logoutError) toast.warning('Owner session ended', logoutError);
      else toast.success('Signed out', 'Your owner session has ended.');
    }
  };

  if (checking) {
    return (
      <main className="owner-checking" role="status">
        <span className="owner-spinner" />
        Verifying secure owner session
      </main>
    );
  }

  if (user) {
    return (
      <SuperAdminDashboard
        user={user}
        onLogout={endSession}
        onSessionExpired={handleSessionExpired}
      />
    );
  }

  return (
    <main className="owner-login-page">
      <section className="owner-login-panel">
        <a className="owner-login-brand" href="/" aria-label="EDUCORE home">
          <img src="/educore-logo-mark.png" alt="" />
          <span>EDU<span>CORE</span></span>
        </a>
        <div className="owner-login-content">
          <div className="owner-login-emblem"><ShieldCheck size={24} strokeWidth={1.8} /></div>
          <p className="owner-eyebrow">PRIVATE PLATFORM ACCESS</p>
          <h1>Owner control<br /><span>center</span></h1>
          <p className="owner-login-intro">
            Sign in with your platform owner credentials to manage EDUCORE.
          </p>
          <form onSubmit={signIn} className="owner-login-form">
            <label htmlFor="owner-email">Owner email</label>
            <div className="owner-input-wrap">
              <Mail size={18} aria-hidden="true" />
              <input
                id="owner-email"
                type="email"
                value={email}
                onChange={event => setEmail(event.target.value)}
                placeholder="name@educore.com"
                autoComplete="username"
                required
              />
            </div>
            <label htmlFor="owner-password">Password</label>
            <div className="owner-input-wrap">
              <LockKeyhole size={18} aria-hidden="true" />
              <input
                id="owner-password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={event => setPassword(event.target.value)}
                placeholder="Enter your secure password"
                autoComplete="current-password"
                required
              />
              <button
                type="button"
                className="owner-password-toggle"
                onClick={() => setShowPassword(value => !value)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
            <button type="submit" className="owner-login-submit" disabled={loading}>
              {loading ? <span className="owner-spinner" /> : <>Secure sign in <ArrowRight size={17} /></>}
            </button>
          </form>
          <p className="owner-login-security"><KeyRound size={14} /> Protected owner authentication · no public registration</p>
        </div>
        <footer className="owner-login-footer">
          <span>EDUCORE</span>
          <a href="/">Return to school sign in</a>
        </footer>
      </section>
      <aside className="owner-login-aside">
        <div className="owner-aside-caption"><span /> PLATFORM OPERATIONS</div>
        <div className="owner-aside-copy">
          <p>One clear view<br />of your platform.</p>
          <span>Review applications, oversee subscriptions and keep every school moving forward.</span>
        </div>
        <div className="owner-aside-footer">EDUCORE · PLATFORM OWNER ACCESS</div>
      </aside>
    </main>
  );
}

export default OwnerPortal;
