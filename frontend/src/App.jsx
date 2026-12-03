

import { useCallback, useEffect, useState } from 'react';
import Auth from './auth.jsx';
import SchoolRegister from './SchoolRegister';
import SchoolAdminDashboard from './SchoolAdminDashboard';
import TeacherDashboard from './TeacherDashboard';
import StudentDashboard from './StudentDashboard';
import EmailVerification from './EmailVerification';
import API_BASE_URL, { fetchWithTimeout } from './api';
import OwnerPortal from './OwnerPortal';
import { Route, Routes } from 'react-router-dom';
import './App.css';

const AUTHORIZED_ROLES = new Set(['student', 'teacher', 'school_admin']);
const AUTH_API_URL = `${API_BASE_URL}/auth`;

function MainApp() {
  const [user, setUser] = useState(null);
  const [page, setPage] = useState('auth');
  const [isRestoringSession, setIsRestoringSession] = useState(true);
  const [sessionMessage, setSessionMessage] = useState('');
  const [sessionRestoreError, setSessionRestoreError] = useState('');
  const [restoreAttempt, setRestoreAttempt] = useState(0);
  const [verificationToken, setVerificationToken] = useState(
    () => new URLSearchParams(window.location.hash.slice(1)).get('verify-email')
  );

  useEffect(() => {
    let active = true;

    const restoreSession = async () => {
      const token = localStorage.getItem('educoreToken');

      if (!token) {
        localStorage.removeItem('educoreUser');
        setIsRestoringSession(false);
        return;
      }

      try {
        const response = await fetchWithTimeout(`${AUTH_API_URL}/me`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        const data = await response.json();

        if (!response.ok) {
          if (response.status === 401 || response.status === 403) {
            localStorage.removeItem('educoreToken');
            localStorage.removeItem('educoreUser');
            if (active) {
              setSessionMessage(
                response.status === 401
                  ? 'Your session expired. Please log in again.'
                  : data.message || 'This account is not authorized to access EDUCORE.'
              );
            }
          } else if (active) {
            setSessionRestoreError(data.message || 'Could not verify your saved session. Please try again.');
          }
          return;
        }

        if (!data.user || !AUTHORIZED_ROLES.has(data.user.role)) {
          localStorage.removeItem('educoreToken');
          localStorage.removeItem('educoreUser');
          if (active) {
            setSessionMessage('This account role is not authorized to access EDUCORE.');
          }
          return;
        }

        localStorage.setItem('educoreUser', JSON.stringify(data.user));
        if (active) {
          setSessionRestoreError('');
          setUser(data.user);
        }
      } catch (error) {
        console.error('Session restoration failed:', error);
        if (active) {
          setSessionRestoreError('Could not verify your saved session. Check your connection and try again.');
        }
      } finally {
        if (active) setIsRestoringSession(false);
      }
    };

    void restoreSession();

    return () => {
      active = false;
    };
  }, [restoreAttempt]);

  const handleLogin = useCallback((authenticatedUser) => {
    if (!AUTHORIZED_ROLES.has(authenticatedUser?.role)) {
      localStorage.removeItem('educoreToken');
      localStorage.removeItem('educoreUser');
      setSessionMessage('This account role is not authorized to access EDUCORE.');
      setPage('auth');
      return;
    }

    setUser(authenticatedUser);
    setSessionMessage('');
    setSessionRestoreError('');
    setPage('auth');
  }, []);

  const clearSession = useCallback((message = '') => {
    localStorage.removeItem('educoreToken');
    localStorage.removeItem('educoreUser');
    setUser(null);
    setPage('auth');
    setSessionRestoreError('');
    setSessionMessage(message);
  }, []);

  const handleLogout = useCallback(async () => {
    const token = localStorage.getItem('educoreToken');
    let logoutMessage = '';

    try {
      if (token) {
        const response = await fetchWithTimeout(`${AUTH_API_URL}/logout`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` }
        });

        if (!response.ok && response.status !== 401) {
          throw new Error('The server could not revoke this session.');
        }
      }
    } catch (error) {
      console.error('Server logout failed:', error);
      logoutMessage = 'You signed out on this device, but the server could not revoke the session. It remains valid until it expires.';
    }

    clearSession(logoutMessage);
  }, [clearSession]);

  const handleSessionExpired = useCallback(() => {
    clearSession('Your session expired. Please log in again.');
  }, [clearSession]);

  const handleVerificationComplete = useCallback((verified, registrationComplete) => {
    window.history.replaceState(
      null,
      '',
      `${window.location.pathname}${window.location.search}`
    );
    setVerificationToken(null);
    clearSession(
      verified
        ? registrationComplete
          ? 'Email verified. You can now sign in.'
          : 'This email is verified. Complete the other required verification before signing in.'
        : ''
    );
  }, [clearSession]);

  if (verificationToken) {
    return (
      <EmailVerification
        token={verificationToken}
        onComplete={handleVerificationComplete}
      />
    );
  }

  if (isRestoringSession) {
    return (
      <main className="app-session-loading" role="status">
        <img
          className="app-session-logo app-session-logo-mark"
          src="/educore-logo-mark.png"
          alt=""
        />
        Restoring your secure session...
      </main>
    );
  }

  if (!user && sessionRestoreError) {
    return (
      <main className="app-session-error" role="alert">
        <img
          className="app-session-logo app-session-logo-mark"
          src="/educore-logo-mark.png"
          alt=""
        />
        <p>{sessionRestoreError}</p>
        <button
          type="button"
          onClick={() => {
            setSessionRestoreError('');
            setIsRestoringSession(true);
            setRestoreAttempt(attempt => attempt + 1);
          }}
        >
          Retry session check
        </button>
        <button type="button" onClick={() => clearSession('Please sign in to continue.')}>
          Sign in instead
        </button>
      </main>
    );
  }

  if (!user && page === 'school') {
    return <SchoolRegister onBack={() => setPage('auth')} />;
  }

  if (!user) {
    return (
      <Auth
        onLogin={handleLogin}
        onSchoolRegister={() => setPage('school')}
        sessionMessage={sessionMessage}
      />
    );
  }

  const schoolApplicationStatus = user?.schoolInfo?.applicationStatus;
  const subscriptionStatus = user?.schoolInfo?.subscriptionStatus;

  if (schoolApplicationStatus === 'Pending' && user.role !== 'school_admin') {
    return (
      <main className="app-session-error" role="status">
        <h1>School application awaiting review</h1>
        <p>Review normally takes approximately 1–24 hours.</p>
        <button type="button" onClick={handleLogout}>Back to sign in</button>
      </main>
    );
  }

  if (
    schoolApplicationStatus === 'Approved' &&
    subscriptionStatus &&
    subscriptionStatus !== 'active'
  ) {
    return (
      <main className="app-session-error" role="alert">
        <h1>{subscriptionStatus === 'expired' ? 'Subscription expired' : 'Subscription not active'}</h1>
        {user?.schoolInfo?.subscriptionExpiresAt && (
          <p>Expiry date: {new Date(user.schoolInfo.subscriptionExpiresAt).toLocaleString()}</p>
        )}
        <p>Contact EDUCORE Business to renew your school subscription.</p>
        <a
          className="auth-submit-button"
          href="https://wa.me/2348068928615?text=Hello%20EDUCORE%2C%20we%20would%20like%20to%20renew%20our%20school%20subscription."
          target="_blank"
          rel="noreferrer"
        >
          Contact EDUCORE on WhatsApp
        </a>
        <button type="button" onClick={handleLogout}>Sign out</button>
      </main>
    );
  }

  if (user.role === 'school_admin') {
    return (
      <SchoolAdminDashboard
        user={user}
        onLogout={handleLogout}
        onSessionExpired={handleSessionExpired}
      />
    );
  }

  if (user.role === 'teacher') {
    return (
      <TeacherDashboard
        user={user}
        onLogout={handleLogout}
        onSessionExpired={handleSessionExpired}
      />
    );
  }

  if (user.role === 'student') {
    return (
      <StudentDashboard
        user={user}
        onLogout={handleLogout}
        onSessionExpired={handleSessionExpired}
      />
    );
  }

  return (
    <main className="role-unavailable" role="alert">
      <div>
        <img
          className="app-session-logo app-session-logo-mark"
          src="/educore-logo-mark.png"
          alt=""
        />
        <span aria-hidden="true">!</span>
        <h1>Dashboard unavailable</h1>
        <p>Your account role is not recognized. Please sign out and contact your school administrator.</p>
        <button type="button" onClick={handleLogout}>Sign out</button>
      </div>
    </main>
  );
}

function App() {
  return (
    <Routes>
      <Route path="/ancient-owner-control/*" element={<OwnerPortal />} />
      <Route path="*" element={<MainApp />} />
    </Routes>
  );
}

export default App;
