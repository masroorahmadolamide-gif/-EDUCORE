
import Feed from './feed.jsx';
import { useState } from 'react';
import API_BASE_URL from './api';
import './schoolAdminDashboard.css';

const API_URL = `${API_BASE_URL}/invitations`;

function SchoolAdminDashboard({ user, onLogout, onSessionExpired }) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [allowedRole, setAllowedRole] = useState('student');
  const [maxUses, setMaxUses] = useState(1);
  const [expiresInDays, setExpiresInDays] = useState(7);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [invitation, setInvitation] = useState(null);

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
          allowedRole,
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

  return (
    <div className={`admin-dashboard${sidebarCollapsed ? ' admin-sidebar-collapsed' : ''}`}>

      <aside className="admin-sidebar">
        <h2 className="admin-logo">
          EDU<span>CORE</span>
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
                Generate secure codes for teachers and students.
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

              <label>Who are you inviting?</label>

              <select
                value={allowedRole}
                onChange={(e) => setAllowedRole(e.target.value)}
              >
                <option value="student">Students</option>
                <option value="teacher">Teachers</option>
              </select>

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

        {/* SCHOOL FEED */}
        <section id="school-feed">
          <Feed user={user} onSessionExpired={onSessionExpired} />
        </section>

      </main>
    </div>
  );
}

export default SchoolAdminDashboard;
