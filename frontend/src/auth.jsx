
import { useState } from 'react';
import './auth.css';

const API_URL = 'http://localhost:5000/api/auth';

function Auth({ onLogin, onSchoolRegister, sessionMessage = '' }) {
  const [isRegister, setIsRegister] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    password: '',
    role: 'student',
    invitationCode: ''
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [focusedField, setFocusedField] = useState('');

  const handleChange = (e) => {
    setForm(previous => ({
      ...previous,
      [e.target.name]: e.target.value
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const endpoint = isRegister ? 'register' : 'login';

      // IMPORTANT:
      // Login sends ONLY email and password.
      // The backend determines the user's actual role.
      const payload = isRegister
        ? {
            fullName: form.fullName.trim(),
            email: form.email.trim().toLowerCase(),
            password: form.password,
            role: form.role,
            invitationCode: form.invitationCode.trim()
          }
        : {
            email: form.email.trim().toLowerCase(),
            password: form.password
          };

      const response = await fetch(`${API_URL}/${endpoint}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || 'Unable to complete your request.');
      }

      if (!data.token || !data.user) {
        throw new Error('The server returned an incomplete login response.');
      }

      localStorage.setItem('educoreToken', data.token);
      localStorage.setItem('educoreUser', JSON.stringify(data.user));

      onLogin(data.user);

    } catch (err) {
      setError(err.message || 'Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const switchForm = () => {
    setIsRegister(previous => !previous);
    setError('');
    setShowPassword(false);

    setForm({
      fullName: '',
      email: '',
      password: '',
      role: 'student',
      invitationCode: ''
    });
  };

  return (
    <main
      className={`auth-page premium-auth${loading ? ' auth-is-loading' : ''}`}
      data-avatar-mood={focusedField === 'password' ? 'peek' : 'reading'}
    >

      <div className="auth-background" aria-hidden="true">
        <span className="auth-orb auth-orb-one" />
        <span className="auth-orb auth-orb-two" />
        <span className="auth-orb auth-orb-three" />
        <span className="auth-grid-pattern" />
        <span className="auth-light-trail auth-light-trail-one" />
        <span className="auth-light-trail auth-light-trail-two" />
      </div>

      <div className="auth-layout">
        <section className="auth-hero" aria-labelledby="auth-hero-heading">
          <header className="auth-brand premium-brand">
            <span className="auth-brand-mark" aria-hidden="true">E</span>
            <div>
              <h1>EDU<span>CORE</span></h1>
              <p>One community. A brighter future.</p>
            </div>
          </header>

          <div className="auth-hero-copy">
            <p className="auth-hero-kicker">
              <span className="auth-kicker-dot" />
              A brighter way to learn
            </p>
            <h2 id="auth-hero-heading">
              Discover<span>.</span><br />
              Learn<span>.</span> Achieve<span>.</span>
            </h2>
            <p className="auth-hero-description">
              Your school community, all in one place. Make every day a new
              opportunity to grow.
            </p>
          </div>

          <div className="auth-avatar-stage">
            <span className="auth-avatar-glow" />
            <span className="auth-avatar-orbit auth-avatar-orbit-one" />
            <span className="auth-avatar-orbit auth-avatar-orbit-two" />
            <span className="auth-avatar-ground" />

            <span className="auth-float-item auth-float-book" aria-hidden="true">
              <svg viewBox="0 0 64 54">
                <path d="M5 10c10-4 19-2 27 4v33c-8-6-17-8-27-4z" fill="#fff" />
                <path d="M59 10c-10-4-19-2-27 4v33c8-6 17-8 27-4z" fill="#eaf7fd" />
                <path d="M5 10c10-4 19-2 27 4v33c-8-6-17-8-27-4z" fill="none" stroke="#f08a32" strokeWidth="2" />
                <path d="M59 10c-10-4-19-2-27 4v33c8-6 17-8 27-4z" fill="none" stroke="#78b8d3" strokeWidth="2" />
                <path d="M12 19c6-2 11-1 15 2M12 25c6-2 11-1 15 2M52 19c-6-2-11-1-15 2M52 25c-6-2-11-1-15 2" fill="none" stroke="#bed2df" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </span>
            <span className="auth-float-item auth-float-cap" aria-hidden="true">
              <svg viewBox="0 0 66 50">
                <path d="m4 18 29-13 29 13-29 13z" fill="#86c8e2" />
                <path d="M15 24v11c10 8 24 8 35 0V24L33 32z" fill="#ff9b45" />
                <path d="M59 19v15" stroke="#df790e" strokeWidth="3" strokeLinecap="round" />
                <circle cx="59" cy="36" r="3" fill="#df790e" />
              </svg>
            </span>
            <span className="auth-float-item auth-float-pencil" aria-hidden="true">
              <svg viewBox="0 0 24 100">
                <path d="M6 17h12v64H6z" fill="#ffab51" />
                <path d="M6 17h12v8H6z" fill="#e97916" />
                <path d="m6 81 6 15 6-15z" fill="#f3d9b8" />
                <path d="m10 91 2 5 2-5z" fill="#47566a" />
                <path d="M8 32h8M8 40h8" stroke="#fff0dc" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </span>
            <span className="auth-float-item auth-float-math" aria-hidden="true">+</span>
            <span className="auth-float-item auth-float-pi" aria-hidden="true">π</span>
            <span className="auth-float-item auth-float-star auth-star-one" aria-hidden="true">✦</span>
            <span className="auth-float-item auth-float-star auth-star-two" aria-hidden="true">✧</span>
            <span className="auth-float-item auth-float-plane" aria-hidden="true">
              <svg viewBox="0 0 60 44">
                <path d="m4 20 51-16-18 36-9-15z" fill="#fff" stroke="#79b8d2" strokeWidth="2" strokeLinejoin="round" />
                <path d="m28 25 27-21-18 36z" fill="#dff3fa" />
                <path d="M4 20 37 25" stroke="#79b8d2" strokeWidth="2" />
              </svg>
            </span>

            <svg
              className="auth-reading-avatar"
              viewBox="0 0 520 500"
              role="img"
              aria-label="A student sitting comfortably and reading an open book"
            >
              <defs>
                <linearGradient id="avatar-skin" x1="0" x2="1" y1="0" y2="1">
                  <stop offset="0" stopColor="#f4c49c" />
                  <stop offset="1" stopColor="#dc9b70" />
                </linearGradient>
                <linearGradient id="avatar-shirt" x1="0" x2="1" y1="0" y2="1">
                  <stop offset="0" stopColor="#7bc4dd" />
                  <stop offset="1" stopColor="#4699bd" />
                </linearGradient>
                <linearGradient id="avatar-pants" x1="0" x2="1" y1="0" y2="1">
                  <stop offset="0" stopColor="#344c66" />
                  <stop offset="1" stopColor="#24374f" />
                </linearGradient>
                <linearGradient id="avatar-page" x1="0" x2="1" y1="0" y2="1">
                  <stop offset="0" stopColor="#fffefa" />
                  <stop offset="1" stopColor="#e9f4f7" />
                </linearGradient>
                <filter id="avatar-shadow" x="-30%" y="-30%" width="160%" height="170%">
                  <feDropShadow dx="0" dy="13" stdDeviation="11" floodColor="#4a7184" floodOpacity=".16" />
                </filter>
              </defs>
              <ellipse cx="263" cy="450" rx="145" ry="22" fill="#6ba6bd" opacity=".12" />
              <g className="avatar-body" filter="url(#avatar-shadow)">
                <path d="M208 339c-37 12-61 42-69 76-5 20 8 34 31 35l92-1c18-1 25-16 15-30l-43-61z" fill="url(#avatar-pants)" />
                <path d="M290 346c37 4 71 27 89 56 13 20 3 39-21 43l-79 7c-24 2-38-11-35-31l13-55z" fill="url(#avatar-pants)" />
                <path d="M146 432c-13 7-22 17-21 26 1 8 10 12 23 12h92c13-2 18-11 10-19l-15-13zM317 437c-9 10-12 21-7 28 4 6 12 8 23 6l69-8c12-2 17-10 10-17l-15-12z" fill="#f6f7f5" />
                <path d="M204 257c-22 4-41 24-44 51l-5 58c-2 26 14 42 39 45l84 11c29 4 52-14 54-42l4-60c2-29-16-49-43-54l-42-9z" fill="url(#avatar-shirt)" />
                <path d="M244 262c6 20 30 25 44 6l-6-27-38-3z" fill="url(#avatar-skin)" />
                <path d="M204 273c-22 9-40 28-43 50l-7 47c-2 13 4 23 15 25 10 2 17-5 20-17l12-48 24-24zM302 276c18 9 31 24 36 44l9 36c3 12-2 21-12 23-10 2-17-4-20-15l-12-35-22-20z" fill="url(#avatar-shirt)" />
                <g className="avatar-head">
                  <path d="M201 127c7-37 36-61 76-59 42 2 67 34 63 77l-5 54c-4 39-32 64-71 61-40-4-63-35-59-76z" fill="url(#avatar-skin)" />
                  <path d="M198 154c-11-37-4-76 25-97 26-19 71-18 96 4 23 20 30 51 24 82-8-12-14-23-18-39-22 8-51 9-78 3-9 18-25 34-49 47z" fill="#374b62" />
                  <path d="M198 132c-17 1-24 16-18 34 5 13 14 20 26 18zM337 129c17-2 25 12 21 29-3 14-12 23-23 23z" fill="url(#avatar-skin)" />
                  <ellipse cx="221" cy="169" rx="6" ry="8" fill="#fff" />
                  <ellipse cx="296" cy="169" rx="6" ry="8" fill="#fff" />
                  <g className="avatar-eyes">
                    <ellipse className="avatar-pupil" cx="222" cy="171" rx="2.8" ry="4.3" fill="#34485c" />
                    <ellipse className="avatar-pupil" cx="297" cy="171" rx="2.8" ry="4.3" fill="#34485c" />
                  </g>
                  <path className="avatar-blink" d="M214 170q8 8 15 0M289 170q8 8 15 0" fill="none" stroke="#795b4b" strokeWidth="2.3" strokeLinecap="round" />
                  <path d="M212 156q9-6 18-1M287 155q9-5 18 1" fill="none" stroke="#4b4546" strokeWidth="3" strokeLinecap="round" />
                  <path d="M255 177q-3 13 3 15" fill="none" stroke="#bf8064" strokeWidth="2" strokeLinecap="round" />
                  <path d="M246 207q12 9 25 0" fill="none" stroke="#9c554e" strokeWidth="2.5" strokeLinecap="round" />
                  <ellipse cx="211" cy="192" rx="10" ry="5" fill="#e98e7d" opacity=".32" />
                  <ellipse cx="308" cy="192" rx="10" ry="5" fill="#e98e7d" opacity=".32" />
                </g>
                <g className="avatar-book">
                  <path d="M178 319c37-21 76-18 100 1v95c-26-21-63-21-100-3z" fill="#f5a14a" />
                  <path d="M278 320c27-19 65-21 101-3v94c-38-17-74-17-101 4z" fill="#78bfd6" />
                  <path d="M185 311c32-18 67-15 94 3v91c-28-18-59-20-94-4z" fill="url(#avatar-page)" stroke="#d7e5e9" strokeWidth="2" />
                  <path className="avatar-page-turn" d="M279 314c28-18 62-20 93-4v91c-32-14-64-12-93 4z" fill="url(#avatar-page)" stroke="#d7e5e9" strokeWidth="2" />
                  <path d="M196 329c19-7 39-6 56 2M196 340c19-7 39-6 56 2M196 351c19-7 39-6 56 2M362 328c-18-7-39-6-56 2M362 340c-18-7-39-6-56 2M362 351c-18-7-39-6-56 2" fill="none" stroke="#b8d0d9" strokeWidth="2" strokeLinecap="round" />
                  <path d="M279 313v98" stroke="#e2a261" strokeWidth="2" />
                </g>
                <path className="avatar-hand avatar-hand-left" d="M196 306c-11 2-16 12-12 21l10 14c5 7 14 7 19 1l5-8z" fill="url(#avatar-skin)" />
                <path className="avatar-hand avatar-hand-right" d="M349 308c11 1 16 11 12 20l-9 13c-5 7-14 7-19 1l-6-8z" fill="url(#avatar-skin)" />
              </g>
            </svg>
          </div>

          <div className="auth-feature-row" aria-label="EDUCORE features">
            <span><i className="feature-spark" /> Smart learning</span>
            <span><i className="feature-network" /> Connected schools</span>
            <span><i className="feature-book" /> Better education</span>
          </div>
        </section>

      <section
        className={`auth-card premium-auth-card ${
          isRegister ? 'auth-card-register' : ''
        }`}
        key={isRegister ? 'register' : 'login'}
        aria-label={isRegister ? 'Create account' : 'Sign in'}
      >

        <div className="auth-card-top">
          <div className="auth-icon">
            {isRegister ? '✦' : '↗'}
          </div>

          <span className="auth-eyebrow">
            {isRegister ? 'JOIN YOUR SCHOOL' : 'WELCOME BACK'}
          </span>
        </div>

        <h2>
          {isRegister ? 'Create your account' : 'Your learning journey continues.'}
        </h2>

        <p className="auth-subtitle">
          {isRegister
            ? 'Enter your school invitation details to get started.'
            : 'Sign in with your registered email and password. School proprietors can use their original administrator account.'}
        </p>

        {(error || (!isRegister && sessionMessage)) && (
          <div className="auth-error" role="alert" aria-live="polite">
            <span>!</span>
            {error || sessionMessage}
          </div>
        )}

        <form onSubmit={handleSubmit} className="premium-auth-form">

          {isRegister && (
            <>
              <div className="auth-field">
                <label htmlFor="auth-full-name">Full name</label>
                <input
                  id="auth-full-name"
                  type="text"
                  name="fullName"
                  placeholder="Enter your full name"
                  value={form.fullName}
                  onChange={handleChange}
                  autoComplete="name"
                  required
                />
              </div>

              <div className="auth-field">
                <label htmlFor="auth-role">Account type</label>
                <select
                  id="auth-role"
                  name="role"
                  value={form.role}
                  onChange={handleChange}
                  required
                >
                  <option value="student">Student</option>
                  <option value="teacher">Teacher</option>
                </select>
              </div>

              <div className="auth-field">
                <label htmlFor="auth-invitation-code">
                  School invitation code
                </label>
                <input
                  id="auth-invitation-code"
                  type="text"
                  name="invitationCode"
                  placeholder="Enter your invitation code"
                  value={form.invitationCode}
                  onChange={handleChange}
                  required
                />
              </div>
            </>
          )}

          <div className="auth-field">
            <label htmlFor="auth-email">Email address</label>
            <input
              id="auth-email"
              type="email"
              name="email"
              placeholder="you@example.com"
              value={form.email}
              onChange={handleChange}
              autoComplete="email"
              onFocus={() => setFocusedField('email')}
              onBlur={() => setFocusedField('')}
              required
            />
          </div>

          <div className="auth-field">
            <label htmlFor="auth-password">Password</label>

            <div className="auth-password-field">
              <input
                id="auth-password"
                type={showPassword ? 'text' : 'password'}
                name="password"
                placeholder={isRegister ? 'At least 8 characters' : 'Enter your password'}
                value={form.password}
                onChange={handleChange}
                onFocus={() => setFocusedField('password')}
                onBlur={() => setFocusedField('')}
                minLength={isRegister ? 8 : undefined}
                autoComplete={isRegister ? 'new-password' : 'current-password'}
                required
              />

              <button
                className="auth-password-toggle"
                type="button"
                onClick={() => setShowPassword(previous => !previous)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </div>
          </div>

          <button
            className="premium-auth-submit"
            type="submit"
            disabled={loading}
          >
            {loading ? (
              <>
                <span className="auth-spinner" aria-hidden="true" />
                <span role="status">{isRegister ? 'Creating your account...' : 'Signing you in...'}</span>
              </>
            ) : (
              <>
                {isRegister ? 'Create Account' : 'Sign In'}
                <span className="auth-button-arrow" aria-hidden="true">→</span>
              </>
            )}
          </button>

        </form>

        <div className="auth-switch premium-auth-switch">
          <span>
            {isRegister ? 'Already have an account?' : 'New student or teacher?'}
          </span>

          <button
            type="button"
            onClick={switchForm}
            disabled={loading}
          >
            {isRegister ? 'Sign in' : 'Register here'}
          </button>
        </div>

        {!isRegister && (
          <div className="school-register-link premium-school-link">
            <div className="school-link-divider">
              <span>FOR SCHOOLS</span>
            </div>

            <p>Opening your school on EDUCORE for the first time?</p>

            <button
              type="button"
              onClick={onSchoolRegister}
              disabled={loading}
            >
              Register your school <span>→</span>
            </button>
          </div>
        )}

      </section>

      <footer className="auth-footer premium-auth-footer">
        <span>© 2026 EDUCORE</span>
        <span>Education made smarter.</span>
      </footer>
      </div>

    </main>
  );
}

export default Auth;
