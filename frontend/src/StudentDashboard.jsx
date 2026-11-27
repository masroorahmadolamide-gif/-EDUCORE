import LearningDashboardLayout from './LearningDashboardLayout';

const navigation = [
  { href: '#overview', label: 'Overview', icon: '▦' },
  { href: '#classes', label: 'My classes', icon: '▤' },
  { href: '#subjects', label: 'My subjects', icon: '◇' },
  { href: '#assignments', label: 'Assignments', icon: '☷' },
  { href: '#school-feed', label: 'School feed', icon: '◉' }
];

const comingSoonSections = [
  {
    id: 'classes',
    eyebrow: 'LEARNING',
    title: 'My classes',
    description: 'Your class schedule will appear here when classroom tools are available.',
    icon: '▤'
  },
  {
    id: 'subjects',
    eyebrow: 'CURRICULUM',
    title: 'My subjects',
    description: 'Subjects linked to your student account will be shown here.',
    icon: '◇'
  },
  {
    id: 'assignments',
    eyebrow: 'CLASSWORK',
    title: 'Assignments',
    description: 'Assignment details and due dates are coming soon.',
    icon: '☷'
  }
];

function StudentDashboard({ user, onLogout, onSessionExpired }) {
  return (
    <LearningDashboardLayout
      user={user}
      role="student"
      onLogout={onLogout}
      onSessionExpired={onSessionExpired}
      navigation={navigation}
    >
      <section className="learning-overview" aria-label="Learning overview">
        <div className="learning-section-heading">
          <div>
            <p className="learning-overline">YOUR LEARNING SPACE</p>
            <h2>Learning overview</h2>
          </div>
          <span className="learning-coming-badge">Tools are being added</span>
        </div>

        <div className="learning-coming-grid">
          {comingSoonSections.map((section, index) => (
            <article
              className="learning-coming-card"
              id={section.id}
              key={section.id}
              style={{ '--learning-card-index': index }}
            >
              <span className="learning-card-icon" aria-hidden="true">{section.icon}</span>
              <p className="learning-overline">{section.eyebrow}</p>
              <h3>{section.title}</h3>
              <p className="learning-card-description">{section.description}</p>
              <span className="learning-coming-label">
                <i aria-hidden="true" />
                Coming soon
              </span>
            </article>
          ))}
        </div>
      </section>
    </LearningDashboardLayout>
  );
}

export default StudentDashboard;
