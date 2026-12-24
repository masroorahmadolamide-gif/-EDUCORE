import './App.css';

function SessionRestoring() {
  return (
    <main className="app-session-loading" role="status" aria-live="polite" aria-busy="true">
      <span className="session-sr-only">Restoring your EDUCORE session</span>
      <div className="session-skeleton-shell" aria-hidden="true">
        <aside className="session-skeleton-sidebar">
          <div className="session-skeleton-brand">
            <span className="session-skeleton-mark" />
            <span className="session-skeleton-brand-copy">
              <span className="session-skeleton-line session-skeleton-brand-name" />
              <span className="session-skeleton-line session-skeleton-brand-caption" />
            </span>
          </div>
          <div className="session-skeleton-nav">
            {[0, 1, 2, 3, 4].map(item => (
              <span className="session-skeleton-line" key={item} />
            ))}
          </div>
        </aside>

        <div className="session-skeleton-content">
          <header className="session-skeleton-topbar">
            <span className="session-skeleton-line session-skeleton-topbar-copy" />
            <span className="session-skeleton-avatar" />
          </header>
          <div className="session-skeleton-mobile-nav">
            <span className="session-skeleton-line" />
            <span className="session-skeleton-line" />
            <span className="session-skeleton-line" />
          </div>
          <section className="session-skeleton-dashboard">
            <div className="session-skeleton-welcome-heading">
              <span className="session-skeleton-line session-skeleton-eyebrow" />
              <span className="session-skeleton-line session-skeleton-heading" />
              <span className="session-skeleton-line session-skeleton-subheading" />
            </div>
            <section className="session-skeleton-stat-grid" aria-label="Loading dashboard statistics">
              {[0, 1, 2].map(item => (
                <div className="session-skeleton-stat-card" key={item}>
                  <span className="session-skeleton-stat-icon" />
                  <span className="session-skeleton-line session-skeleton-stat-label" />
                  <span className="session-skeleton-line session-skeleton-stat-value" />
                </div>
              ))}
            </section>
            <section className="session-skeleton-main-card" aria-label="Loading dashboard content">
              <span className="session-skeleton-line session-skeleton-card-title" />
              <span className="session-skeleton-line session-skeleton-card-intro" />
              <span className="session-skeleton-content-block" />
              <span className="session-skeleton-line session-skeleton-card-footer" />
            </section>
          </section>
        </div>
      </div>
    </main>
  );
}

export default SessionRestoring;
