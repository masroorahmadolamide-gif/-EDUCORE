
import { useState, useRef } from 'react';
import API_BASE_URL, { fetchWithTimeout } from './api';
import './SchoolRegister.css';

function SchoolRegister({ onBack }) {
  const [step, setStep] = useState(1);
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
  const [registrationNeedsConfirmation, setRegistrationNeedsConfirmation] = useState(false);
  const [resending, setResending] = useState(false);
  const [resendMessage, setResendMessage] = useState('');
  const formRef = useRef(null);
  const submissionInFlight = useRef(false);
  const resendInFlight = useRef(false);

  const handleChange = (event) => {
    const { name, value } = event.target;

    setForm(previous => ({
      ...previous,
      [name]: name === 'schoolCode' ? value.toUpperCase() : value
    }));

    setError('');
  };

  const continueToAdministrator = () => {
    if (!formRef.current?.reportValidity()) return;
    setError('');
    setStep(2);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const returnToSchoolDetails = () => {
    setError('');
    setStep(1);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (submissionInFlight.current) return;

    if (step === 1) {
      continueToAdministrator();
      return;
    }

    if (!formRef.current?.reportValidity()) return;

    submissionInFlight.current = true;
    setLoading(true);
    setError('');
    setSuccess('');
    setResendMessage('');
    let responseReceived = false;

    try {
      const response = await fetchWithTimeout(`${API_BASE_URL}/schools/register`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          ...form,
          schoolName: form.schoolName.trim(),
          schoolCode: form.schoolCode.trim(),
          email: form.email.trim().toLowerCase(),
          phone: form.phone.trim(),
          address: form.address.trim(),
          adminName: form.adminName.trim(),
          adminEmail: form.adminEmail.trim().toLowerCase()
        })
      });
      responseReceived = true;

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        if (
          response.status === 503 &&
          data.message?.toLowerCase().includes('registration is pending')
        ) {
          setRegistrationPending(true);
          setRegistrationNeedsConfirmation(false);
          setForm(previous => ({ ...previous, adminPassword: '' }));
        }

        throw new Error(data.message || 'School registration failed. Please try again.');
      }

      setRegistrationPending(true);
      setRegistrationNeedsConfirmation(false);
      setForm(previous => ({ ...previous, adminPassword: '' }));
      setSuccess(
        data.message ||
        'Your school registration has been submitted. Please verify your email address.'
      );
    } catch (err) {
      if (
        !responseReceived &&
        (err.name === 'TimeoutError' || err.name === 'TypeError')
      ) {
        setRegistrationPending(true);
        setRegistrationNeedsConfirmation(true);
        setForm(previous => ({ ...previous, adminPassword: '' }));
        setSuccess(
          'We could not confirm whether your registration was received. Do not register again; use resend verification below or sign in and request a resend.'
        );
        setError('');
      } else {
        setError(
          err.name === 'TimeoutError'
            ? 'Registration timed out before the server responded.'
            : err.name === 'TypeError'
              ? 'Could not reach EDUCORE. Check your connection and try again.'
              : err.message || 'Something went wrong. Please try again.'
        );
      }
    } finally {
      submissionInFlight.current = false;
      setLoading(false);
    }
  };

  const resendVerification = async () => {
    if (resendInFlight.current) return;
    if (!form.adminEmail.trim()) {
      setResendMessage('Your administrator email address is missing.');
      return;
    }

    resendInFlight.current = true;
    setResending(true);
    setResendMessage('');

    try {
      const response = await fetchWithTimeout(`${API_BASE_URL}/auth/resend-verification`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: form.adminEmail.trim().toLowerCase()
        })
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(
          data.message || 'Could not resend verification instructions.'
        );
      }

      setResendMessage(
        data.message || 'Verification instructions have been sent.'
      );
    } catch (err) {
      setResendMessage(
        err.name === 'TimeoutError'
          ? 'The resend request timed out. Try again shortly.'
          : err.name === 'TypeError'
            ? 'Could not reach EDUCORE. Check your connection and try again.'
            : err.message || 'Could not resend verification instructions.'
      );
    } finally {
      resendInFlight.current = false;
      setResending(false);
    }
  };

  if (registrationPending) {
    return (
      <main className="school-register-page">
        <div className="school-register-glow school-register-glow-one" />
        <div className="school-register-glow school-register-glow-two" />

        <section className="school-register-card school-register-pending-card">
          <img
            className="school-register-logo"
            src="/educore-logo.jpg"
            alt="EduCore School Management System"
          />

          <div className="school-register-success-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none">
              <path
                d="M5 12.5L9.5 17L19 7"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>

          <span className="school-register-eyebrow">
            {registrationNeedsConfirmation
              ? 'REGISTRATION STATUS NOT CONFIRMED'
              : 'REGISTRATION SUBMITTED'}
          </span>
          <h1>{registrationNeedsConfirmation ? 'Check registration status' : 'Check your inbox'}</h1>
          <p className="school-register-subtitle">
            {success || error || 'Your registration is awaiting email verification.'}
          </p>

          <div className="school-register-email-panel">
            <span className="school-register-email-icon" aria-hidden="true">
              @
            </span>
            <div>
              <strong>Administrator email</strong>
              <p>{form.adminEmail}</p>
            </div>
          </div>

          <p className="school-register-helper">
            {registrationNeedsConfirmation
              ? 'Use resend verification to recover a pending registration. If no registration exists yet, the resend request will not create one.'
              : 'Check your inbox and spam folder for the verification email. Your account cannot sign in until the required verification is complete.'}
          </p>

          <button
            type="button"
            className="school-register-primary"
            onClick={resendVerification}
            disabled={resending}
          >
            {resending ? (
              <>
                <span className="school-register-spinner" />
                Sending verification...
              </>
            ) : (
              'Resend verification email'
            )}
          </button>

          {registrationNeedsConfirmation && (
            <button
              type="button"
              className="school-register-secondary"
              onClick={() => {
                setRegistrationPending(false);
                setRegistrationNeedsConfirmation(false);
                setSuccess('');
                setError('If the first request completed, the server will recover the matching pending registration without creating duplicates.');
                setStep(2);
              }}
            >
              Return and safely retry registration
            </button>
          )}

          {resendMessage && (
            <p className="school-register-feedback" role="status">
              {resendMessage}
            </p>
          )}

          <button
            type="button"
            className="school-register-text-button"
            onClick={onBack}
          >
            Back to sign in
          </button>
        </section>
      </main>
    );
  }

  return (
    <main className="school-register-page">
      <div className="school-register-glow school-register-glow-one" />
      <div className="school-register-glow school-register-glow-two" />

      <section className="school-register-card">
        <header className="school-register-header">
          <img
            className="school-register-logo"
            src="/educore-logo.jpg"
            alt="EduCore School Management System"
          />
          <span className="school-register-eyebrow">
            SCHOOL PARTNER REGISTRATION
          </span>
          <h1>Bring your school <span>to the future.</span></h1>
          <p className="school-register-subtitle">
            Create your school's EDUCORE account and bring learning,
            communication and school management together.
          </p>
        </header>

        <div className="school-register-progress">
          <div className="school-register-progress-track">
            <div
              className={`school-register-progress-fill ${step === 2 ? 'step-two' : ''}`}
            />
          </div>

          <div className="school-register-steps">
            <div className={`school-register-step ${step === 1 ? 'active' : 'complete'}`}>
              <span className="school-register-step-number">
                {step === 2 ? '✓' : '01'}
              </span>
              <div>
                <strong>School details</strong>
                <small>About your institution</small>
              </div>
            </div>

            <div className={`school-register-step ${step === 2 ? 'active' : ''}`}>
              <span className="school-register-step-number">02</span>
              <div>
                <strong>Administrator</strong>
                <small>Your account details</small>
              </div>
            </div>
          </div>
        </div>

        <form ref={formRef} onSubmit={handleSubmit} noValidate={false}>
          {step === 1 ? (
            <div className="school-register-form-section">
              <div className="school-register-section-heading">
                <span className="school-register-section-icon">01</span>
                <div>
                  <h2>Tell us about your school</h2>
                  <p>Enter the official details of your institution.</p>
                </div>
              </div>

              <div className="school-register-field">
                <label htmlFor="schoolName">School name <span>*</span></label>
                <input
                  id="schoolName"
                  name="schoolName"
                  placeholder="e.g. ADMC International School"
                  value={form.schoolName}
                  onChange={handleChange}
                  autoComplete="organization"
                  maxLength={120}
                  required
                />
              </div>

              <div className="school-register-field">
                <label htmlFor="schoolCode">Unique school code <span>*</span></label>
                <input
                  id="schoolCode"
                  name="schoolCode"
                  placeholder="e.g. ADMC2026"
                  value={form.schoolCode}
                  onChange={handleChange}
                  autoComplete="off"
                  maxLength={30}
                  required
                />
                <small>
                  This code identifies your school on EDUCORE. Choose it carefully.
                </small>
              </div>

              <div className="school-register-field">
                <label htmlFor="schoolEmail">Official school email <span>*</span></label>
                <input
                  id="schoolEmail"
                  type="email"
                  name="email"
                  placeholder="school@example.com"
                  value={form.email}
                  onChange={handleChange}
                  autoComplete="email"
                  required
                />
              </div>

              <div className="school-register-field-row">
                <div className="school-register-field">
                  <label htmlFor="schoolPhone">Phone number</label>
                  <input
                    id="schoolPhone"
                    type="tel"
                    name="phone"
                    placeholder="+234..."
                    value={form.phone}
                    onChange={handleChange}
                    autoComplete="tel"
                  />
                </div>

                <div className="school-register-field">
                  <label htmlFor="schoolAddress">School address</label>
                  <input
                    id="schoolAddress"
                    name="address"
                    placeholder="City or full address"
                    value={form.address}
                    onChange={handleChange}
                    autoComplete="street-address"
                  />
                </div>
              </div>

              <div className="school-register-info">
                <span aria-hidden="true">i</span>
                <p>
                  Use your school's official information. These details will
                  be associated with your school's EDUCORE account.
                </p>
              </div>
            </div>
          ) : (
            <div className="school-register-form-section">
              <div className="school-register-section-heading">
                <span className="school-register-section-icon">02</span>
                <div>
                  <h2>Create your administrator account</h2>
                  <p>This person will manage the school's EDUCORE account.</p>
                </div>
              </div>

              <div className="school-register-field">
                <label htmlFor="adminName">Administrator full name <span>*</span></label>
                <input
                  id="adminName"
                  name="adminName"
                  placeholder="Enter your full name"
                  value={form.adminName}
                  onChange={handleChange}
                  autoComplete="name"
                  maxLength={100}
                  required
                />
              </div>

              <div className="school-register-field">
                <label htmlFor="adminEmail">Administrator email <span>*</span></label>
                <input
                  id="adminEmail"
                  type="email"
                  name="adminEmail"
                  placeholder="you@example.com"
                  value={form.adminEmail}
                  onChange={handleChange}
                  autoComplete="email"
                  required
                />
                <small>
                  Verification instructions will be sent to this address.
                </small>
              </div>

              <div className="school-register-field">
                <label htmlFor="adminPassword">Create password <span>*</span></label>

                <div className="school-register-password">
                  <input
                    id="adminPassword"
                    type={showPassword ? 'text' : 'password'}
                    name="adminPassword"
                    placeholder="At least 8 characters"
                    value={form.adminPassword}
                    onChange={handleChange}
                    minLength={8}
                    maxLength={72}
                    autoComplete="new-password"
                    required
                  />

                  <button
                    type="button"
                    className="school-register-password-toggle"
                    onClick={() => setShowPassword(value => !value)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showPassword}
                  >
                    {showPassword ? 'Hide' : 'Show'}
                  </button>
                </div>

                <small>
                  Use at least 8 characters. Avoid using a password you use elsewhere.
                </small>
              </div>

              <div className="school-register-account-summary">
                <span className="school-register-summary-mark">✓</span>
                <div>
                  <strong>School information saved in this form</strong>
                  <p>{form.schoolName} · {form.schoolCode}</p>
                </div>
              </div>
            </div>
          )}

          {error && (
            <div className="school-register-error" role="alert">
              {error}
            </div>
          )}

          <div className="school-register-form-actions">
            {step === 2 && (
              <button
                type="button"
                className="school-register-secondary"
                onClick={returnToSchoolDetails}
                disabled={loading}
              >
                Back
              </button>
            )}

            <button
              type={step === 1 ? 'button' : 'submit'}
              className="school-register-primary"
              onClick={step === 1 ? continueToAdministrator : undefined}
              disabled={loading}
            >
              {loading ? (
                <>
                  <span className="school-register-spinner" />
                  Creating account...
                </>
              ) : step === 1 ? (
                <>Continue <span aria-hidden="true">→</span></>
              ) : (
                <>Register my school <span aria-hidden="true">→</span></>
              )}
            </button>
          </div>
        </form>

        <div className="school-register-footer">
          <span>Already have an account?</span>
          <button type="button" onClick={onBack}>
            Sign in
          </button>
        </div>

        <div className="school-register-security">
          <span aria-hidden="true">◆</span>
          Your registration details are submitted securely.
        </div>
      </section>

      <footer className="school-register-page-footer">
        Powered by <strong>EDUCORE</strong>
        <span>·</span>
        Education, connected.
      </footer>
    </main>
  );
}

export default SchoolRegister;

