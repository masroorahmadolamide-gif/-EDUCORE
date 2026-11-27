
import { useState } from 'react';
import './SchoolRegister.css';

function SchoolRegister({ onRegistered, onBack }) {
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
        throw new Error(data.message || 'Registration failed.');
      }

      const authenticatedUser = {
        ...data.user,
        schoolInfo: data.school || null
      };

      localStorage.setItem('educoreToken', data.token);
      localStorage.setItem('educoreUser', JSON.stringify(authenticatedUser));

      onRegistered(authenticatedUser);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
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
          For first-time school registration only. Already registered schools can log in without creating another school.
        </p>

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
              placeholder="Create password (minimum 8 characters)"
              value={form.adminPassword}
              onChange={handleChange}
              minLength={8}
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
