
import Feed from './feed.jsx';
import { useState } from 'react';
import API_BASE_URL from './api';
import './schoolAdminDashboard.css';

const API_URL = `${API_BASE_URL}/invitations`;

function SchoolAdminDashboard({ user, onLogout, onSessionExpired }) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [maxUses, setMaxUses] = useState(1);
  const [expiresInDays, setExpiresInDays] = useState(7);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [invitation, setInvitation] = useState(null);
  const [redeemCode, setRedeemCode] = useState('');
  const [subscriptionLoading, setSubscriptionLoading] = useState(false);
  const [subscriptionMessage, setSubscriptionMessage] = useState('');
  const [studentForm, setStudentForm] = useState({
    fullName: '',
    email: '',
    className: '',
    homeAddress: ''
  });
  const [photo, setPhoto] = useState(null);
  const [studentResult, setStudentResult] = useState(null);

  const generateCode = async (e) => {
    e.preventDefault();

    setLoading(true);
    setError('');
    setSuccess('');
    setInvitation(null);

    try {
      const token = localStorage.getItem('educoreToken');

      const response = await fetch(`${API_URL}/generate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          allowedRole: 'teacher',
          maxUses: Number(maxUses),
          expiresInDays: Number(expiresInDays)
        })
      });

      if (response.status === 401) {
        onSessionExpired?.();
        throw new Error('Your session has expired. Please log in again.');
      }

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || 'Could not generate invitation.');
      }

      setInvitation(data.invitation);
      setSuccess('Invitation code generated successfully!');

    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const copyCode = async () => {
    if (!invitation?.code) return;

    try {
      await navigator.clipboard.writeText(invitation.code);
      setSuccess('Invitation code copied!');
    } catch {
      setError('Copy failed. Please select and copy the code manually.');
    }
  };

  const redeemSubscription = async (event) => {
    event.preventDefault();
    setSubscriptionLoading(true);
    setError('');
    setSubscriptionMessage('');
    try {
      const token = localStorage.getItem('educoreToken');
      const response = await fetch(`${API_BASE_URL}/schools/subscription/redeem`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ code: redeemCode })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || 'Could not redeem this code.');
      setSubscriptionMessage(data.message);
      window.location.reload();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubscriptionLoading(false);
    }
  };

  const createStudent = async (event) => {
    event.preventDefault();
    setLoading(true);
    setError('');
    setSuccess('');
    setStudentResult(null);
    try {
      const token = localStorage.getItem('educoreToken');
      const body = new FormData();
      body.append('fullName', studentForm.fullName);
      body.append('email', studentForm.email);
      body.append('className', studentForm.className);
      body.append('homeAddress', studentForm.homeAddress);
      if (photo) body.append('photo', photo);
      const response = await fetch(`${API_BASE_URL}/schools/students`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || 'Could not provision student.');
      setStudentResult(data.student);
      setSuccess('Student account created successfully.');
      setStudentForm({ fullName: '', email: '', className: '', homeAddress: '' });
      setPhoto(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const applicationStatus = user?.schoolInfo?.applicationStatus || 'Approved';
  const subscriptionStatus = user?.schoolInfo?.subscriptionStatus || 'inactive';

  if (applicationStatus === 'Pending') {
    return (
      <main className="school-register-page">
        <section className="school-register-card school-register-pending-card">
          <img className="school-register-logo" src="/educore-logo.jpg" alt="EDUCORE" />
          <span className="school-register-eyebrow">APPLICATION UNDER REVIEW</span>
          <h1>We are reviewing your school</h1>
          <p className="school-register-subtitle">
            Your application has been submitted successfully. Review normally takes approximately 1–24 hours.
          </p>
          <button type="button" className="school-register-primary" onClick={onLogout}>Back to sign in</button>
        </section>
      </main>
    );
  }

  if (applicationStatus === 'Approved' && !['active'].includes(subscriptionStatus)) {
    const expired = subscriptionStatus === 'expired';
    return (
      <main className="school-register-page">
        <section className="school-register-card school-register-pending-card">
          <img className="school-register-logo" src="/educore-logo.jpg" alt="EDUCORE" />
          <span className="school-register-eyebrow">{expired ? 'SUBSCRIPTION EXPIRED' : 'SCHOOL APPROVED'}</span>
          <h1>{expired ? 'Renew your school subscription' : 'Activate your school subscription'}</h1>
          <p className="school-register-subtitle">
            {expired
              ? 'Your school subscription has expired. Contact EDUCORE Business to renew access.'
              : 'Congratulations, your school application has been approved. Activate a subscription to restore dashboard access.'}
          </p>
          {expired && user?.schoolInfo?.subscriptionExpiresAt && (
            <p className="school-register-helper">
              Expiry date: {new Date(user.schoolInfo.subscriptionExpiresAt).toLocaleString()}
            </p>
          )}
          <a
            className="school-register-primary"
            href="https://wa.me/2348068928615?text=Hello%20EDUCORE%2C%20our%20school%20application%20has%20been%20approved.%20We%20would%20like%20to%20activate%20our%20school%20subscription.%20Please%20provide%20payment%20instructions."
            target="_blank"
            rel="noreferrer"
          >
            Contact EDUCORE Business on WhatsApp
          </a>
          <form onSubmit={redeemSubscription} className="school-register-form-section">
            <div className="school-register-field">
              <label htmlFor="redeemCode">Subscription redeem code</label>
              <input id="redeemCode" value={redeemCode} onChange={event => setRedeemCode(event.target.value)} placeholder="EDU-..." required />
            </div>
            {error && <div className="school-register-error" role="alert">{error}</div>}
            {subscriptionMessage && <p className="school-register-feedback" role="status">{subscriptionMessage}</p>}
            <button type="submit" className="school-register-primary" disabled={subscriptionLoading}>
              {subscriptionLoading ? 'Activating...' : 'Redeem subscription code'}
            </button>
          </form>
        </section>
      </main>
    );
  }

  return (
    <div className={`admin-dashboard${sidebarCollapsed ? ' admin-sidebar-collapsed' : ''}`}>

      <aside className="admin-sidebar">
        <h2 className="admin-logo">
          <img
            className="admin-logo-mark"
            src="/educore-logo-mark.png"
            alt=""
            aria-hidden="true"
          />
          <span className="admin-logo-wordmark">EDU<span>CORE</span></span>
        </h2>
        <button
          className="sidebar-toggle"
          type="button"
          onClick={() => setSidebarCollapsed(previous => !previous)}
          aria-expanded={!sidebarCollapsed}
          aria-label={sidebarCollapsed ? 'Expand navigation' : 'Collapse navigation'}
        >
          <span aria-hidden="true">{sidebarCollapsed ? '›' : '‹'}</span>
          <span className="sidebar-toggle-label">
            {sidebarCollapsed ? 'Expand' : 'Collapse'}
          </span>
        </button>

        <p className="admin-label">SCHOOL MANAGEMENT</p>

        <nav>
          <a href="#admin-dashboard" className="admin-active" aria-label="Dashboard" title="Dashboard">
            <span className="nav-icon" aria-hidden="true">▦</span>
            <span className="nav-label">Dashboard</span>
          </a>

          <a href="#invitations" aria-label="Invitations" title="Invitations">
            <span className="nav-icon" aria-hidden="true">✉</span>
            <span className="nav-label">Invitations</span>
          </a>

          <a href="#school-feed" aria-label="School Feed" title="School Feed">
            <span className="nav-icon" aria-hidden="true">◉</span>
            <span className="nav-label">School Feed</span>
          </a>

          <a href="#school-settings" aria-label="School Settings" title="School Settings">
            <span className="nav-icon" aria-hidden="true">⚙</span>
            <span className="nav-label">School Settings</span>
          </a>
        </nav>

        <button
          className="admin-logout"
          onClick={onLogout}
        >
          <span className="nav-icon" aria-hidden="true">↪</span>
          <span className="nav-label">Logout</span>
        </button>
      </aside>

      <main className="admin-main">

        <header className="admin-topbar">
          <div>
            <p className="admin-overline">SCHOOL ADMINISTRATION</p>
            <h1>Welcome, {user?.fullName || 'Administrator'}</h1>
            <p>
              {user?.schoolInfo?.schoolName
                ? `${user.schoolInfo.schoolName} · ${user.schoolInfo.schoolCode}`
                : 'Manage your school community from one place.'}
            </p>
          </div>

          <div className="admin-avatar">
            {user?.fullName?.charAt(0).toUpperCase() || 'A'}
          </div>
        </header>

        <section className="admin-welcome">
          <div>
            <span>{user?.schoolInfo?.schoolName || 'EDUCORE SCHOOL MANAGEMENT'}</span>
            <h2>Manage. Connect. Educate.</h2>
            <p>
              Invite teachers and students to join your school
              on EDUCORE.
            </p>
          </div>

          <div className="admin-welcome-icon">🎓</div>
        </section>

        {/* INVITATIONS */}
        <section className="admin-content" id="invitations">

          <div className="admin-section-heading">
            <div>
              <h2>Invitation Codes</h2>
              <p>
                Generate secure onboarding codes for teachers.
              </p>
            </div>
          </div>

          <div className="invitation-card">

            <div className="invitation-card-heading">
              <div className="invitation-icon">✉</div>

              <div>
                <h3>Create an invitation</h3>
                <p>
                  Share the generated code with people you want
                  to invite.
                </p>
              </div>
            </div>

            <form onSubmit={generateCode}>

              <p>Account type: Teacher</p>

              <label>Maximum number of uses</label>

              <input
                type="number"
                min="1"
                max="500"
                value={maxUses}
                onChange={(e) => setMaxUses(e.target.value)}
                required
              />

              <label>Code expiry (days)</label>

              <input
                type="number"
                min="1"
                max="90"
                value={expiresInDays}
                onChange={(e) => setExpiresInDays(e.target.value)}
                required
              />

              {error && (
                <div className="admin-message admin-error">
                  {error}
                </div>
              )}

              {success && (
                <div className="admin-message admin-success">
                  {success}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="generate-button"
              >
                {loading ? 'Generating...' : 'Generate Invitation Code'}
              </button>

            </form>

            {invitation && (
              <div className="generated-invitation">

                <p className="generated-label">
                  YOUR NEW INVITATION CODE
                </p>

                <div className="generated-code">
                  <strong>{invitation.code}</strong>

                  <button
                    type="button"
                    onClick={copyCode}
                  >
                    Copy
                  </button>
                </div>

                <div className="invitation-details">
                  <p>
                    <strong>Account type:</strong>{' '}
                    {invitation.allowedRole}
                  </p>

                  <p>
                    <strong>Maximum uses:</strong>{' '}
                    {invitation.maxUses}
                  </p>

                  <p>
                    <strong>Expires:</strong>{' '}
                    {new Date(invitation.expiresAt).toLocaleString()}
                  </p>
                </div>

                <p className="invitation-warning">
                  Keep this code safe. Anyone with the code can
                  use it to join your school until it expires
                  or reaches its usage limit.
                </p>

              </div>
            )}

          </div>
        </section>

        <section className="admin-content" id="students">
          <div className="admin-section-heading">
            <div><h2>New Student</h2><p>Provision an official school student account.</p></div>
          </div>
          <div className="invitation-card">
            <form onSubmit={createStudent}>
              <label>Student full name</label>
              <input value={studentForm.fullName} onChange={event => setStudentForm(previous => ({ ...previous, fullName: event.target.value }))} required />
              <label>Email/Gmail <span>(optional)</span></label>
              <input type="email" value={studentForm.email} onChange={event => setStudentForm(previous => ({ ...previous, email: event.target.value }))} />
              <label>Class</label>
              <input value={studentForm.className} onChange={event => setStudentForm(previous => ({ ...previous, className: event.target.value }))} />
              <label>Home address</label>
              <input value={studentForm.homeAddress} onChange={event => setStudentForm(previous => ({ ...previous, homeAddress: event.target.value }))} />
              <label>Official photograph</label>
              <input type="file" accept="image/jpeg,image/png,image/webp" onChange={event => setPhoto(event.target.files?.[0] || null)} />
              {error && <div className="admin-message admin-error">{error}</div>}
              {success && <div className="admin-message admin-success">{success}</div>}
              <button type="submit" className="generate-button" disabled={loading}>{loading ? 'Creating...' : 'Create Student Account'}</button>
            </form>
            {studentResult && (
              <div className="generated-invitation">
                <p className="generated-label">STUDENT ACCESS DETAILS</p>
                <div className="generated-code"><strong>{studentResult.studentId}</strong></div>
                <p><strong>School code:</strong> {studentResult.schoolCode}</p>
                <p><strong>Temporary password:</strong> {studentResult.temporaryPassword}</p>
                <p>Provide these details securely to the student. The official photograph remains controlled by the school.</p>
              </div>
            )}
          </div>
        </section>

        {/* SCHOOL FEED */}
        <section id="school-feed">
          <Feed user={user} onSessionExpired={onSessionExpired} />
        </section>

      </main>
    </div>
  );
}

export default SchoolAdminDashboard;
