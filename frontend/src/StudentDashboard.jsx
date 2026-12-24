import {
  ArrowDownRight,
  BookOpen,
  CalendarDays,
  GraduationCap,
  LogOut,
  Menu,
  School,
  ShieldCheck,
  Sparkles,
  UserRound,
  UsersRound,
  X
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
      } catch {
        if (current) setAcademicStatus('error');
      }
    };
    void loadAcademicSummary();
    return () => { current = false; };
  }, [academicRetry, onSessionExpired]);

  const currentPlacement = academicSummary?.placement;
  const currentClassName = currentPlacement?.academicClass?.name || 'Not placed yet';
  const currentArmName = currentPlacement?.arm?.name || 'No arm assigned';
  const currentClassSummary = currentPlacement
    ? `${currentClassName}${currentPlacement.arm?.name ? ` · ${currentPlacement.arm.name}` : ''}`
    : 'Awaiting placement';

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
            <div><small>CLASS</small><strong>{currentClassSummary}</strong><span>Your current academic placement</span></div>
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
                <div><dt>Current class</dt><dd>{currentClassSummary}</dd></div>
              </dl>
            </section>

            <section className="student-safety-card">
              <span className="student-safety-icon"><ShieldCheck size={19} /></span>
              <div><h3>Keep your account safe</h3><p>Keep your sign-in details private. Contact your school administrator if your account information needs to change.</p></div>
            </section>
          </aside>
        </div>

        <section className="student-academic-card" aria-labelledby="student-academic-title">
          <div className="student-academic-heading">
            <span className="student-academic-heading-icon"><GraduationCap size={21} aria-hidden="true" /></span>
            <div>
              <span className="student-eyebrow">YOUR SCHOOL RECORD</span>
              <h2 id="student-academic-title">Academic information</h2>
              <p>Your current session, class placement and learning subjects.</p>
            </div>
          </div>

          {academicStatus === 'loading' && <div className="student-academic-loading" role="status" aria-label="Loading academic information"><span /><span /><span /><span /></div>}

          {academicStatus === 'ready' && <>
            <div className="student-academic-details">
              <article><span><CalendarDays size={16} aria-hidden="true" /> Academic session</span><strong>{academicSummary?.session?.name || 'Not set up yet'}</strong></article>
              <article><span><CalendarDays size={16} aria-hidden="true" /> Current term</span><strong>{academicSummary?.term?.name || 'Not set up yet'}</strong></article>
              <article><span><GraduationCap size={16} aria-hidden="true" /> Class</span><strong>{currentClassName}</strong></article>
              <article><span><UsersRound size={16} aria-hidden="true" /> Arm</span><strong>{currentArmName}</strong></article>
            </div>

            {!academicSummary?.session && <div className="student-academic-empty"><strong>Your school has not set up an active academic session yet.</strong><p>Your school administrator can add the current session and term in Academic Management.</p></div>}
            {academicSummary?.session && !currentPlacement && <div className="student-academic-empty"><strong>You have not been placed in a class for this session.</strong><p>Your school administrator can assign your class and arm. Your earlier school records are not affected.</p></div>}

            {currentPlacement && <div className="student-academic-subjects">
              <div className="student-academic-subject-heading"><div><span className="student-eyebrow">YOUR LEARNING</span><h3>Subjects and teachers</h3></div><span>{academicSummary?.subjects?.length || 0} {(academicSummary?.subjects?.length || 0) === 1 ? 'subject' : 'subjects'}</span></div>
              {!academicSummary?.subjects?.length
                ? <div className="student-academic-empty"><strong>Your subjects have not been added yet.</strong><p>Your school administrator can connect subjects to your class in Academic Management.</p></div>
                : <div className="student-academic-subject-grid">{academicSummary.subjects.map(subject => <article className="student-academic-subject" key={subject._id}>
                  <span className="student-academic-subject-icon"><BookOpen size={18} aria-hidden="true" /></span>
                  <div><strong>{subject.name}</strong><small>{subject.code}</small>
                    {subject.teachers?.length
                      ? <ul>{subject.teachers.map(teacher => <li key={teacher._id}><span>Teacher</span><strong>{teacher.fullName}</strong></li>)}</ul>
                      : <p>Teacher not assigned yet</p>}
                  </div>
                </article>)}</div>}
              {!!academicSummary?.classTeachers?.length && <div className="student-academic-class-teachers"><strong>Class teacher</strong>{academicSummary.classTeachers.map(teacher => <span key={teacher._id}>{teacher.fullName}</span>)}</div>}
            </div>}

            {academicSummary?.history?.length > 0 && <div className="student-academic-history">
              <strong>Placement history</strong>
              <ul>{academicSummary.history.slice(0, 4).map(record => <li key={record._id}><span>{record.academicSession?.name || 'Session'} · {record.academicClass?.name || 'Class'}{record.arm?.name ? ` · ${record.arm.name}` : ''}</span><small>{record.isCurrent ? 'Current' : record.status}</small></li>)}</ul>
            </div>}
          </>}

          {academicStatus === 'error' && <div className="student-academic-error" role="alert"><p>We couldn’t load your academic information right now. Please try again.</p><button type="button" onClick={() => setAcademicRetry(value => value + 1)}>Try again</button></div>}
        </section>

        <footer className="student-footer">EDUCORE <span>·</span> A brighter school community</footer>
      </div>
    </main>
  );
}

export default StudentDashboard;
