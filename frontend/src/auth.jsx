import { useRef, useState } from 'react';
import API_BASE_URL, { fetchWithTimeout } from './api';
import './auth.css';

const API_URL = `${API_BASE_URL}/auth`;

const accessTypes = [
  { id: 'student', label: 'Student' },
  { id: 'teacher', label: 'Teacher' },
  { id: 'admin', label: 'School Admin' }
];

function Auth({ onLogin, onSchoolRegister, sessionMessage = '' }) {
  const [accessType, setAccessType] = useState('student');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const loginInFlight = useRef(false);
  const resendInFlight = useRef(false);

  const [form, setForm] = useState({
    schoolCode: '',
    studentId: '',
    email: '',
    password: ''
  });

  const updateField = (e) => {
    setForm((prev) => ({
      ...prev,
      [e.target.name]: e.target.value
    }));
  };

  const changeAccess = (type) => {
    setAccessType(type);
    setError('');
    setMessage('');
    setShowPassword(false);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (loginInFlight.current) return;
    loginInFlight.current = true;
    setLoading(true);
    setError('');
    setMessage('');

    let payload;

    if (accessType === 'student') {
      payload = {
        loginType: 'student',
        schoolCode: form.schoolCode.trim().toUpperCase(),
        studentId: form.studentId.trim().toUpperCase(),
        password: form.password
      };
    } else if (accessType === 'teacher') {
      payload = {
        loginType: 'teacher',
        schoolCode: form.schoolCode.trim().toUpperCase(),
        email: form.email.trim().toLowerCase(),
        password: form.password
      };
    } else {
      payload = {
        loginType: 'school_admin',
        email: form.email.trim().toLowerCase(),
        password: form.password
      };
    }

    try {
      const response = await fetchWithTimeout(`${API_URL}/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.message || 'Unable to sign in.');
      }

      if (!data.token || !data.user) {
        throw new Error('Invalid login response from server.');
      }

      localStorage.setItem('educoreToken', data.token);
      localStorage.setItem('educoreUser', JSON.stringify(data.user));

      onLogin(data.user);
    } catch (err) {
      setError(
        err.name === 'TimeoutError'
          ? 'Sign-in timed out. Check your connection and try again.'
          : err.name === 'TypeError'
            ? 'Could not reach EDUCORE. Check your connection and try again.'
            : err.message || 'Something went wrong. Try again.'
      );
    } finally {
      loginInFlight.current = false;
      setLoading(false);
    }
  };

  const resendVerification = async () => {
    if (resendInFlight.current) return;
    if (!form.email.trim()) {
      setMessage('Enter your administrator email first.');
      return;
    }

    resendInFlight.current = true;
    setResending(true);
    setMessage('');

    try {
      const response = await fetchWithTimeout(`${API_URL}/resend-verification`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: form.email.trim().toLowerCase()
        })
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.message || 'Unable to resend verification.');
      }

      setMessage(data.message || 'Verification request sent.');
    } catch (err) {
      setMessage(
        err.name === 'TimeoutError'
          ? 'The resend request timed out. Try again shortly.'
          : err.name === 'TypeError'
            ? 'Could not reach EDUCORE. Check your connection and try again.'
            : err.message
      );
    } finally {
      resendInFlight.current = false;
      setResending(false);
    }
  };

  const handleForgotPassword = () => {
    if (accessType === 'student') {
      setMessage('Please contact your school administrator to reset your password.');
    } else if (accessType === 'teacher') {
      setMessage('Please contact your school administrator to reset your password.');
    } else {
      setMessage('Password recovery is not available yet. Please contact EDUCORE support.');
    }
  };

  const isStudent = accessType === 'student';
  const isTeacher = accessType === 'teacher';
  const isAdmin = accessType === 'admin';

  return (
    <main className="auth-page">
      <div className="auth-glow auth-glow-orange" />
      <div className="auth-glow auth-glow-blue" />

      <section className="auth-container">
        <header className="auth-brand">
          <div className="auth-logo-mark">E</div>
          <div className="auth-brand-copy">
            <div className="auth-brand-name">
              EDU<span>CORE</span>
            </div>
            <div className="auth-tagline">LEARN <i /> TEACH <i /> GROW</div>
          </div>
        </header>

        <div className="auth-welcome">
          <div className="auth-welcome-accent" />
          <h1>
            Welcome <span>Back!</span>
          </h1>
          <p>Sign in to your EDUCORE account to continue your journey.</p>
        </div>

        <div className="auth-card">
          <div className="auth-access-selector" aria-label="Choose account type">
            {accessTypes.map((type) => (
              <button
                key={type.id}
                type="button"
                className={accessType === type.id ? 'active' : ''}
                onClick={() => changeAccess(type.id)}
                disabled={loading}
                aria-pressed={accessType === type.id}
              >
                {type.label}
              </button>
            ))}
          </div>

          <div className="auth-form-heading">
            <h2>
              {isStudent && 'Student Login'}
              {isTeacher && 'Teacher Login'}
              {isAdmin && 'School Administrator'}
            </h2>
            <p>
              {isStudent && 'Use the details provided by your school.'}
              {isTeacher && 'Sign in with your registered teacher account.'}
              {isAdmin && 'Access your school management dashboard.'}
            </p>
          </div>

          {(error || sessionMessage) && (
            <div className="auth-error" role="alert">
              {error || sessionMessage}
            </div>
          )}

          <form onSubmit={handleSubmit} className="auth-form">
            {(isStudent || isTeacher) && (
              <div className="auth-field">
                <label htmlFor="schoolCode">School Code</label>
                <div className="auth-input-wrap">
                  <span className="auth-field-icon" aria-hidden="true">
                    <svg viewBox="0 0 24 24">
                      <path d="M3 21h18M5 21V7l7-4 7 4v14M9 10h1m4 0h1m-6 4h1m4 0h1m-5 7v-4h4v4" />
                    </svg>
                  </span>
                  <input
                    id="schoolCode"
                    name="schoolCode"
                    placeholder="Enter your school code"
                    value={form.schoolCode}
                    onChange={updateField}
                    autoCapitalize="characters"
                    autoComplete="off"
                    required
                  />
                </div>
              </div>
            )}

            {isStudent && (
              <div className="auth-field">
                <label htmlFor="studentId">Student ID</label>
                <div className="auth-input-wrap">
                  <span className="auth-field-icon" aria-hidden="true">
                    <svg viewBox="0 0 24 24">
                      <circle cx="12" cy="8" r="4" />
                      <path d="M4 21a8 8 0 0 1 16 0" />
                    </svg>
                  </span>
                  <input
                    id="studentId"
                    name="studentId"
                    placeholder="Enter your Student ID"
                    value={form.studentId}
                    onChange={updateField}
                    autoCapitalize="characters"
                    autoComplete="username"
                    required
                  />
                </div>
              </div>
            )}

            {(isTeacher || isAdmin) && (
              <div className="auth-field">
                <label htmlFor="email">
                  {isTeacher ? 'Teacher Email' : 'Email Address'}
                </label>
                <div className="auth-input-wrap">
                  <span className="auth-field-icon" aria-hidden="true">
                    <svg viewBox="0 0 24 24">
                      <rect x="3" y="5" width="18" height="14" rx="3" />
                      <path d="m4 7 8 6 8-6" />
                    </svg>
                  </span>
                  <input
                    id="email"
                    name="email"
                    type="email"
                    placeholder="Enter your email address"
                    value={form.email}
                    onChange={updateField}
                    autoComplete="username"
                    required
                  />
                </div>
              </div>
            )}

            <div className="auth-field">
              <label htmlFor="password">Password</label>
              <div className="auth-input-wrap password-wrapper">
                <span className="auth-field-icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24">
                    <rect x="4" y="10" width="16" height="11" rx="2" />
                    <path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3" />
                  </svg>
                </span>
                <input
                  id="password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Enter your password"
                  value={form.password}
                  onChange={updateField}
                  autoComplete="current-password"
                  required
                />
                <button
                  type="button"
                  className="password-toggle"
                  onClick={() => setShowPassword((value) => !value)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? (
                    <svg viewBox="0 0 24 24">
                      <path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8" />
                      <path d="M9.9 5.2A10.8 10.8 0 0 1 12 5c5 0 8.5 4.5 9.5 7-.4 1-1.2 2.2-2.4 3.3M6.2 6.2C3.9 7.7 2.8 10 2.5 12c1 2.5 4.5 7 9.5 7 1.1 0 2.1-.2 3-.6" />
                    </svg>
                  ) : (
                    <svg viewBox="0 0 24 24">
                      <path d="M2.5 12S6 5 12 5s9.5 7 9.5 7-3.5 7-9.5 7-9.5-7-9.5-7Z" />
                      <circle cx="12" cy="12" r="3" />
                    </svg>
                  )}
                </button>
              </div>
            </div>

            <div className="auth-forgot-row">
              <button type="button" onClick={handleForgotPassword}>
                Forgot Password?
              </button>
            </div>

            <button
              type="submit"
              className="auth-submit"
              disabled={loading}
            >
              <span>{loading ? 'Signing in...' : 'Sign In'}</span>
              {!loading && <span className="auth-submit-arrow">→</span>}
            </button>
          </form>

          {isAdmin && (
            <button
              type="button"
              className="resend-verification"
              onClick={resendVerification}
              disabled={resending}
            >
              {resending ? 'Sending...' : 'Resend verification email'}
            </button>
          )}

          {message && (
            <p className="auth-message" role="status">{message}</p>
          )}

          <div className="auth-help">
            {isStudent && 'Forgot your Student ID? Contact your school.'}
            {isTeacher && 'Need an account? Contact your school administrator.'}
            {isAdmin && 'Having trouble signing in? Contact EDUCORE support.'}
          </div>
        </div>

        <div className="auth-register">
          <span>DON'T HAVE AN ACCOUNT?</span>
          <button type="button" onClick={onSchoolRegister}>
            Register Here <span>→</span>
          </button>
        </div>

        <div className="auth-school-art" aria-hidden="true">
          <svg viewBox="0 0 360 112" role="img">
            <path className="art-ground" d="M0 99 Q80 89 145 98 T360 96" />
            <path className="art-building" d="M104 97V43l76-29 76 29v54Z" />
            <path className="art-roof" d="m91 46 89-37 89 37" />
            <path className="art-door" d="M163 97V66a17 17 0 0 1 34 0v31" />
            <path className="art-window" d="M119 57h22v18h-22zM219 57h22v18h-22z" />
            <path className="art-window-cross" d="M130 57v18m-11-9h22m89-9v18m-11-9h22" />
            <path className="art-flag" d="M180 10V1m0 1 18 5-18 5" />
            <path className="art-book" d="M36 88q15-8 30 0v17q-15-8-30 0Zm30 0q15-8 30 0v17q-15-8-30 0Z" />
            <path className="art-book-line" d="M66 88v17" />
            <circle className="art-sun" cx="302" cy="29" r="13" />
            <path className="art-sun-ray" d="M302 8v-5m0 52v-5m21-21h5m-52 0h5m36-15 4-4m-37 37 4-4m29 0 4 4m-37-37 4 4" />
            <path className="art-star" d="m45 30 3 7 7 3-7 3-3 7-3-7-7-3 7-3Zm264 44 2 5 5 2-5 2-2 5-2-5-5-2 5-2Z" />
          </svg>
        </div>

        <footer className="auth-footer">
          © 2026 EDUCORE · Education made smarter.
        </footer>
      </section>
    </main>
  );
}

export default Auth;
