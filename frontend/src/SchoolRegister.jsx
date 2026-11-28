
import { useState } from 'react';
import './SchoolRegister.css';

function SchoolRegister({ onBack }) {
  const [showPassword, setShowPassword] = useState(false);
  const [form, setForm] = useState({
    schoolName: '',
    schoolCode: '',
    email: '',
    phone: '',
    address: '',
    adminName: '',
    adminEmail: '',
    adminPassword: ''
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [registrationPending, setRegistrationPending] = useState(false);
  const [resending, setResending] = useState(false);
  const [resendMessage, setResendMessage] = useState('');

  const handleChange = (e) => {
    setForm({
      ...form,
      [e.target.name]: e.target.value
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    setSuccess('');
    setResendMessage('');

    try {
      const response = await fetch(
        'http://localhost:5000/api/schools/register',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(form)
        }
      );

      const data = await response.json();

      if (!response.ok) {
        if (
          response.status === 503 &&
          data.message?.toLowerCase().includes('registration is pending')
        ) {
          setRegistrationPending(true);
          setForm(previous => ({ ...previous, adminPassword: '' }));
        }
        throw new Error(data.message || 'Registration failed.');
      }

      setRegistrationPending(true);
      setForm(previous => ({ ...previous, adminPassword: '' }));
      setSuccess(data.message);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const resendVerification = async () => {
    setResending(true);
    setResendMessage('');

    try {
      const response = await fetch(
        'http://localhost:5000/api/auth/resend-verification',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: form.adminEmail.trim().toLowerCase()
          })
        }
      );
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || 'Could not resend verification instructions.');
      }

      setResendMessage(data.message);
    } catch (err) {
      setResendMessage(err.message || 'Could not resend verification instructions.');
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="school-register-page">
      <span className="auth-orb auth-orb-one" aria-hidden="true" />
      <span className="auth-orb auth-orb-two" aria-hidden="true" />
      <div className="school-register-card">
        <span className="auth-brand-mark" aria-hidden="true">E</span>
        <div className="school-register-brand">EDUCORE</div>

        <h1>Register your school</h1>
        <p className="school-register-subtitle">
          For first-time school registration only. The administrator and school email addresses must be verified before the account can sign in.
        </p>

        {registrationPending ? (
          <div className="school-register-pending" role="status">
            <p>{success || error}</p>
            <p>Check the administrator and school email inboxes, including spam folders.</p>
            {resendMessage && <p aria-live="polite">{resendMessage}</p>}
            <button
              type="button"
              onClick={resendVerification}
              disabled={resending}
            >
              {resending ? 'Sending...' : 'Resend verification email'}
            </button>
          </div>
        ) : (
        <form onSubmit={handleSubmit}>
          <h3>School information</h3>

          <input
            aria-label="School name"
            name="schoolName"
            placeholder="School name"
            value={form.schoolName}
            onChange={handleChange}
            required
          />

          <input
            aria-label="Unique school code"
            name="schoolCode"
            placeholder="Unique school code"
            value={form.schoolCode}
            onChange={handleChange}
            required
          />

          <input
            aria-label="School email"
            type="email"
            name="email"
            placeholder="School email"
            value={form.email}
            onChange={handleChange}
            required
          />

          <input
            aria-label="Phone number"
            name="phone"
            placeholder="Phone number"
            value={form.phone}
            onChange={handleChange}
          />

          <input
            aria-label="School address"
            name="address"
            placeholder="School address"
            value={form.address}
            onChange={handleChange}
          />

          <h3>School administrator</h3>

          <input
            aria-label="Administrator full name"
            name="adminName"
            placeholder="Administrator full name"
            value={form.adminName}
            onChange={handleChange}
            required
          />

          <input
            aria-label="Administrator email"
            type="email"
            name="adminEmail"
            placeholder="Administrator email"
            value={form.adminEmail}
            onChange={handleChange}
            required
          />

          <div className="school-register-password">
            <input
              aria-label="Administrator password"
              type={showPassword ? 'text' : 'password'}
              name="adminPassword"
              placeholder="Create password (8+ characters, up to 72 bytes)"
              value={form.adminPassword}
              onChange={handleChange}
              minLength={8}
              maxLength={72}
              autoComplete="new-password"
              required
            />
            <button
              type="button"
              className="auth-password-toggle"
              onClick={() => setShowPassword(previous => !previous)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              aria-pressed={showPassword}
            >
              {showPassword ? 'Hide' : 'Show'}
            </button>
          </div>

          {error && (
            <div className="school-register-error" role="alert" aria-live="polite">
              {error}
            </div>
          )}

          <button type="submit" disabled={loading}>
            {loading ? (
              <>
                <span className="auth-spinner" aria-hidden="true" />
                Registering...
              </>
            ) : 'Register School'}
          </button>
        </form>
        )}

        <button
          type="button"
          className="school-back-button"
          onClick={onBack}
        >
          Already registered? Login
        </button>
      </div>
    </div>
  );
}

export default SchoolRegister;
