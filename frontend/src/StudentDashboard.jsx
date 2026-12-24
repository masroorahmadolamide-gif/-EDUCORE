import {
  ArrowDownRight,
  BookOpen,
  LogOut,
  Menu,
  School,
  ShieldCheck,
  Sparkles,
  X,
  UserRound
} from 'lucide-react';
import { useEffect, useState } from 'react';
import API_BASE_URL, { fetchWithTimeout } from './api';
import Feed from './feed.jsx';
import useMobileNavigation from './useMobileNavigation';
import './studentDashboard.css';

function StudentDashboard({ user, onLogout, onSessionExpired }) {
  const { containerRef, isOpen: mobileMenuOpen, toggle: toggleMobileMenu, close: closeMobileMenu } =
    useMobileNavigation('(min-width: 681px)');
  const [academicSummary, setAcademicSummary] = useState(null);
  const [academicStatus, setAcademicStatus] = useState('loading');
  const [academicRetry, setAcademicRetry] = useState(0);
  const firstName = user.fullName?.trim()?.split(/\s+/)[0] || 'there';
  const initials = user.fullName
    ?.split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(name => name[0].toUpperCase())
    .join('') || 'S';
  const schoolName = user.schoolInfo?.schoolName || 'Your school community';

  useEffect(() => {
    let current = true;
    const loadAcademicSummary = async () => {
      setAcademicStatus('loading');
      try {
        const token = localStorage.getItem('educoreToken');
        const response = await fetchWithTimeout(`${API_BASE_URL}/academic/me/records`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        const data = await response.json().catch(() => ({}));
        if (response.status === 401) {
          onSessionExpired?.();
          return;
        }
        if (!response.ok) throw new Error(data.message || 'Could not load your academic records.');
        if (current) {
          setAcademicSummary(data);
          setAcademicStatus('ready');
        }
      } catch (error) {
        if (current) setAcademicStatus(error.message || 'error');
      }
    };
    void loadAcademicSummary();
    return () => { current = false; };
  }, [academicRetry, onSessionExpired]);

  return (
    <main className={`student-home${mobileMenuOpen ? ' student-menu-open' : ''}`}>
      <header className="student-header" ref={containerRef}>
        <a className="student-brand" href="#student-overview" aria-label="EDUCORE student dashboard">
          <img src="/educore-logo-mark.png" alt="" />
          <span>EDU<span>CORE</span></span>
          <small>STUDENT SPACE</small>
        </a>
        <button
          type="button"
          className="student-menu-toggle"
          onClick={toggleMobileMenu}
          aria-expanded={mobileMenuOpen}
          aria-controls="student-navigation"
          aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
        >
          {mobileMenuOpen ? <X size={21} aria-hidden="true" /> : <Menu size={21} aria-hidden="true" />}
        </button>
        <nav className="student-nav" id="student-navigation" aria-label="Student dashboard">
          <a className="is-current" href="#student-overview" onClick={closeMobileMenu}>Overview</a>
          <a href="#school-feed" onClick={closeMobileMenu}>School updates</a>
          <a href="#student-account" onClick={closeMobileMenu}>My account</a>
        </nav>
        <button type="button" className="student-logout" onClick={() => { closeMobileMenu(); onLogout(); }}>
          <LogOut size={16} aria-hidden="true" />
          <span>Sign out</span>
        </button>
      </header>

      <div className="student-content">
        <section className="student-welcome" id="student-overview">
          <div className="student-welcome-copy">
            <span className="student-eyebrow"><Sparkles size={14} /> YOUR LEARNING SPACE</span>
            <h1>Welcome back, {firstName}.</h1>
            <p>Here’s what’s happening in your school community.</p>
            <a className="student-feed-link" href="#school-feed">
              View school updates <ArrowDownRight size={16} aria-hidden="true" />
            </a>
          </div>
          <div className="student-welcome-art" aria-hidden="true">
            <div className="student-art-orbit" />
            <div className="student-art-card"><BookOpen size={28} /></div>
            <span className="student-art-spark student-art-spark-one">✦</span>
            <span className="student-art-spark student-art-spark-two">✧</span>
          </div>
        </section>

        <section className="student-summary-grid" aria-label="Student summary">
          <article className="student-summary-card student-school-card">
            <span className="student-summary-icon"><School size={19} /></span>
            <div><small>YOUR SCHOOL</small><strong>{schoolName}</strong><span>{user.schoolInfo?.schoolCode || 'School community'}</span></div>
          </article>
          <article className="student-summary-card">
            <span className="student-summary-icon student-summary-icon-blue"><UserRound size={19} /></span>
            <div><small>STUDENT ID</small><strong>{user.studentId || 'Not assigned'}</strong><span>Keep this ID private</span></div>
          </article>
          <article className="student-summary-card">
            <span className="student-summary-icon student-summary-icon-green"><BookOpen size={19} /></span>
            <div><small>CLASS</small><strong>{user.className || 'Ask your school'}</strong><span>Your current class</span></div>
          </article>
        </section>

        <div className="student-main-grid">
          <section className="student-feed-panel" id="school-feed">
            <div className="student-section-heading">
              <div>
                <span className="student-eyebrow">STAY CONNECTED</span>
                <h2>School updates</h2>
                <p>Announcements and moments shared by your school.</p>
              </div>
            </div>
            <Feed user={user} onSessionExpired={onSessionExpired} />
          </section>

          <aside className="student-side-column">
            <section className="student-academic-card" aria-labelledby="student-academic-title">
              <div className="student-section-heading">
                <div>
                  <span className="student-eyebrow">YOUR SCHOOL RECORD</span>
                  <h2 id="student-academic-title">Academic placement</h2>
                </div>
              </div>
              {academicStatus === 'loading' && <div className="student-academic-loading" role="status" aria-label="Loading academic records"><span /><span /><span /></div>}
              {academicStatus === 'ready' && <>
                <dl className="student-academic-details">
                  <div><dt>Academic session</dt><dd>{academicSummary?.session?.name || 'No active session'}</dd></div>
                  <div><dt>Current term</dt><dd>{academicSummary?.term?.name || 'No active term'}</dd></div>
                  <div><dt>Class and arm</dt><dd>{academicSummary?.placement ? `${academicSummary.placement.academicClass?.name || 'Class'}${academicSummary.placement.arm?.name ? ` · ${academicSummary.placement.arm.name}` : ''}` : user.className || 'Not assigned yet'}</dd></div>
                </dl>
                {academicSummary?.history?.length > 0 && <div className="student-academic-history">
                  <strong>Placement history</strong>
                  <ul>{academicSummary.history.slice(0, 4).map(record => <li key={record._id}><span>{record.academicSession?.name || 'Session'} · {record.academicClass?.name || 'Class'}{record.arm?.name ? ` · ${record.arm.name}` : ''}</span><small>{record.isCurrent ? 'Current' : record.status}</small></li>)}</ul>
                </div>}
              </>}
              {academicStatus !== 'loading' && academicStatus !== 'ready' && <div className="student-academic-error" role="alert"><p>{academicStatus}</p><button type="button" onClick={() => setAcademicRetry(value => value + 1)}>Try again</button></div>}
            </section>

            <section className="student-account-card" id="student-account">
              <div className="student-section-heading">
                <div>
                  <span className="student-eyebrow">YOUR PROFILE</span>
                  <h2>My account</h2>
                </div>
              </div>
              <div className="student-account-person">
                <span className="student-profile-avatar">
                  {user.profileImage
                    ? <img src={user.profileImage} alt="" />
                    : initials}
                </span>
                <div><strong>{user.fullName}</strong><span>Student</span></div>
              </div>
              <dl className="student-account-details">
                <div><dt>Email</dt><dd>{user.email || 'No email on account'}</dd></div>
                <div><dt>Student ID</dt><dd>{user.studentId || 'Not assigned'}</dd></div>
                <div><dt>School</dt><dd>{schoolName}</dd></div>
                <div><dt>Class</dt><dd>{user.className || 'Ask your school administrator'}</dd></div>
              </dl>
            </section>

            <section className="student-safety-card">
              <span className="student-safety-icon"><ShieldCheck size={19} /></span>
              <div><h3>Keep your account safe</h3><p>Keep your sign-in details private. Contact your school administrator if your account information needs to change.</p></div>
            </section>
          </aside>
        </div>

        <footer className="student-footer">EDUCORE <span>·</span> A brighter school community</footer>
      </div>
    </main>
  );
}

export default StudentDashboard;
