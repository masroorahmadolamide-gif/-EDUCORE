import { useState } from 'react';
import { Menu, X } from 'lucide-react';
import Feed from './feed.jsx';
import useMobileNavigation from './useMobileNavigation';
import './learningDashboard.css';

function LearningDashboardLayout({
  user,
  role,
  onLogout,
  onSessionExpired,
  navigation,
  children
}) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const { containerRef, isOpen: mobileMenuOpen, toggle: toggleMobileMenu, close: closeMobileMenu } =
    useMobileNavigation('(min-width: 721px)');
  const schoolName = user.schoolInfo?.schoolName || 'Your school community';
  const initials = user.fullName
    ?.split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(name => name[0].toUpperCase())
    .join('') || 'U';

  return (
    <div className={`learning-dashboard${sidebarCollapsed ? ' learning-sidebar-collapsed' : ''}${mobileMenuOpen ? ' learning-mobile-menu-open' : ''}`}>
      <aside className="learning-sidebar" ref={containerRef}>
        <div className="learning-mobile-header">
          <a className="learning-brand" href="#overview" aria-label="EDUCORE dashboard">
            <img className="learning-brand-mark" src="/educore-logo-mark.png" alt="" aria-hidden="true" />
            <span>EDU<span>CORE</span></span>
          </a>
          <button
            className="learning-mobile-menu-toggle"
            type="button"
            onClick={toggleMobileMenu}
            aria-expanded={mobileMenuOpen}
            aria-controls="learning-navigation"
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          >
            {mobileMenuOpen ? <X size={21} aria-hidden="true" /> : <Menu size={21} aria-hidden="true" />}
          </button>
        </div>

        <a className="learning-brand" href="#overview" aria-label="EDUCORE dashboard">
          <img
            className="learning-brand-mark"
            src="/educore-logo-mark.png"
            alt=""
            aria-hidden="true"
          />
          <span>EDU<span>CORE</span></span>
        </a>

        <div className="learning-school-badge">
          <span className="learning-school-avatar" aria-hidden="true">
            {schoolName.charAt(0).toUpperCase()}
          </span>
          <span className="learning-school-copy">
            <strong>{schoolName}</strong>
            <small>{role === 'teacher' ? 'Teacher workspace' : 'Student workspace'}</small>
          </span>
        </div>

        <button
          className="learning-sidebar-toggle"
          type="button"
          onClick={() => setSidebarCollapsed(previous => !previous)}
          aria-expanded={!sidebarCollapsed}
          aria-label={sidebarCollapsed ? 'Expand navigation' : 'Collapse navigation'}
        >
          <span aria-hidden="true">{sidebarCollapsed ? '›' : '‹'}</span>
          <span className="learning-sidebar-toggle-label">
            {sidebarCollapsed ? 'Expand' : 'Collapse'}
          </span>
        </button>

        <p className="learning-nav-label">WORKSPACE</p>
        <nav className="learning-nav" id="learning-navigation" aria-label={`${role} dashboard`}>
          {navigation.map(item => (
            <a key={item.href} href={item.href} title={item.label} onClick={closeMobileMenu}>
              <span className="learning-nav-icon" aria-hidden="true">{item.icon}</span>
              <span className="learning-nav-text">{item.label}</span>
            </a>
          ))}
        </nav>

        <div className="learning-sidebar-bottom">
          <a href="#settings" onClick={closeMobileMenu}>
            <span className="learning-nav-icon" aria-hidden="true">⚙</span>
            <span className="learning-nav-text">Profile & settings</span>
          </a>
          <button type="button" onClick={() => { closeMobileMenu(); onLogout(); }}>
            <span className="learning-nav-icon" aria-hidden="true">↪</span>
            <span className="learning-nav-text">Sign out</span>
          </button>
        </div>
      </aside>

      <main className="learning-main">
        <header className="learning-topbar">
          <div>
            <p className="learning-overline">{role === 'teacher' ? 'TEACHER WORKSPACE' : 'STUDENT WORKSPACE'}</p>
            <h1>Welcome back, {user.fullName?.split(' ')[0] || 'there'} <span aria-hidden="true">✦</span></h1>
            <p>{schoolName}{user.schoolInfo?.schoolCode ? ` · ${user.schoolInfo.schoolCode}` : ''}</p>
          </div>
          <div className="learning-profile">
            <span className="learning-role-chip">{role === 'teacher' ? 'Teacher' : 'Student'}</span>
            <span className="learning-profile-avatar" aria-label={`Profile for ${user.fullName}`}>
              {initials}
            </span>
          </div>
        </header>

        <section className="learning-hero" id="overview">
          <div className="learning-hero-copy">
            <span className="learning-hero-label">{schoolName}</span>
            <h2>{role === 'teacher' ? 'Inspiring learning, every day.' : 'Your learning journey starts here.'}</h2>
            <p>
              {role === 'teacher'
                ? 'Your school community and teaching tools, together in one place.'
                : 'Stay connected with your school community and announcements.'}
            </p>
          </div>
          <div className="learning-hero-art" aria-hidden="true">
            <span className="learning-hero-disc learning-hero-disc-one" />
            <span className="learning-hero-disc learning-hero-disc-two" />
            <span className="learning-hero-icon">{role === 'teacher' ? '✎' : '✦'}</span>
          </div>
        </section>

        {children}

        <section id="school-feed" className="learning-feed-section">
          <Feed user={user} onSessionExpired={onSessionExpired} />
        </section>

        <section className="learning-settings" id="settings">
          <div>
            <span className="learning-section-icon" aria-hidden="true">◎</span>
            <div>
              <p className="learning-overline">YOUR PROFILE</p>
              <h2>Account details</h2>
            </div>
          </div>
          <dl>
            <div><dt>Name</dt><dd>{user.fullName}</dd></div>
            <div><dt>Email</dt><dd>{user.email}</dd></div>
            <div><dt>School</dt><dd>{schoolName}</dd></div>
            {role === 'teacher' && (
              <div>
                <dt>Feed posting</dt>
                <dd>{user.canPostToFeed === true ? 'Enabled by your proprietor' : 'View-only'}</dd>
              </div>
            )}
          </dl>
          <p className="learning-settings-note">
            {role === 'teacher'
              ? 'Contact your school proprietor to update account access or feed posting permissions.'
              : 'Contact your school administrator if your account details need updating.'}
          </p>
        </section>
        <footer className="learning-footer">EDUCORE · A brighter school community</footer>
      </main>
    </div>
  );
}

export default LearningDashboardLayout;
