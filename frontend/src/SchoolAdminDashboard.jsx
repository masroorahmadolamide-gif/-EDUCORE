import Feed from './feed.jsx';
import AcademicManagement from './AcademicManagement';
import { useEffect, useState } from 'react';
import API_BASE_URL from './api';
import useMobileNavigation from './useMobileNavigation';
import useToast from './useToast';
import './SchoolRegister.css';
import './schoolAdminDashboard.css';

const API_URL = `${API_BASE_URL}/invitations`;

const iconPaths = {
  overview: <><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></>,
  students: <><path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="10" cy="7" r="4" /><path d="M20 8v6M23 11h-6" /></>,
  invitation: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></>,
  feed: <><rect x="3" y="3" width="18" height="18" rx="3" /><path d="M7 8h10M7 12h10M7 16h6" /></>,
  logout: <><path d="M10 17l5-5-5-5M15 12H3" /><path d="M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6" /></>,
  menu: <><path d="M4 6h16M4 12h16M4 18h16" /></>,
  chevron: <path d="m9 18 6-6-6-6" />,
  school: <><path d="m3 10 9-7 9 7" /><path d="M5 9v11h14V9M9 20v-6h6v6" /></>,
  users: <><path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="10" cy="7" r="4" /><path d="M20 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" /></>,
  shield: <><path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z" /><path d="m9 12 2 2 4-4" /></>,
  academic: <><path d="m3 9 9-5 9 5-9 5-9-5Z" /><path d="M7 11.2V16c2.8 2.4 7.2 2.4 10 0v-4.8M21 9v6" /></>,
  copy: <><rect x="8" y="8" width="13" height="13" rx="2" /><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3" /></>,
  plus: <><path d="M12 5v14M5 12h14" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  check: <path d="m5 12 4 4L19 6" />,
  arrow: <><path d="M7 17 17 7M7 7h10v10" /></>
};

function Icon({ name, size = 19 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"
      strokeLinejoin="round" aria-hidden="true">
      {iconPaths[name]}
    </svg>
  );
}

function SchoolAdminDashboard({ user, onLogout, onSessionExpired }) {
  const toast = useToast();
  const [activeSection, setActiveSection] = useState('overview');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const { containerRef, isOpen: mobileMenuOpen, toggle: toggleMobileMenu, close: closeMobileMenu } =
    useMobileNavigation('(min-width: 761px)');
  const [maxUses, setMaxUses] = useState(1);
  const [expiresInDays, setExpiresInDays] = useState(7);
  const [invitationLoading, setInvitationLoading] = useState(false);
  const [studentLoading, setStudentLoading] = useState(false);
  const [invitation, setInvitation] = useState(null);
  const [redeemCode, setRedeemCode] = useState('');
  const [subscriptionLoading, setSubscriptionLoading] = useState(false);
  const [studentForm, setStudentForm] = useState({
    fullName: '', email: '', className: '', homeAddress: ''
  });
  const [photo, setPhoto] = useState(null);
  const [studentResult, setStudentResult] = useState(null);
  const [students, setStudents] = useState([]);
  const [studentCounts, setStudentCounts] = useState({ total: 0, active: 0, inactive: 0 });
  const [studentPage, setStudentPage] = useState(1);
  const [studentPages, setStudentPages] = useState(1);
  const [studentsLoading, setStudentsLoading] = useState(false);
  const [studentsError, setStudentsError] = useState('');
  const [studentRefreshToken, setStudentRefreshToken] = useState(0);
  const [studentActionId, setStudentActionId] = useState('');

  const schoolName = user?.schoolInfo?.schoolName || 'Your school';
  const firstName = user?.fullName?.trim()?.split(/\s+/)[0] || 'Administrator';
  const initials = user?.fullName?.trim()?.charAt(0)?.toUpperCase() || 'A';
  const applicationStatus = user?.schoolInfo?.applicationStatus || 'Approved';
  const subscriptionStatus = user?.schoolInfo?.subscriptionStatus || 'inactive';

  const navigate = (section) => {
    setActiveSection(section);
    setSidebarCollapsed(false);
    closeMobileMenu();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    if (!['overview', 'students'].includes(activeSection)) return undefined;

    let isCurrent = true;
    const loadStudents = async () => {
      setStudentsLoading(true);
      setStudentsError('');
      try {
        const token = localStorage.getItem('educoreToken');
        const response = await fetch(`${API_BASE_URL}/schools/students?page=${studentPage}`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        if (response.status === 401) {
          onSessionExpired?.();
          return;
        }
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.message || 'Could not load student accounts.');
        if (!isCurrent) return;
        setStudents(data.students || []);
        setStudentCounts(data.counts || { total: 0, active: 0, inactive: 0 });
        setStudentPages(data.pagination?.pages || 1);
      } catch (error) {
        if (isCurrent) setStudentsError(error.message || 'Could not load student accounts.');
      } finally {
        if (isCurrent) setStudentsLoading(false);
      }
    };

    void loadStudents();
    return () => { isCurrent = false; };
  }, [activeSection, studentPage, studentRefreshToken, onSessionExpired]);

  const deactivateStudent = async (student) => {
    if (!window.confirm(`Deactivate ${student.fullName}'s account? They will no longer be able to sign in.`)) return;
    setStudentActionId(student._id);
    try {
      const token = localStorage.getItem('educoreToken');
      const response = await fetch(`${API_BASE_URL}/schools/students/${student._id}/deactivate`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (response.status === 401) {
        onSessionExpired?.();
        return;
      }
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || 'Could not deactivate student.');
      toast.success('Student account deactivated', `${student.fullName} can no longer sign in.`);
      setStudentRefreshToken(value => value + 1);
    } catch (error) {
      toast.error('Could not deactivate student', error.message || 'Please try again.');
    } finally {
      setStudentActionId('');
    }
  };

  const reactivateStudent = async (student) => {
    setStudentActionId(student._id);
    try {
      const token = localStorage.getItem('educoreToken');
      const response = await fetch(`${API_BASE_URL}/schools/students/${student._id}/reactivate`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (response.status === 401) {
        onSessionExpired?.();
        return;
      }
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || 'Could not reactivate student.');
      toast.success('Student account reactivated', `${student.fullName} can sign in again.`);
      setStudentRefreshToken(value => value + 1);
    } catch (error) {
      toast.error('Could not reactivate student', error.message || 'Please try again.');
    } finally {
      setStudentActionId('');
    }
  };

  const generateCode = async (event) => {
    event.preventDefault();
    setInvitationLoading(true);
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
        const error = new Error('Your session has expired. Please log in again.');
        error.sessionExpired = true;
        throw error;
      }
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Could not generate invitation.');
      setInvitation(data.invitation);
      toast.success('Invitation code generated', 'Share it with the intended teacher.');
    } catch (error) {
      if (!error.sessionExpired) toast.error('Invitation generation failed', error.message);
    } finally {
      setInvitationLoading(false);
    }
  };

  const copyCode = async () => {
    if (!invitation?.code) return;
    try {
      await navigator.clipboard.writeText(invitation.code);
      toast.success('Invitation code copied');
    } catch {
      toast.error('Copy failed', 'Select and copy the code manually.');
    }
  };

  const redeemSubscription = async (event) => {
    event.preventDefault();
    setSubscriptionLoading(true);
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
      if (response.status === 401) {
        onSessionExpired?.();
        const error = new Error('Your session has expired. Please log in again.');
        error.sessionExpired = true;
        throw error;
      }
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || 'Could not redeem this code.');
      toast.success('Subscription activated', data.message || 'Your school subscription is active.');
      setRedeemCode('');
      window.setTimeout(() => window.location.reload(), 800);
    } catch (error) {
      if (!error.sessionExpired) toast.error('Subscription activation failed', error.message);
    } finally {
      setSubscriptionLoading(false);
    }
  };

  const createStudent = async (event) => {
    event.preventDefault();
    setStudentLoading(true);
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
      if (response.status === 401) {
        onSessionExpired?.();
        const error = new Error('Your session has expired. Please log in again.');
        error.sessionExpired = true;
        throw error;
      }
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || 'Could not provision student.');
      setStudentResult(data.student);
      toast.success('Student account created', 'The student can now sign in.');
      setStudentPage(1);
      setStudentRefreshToken(value => value + 1);
      setStudentForm({ fullName: '', email: '', className: '', homeAddress: '' });
      setPhoto(null);
      const fileInput = document.getElementById('student-photo');
      if (fileInput) fileInput.value = '';
    } catch (error) {
      if (!error.sessionExpired) toast.error('Student account creation failed', error.message);
    } finally {
      setStudentLoading(false);
    }
  };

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

  if (applicationStatus === 'Approved' && subscriptionStatus !== 'active') {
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
              <label htmlFor="redeemCode">Activate subscription with redeem code</label>
              <input id="redeemCode" value={redeemCode}
                onChange={event => setRedeemCode(event.target.value)}
                placeholder="Enter your school’s redeem code"
                autoCapitalize="characters" autoComplete="off" required />
            </div>
            <button type="submit" className="school-register-primary" disabled={subscriptionLoading}>
              {subscriptionLoading ? 'Activating...' : 'Activate subscription'}
            </button>
          </form>
        </section>
      </main>
    );
  }

  const navigation = [
    { id: 'overview', label: 'Overview', icon: 'overview' },
    { id: 'students', label: 'Students', icon: 'students' },
    { id: 'academic', label: 'Academic management', icon: 'academic' },
    { id: 'invitations', label: 'Teacher invitations', icon: 'invitation' },
    { id: 'feed', label: 'School feed', icon: 'feed' }
  ];

  return (
    <div className={`ea-dashboard${sidebarCollapsed ? ' ea-sidebar-collapsed' : ''}${mobileMenuOpen ? ' ea-mobile-menu-open' : ''}`}>
      <aside className="ea-sidebar" ref={containerRef}>
        <div className="ea-mobile-header">
          <div className="ea-mobile-header-brand">
            <img src="/educore-logo-mark.png" alt="" />
            <strong>EDU<span>CORE</span></strong>
          </div>
          <button
            className="ea-mobile-menu-toggle"
            type="button"
            onClick={toggleMobileMenu}
            aria-expanded={mobileMenuOpen}
            aria-controls="ea-navigation"
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          >
            {mobileMenuOpen ? '×' : <Icon name="menu" size={20} />}
          </button>
        </div>

        <div className="ea-brand">
          <img src="/educore-logo-mark.png" alt="" />
          <div className="ea-brand-copy">
            <strong>EDU<span>CORE</span></strong>
            <small>SCHOOL MANAGEMENT</small>
          </div>
        </div>

        <div className="ea-sidebar-caption">WORKSPACE</div>
        <nav className="ea-navigation" id="ea-navigation" aria-label="School administration">
          {navigation.map(item => (
            <button
              type="button"
              key={item.id}
              className={`ea-nav-item${activeSection === item.id ? ' is-active' : ''}`}
              onClick={() => navigate(item.id)}
              title={item.label}
            >
              <Icon name={item.icon} />
              <span>{item.label}</span>
              {activeSection === item.id && <span className="ea-nav-indicator" />}
            </button>
          ))}
        </nav>

        <div className="ea-sidebar-bottom">
          <div className="ea-account">
            <div className="ea-account-avatar">{initials}</div>
            <div className="ea-account-copy">
              <strong>{user?.fullName || 'School administrator'}</strong>
              <span>School administrator</span>
            </div>
          </div>
          <button type="button" className="ea-logout" onClick={() => { closeMobileMenu(); onLogout(); }}>
            <Icon name="logout" size={18} />
            <span>Log out</span>
          </button>
          <div className="ea-sidebar-footnote">Powered by EDUCORE</div>
        </div>
      </aside>

      <main className="ea-main">
        <header className="ea-topbar">
          <div className="ea-mobile-brand">
            <img src="/educore-logo-mark.png" alt="" />
            <strong>EDU<span>CORE</span></strong>
          </div>
          <div className="ea-breadcrumb">
            <span>Workspace</span><Icon name="chevron" size={14} />
            <strong>{navigation.find(item => item.id === activeSection)?.label || 'Overview'}</strong>
          </div>
          <div className="ea-topbar-right">
            <span className="ea-school-code">{user?.schoolInfo?.schoolCode || 'School account'}</span>
            <div className="ea-top-avatar" title={user?.fullName || 'Administrator'}>{initials}</div>
          </div>
        </header>

        {activeSection === 'overview' && (
          <section className="ea-page">
            <div className="ea-page-heading">
              <div>
                <p className="ea-eyebrow">SCHOOL ADMINISTRATION</p>
                <h1>Good day, {firstName}</h1>
                <p className="ea-page-description">Here’s your school workspace at a glance.</p>
              </div>
              <div className="ea-status"><span /> Subscription active</div>
            </div>

            <section className="ea-welcome-panel">
              <div className="ea-welcome-content">
                <span className="ea-welcome-kicker">YOUR SCHOOL WORKSPACE</span>
                <h2>{schoolName}</h2>
                <p>Manage student accounts, invite teachers and keep your school community connected.</p>
                <button type="button" className="ea-primary-button" onClick={() => navigate('students')}>
                  Create a student account <Icon name="arrow" size={16} />
                </button>
              </div>
              <div className="ea-welcome-art" aria-hidden="true">
                <div className="ea-art-card ea-art-card-one"><Icon name="school" size={29} /></div>
                <div className="ea-art-card ea-art-card-two"><Icon name="users" size={25} /></div>
                <div className="ea-art-circle" />
              </div>
            </section>

            <button type="button" className="ea-student-count-card" onClick={() => navigate('students')}>
              <span className="ea-student-count-icon"><Icon name="students" size={21} /></span>
              <span><small>REGISTERED STUDENTS</small><strong>{studentsLoading ? '…' : studentCounts.total}</strong></span>
              <span className="ea-student-count-meta">{studentCounts.active} active · {studentCounts.inactive} inactive</span>
              <Icon name="chevron" size={18} />
            </button>

            <div className="ea-section-title">
              <div><h2>Workspace shortcuts</h2><p>Go directly to a school administration task.</p></div>
            </div>
            <div className="ea-shortcut-grid">
              <button type="button" className="ea-shortcut-card" onClick={() => navigate('students')}>
                <span className="ea-shortcut-icon orange"><Icon name="students" size={21} /></span>
                <span className="ea-shortcut-copy"><strong>Student accounts</strong><small>Create and provision student access</small></span>
                <Icon name="chevron" size={18} />
              </button>
              <button type="button" className="ea-shortcut-card" onClick={() => navigate('invitations')}>
                <span className="ea-shortcut-icon blue"><Icon name="invitation" size={21} /></span>
                <span className="ea-shortcut-copy"><strong>Teacher invitations</strong><small>Generate a secure teacher code</small></span>
                <Icon name="chevron" size={18} />
              </button>
              <button type="button" className="ea-shortcut-card" onClick={() => navigate('academic')}>
                <span className="ea-shortcut-icon orange"><Icon name="academic" size={21} /></span>
                <span className="ea-shortcut-copy"><strong>Academic management</strong><small>Set up sessions, classes and placements</small></span>
                <Icon name="chevron" size={18} />
              </button>
              <button type="button" className="ea-shortcut-card" onClick={() => navigate('feed')}>
                <span className="ea-shortcut-icon pale"><Icon name="feed" size={21} /></span>
                <span className="ea-shortcut-copy"><strong>School feed</strong><small>View and manage school updates</small></span>
                <Icon name="chevron" size={18} />
              </button>
            </div>

            <div className="ea-info-strip">
              <span className="ea-info-icon"><Icon name="shield" size={19} /></span>
              <div><strong>School-controlled student identity</strong><p>Student access details and official photographs should be shared and managed securely by your school.</p></div>
            </div>
          </section>
        )}

        {activeSection === 'students' && (
          <section className="ea-page">
            <div className="ea-page-heading">
              <div><p className="ea-eyebrow">SCHOOL RECORDS</p><h1>Student accounts</h1>
                <p className="ea-page-description">Create an official student account for your school.</p></div>
            </div>
            <div className="ea-form-layout">
              <section className="ea-panel">
                <div className="ea-panel-heading">
                  <span className="ea-panel-icon orange"><Icon name="students" size={21} /></span>
                  <div><h2>Register a student</h2><p>Enter the student's details below.</p></div>
                </div>
                <form className="ea-form" onSubmit={createStudent}>
                  <div className="ea-field">
                    <label htmlFor="student-fullname">Student full name <span>Required</span></label>
                    <input id="student-fullname" value={studentForm.fullName}
                      onChange={event => setStudentForm(previous => ({ ...previous, fullName: event.target.value }))}
                      placeholder="Enter full name" autoComplete="name" required />
                  </div>
                  <div className="ea-field">
                    <label htmlFor="student-email">Email address <span>Optional</span></label>
                    <input id="student-email" type="email" value={studentForm.email}
                      onChange={event => setStudentForm(previous => ({ ...previous, email: event.target.value }))}
                      placeholder="student@example.com" autoComplete="email" />
                  </div>
                  <div className="ea-field">
                    <label htmlFor="student-class">Class <span>Optional</span></label>
                    <input id="student-class" value={studentForm.className}
                      onChange={event => setStudentForm(previous => ({ ...previous, className: event.target.value }))}
                      placeholder="e.g. JSS 1" />
                  </div>
                  <div className="ea-field">
                    <label htmlFor="student-address">Home address <span>Optional</span></label>
                    <input id="student-address" value={studentForm.homeAddress}
                      onChange={event => setStudentForm(previous => ({ ...previous, homeAddress: event.target.value }))}
                      placeholder="Enter home address" autoComplete="street-address" />
                  </div>
                  <div className="ea-field">
                    <label htmlFor="student-photo">Official student photograph <span>Optional</span></label>
                    <input id="student-photo" className="ea-file-input" type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={event => setPhoto(event.target.files?.[0] || null)} />
                    <small className="ea-field-hint">Use a clear, recent school photograph. The school controls this profile photo.</small>
                  </div>
                  {photo && <div className="ea-selected-file">{photo.name}</div>}
                  <button type="submit" className="ea-primary-button ea-submit-button" disabled={studentLoading}>
                    {studentLoading ? 'Creating student account…' : <><Icon name="plus" size={17} /> Create student account</>}
                  </button>
                </form>
                {studentResult && (
                  <div className="ea-result-panel">
                    <div className="ea-result-heading"><span><Icon name="check" size={17} /></span><div><strong>Student account created</strong><small>Share these access details securely.</small></div></div>
                    <div className="ea-credential"><span>Student ID</span><strong>{studentResult.studentId}</strong></div>
                    <div className="ea-credential"><span>School code</span><strong>{studentResult.schoolCode}</strong></div>
                    <div className="ea-credential"><span>Temporary password</span><strong>{studentResult.temporaryPassword}</strong></div>
                    <p>The student should keep these details private. The official photograph remains controlled by the school.</p>
                  </div>
                )}
              </section>
              <aside className="ea-side-note">
                <span className="ea-side-note-icon"><Icon name="shield" size={20} /></span>
                <h3>Keep student access secure</h3>
                <p>EDUCORE assigns a student ID when the account is created. Provide the student ID, school code and temporary password directly to the student or guardian.</p>
              </aside>
            </div>

            <section className="ea-panel ea-student-list-panel" aria-labelledby="ea-student-list-title">
              <div className="ea-student-list-heading">
                <div>
                  <p className="ea-eyebrow">SCHOOL ROSTER</p>
                  <h2 id="ea-student-list-title">Registered students</h2>
                  <p>{studentCounts.total} total · {studentCounts.active} active · {studentCounts.inactive} inactive</p>
                </div>
                <button type="button" className="ea-secondary-button" onClick={() => setStudentRefreshToken(value => value + 1)} disabled={studentsLoading}>
                  {studentsLoading ? 'Refreshing…' : 'Refresh list'}
                </button>
              </div>

              {studentsError && <p className="ea-student-list-message is-error" role="alert">{studentsError}</p>}
              {!studentsError && studentsLoading && students.length === 0 && (
                <p className="ea-student-list-message" role="status">Loading student accounts…</p>
              )}
              {!studentsError && !studentsLoading && studentCounts.total === 0 && (
                <p className="ea-student-list-message">No students have been registered yet. Create the first account using the form above.</p>
              )}
              {students.length > 0 && (
                <div className="ea-student-list">
                  {students.map(student => {
                    const isActive = student.isActive !== false;
                    return (
                      <article className="ea-student-row" key={student._id}>
                        <div className="ea-student-avatar">
                          {student.profileImage
                            ? <img src={student.profileImage} alt="" />
                            : (student.fullName?.trim()?.charAt(0)?.toUpperCase() || 'S')}
                        </div>
                        <div className="ea-student-main">
                          <strong>{student.fullName}</strong>
                          <span>{student.email || 'No email added'}{student.className ? ` · ${student.className}` : ''}</span>
                          <small>{student.studentId || 'Student ID unavailable'} · Registered {student.createdAt ? new Date(student.createdAt).toLocaleDateString() : '—'}</small>
                        </div>
                        <span className={`ea-student-status${isActive ? ' is-active' : ' is-inactive'}`}>
                          {isActive ? 'Active' : 'Inactive'}
                        </span>
                        {isActive && (
                          <button
                            type="button"
                            className="ea-student-deactivate"
                            onClick={() => void deactivateStudent(student)}
                            disabled={studentActionId === student._id}
                          >
                            {studentActionId === student._id ? 'Deactivating…' : 'Deactivate'}
                          </button>
                        )}
                        {!isActive && (
                          <button
                            type="button"
                            className="ea-student-reactivate"
                            onClick={() => void reactivateStudent(student)}
                            disabled={studentActionId === student._id}
                          >
                            {studentActionId === student._id ? 'Reactivating…' : 'Reactivate'}
                          </button>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}

              {studentPages > 1 && (
                <div className="ea-student-pagination">
                  <span>Page {studentPage} of {studentPages}</span>
                  <div>
                    <button type="button" className="ea-secondary-button" onClick={() => setStudentPage(page => Math.max(1, page - 1))} disabled={studentPage <= 1 || studentsLoading}>Previous</button>
                    <button type="button" className="ea-secondary-button" onClick={() => setStudentPage(page => Math.min(studentPages, page + 1))} disabled={studentPage >= studentPages || studentsLoading}>Next</button>
                  </div>
                </div>
              )}
            </section>
          </section>
        )}

        {activeSection === 'invitations' && (
          <section className="ea-page">
            <div className="ea-page-heading">
              <div><p className="ea-eyebrow">STAFF ONBOARDING</p><h1>Teacher invitations</h1>
                <p className="ea-page-description">Generate a secure invitation code for a teacher joining your school.</p></div>
            </div>
            <div className="ea-form-layout">
              <section className="ea-panel">
                <div className="ea-panel-heading">
                  <span className="ea-panel-icon blue"><Icon name="invitation" size={21} /></span>
                  <div><h2>Create invitation code</h2><p>Choose how many times the code can be used and when it expires.</p></div>
                </div>
                <form className="ea-form" onSubmit={generateCode}>
                  <div className="ea-fixed-role"><span>Account type</span><strong>Teacher</strong><small>Teacher invitations only</small></div>
                  <div className="ea-field">
                    <label htmlFor="invitation-uses">Maximum number of uses</label>
                    <input id="invitation-uses" type="number" min="1" max="500" value={maxUses}
                      onChange={event => setMaxUses(event.target.value)} required />
                  </div>
                  <div className="ea-field">
                    <label htmlFor="invitation-expiry">Code expiry (days)</label>
                    <input id="invitation-expiry" type="number" min="1" max="90" value={expiresInDays}
                      onChange={event => setExpiresInDays(event.target.value)} required />
                  </div>
                  <button type="submit" className="ea-primary-button ea-submit-button" disabled={invitationLoading}>
                    {invitationLoading ? 'Generating code…' : <><Icon name="plus" size={17} /> Generate invitation code</>}
                  </button>
                </form>
                {invitation && (
                  <div className="ea-result-panel ea-invitation-result">
                    <div className="ea-result-heading"><span><Icon name="check" size={17} /></span><div><strong>Invitation code generated</strong><small>Share this code with the intended teacher.</small></div></div>
                    <div className="ea-code-copy"><strong>{invitation.code}</strong><button type="button" onClick={copyCode}><Icon name="copy" size={16} /> Copy code</button></div>
                    <div className="ea-invitation-meta">
                      <span>Account type <strong>{invitation.allowedRole}</strong></span>
                      <span>Maximum uses <strong>{invitation.maxUses}</strong></span>
                      <span>Expires <strong>{new Date(invitation.expiresAt).toLocaleString()}</strong></span>
                    </div>
                    <p className="ea-warning-note">Anyone with this code may use it to join your school until it expires or reaches its usage limit. Keep it private.</p>
                  </div>
                )}
              </section>
              <aside className="ea-side-note">
                <span className="ea-side-note-icon"><Icon name="clock" size={20} /></span>
                <h3>Invitation security</h3>
                <p>Set an appropriate usage limit and expiry period. Only share the generated code with the teacher you intend to invite.</p>
              </aside>
            </div>
          </section>
        )}

        {activeSection === 'feed' && (
          <section className="ea-page ea-feed-page">
            <div className="ea-page-heading">
              <div><p className="ea-eyebrow">SCHOOL COMMUNITY</p><h1>School feed</h1>
                <p className="ea-page-description">Updates and posts shared with your school community.</p></div>
            </div>
            <div className="ea-feed-container">
              <Feed user={user} onSessionExpired={onSessionExpired} />
            </div>
          </section>
        )}
        {activeSection === 'academic' && (
          <AcademicManagement onSessionExpired={onSessionExpired} />
        )}
        <footer className="ea-footer"><span>EDUCORE</span><span>School administration workspace</span></footer>
      </main>
    </div>
  );
}

export default SchoolAdminDashboard;
