
import { useCallback, useEffect, useState } from 'react';
import Auth from './auth.jsx';
import SchoolRegister from './SchoolRegister';
import SchoolAdminDashboard from './SchoolAdminDashboard';
import TeacherDashboard from './TeacherDashboard';
import StudentDashboard from './StudentDashboard';
import './App.css';

function App() {
  const [user, setUser] = useState(null);
  const [page, setPage] = useState('auth');
  const [isRestoringSession, setIsRestoringSession] = useState(true);
  const [sessionMessage, setSessionMessage] = useState('');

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
        const response = await fetch('http://localhost:5000/api/auth/me', {
          headers: {
            Authorization: `Bearer ${token}`
          }
        });
        const data = await response.json();

        if (!response.ok) {
          if (response.status === 401) {
            localStorage.removeItem('educoreToken');
            localStorage.removeItem('educoreUser');
            if (active) {
              setSessionMessage('Your session expired. Please log in again.');
            }
          } else if (active) {
            setSessionMessage(data.message || 'Could not restore your session. Please log in.');
          }
          return;
        }

        if (!data.user) {
          throw new Error('The server returned an invalid session response.');
        }

        localStorage.setItem('educoreUser', JSON.stringify(data.user));
        if (active) {
          setUser(data.user);
        }
      } catch (error) {
        console.error('Session restoration failed:', error);
        if (active) {
          setSessionMessage('Could not verify your saved session. Please log in again.');
        }
      } finally {
        if (active) {
          setIsRestoringSession(false);
        }
      }
    };

    void restoreSession();

    return () => {
      active = false;
    };
  }, []);

  const handleLogin = useCallback((authenticatedUser) => {
    setUser(authenticatedUser);
    setSessionMessage('');
    setPage('auth');
  }, []);

  const clearSession = useCallback((message = '') => {
    localStorage.removeItem('educoreToken');
    localStorage.removeItem('educoreUser');
    setUser(null);
    setPage('auth');
    setSessionMessage(message);
  }, []);

  const handleLogout = useCallback(() => {
    clearSession();
  }, [clearSession]);

  const handleSessionExpired = useCallback(() => {
    clearSession('Your session expired. Please log in again.');
  }, [clearSession]);

  if (isRestoringSession) {
    return (
      <main className="app-session-loading" role="status">
        Restoring your secure session...
      </main>
    );
  }

  if (!user && page === 'school') {
    return (
      <SchoolRegister
        onRegistered={handleLogin}
        onBack={() => setPage('auth')}
      />
    );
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
        <span aria-hidden="true">!</span>
        <h1>Dashboard unavailable</h1>
        <p>Your account role is not recognized. Please sign out and contact your school administrator.</p>
        <button type="button" onClick={handleLogout}>Sign out</button>
      </div>
    </main>
  );
}

export default App;
