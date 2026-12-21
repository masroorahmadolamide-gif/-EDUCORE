import {
  ArrowDownRight,
  BookOpen,
  LogOut,
  School,
  ShieldCheck,
  Sparkles,
  UserRound
} from 'lucide-react';
import Feed from './feed.jsx';
import './studentDashboard.css';

function StudentDashboard({ user, onLogout, onSessionExpired }) {
  const firstName = user.fullName?.trim()?.split(/\s+/)[0] || 'there';
  const initials = user.fullName
    ?.split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(name => name[0].toUpperCase())
    .join('') || 'S';
  const schoolName = user.schoolInfo?.schoolName || 'Your school community';

  return (
    <main className="student-home">
      <header className="student-header">
        <a className="student-brand" href="#student-overview" aria-label="EDUCORE student dashboard">
          <img src="/educore-logo-mark.png" alt="" />
          <span>EDU<span>CORE</span></span>
          <small>STUDENT SPACE</small>
        </a>
        <nav className="student-nav" aria-label="Student dashboard">
          <a className="is-current" href="#student-overview">Overview</a>
          <a href="#school-feed">School updates</a>
          <a href="#student-account">My account</a>
        </nav>
        <button type="button" className="student-logout" onClick={onLogout}>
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
