import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  CalendarRange,
  Check,
  ChevronRight,
  GraduationCap,
  LayoutDashboard,
  Layers3,
  Plus,
  Search,
  ShieldCheck,
  UsersRound,
  X
} from 'lucide-react';
import { requestAcademic } from './academicApi';
import useToast from './useToast';
import './academicManagement.css';

const sections = [
  { id: 'overview', label: 'Overview', title: 'Academic overview', description: 'A clear picture of your school’s academic setup and the next useful steps.', icon: LayoutDashboard, actionLabel: 'Set up academics' },
  { id: 'sessions', label: 'Academic sessions', title: 'Academic sessions', description: 'Create and manage the school years your records belong to.', icon: CalendarRange, actionLabel: 'Add a session', focusId: 'academic-session-name' },
  { id: 'terms', label: 'Terms', title: 'Terms', description: 'Set term dates inside a session and choose the term currently in use.', icon: CalendarDays, actionLabel: 'Add a term', focusId: 'academic-term-name' },
  { id: 'classes', label: 'Classes & arms', title: 'Classes and arms', description: 'Build the class structure your school uses and keep student counts in view.', icon: Layers3, actionLabel: 'Add a class', focusId: 'academic-class-name' },
  { id: 'subjects', label: 'Subjects', title: 'Subjects', description: 'Create your subject list and connect each subject to the right classes.', icon: BookOpen, actionLabel: 'Add a subject', focusId: 'academic-subject-name' },
  { id: 'teachers', label: 'Teacher assignments', title: 'Teacher assignments', description: 'See who teaches each class or subject in a selected academic session.', icon: UsersRound, actionLabel: 'Assign a teacher', focusId: 'teacher-select' },
  { id: 'students', label: 'Student placements', title: 'Student placements', description: 'Place students in classes and arms while keeping their previous records.', icon: GraduationCap, actionLabel: 'Place a student', focusId: 'placement-student' }
];

const dateInputValue = value => {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10);
};

const formatDate = value => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? '—'
    : new Intl.DateTimeFormat('en-NG', { dateStyle: 'medium', timeZone: 'UTC' }).format(date);
};

const recordId = value => {
  if (!value) return '';
  return typeof value === 'object' ? String(value._id || value.id || '') : String(value);
};

const classLabel = academicClass => (
  academicClass?.name
    ? `${academicClass.name}${academicClass.level ? ` · ${academicClass.level}` : ''}`
    : 'Class unavailable'
);

const placementLabel = placement => {
  if (!placement?.academicClass) return 'Not placed';
  const name = typeof placement.academicClass === 'object'
    ? placement.academicClass.name
    : 'Class assigned';
  const arm = typeof placement.arm === 'object' ? placement.arm?.name : '';
  return `${name || 'Class assigned'}${arm ? ` · ${arm}` : ''}`;
};

function AcademicSkeleton() {
  return (
    <div className="ea-academic-skeleton" role="status" aria-label="Loading academic management">
      <div className="ea-academic-skeleton-sidebar"><span /><span /><span /><span /><span /></div>
      <div className="ea-academic-skeleton-content">
        <span className="ea-academic-skeleton-line ea-academic-skeleton-title" />
        <span className="ea-academic-skeleton-line ea-academic-skeleton-subtitle" />
        <div className="ea-academic-skeleton-grid">
          {[0, 1, 2, 3, 4, 5].map(item => (
            <div className="ea-academic-skeleton-card" key={item}>
              <span className="ea-academic-skeleton-line" />
              <span className="ea-academic-skeleton-line" />
              <span className="ea-academic-skeleton-line" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function AcademicManagement({ onSessionExpired }) {
  const toast = useToast();
  const [activeSection, setActiveSection] = useState('overview');
  const [refreshKey, setRefreshKey] = useState(0);
  const [baseLoading, setBaseLoading] = useState(true);
  const [dataLoading, setDataLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [pendingAction, setPendingAction] = useState('');
  const [formError, setFormError] = useState(null);
  const [confirmation, setConfirmation] = useState(null);

  const [sessions, setSessions] = useState([]);
  const [selectedSessionId, setSelectedSessionId] = useState('');
  const [currentTermState, setCurrentTermState] = useState({ sessionId: '', term: null });
  const [terms, setTerms] = useState([]);
  const [classes, setClasses] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [subjectAssignments, setSubjectAssignments] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [teacherAssignments, setTeacherAssignments] = useState([]);
  const [students, setStudents] = useState([]);
  const [studentPages, setStudentPages] = useState(1);
  const [studentPage, setStudentPage] = useState(1);
  const [studentSearchInput, setStudentSearchInput] = useState('');
  const [studentSearch, setStudentSearch] = useState('');
  const [teacherSearch, setTeacherSearch] = useState('');

  const [sessionForm, setSessionForm] = useState({ name: '', startDate: '', endDate: '' });
  const [termForm, setTermForm] = useState({ name: '', startDate: '', endDate: '' });
  const [classForm, setClassForm] = useState({ name: '', level: '', sortOrder: '0' });
  const [armNames, setArmNames] = useState({});
  const [subjectForm, setSubjectForm] = useState({ name: '', code: '' });
  const [subjectClassId, setSubjectClassId] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [teacherForm, setTeacherForm] = useState({
    teacherId: '', sessionId: '', classId: '', subjectId: ''
  });
  const [placementForm, setPlacementForm] = useState({
    studentId: '', classId: '', armId: ''
  });
  const [studentHistoryState, setStudentHistoryState] = useState({ studentId: '', records: [], error: '' });
  const [dialog, setDialog] = useState(null);
  const [dialogForm, setDialogForm] = useState({});

  const request = useCallback(
    (path, options) => requestAcademic(path, options, onSessionExpired),
    [onSessionExpired]
  );

  const activeSession = useMemo(
    () => sessions.find(session => session.isActive) || null,
    [sessions]
  );
  const selectedSession = useMemo(
    () => sessions.find(session => recordId(session._id) === selectedSessionId) || null,
    [sessions, selectedSessionId]
  );
  const activeSessionId = recordId(activeSession?._id);
  const currentTerm = currentTermState.sessionId === activeSessionId ? currentTermState.term : null;
  const currentSection = sections.find(section => section.id === activeSection) || sections[0];

  useEffect(() => {
    if (!activeSessionId) return undefined;
    let current = true;
    request(`/sessions/${activeSessionId}/terms`)
      .then(data => {
        if (current) setCurrentTermState({ sessionId: activeSessionId, term: (data.terms || []).find(term => term.isActive) || null });
      })
      .catch(() => {
        if (current) setCurrentTermState({ sessionId: activeSessionId, term: null });
      });
    return () => { current = false; };
  }, [activeSessionId, request, refreshKey]);

  useEffect(() => {
    let current = true;
    Promise.all([
      request('/sessions'),
      request('/subjects'),
      request('/teachers'),
      request('/teacher-assignments')
    ])
      .then(([sessionData, subjectData, teacherData, assignmentData]) => {
        if (!current) return;
        const nextSessions = sessionData.sessions || [];
        setSessions(nextSessions);
        setSubjects(subjectData.subjects || []);
        setSubjectAssignments(subjectData.assignments || []);
        setTeachers(teacherData.teachers || []);
        setTeacherAssignments(assignmentData.assignments || []);
        setSelectedSessionId(previous => (
          nextSessions.some(session => recordId(session._id) === previous)
            ? previous
            : recordId(nextSessions.find(session => session.isActive)?._id || nextSessions[0]?._id)
        ));
      })
      .catch(error => {
        if (current) setLoadError(error.message || 'Could not load academic management.');
      })
      .finally(() => {
        if (current) setBaseLoading(false);
      });
    return () => { current = false; };
  }, [request, refreshKey]);

  useEffect(() => {
    if (baseLoading) return undefined;
    let current = true;
    const sessionQuery = selectedSessionId ? `?sessionId=${encodeURIComponent(selectedSessionId)}` : '';
    const studentParams = new URLSearchParams({ page: String(studentPage), limit: '50' });
    if (selectedSessionId) studentParams.set('sessionId', selectedSessionId);
    if (studentSearch) studentParams.set('search', studentSearch);

    Promise.all([
      selectedSessionId
        ? request(`/sessions/${selectedSessionId}/terms`)
        : Promise.resolve({ terms: [] }),
      request(`/classes${sessionQuery}`),
      request(`/students?${studentParams.toString()}`)
    ])
      .then(([termData, classData, studentData]) => {
        if (!current) return;
        setTerms(termData.terms || []);
        setClasses(classData.classes || []);
        setStudents(studentData.students || []);
        setStudentPages(studentData.pagination?.pages || 1);
      })
      .catch(error => {
        if (current) setLoadError(error.message || 'Could not load academic records.');
      })
      .finally(() => {
        if (current) setDataLoading(false);
      });
    return () => { current = false; };
  }, [baseLoading, request, selectedSessionId, studentPage, studentSearch, refreshKey]);

  useEffect(() => {
    if (!placementForm.studentId) return undefined;
    let current = true;
    request(`/students/${placementForm.studentId}/placements`)
      .then(data => {
        if (current) setStudentHistoryState({ studentId: placementForm.studentId, records: data.placements || [], error: '' });
      })
      .catch(error => {
        if (current) {
          setStudentHistoryState({ studentId: placementForm.studentId, records: [], error: error.message || 'Could not load this student’s history.' });
          toast.error('Academic history unavailable', error.message || 'Could not load this student’s history.');
        }
      });
    return () => { current = false; };
  }, [placementForm.studentId, request, refreshKey, toast]);

  const refresh = () => {
    setLoadError('');
    setFormError(null);
    setDataLoading(true);
    setRefreshKey(value => value + 1);
  };

  const performAction = async ({ key, path, method = 'POST', body, successTitle = 'Academic record saved' }) => {
    setPendingAction(key);
    setFormError(null);
    setDataLoading(true);
    try {
      const result = await request(path, { method, body });
      toast.success(successTitle, result.message || 'Your changes have been saved.');
      refresh();
      return result;
    } catch (error) {
      setFormError({ key, message: error.message || 'Check the details and try again.' });
      toast.error('Could not save changes', error.message || 'Try again in a moment.');
      return null;
    } finally {
      setPendingAction('');
    }
  };

  const submitSession = async event => {
    event.preventDefault();
    const result = await performAction({
      key: 'create-session',
      path: '/sessions',
      method: 'POST',
      body: sessionForm,
      successTitle: 'Session created'
    });
    if (result) {
      setSessionForm({ name: '', startDate: '', endDate: '' });
      setSelectedSessionId(recordId(result.session?._id));
      setPlacementForm(current => ({ ...current, classId: '', armId: '' }));
    }
  };

  const submitTerm = async event => {
    event.preventDefault();
    if (!selectedSessionId) {
      toast.warning('Choose a session', 'Create or select an academic session before adding a term.');
      return;
    }
    const result = await performAction({
      key: 'create-term',
      path: `/sessions/${selectedSessionId}/terms`,
      method: 'POST',
      body: termForm,
      successTitle: 'Term created'
    });
    if (result) setTermForm({ name: '', startDate: '', endDate: '' });
  };

  const submitClass = async event => {
    event.preventDefault();
    const result = await performAction({
      key: 'create-class',
      path: '/classes',
      method: 'POST',
      body: classForm,
      successTitle: 'Class created'
    });
    if (result) setClassForm({ name: '', level: '', sortOrder: '0' });
  };

  const submitArm = async (event, academicClass) => {
    event.preventDefault();
    const name = armNames[recordId(academicClass._id)]?.trim();
    if (!name) return;
    const result = await performAction({
      key: `create-arm-${academicClass._id}`,
      path: `/classes/${academicClass._id}/arms`,
      method: 'POST',
      body: { name },
      successTitle: 'Class arm created'
    });
    if (result) setArmNames(current => ({ ...current, [recordId(academicClass._id)]: '' }));
  };

  const submitSubject = async event => {
    event.preventDefault();
    const result = await performAction({
      key: 'create-subject',
      path: '/subjects',
      method: 'POST',
      body: subjectForm,
      successTitle: 'Subject created'
    });
    if (result) setSubjectForm({ name: '', code: '' });
  };

  const submitSubjectAssignment = event => {
    event.preventDefault();
    if (!subjectClassId || !subjectId) {
      toast.warning('Choose a class and subject', 'Both selections are required.');
      return;
    }
    void performAction({
      key: 'assign-subject',
      path: `/classes/${subjectClassId}/subjects/${subjectId}`,
      method: 'POST',
      body: {},
      successTitle: 'Subject assigned'
    });
  };

  const submitTeacherAssignment = event => {
    event.preventDefault();
    void performAction({
      key: 'create-teacher-assignment',
      path: '/teacher-assignments',
      method: 'POST',
      body: {
        ...teacherForm,
        sessionId: teacherForm.sessionId || selectedSessionId,
        subjectId: teacherForm.subjectId || null
      },
      successTitle: 'Teacher assigned'
    });
  };

  const chooseStudent = student => {
    const placement = student.currentPlacement;
    setPlacementForm({
      studentId: recordId(student._id),
      classId: recordId(placement?.academicClass),
      armId: recordId(placement?.arm)
    });
  };

  const submitPlacement = event => {
    event.preventDefault();
    if (!placementForm.studentId) {
      toast.warning('Choose a student', 'Select a student from the roster before saving a placement.');
      return;
    }
    void performAction({
      key: 'save-placement',
      path: `/students/${placementForm.studentId}/placements`,
      method: 'POST',
      body: {
        sessionId: selectedSessionId,
        classId: placementForm.classId,
        armId: placementForm.armId || null
      },
      successTitle: 'Student placement saved'
    });
  };

  const requestConfirmation = details => setConfirmation(details);

  const confirmAction = async () => {
    if (!confirmation) return;
    const result = await performAction(confirmation.request);
    if (result) setConfirmation(null);
  };

  const focusPrimaryField = () => {
    if (activeSection === 'overview') {
      setActiveSection('sessions');
      window.setTimeout(() => document.getElementById('academic-session-name')?.focus(), 0);
      return;
    }
    if (!currentSection.focusId) return;
    const field = document.getElementById(currentSection.focusId);
    field?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    field?.focus({ preventScroll: true });
  };

  const openEdit = (type, record) => {
    const form = type === 'session' || type === 'term'
      ? { name: record.name, startDate: dateInputValue(record.startDate), endDate: dateInputValue(record.endDate) }
      : type === 'class'
        ? { name: record.name, level: record.level || '', sortOrder: String(record.sortOrder || 0), isActive: record.isActive }
        : type === 'arm'
          ? { name: record.name, isActive: record.isActive }
          : type === 'subject'
            ? { name: record.name, code: record.code }
            : {
              teacherId: recordId(record.teacher),
              sessionId: recordId(record.academicSession),
              classId: recordId(record.academicClass),
              subjectId: recordId(record.subject)
            };
    setDialog({ type, record });
    setDialogForm(form);
  };

  const submitDialog = async event => {
    event.preventDefault();
    if (!dialog) return;
    const { type, record } = dialog;
    const routes = {
      session: [`/sessions/${record._id}`, 'Academic session updated'],
      term: [`/terms/${record._id}`, 'Term updated'],
      class: [`/classes/${record._id}`, 'Class updated'],
      arm: [`/arms/${record._id}`, 'Class arm updated'],
      subject: [`/subjects/${record._id}`, 'Subject updated'],
      teacher: [`/teacher-assignments/${record._id}`, 'Teacher assignment updated']
    };
    const [path, successTitle] = routes[type];
    const result = await performAction({
      key: `edit-${type}`,
      path,
      method: 'PATCH',
      body: dialogForm,
      successTitle
    });
    if (result) setDialog(null);
  };

  const activeSubjectsForSelectedClass = subjectAssignments
    .filter(item => item.isActive && recordId(item.academicClass) === teacherForm.classId)
    .map(item => item.subject)
    .filter(Boolean);

  const selectedStudent = students.find(student => recordId(student._id) === placementForm.studentId);
  const studentHistory = studentHistoryState.studentId === placementForm.studentId
    ? studentHistoryState.records
    : [];
  const historyLoading = Boolean(placementForm.studentId && studentHistoryState.studentId !== placementForm.studentId);
  const activeClasses = classes.filter(academicClass => academicClass.isActive);
  const activeSubjectCount = subjects.filter(subject => subject.isActive).length;
  const activeTeacherAssignmentCount = teacherAssignments.filter(assignment => assignment.isActive).length;
  const studentPlacementCount = classes.reduce((total, academicClass) => total + (academicClass.studentCount || 0), 0);
  const filteredTeacherAssignments = teacherAssignments.filter(assignment => {
    const search = teacherSearch.trim().toLocaleLowerCase();
    if (!search) return true;
    return [
      assignment.teacher?.fullName,
      assignment.academicClass?.name,
      assignment.academicSession?.name,
      assignment.subject?.name
    ].some(value => String(value || '').toLocaleLowerCase().includes(search));
  });
  const dialogTitle = dialog
    ? `Edit ${dialog.type === 'teacher' ? 'teacher assignment' : dialog.type}`
    : '';
  const formErrorFor = key => formError?.key === key
    ? <p className="ea-academic-form-error" role="alert">{formError.message}</p>
    : null;

  if (baseLoading) return <AcademicSkeleton />;
  if (loadError && !sessions.length && !classes.length && !subjects.length) {
    return (
      <section className="ea-academic-error" role="alert">
        <div className="ea-academic-error-icon"><ShieldCheck size={22} aria-hidden="true" /></div>
        <strong>Academic management could not load</strong>
        <p>{loadError}</p>
        <button type="button" className="ea-secondary-button" onClick={refresh}>Try again</button>
      </section>
    );
  }

  const statCards = [
    { label: 'Classes', value: activeClasses.length, detail: 'Active classes', icon: Layers3, tone: 'orange' },
    { label: 'Subjects', value: activeSubjectCount, detail: 'Available subjects', icon: BookOpen, tone: 'blue' },
    { label: 'Teacher assignments', value: activeTeacherAssignmentCount, detail: 'Active assignments', icon: UsersRound, tone: 'green' },
    { label: 'Student placements', value: studentPlacementCount, detail: selectedSession ? 'In ' + selectedSession.name : 'Select a session', icon: GraduationCap, tone: 'purple' }
  ];
  const hasAcademicSetup = sessions.length > 0 || activeClasses.length > 0 || activeSubjectCount > 0;

  return (
    <section className="ea-academic-page">
      <header className="ea-academic-page-header">
        <div>
          <p className="ea-eyebrow">SCHOOL ADMINISTRATION</p>
          <h1>Academic management</h1>
          <p>Set up your school year, organize classes and connect students with their teachers.</p>
        </div>
        <div className="ea-academic-current-card">
          <span className="ea-academic-current-icon"><CalendarRange size={20} aria-hidden="true" /></span>
          <div>
            <span className="ea-academic-label">CURRENT ACADEMIC YEAR</span>
            <strong>{activeSession?.name || 'Not set up yet'}</strong>
            <small>{activeSession ? (currentTerm?.name || 'No active term') : 'Create a session to get started'}</small>
          </div>
        </div>
      </header>

      {loadError && <div className="ea-academic-page-alert" role="alert"><span>{loadError}</span><button type="button" onClick={refresh}>Retry</button></div>}

      <div className="ea-academic-workspace">
        <aside className="ea-academic-navigation">
          <p className="ea-academic-nav-title">ACADEMIC WORKSPACE</p>
          <nav aria-label="Academic management sections">
            {sections.map(section => {
              const SectionIcon = section.icon;
              return (
                <button
                  type="button"
                  key={section.id}
                  className={activeSection === section.id ? 'is-active' : ''}
                  onClick={() => setActiveSection(section.id)}
                  aria-current={activeSection === section.id ? 'page' : undefined}
                >
                  <SectionIcon size={19} strokeWidth={1.8} aria-hidden="true" />
                  <span>{section.label}</span>
                  {activeSection === section.id && <ChevronRight size={17} aria-hidden="true" />}
                </button>
              );
            })}
          </nav>
          <div className="ea-academic-nav-note">
            <span><ShieldCheck size={18} aria-hidden="true" /></span>
            <strong>Your school records</strong>
            <p>Academic information is only visible to your school community.</p>
          </div>
        </aside>

        <div className="ea-academic-main">
          <div className="ea-academic-mobile-navigation">
            <label htmlFor="academic-section-select">Academic workspace</label>
            <select id="academic-section-select" value={activeSection} onChange={event => setActiveSection(event.target.value)}>
              {sections.map(section => <option key={section.id} value={section.id}>{section.label}</option>)}
            </select>
          </div>

          <div className="ea-academic-section-heading">
            <div>
              <span className="ea-academic-section-kicker">ACADEMIC WORKSPACE</span>
              <h2>{currentSection.title}</h2>
              <p>{currentSection.description}</p>
            </div>
            <button type="button" className="ea-academic-primary-action" onClick={focusPrimaryField}>
              <Plus size={18} aria-hidden="true" />
              <span>{currentSection.actionLabel}</span>
            </button>
          </div>

          <div className="ea-academic-session-context">
            <div className="ea-academic-context-copy">
              <span className="ea-academic-context-dot" />
              <div>
                <span>Viewing records for</span>
                <strong>{selectedSession?.name || 'No session selected'}</strong>
              </div>
              {selectedSession && <small>{formatDate(selectedSession.startDate)} – {formatDate(selectedSession.endDate)}</small>}
            </div>
            <div className="ea-academic-context-select">
              <label htmlFor="academic-session-context">Working session</label>
              <select
                id="academic-session-context"
                value={selectedSessionId}
                onChange={event => {
                  setDataLoading(true);
                  setSelectedSessionId(event.target.value);
                  setStudentPage(1);
                  setPlacementForm(previous => ({ ...previous, classId: '', armId: '' }));
                }}
              >
                <option value="">No session selected</option>
                {sessions.map(session => <option value={session._id} key={session._id}>{session.name}{session.isActive ? ' · Active' : ''}</option>)}
              </select>
            </div>
            {dataLoading && <span className="ea-academic-refresh-skeleton" role="status" aria-label="Refreshing academic records"><i /><i /><i /></span>}
          </div>

          {activeSection === 'overview' && (
            <div className="ea-academic-overview">
              {!hasAcademicSetup && (
                <section className="ea-academic-setup-empty">
                  <span className="ea-academic-setup-icon"><CalendarRange size={25} aria-hidden="true" /></span>
                  <div>
                    <span className="ea-academic-section-kicker">A GOOD PLACE TO BEGIN</span>
                    <h3>Set up your school’s academic year</h3>
                    <p>Create a session first. Then add terms, classes, subjects and student placements as your school is ready.</p>
                    <button type="button" className="ea-primary-button" onClick={() => { setActiveSection('sessions'); window.setTimeout(() => document.getElementById('academic-session-name')?.focus(), 0); }}>
                      <Plus size={17} aria-hidden="true" /> Create your first session
                    </button>
                  </div>
                </section>
              )}
              <div className="ea-academic-overview-grid">
                <article className="ea-academic-overview-card ea-academic-overview-feature">
                  <span className="ea-academic-stat-icon orange"><CalendarRange size={20} aria-hidden="true" /></span>
                  <div><span>Current academic session</span><strong>{activeSession?.name || 'Not set up'}</strong><small>{activeSession ? formatDate(activeSession.startDate) + ' – ' + formatDate(activeSession.endDate) : 'Create a session to organize school records.'}</small></div>
                  {activeSession && <span className="ea-academic-status is-active">Active</span>}
                </article>
                <article className="ea-academic-overview-card ea-academic-overview-feature">
                  <span className="ea-academic-stat-icon blue"><CalendarDays size={20} aria-hidden="true" /></span>
                  <div><span>Current term</span><strong>{currentTerm?.name || 'Not set up'}</strong><small>{currentTerm ? formatDate(currentTerm.startDate) + ' – ' + formatDate(currentTerm.endDate) : 'Activate a term in the current session.'}</small></div>
                  {currentTerm && <span className="ea-academic-status is-active">Active</span>}
                </article>
                {statCards.map(card => {
                  const StatIcon = card.icon;
                  return (
                    <article className="ea-academic-overview-card ea-academic-overview-stat" key={card.label}>
                      <span className={'ea-academic-stat-icon ' + card.tone}><StatIcon size={20} aria-hidden="true" /></span>
                      <div><span>{card.label}</span><strong>{card.value}</strong><small>{card.detail}</small></div>
                    </article>
                  );
                })}
              </div>

              <section className="ea-academic-shortcuts">
                <div className="ea-academic-panel-heading">
                  <div><h3>Quick actions</h3><p>Go straight to a task you want to complete.</p></div>
                </div>
                <div className="ea-academic-shortcut-grid">
                  {[
                    { id: 'sessions', title: 'Plan a school year', text: 'Create or update an academic session.', icon: CalendarRange },
                    { id: 'classes', title: 'Set up classes', text: 'Create classes and add arms.', icon: Layers3 },
                    { id: 'subjects', title: 'Organize subjects', text: 'Build your subject list and class links.', icon: BookOpen },
                    { id: 'students', title: 'Place students', text: 'Assign students and review their history.', icon: GraduationCap }
                  ].map(shortcut => {
                    const ShortcutIcon = shortcut.icon;
                    return (
                      <button type="button" className="ea-academic-shortcut" key={shortcut.id} onClick={() => setActiveSection(shortcut.id)}>
                        <span className="ea-academic-shortcut-icon"><ShortcutIcon size={19} aria-hidden="true" /></span>
                        <span><strong>{shortcut.title}</strong><small>{shortcut.text}</small></span>
                        <ArrowRight size={17} aria-hidden="true" />
                      </button>
                    );
                  })}
                </div>
              </section>

              {hasAcademicSetup && (
                <section className="ea-academic-setup-guide">
                  <div><span className="ea-academic-section-kicker">ACADEMIC SETUP</span><h3>Keep your records in order</h3><p>Start with a session, then connect terms, classes, subjects and people.</p></div>
                  <ol>
                    <li className={activeSession ? 'is-complete' : ''}><span>{activeSession ? <Check size={14} aria-hidden="true" /> : '1'}</span><button type="button" onClick={() => setActiveSection('sessions')}>Academic session</button></li>
                    <li className={currentTerm ? 'is-complete' : ''}><span>{currentTerm ? <Check size={14} aria-hidden="true" /> : '2'}</span><button type="button" onClick={() => setActiveSection('terms')}>Current term</button></li>
                    <li className={activeClasses.length ? 'is-complete' : ''}><span>{activeClasses.length ? <Check size={14} aria-hidden="true" /> : '3'}</span><button type="button" onClick={() => setActiveSection('classes')}>Classes and arms</button></li>
                    <li className={activeSubjectCount ? 'is-complete' : ''}><span>{activeSubjectCount ? <Check size={14} aria-hidden="true" /> : '4'}</span><button type="button" onClick={() => setActiveSection('subjects')}>Subjects</button></li>
                  </ol>
                </section>
              )}
            </div>
          )}

          {activeSection === 'sessions' && (
            <div className="ea-academic-section">
              <section className="ea-academic-panel ea-academic-form-panel">
                <div className="ea-academic-panel-heading">
                  <span className="ea-academic-panel-icon orange"><CalendarRange size={20} aria-hidden="true" /></span>
                  <div><h3>Create an academic session</h3><p>For example, 2026/2027. Only one session can be active at a time.</p></div>
                </div>
                <form className="ea-academic-form-grid" onSubmit={submitSession}>
                  <div className="ea-field"><label htmlFor="academic-session-name">Session name</label><input id="academic-session-name" value={sessionForm.name} onChange={event => setSessionForm(previous => ({ ...previous, name: event.target.value }))} placeholder="e.g. 2026/2027" maxLength="40" required /><small>Use the name your school commonly recognizes.</small></div>
                  <div className="ea-field"><label htmlFor="academic-session-start">Start date</label><input id="academic-session-start" type="date" value={sessionForm.startDate} onChange={event => setSessionForm(previous => ({ ...previous, startDate: event.target.value }))} required /></div>
                  <div className="ea-field"><label htmlFor="academic-session-end">End date</label><input id="academic-session-end" type="date" value={sessionForm.endDate} onChange={event => setSessionForm(previous => ({ ...previous, endDate: event.target.value }))} required /></div>
                  <button type="submit" className="ea-primary-button" disabled={Boolean(pendingAction)}>{pendingAction === 'create-session' ? 'Saving session…' : 'Create session'}</button>
                </form>
                {formErrorFor('create-session')}
              </section>

              <section className="ea-academic-data-section">
                <div className="ea-academic-panel-heading ea-academic-list-heading"><div><h3>Your sessions</h3><p>Review previous, current and upcoming school years.</p></div><span className="ea-academic-count">{sessions.length} {sessions.length === 1 ? 'session' : 'sessions'}</span></div>
                {sessions.length === 0
                  ? <div className="ea-academic-empty"><span><CalendarRange size={22} aria-hidden="true" /></span><strong>No academic sessions yet</strong><p>Create your first session above to begin setting up terms, classes and placements.</p><button type="button" className="ea-secondary-button" onClick={focusPrimaryField}>Create a session</button></div>
                  : <div className="ea-academic-session-grid">{sessions.map(session => (
                    <article className={'ea-academic-session-card' + (session.isActive ? ' is-active' : '')} key={session._id}>
                      <div className="ea-academic-record-topline"><span className="ea-academic-eyebrow">ACADEMIC SESSION</span><span className={'ea-academic-status' + (session.isActive ? ' is-active' : '')}>{session.isActive ? 'Current' : 'Previous or upcoming'}</span></div>
                      <h3>{session.name}</h3>
                      <p className="ea-academic-date-range">{formatDate(session.startDate)} – {formatDate(session.endDate)}</p>
                      <div className="ea-academic-actions">
                        <button type="button" className="ea-secondary-button" onClick={() => openEdit('session', session)}>Edit session</button>
                        <button type="button" className="ea-primary-button" onClick={() => requestConfirmation({ title: 'Change the active session?', description: 'The current session will be replaced. Its student and term records will stay in your school history.', confirmLabel: 'Set active session', request: { key: 'activate-' + session._id, path: '/sessions/' + session._id + '/activate', successTitle: 'Active session updated' } })} disabled={session.isActive || Boolean(pendingAction)}>{session.isActive ? 'Current session' : 'Set as current'}</button>
                      </div>
                    </article>
                  ))}</div>}
              </section>
            </div>
          )}

          {activeSection === 'terms' && (
            <div className="ea-academic-section">
              <section className="ea-academic-panel ea-academic-form-panel">
                <div className="ea-academic-panel-heading">
                  <span className="ea-academic-panel-icon blue"><CalendarDays size={20} aria-hidden="true" /></span>
                  <div><h3>Add a term</h3><p>Term dates must fit inside the working session selected above.</p></div>
                </div>
                {!selectedSessionId && <p className="ea-academic-help-alert">Choose or create a session before adding its terms.</p>}
                <form className="ea-academic-form-grid" onSubmit={submitTerm}>
                  <div className="ea-field"><label htmlFor="academic-term-name">Term name</label><input id="academic-term-name" value={termForm.name} onChange={event => setTermForm(previous => ({ ...previous, name: event.target.value }))} placeholder="e.g. Term 1" maxLength="60" required /><small>Use names that match your school calendar.</small></div>
                  <div className="ea-field"><label htmlFor="academic-term-start">Start date</label><input id="academic-term-start" type="date" value={termForm.startDate} onChange={event => setTermForm(previous => ({ ...previous, startDate: event.target.value }))} required /></div>
                  <div className="ea-field"><label htmlFor="academic-term-end">End date</label><input id="academic-term-end" type="date" value={termForm.endDate} onChange={event => setTermForm(previous => ({ ...previous, endDate: event.target.value }))} required /></div>
                  <button type="submit" className="ea-primary-button" disabled={!selectedSessionId || Boolean(pendingAction)}>{pendingAction === 'create-term' ? 'Saving term…' : 'Add term'}</button>
                </form>
                {formErrorFor('create-term')}
              </section>
              <section className="ea-academic-data-section">
                <div className="ea-academic-panel-heading ea-academic-list-heading"><div><h3>{selectedSession?.name || 'Selected session'} terms</h3><p>Activate the term your school is using now.</p></div><span className="ea-academic-count">{terms.length} {terms.length === 1 ? 'term' : 'terms'}</span></div>
                {terms.length === 0
                  ? <div className="ea-academic-empty"><span><CalendarDays size={22} aria-hidden="true" /></span><strong>No terms for this session</strong><p>Add the first term above and choose its school dates.</p></div>
                  : <div className="ea-academic-table-wrap"><table className="ea-academic-table"><thead><tr><th>Term</th><th>Dates</th><th>Status</th><th>Actions</th></tr></thead><tbody>{terms.map(term => (
                    <tr key={term._id}>
                      <td data-label="Term"><strong>{term.name}</strong></td>
                      <td data-label="Dates">{formatDate(term.startDate)} – {formatDate(term.endDate)}</td>
                      <td data-label="Status"><span className={'ea-academic-status' + (term.isActive ? ' is-active' : '')}>{term.isActive ? 'Current term' : 'Not active'}</span></td>
                      <td data-label="Actions"><div className="ea-academic-actions"><button type="button" className="ea-secondary-button" onClick={() => openEdit('term', term)}>Edit term</button><button type="button" className="ea-primary-button" onClick={() => requestConfirmation({ title: 'Make this the current term?', description: 'The other active term will be replaced. Existing term and placement records will be kept.', confirmLabel: 'Set current term', request: { key: 'activate-term-' + term._id, path: '/terms/' + term._id + '/activate', successTitle: 'Current term updated' } })} disabled={!selectedSession?.isActive || term.isActive || Boolean(pendingAction)}>{term.isActive ? 'Current term' : 'Set as current'}</button></div></td>
                    </tr>
                  ))}</tbody></table></div>}
              </section>
            </div>
          )}

          {activeSection === 'classes' && (
            <div className="ea-academic-section">
              <section className="ea-academic-panel ea-academic-form-panel">
                <div className="ea-academic-panel-heading"><span className="ea-academic-panel-icon orange"><Layers3 size={20} aria-hidden="true" /></span><div><h3>Create a class</h3><p>Use the names and levels that fit your school. You can add arms after saving.</p></div></div>
                <form className="ea-academic-form-grid" onSubmit={submitClass}>
                  <div className="ea-field"><label htmlFor="academic-class-name">Class name</label><input id="academic-class-name" value={classForm.name} onChange={event => setClassForm(previous => ({ ...previous, name: event.target.value }))} placeholder="e.g. Year 1, JSS 1 or Grade 6" maxLength="80" required /></div>
                  <div className="ea-field"><label htmlFor="academic-class-level">School level <span>Optional</span></label><input id="academic-class-level" value={classForm.level} onChange={event => setClassForm(previous => ({ ...previous, level: event.target.value }))} placeholder="e.g. Primary or Junior secondary" maxLength="80" /></div>
                  <div className="ea-field"><label htmlFor="academic-class-order">Display order <span>Optional</span></label><input id="academic-class-order" type="number" min="0" max="10000" value={classForm.sortOrder} onChange={event => setClassForm(previous => ({ ...previous, sortOrder: event.target.value }))} /></div>
                  <button type="submit" className="ea-primary-button" disabled={Boolean(pendingAction)}>{pendingAction === 'create-class' ? 'Saving class…' : 'Create class'}</button>
                </form>
                {formErrorFor('create-class')}
              </section>
              <section className="ea-academic-data-section">
                <div className="ea-academic-panel-heading ea-academic-list-heading"><div><h3>Classes and arms</h3><p>Student counts are for the selected session.</p></div><span className="ea-academic-count">{activeClasses.length} active {activeClasses.length === 1 ? 'class' : 'classes'}</span></div>
                {classes.length === 0
                  ? <div className="ea-academic-empty"><span><Layers3 size={22} aria-hidden="true" /></span><strong>No classes configured</strong><p>Create your first class above. Class names and school levels are fully configurable.</p></div>
                  : <div className="ea-academic-class-grid">{classes.map(academicClass => (
                    <article className={'ea-academic-class-card' + (academicClass.isActive ? '' : ' is-inactive')} key={academicClass._id}>
                      <div className="ea-academic-class-heading"><div><span className="ea-academic-eyebrow">{academicClass.level || 'SCHOOL CLASS'}</span><h3>{academicClass.name}</h3></div><div className="ea-academic-class-count"><strong>{academicClass.studentCount || 0}</strong><span>students in {selectedSession?.name || 'this session'}</span></div></div>
                      <div className="ea-academic-class-tools"><span className={'ea-academic-status' + (academicClass.isActive ? ' is-active' : '')}>{academicClass.isActive ? 'Active' : 'Inactive'}</span><button type="button" className="ea-secondary-button" onClick={() => openEdit('class', academicClass)}>Edit class</button><button type="button" className="ea-secondary-button" onClick={() => requestConfirmation({ title: academicClass.isActive ? 'Deactivate this class?' : 'Reactivate this class?', description: academicClass.isActive ? 'Students and past records will remain saved. New placements will no longer use this class.' : 'This class will be available for new placements again.', confirmLabel: academicClass.isActive ? 'Deactivate class' : 'Reactivate class', request: { key: 'class-status-' + academicClass._id, path: '/classes/' + academicClass._id, method: 'PATCH', body: { isActive: !academicClass.isActive }, successTitle: academicClass.isActive ? 'Class deactivated' : 'Class reactivated' } })} disabled={Boolean(pendingAction)}>{academicClass.isActive ? 'Deactivate' : 'Reactivate'}</button></div>
                      <div className="ea-academic-arms"><div className="ea-academic-arms-heading"><h4>Arms</h4><span>{academicClass.arms.length}</span></div>
                        {academicClass.arms.length === 0 && <p className="ea-academic-muted">No arms yet. Add one if your class is divided into groups.</p>}
                        {academicClass.arms.map(arm => (
                          <div className="ea-academic-arm-row" key={arm._id}><div><strong>{arm.name}</strong><span className={'ea-academic-status' + (arm.isActive ? ' is-active' : '')}>{arm.isActive ? 'Active' : 'Inactive'}</span></div><button type="button" className="ea-academic-text-button" onClick={() => openEdit('arm', arm)}>Edit</button><button type="button" className="ea-academic-text-button" onClick={() => requestConfirmation({ title: arm.isActive ? 'Deactivate this arm?' : 'Reactivate this arm?', description: arm.isActive ? 'Past student records will stay in place. New students cannot be assigned to this arm.' : 'Students can be assigned to this arm again.', confirmLabel: arm.isActive ? 'Deactivate arm' : 'Reactivate arm', request: { key: 'arm-status-' + arm._id, path: '/arms/' + arm._id, method: 'PATCH', body: { isActive: !arm.isActive }, successTitle: arm.isActive ? 'Arm deactivated' : 'Arm reactivated' } })} disabled={Boolean(pendingAction)}>{arm.isActive ? 'Deactivate' : 'Reactivate'}</button></div>
                        ))}
                        {academicClass.isActive && <form className="ea-academic-arm-form" onSubmit={event => void submitArm(event, academicClass)}><label htmlFor={'new-arm-' + academicClass._id}>Add an arm</label><div><input id={'new-arm-' + academicClass._id} value={armNames[recordId(academicClass._id)] || ''} onChange={event => setArmNames(current => ({ ...current, [recordId(academicClass._id)]: event.target.value }))} placeholder="e.g. A" maxLength="40" required /><button type="submit" className="ea-secondary-button" disabled={Boolean(pendingAction)}>Add arm</button></div>{formErrorFor('create-arm-' + academicClass._id)}</form>}
                      </div>
                    </article>
                  ))}</div>}
              </section>
            </div>
          )}

          {activeSection === 'subjects' && (
            <div className="ea-academic-section">
              <section className="ea-academic-panel ea-academic-form-panel">
                <div className="ea-academic-panel-heading"><span className="ea-academic-panel-icon blue"><BookOpen size={20} aria-hidden="true" /></span><div><h3>Add a subject</h3><p>Give each subject a clear name and a short code your school recognizes.</p></div></div>
                <form className="ea-academic-form-grid ea-academic-subject-create-form" onSubmit={submitSubject}>
                  <div className="ea-field"><label htmlFor="academic-subject-name">Subject name</label><input id="academic-subject-name" value={subjectForm.name} onChange={event => setSubjectForm(previous => ({ ...previous, name: event.target.value }))} placeholder="e.g. Mathematics" maxLength="100" required /></div>
                  <div className="ea-field"><label htmlFor="academic-subject-code">Subject code</label><input id="academic-subject-code" value={subjectForm.code} onChange={event => setSubjectForm(previous => ({ ...previous, code: event.target.value.toUpperCase() }))} placeholder="e.g. MATH" maxLength="24" required /><small>Codes are saved in uppercase.</small></div>
                  <button type="submit" className="ea-primary-button" disabled={Boolean(pendingAction)}>{pendingAction === 'create-subject' ? 'Saving subject…' : 'Create subject'}</button>
                </form>
                {formErrorFor('create-subject')}
              </section>

              <section className="ea-academic-panel ea-academic-form-panel">
                <div className="ea-academic-panel-heading"><span className="ea-academic-panel-icon orange"><Plus size={20} aria-hidden="true" /></span><div><h3>Connect a subject to a class</h3><p>Only subjects assigned to a class can be selected for subject teaching.</p></div></div>
                <form className="ea-academic-form-grid ea-academic-assignment-form" onSubmit={submitSubjectAssignment}>
                  <div className="ea-field"><label htmlFor="subject-class-select">Class</label><select id="subject-class-select" value={subjectClassId} onChange={event => setSubjectClassId(event.target.value)} required><option value="">Choose a class</option>{activeClasses.map(item => <option key={item._id} value={item._id}>{classLabel(item)}</option>)}</select></div>
                  <div className="ea-field"><label htmlFor="subject-select">Subject</label><select id="subject-select" value={subjectId} onChange={event => setSubjectId(event.target.value)} required><option value="">Choose a subject</option>{subjects.filter(item => item.isActive).map(item => <option key={item._id} value={item._id}>{item.name} · {item.code}</option>)}</select></div>
                  <button type="submit" className="ea-primary-button" disabled={Boolean(pendingAction)}>Assign subject</button>
                </form>
                {formErrorFor('assign-subject')}
              </section>

              <section className="ea-academic-data-section">
                <div className="ea-academic-panel-heading ea-academic-list-heading"><div><h3>Subject directory</h3><p>Review each subject and the classes where it is currently assigned.</p></div><span className="ea-academic-count">{subjects.length} {subjects.length === 1 ? 'subject' : 'subjects'}</span></div>
                {subjects.length === 0
                  ? <div className="ea-academic-empty"><span><BookOpen size={22} aria-hidden="true" /></span><strong>No subjects configured</strong><p>Add your first subject above. You can assign it to one or more classes afterward.</p></div>
                  : <div className="ea-academic-subject-grid">{subjects.map(subject => {
                    const linkedClasses = subjectAssignments.filter(item => recordId(item.subject) === recordId(subject._id));
                    return <article className="ea-academic-subject-card" key={subject._id}>
                      <div className="ea-academic-subject-heading"><div><h3>{subject.name}</h3><span>{subject.code}</span></div><button type="button" className="ea-secondary-button" onClick={() => openEdit('subject', subject)}>Edit subject</button></div>
                      <div className="ea-academic-linked-classes"><strong>Class assignments</strong>
                        {linkedClasses.length === 0 ? <p className="ea-academic-muted">Not assigned to a class yet.</p> : linkedClasses.map(link => <div className="ea-academic-linked-row" key={link._id}><span>{link.academicClass?.name || 'Class unavailable'}</span><span className={'ea-academic-status' + (link.isActive ? ' is-active' : '')}>{link.isActive ? 'Assigned' : 'Removed'}</span>{link.isActive && <button type="button" className="ea-academic-text-button" onClick={() => requestConfirmation({ title: 'Remove this subject from the class?', description: 'The subject will no longer appear for new class teaching assignments. Existing academic history will remain saved.', confirmLabel: 'Remove subject', request: { key: 'remove-subject-' + link._id, path: '/classes/' + recordId(link.academicClass) + '/subjects/' + recordId(subject._id), method: 'DELETE', successTitle: 'Subject removed from class' } })}>Remove</button>}</div>)}
                      </div>
                    </article>;
                  })}</div>}
              </section>
            </div>
          )}

          {activeSection === 'teachers' && (
            <div className="ea-academic-section">
              <section className="ea-academic-panel ea-academic-form-panel">
                <div className="ea-academic-panel-heading"><span className="ea-academic-panel-icon blue"><UsersRound size={20} aria-hidden="true" /></span><div><h3>Assign a teacher</h3><p>Choose a session and class. Leave the subject empty to assign a class teacher.</p></div></div>
                <form className="ea-academic-form-grid ea-academic-assignment-form" onSubmit={submitTeacherAssignment}>
                  <div className="ea-field"><label htmlFor="teacher-select">Teacher</label><select id="teacher-select" value={teacherForm.teacherId} onChange={event => setTeacherForm(previous => ({ ...previous, teacherId: event.target.value }))} required><option value="">Choose a teacher</option>{teachers.map(teacher => <option key={teacher._id} value={teacher._id}>{teacher.fullName}{teacher.teacherId ? ' · ' + teacher.teacherId : ''}</option>)}</select></div>
                  <div className="ea-field"><label htmlFor="teacher-session-select">Academic session</label><select id="teacher-session-select" value={teacherForm.sessionId || selectedSessionId} onChange={event => setTeacherForm(previous => ({ ...previous, sessionId: event.target.value }))} required><option value="">Choose a session</option>{sessions.map(session => <option key={session._id} value={session._id}>{session.name}</option>)}</select></div>
                  <div className="ea-field"><label htmlFor="teacher-class-select">Class</label><select id="teacher-class-select" value={teacherForm.classId} onChange={event => setTeacherForm(previous => ({ ...previous, classId: event.target.value, subjectId: '' }))} required><option value="">Choose a class</option>{activeClasses.map(item => <option key={item._id} value={item._id}>{classLabel(item)}</option>)}</select></div>
                  <div className="ea-field"><label htmlFor="teacher-subject-select">Subject <span>Optional</span></label><select id="teacher-subject-select" value={teacherForm.subjectId} onChange={event => setTeacherForm(previous => ({ ...previous, subjectId: event.target.value }))}><option value="">Whole class</option>{activeSubjectsForSelectedClass.map(subject => <option key={subject._id} value={subject._id}>{subject.name} · {subject.code}</option>)}</select></div>
                  <button type="submit" className="ea-primary-button" disabled={!teachers.length || Boolean(pendingAction)}>{pendingAction === 'create-teacher-assignment' ? 'Saving assignment…' : 'Assign teacher'}</button>
                  {!teachers.length && <p className="ea-academic-form-note">No active teachers are registered yet. Create a teacher account before making an assignment.</p>}
                </form>
                {formErrorFor('create-teacher-assignment')}
              </section>
              <section className="ea-academic-data-section">
                <div className="ea-academic-panel-heading ea-academic-list-heading"><div><h3>Teacher assignments</h3><p>Assignments stay connected to their session and class.</p></div><label className="ea-academic-search"><Search size={18} aria-hidden="true" /><input aria-label="Search teacher assignments" value={teacherSearch} onChange={event => setTeacherSearch(event.target.value)} placeholder="Search teacher, class or subject" /></label></div>
                {teacherAssignments.length === 0
                  ? <div className="ea-academic-empty"><span><UsersRound size={22} aria-hidden="true" /></span><strong>No teacher assignments yet</strong><p>Choose a teacher, session and class above to create your first assignment.</p></div>
                  : filteredTeacherAssignments.length === 0
                    ? <div className="ea-academic-empty"><span><Search size={22} aria-hidden="true" /></span><strong>No matching assignments</strong><p>Try another teacher, class or subject name.</p></div>
                    : <div className="ea-academic-table-wrap"><table className="ea-academic-table"><thead><tr><th>Teacher</th><th>Session and class</th><th>Subject</th><th>Status</th><th>Actions</th></tr></thead><tbody>{filteredTeacherAssignments.map(assignment => (
                      <tr key={assignment._id}>
                        <td data-label="Teacher"><strong>{assignment.teacher?.fullName || 'Teacher unavailable'}</strong><small>{assignment.teacher?.teacherId || ''}</small></td>
                        <td data-label="Session and class">{assignment.academicSession?.name || 'Session'}<small>{classLabel(assignment.academicClass)}</small></td>
                        <td data-label="Subject">{assignment.subject?.name || 'Class teacher'}</td>
                        <td data-label="Status"><span className={'ea-academic-status' + (assignment.isActive ? ' is-active' : '')}>{assignment.isActive ? 'Active' : 'Removed'}</span></td>
                        <td data-label="Actions"><div className="ea-academic-actions">{assignment.isActive && <><button type="button" className="ea-secondary-button" onClick={() => openEdit('teacher', assignment)}>Edit</button><button type="button" className="ea-academic-text-button" onClick={() => requestConfirmation({ title: 'Remove this teacher assignment?', description: 'The teacher will no longer be assigned to this class or subject. The saved assignment record will remain in history.', confirmLabel: 'Remove assignment', request: { key: 'remove-teacher-' + assignment._id, path: '/teacher-assignments/' + assignment._id, method: 'DELETE', successTitle: 'Teacher assignment removed' } })}>Remove</button></>}</div></td>
                      </tr>
                    ))}</tbody></table></div>}
              </section>
            </div>
          )}

          {activeSection === 'students' && (
            <div className="ea-academic-section">
              <section className="ea-academic-panel ea-academic-form-panel">
                <div className="ea-academic-panel-heading"><span className="ea-academic-panel-icon orange"><GraduationCap size={20} aria-hidden="true" /></span><div><h3>Place or promote a student</h3><p>Changing a student’s class keeps their previous placement in academic history.</p></div></div>
                <form className="ea-academic-form-grid ea-academic-assignment-form" onSubmit={submitPlacement}>
                  <div className="ea-field"><label htmlFor="placement-student">Student</label><select id="placement-student" value={placementForm.studentId} onChange={event => {
                    const student = students.find(item => recordId(item._id) === event.target.value);
                    if (student) chooseStudent(student);
                    else setPlacementForm(previous => ({ ...previous, studentId: '', classId: '', armId: '' }));
                  }} required><option value="">Choose a student</option>{students.map(student => <option key={student._id} value={student._id}>{student.fullName} · {student.studentId}</option>)}</select></div>
                  <div className="ea-field"><label htmlFor="placement-class">Class</label><select id="placement-class" value={placementForm.classId} onChange={event => setPlacementForm(previous => ({ ...previous, classId: event.target.value, armId: '' }))} required><option value="">Choose a class</option>{activeClasses.map(item => <option key={item._id} value={item._id}>{classLabel(item)}</option>)}</select></div>
                  <div className="ea-field"><label htmlFor="placement-arm">Arm <span>Optional</span></label><select id="placement-arm" value={placementForm.armId} onChange={event => setPlacementForm(previous => ({ ...previous, armId: event.target.value }))}><option value="">No arm</option>{classes.find(item => recordId(item._id) === placementForm.classId)?.arms.filter(arm => arm.isActive).map(arm => <option key={arm._id} value={arm._id}>{arm.name}</option>)}</select></div>
                  <button type="submit" className="ea-primary-button" disabled={!placementForm.studentId || !selectedSessionId || Boolean(pendingAction)}>{pendingAction === 'save-placement' ? 'Saving placement…' : selectedStudent?.currentPlacement ? 'Save new placement' : 'Assign to class'}</button>
                </form>
                {formErrorFor('save-placement')}
                {!selectedSessionId && <p className="ea-academic-help-alert">Choose a session above before placing students.</p>}
                {placementForm.studentId && <div className="ea-academic-history-preview"><div><strong>{selectedStudent?.fullName || 'Student'} placement history</strong>{historyLoading ? <span className="ea-academic-history-loading" role="status" aria-label="Loading placement history"><i /><i /></span> : <span>{studentHistory.length} {studentHistory.length === 1 ? 'record' : 'records'}</span>}</div>{studentHistoryState.studentId === placementForm.studentId && studentHistoryState.error && <p className="ea-academic-history-error">{studentHistoryState.error}</p>}{studentHistory.length > 0 && <ul>{studentHistory.slice(0, 4).map(item => <li key={item._id}><span>{item.academicSession?.name || 'Session'} · {placementLabel(item)}</span><small>{item.isCurrent ? 'Current' : item.status} · {formatDate(item.startedAt)}</small></li>)}</ul>}</div>}
              </section>

              <section className="ea-academic-data-section">
                <div className="ea-academic-panel-heading ea-academic-list-heading"><div><h3>Student roster</h3><p>{selectedSession?.name || 'Choose a session'} placements are shown here.</p></div><form className="ea-academic-search" onSubmit={event => { event.preventDefault(); setDataLoading(true); setStudentSearch(studentSearchInput.trim()); setStudentPage(1); }}><Search size={18} aria-hidden="true" /><input aria-label="Search students" value={studentSearchInput} onChange={event => setStudentSearchInput(event.target.value)} placeholder="Search by name or student ID" /><button type="submit" className="ea-secondary-button">Search</button></form></div>
                {students.length === 0
                  ? <div className="ea-academic-empty"><span><GraduationCap size={22} aria-hidden="true" /></span><strong>No students match this search</strong><p>Students registered in your school will appear here. Clear the search or add an account in Student management.</p></div>
                  : <div className="ea-academic-table-wrap"><table className="ea-academic-table ea-academic-student-table"><thead><tr><th>Student</th><th>Student ID</th><th>Current placement</th><th>Action</th></tr></thead><tbody>{students.map(student => (
                    <tr key={student._id}>
                      <td data-label="Student"><span className="ea-academic-student-name"><span className="ea-academic-student-avatar">{student.fullName?.trim()?.charAt(0)?.toUpperCase() || 'S'}</span><strong>{student.fullName}</strong></span></td>
                      <td data-label="Student ID">{student.studentId || 'Not assigned'}{student.email && <small>{student.email}</small>}</td>
                      <td data-label="Current placement">{placementLabel(student.currentPlacement)}</td>
                      <td data-label="Action"><button type="button" className="ea-secondary-button" onClick={() => chooseStudent(student)}>Place or promote</button></td>
                    </tr>
                  ))}</tbody></table></div>}
                {studentPages > 1 && <div className="ea-student-pagination"><span>Page {studentPage} of {studentPages}</span><div><button type="button" className="ea-secondary-button" onClick={() => { setDataLoading(true); setStudentPage(page => Math.max(1, page - 1)); }} disabled={studentPage <= 1 || dataLoading}>Previous</button><button type="button" className="ea-secondary-button" onClick={() => { setDataLoading(true); setStudentPage(page => Math.min(studentPages, page + 1)); }} disabled={studentPage >= studentPages || dataLoading}>Next</button></div></div>}
              </section>
            </div>
          )}
        </div>
      </div>

      {dialog && <div className="ea-academic-modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setDialog(null); }}>
        <section className="ea-academic-modal" role="dialog" aria-modal="true" aria-labelledby="ea-academic-dialog-title">
          <div className="ea-academic-modal-heading"><div><p className="ea-academic-section-kicker">ACADEMIC MANAGEMENT</p><h2 id="ea-academic-dialog-title">{dialogTitle}</h2></div><button type="button" aria-label="Close dialog" onClick={() => setDialog(null)}><X size={20} aria-hidden="true" /></button></div>
          <form className="ea-academic-modal-form" onSubmit={submitDialog}>
            {(dialog.type === 'session' || dialog.type === 'term') && <>
              <div className="ea-field"><label htmlFor="dialog-record-name">Name</label><input id="dialog-record-name" value={dialogForm.name || ''} onChange={event => setDialogForm(previous => ({ ...previous, name: event.target.value }))} maxLength={dialog.type === 'session' ? 40 : 60} required /></div>
              <div className="ea-field"><label htmlFor="dialog-record-start">Start date</label><input id="dialog-record-start" type="date" value={dialogForm.startDate || ''} onChange={event => setDialogForm(previous => ({ ...previous, startDate: event.target.value }))} required /></div>
              <div className="ea-field"><label htmlFor="dialog-record-end">End date</label><input id="dialog-record-end" type="date" value={dialogForm.endDate || ''} onChange={event => setDialogForm(previous => ({ ...previous, endDate: event.target.value }))} required /></div>
            </>}
            {dialog.type === 'class' && <>
              <div className="ea-field"><label htmlFor="dialog-class-name">Class name</label><input id="dialog-class-name" value={dialogForm.name || ''} onChange={event => setDialogForm(previous => ({ ...previous, name: event.target.value }))} maxLength="80" required /></div>
              <div className="ea-field"><label htmlFor="dialog-class-level">School level <span>Optional</span></label><input id="dialog-class-level" value={dialogForm.level || ''} onChange={event => setDialogForm(previous => ({ ...previous, level: event.target.value }))} maxLength="80" /></div>
              <div className="ea-field"><label htmlFor="dialog-class-order">Display order</label><input id="dialog-class-order" type="number" min="0" max="10000" value={dialogForm.sortOrder || '0'} onChange={event => setDialogForm(previous => ({ ...previous, sortOrder: event.target.value }))} /></div>
            </>}
            {dialog.type === 'arm' && <div className="ea-field"><label htmlFor="dialog-arm-name">Arm name</label><input id="dialog-arm-name" value={dialogForm.name || ''} onChange={event => setDialogForm(previous => ({ ...previous, name: event.target.value }))} maxLength="40" required /></div>}
            {dialog.type === 'subject' && <>
              <div className="ea-field"><label htmlFor="dialog-subject-name">Subject name</label><input id="dialog-subject-name" value={dialogForm.name || ''} onChange={event => setDialogForm(previous => ({ ...previous, name: event.target.value }))} maxLength="100" required /></div>
              <div className="ea-field"><label htmlFor="dialog-subject-code">Subject code</label><input id="dialog-subject-code" value={dialogForm.code || ''} onChange={event => setDialogForm(previous => ({ ...previous, code: event.target.value.toUpperCase() }))} maxLength="24" required /></div>
            </>}
            {dialog.type === 'teacher' && <>
              <div className="ea-field"><label htmlFor="dialog-teacher">Teacher</label><select id="dialog-teacher" value={dialogForm.teacherId || ''} onChange={event => setDialogForm(previous => ({ ...previous, teacherId: event.target.value }))} required><option value="">Choose a teacher</option>{teachers.map(teacher => <option key={teacher._id} value={teacher._id}>{teacher.fullName}</option>)}</select></div>
              <div className="ea-field"><label htmlFor="dialog-teacher-session">Academic session</label><select id="dialog-teacher-session" value={dialogForm.sessionId || ''} onChange={event => setDialogForm(previous => ({ ...previous, sessionId: event.target.value }))} required><option value="">Choose a session</option>{sessions.map(session => <option key={session._id} value={session._id}>{session.name}</option>)}</select></div>
              <div className="ea-field"><label htmlFor="dialog-teacher-class">Class</label><select id="dialog-teacher-class" value={dialogForm.classId || ''} onChange={event => setDialogForm(previous => ({ ...previous, classId: event.target.value, subjectId: '' }))} required><option value="">Choose a class</option>{activeClasses.map(item => <option key={item._id} value={item._id}>{classLabel(item)}</option>)}</select></div>
              <div className="ea-field"><label htmlFor="dialog-teacher-subject">Subject <span>Optional</span></label><select id="dialog-teacher-subject" value={dialogForm.subjectId || ''} onChange={event => setDialogForm(previous => ({ ...previous, subjectId: event.target.value }))}><option value="">Whole class</option>{subjectAssignments.filter(item => item.isActive && recordId(item.academicClass) === dialogForm.classId).map(item => item.subject).filter(Boolean).map(subject => <option key={subject._id} value={subject._id}>{subject.name} · {subject.code}</option>)}</select></div>
            </>}
            {formErrorFor('edit-' + dialog.type)}
            <div className="ea-academic-modal-actions"><button type="button" className="ea-secondary-button" onClick={() => setDialog(null)}>Cancel</button><button type="submit" className="ea-primary-button" disabled={Boolean(pendingAction)}>{pendingAction === 'edit-' + dialog.type ? 'Saving changes…' : 'Save changes'}</button></div>
          </form>
        </section>
      </div>}

      {confirmation && <div className="ea-academic-modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setConfirmation(null); }}>
        <section className="ea-academic-confirm-modal" role="dialog" aria-modal="true" aria-labelledby="ea-academic-confirm-title">
          <span className="ea-academic-confirm-icon"><ShieldCheck size={22} aria-hidden="true" /></span>
          <h2 id="ea-academic-confirm-title">{confirmation.title}</h2>
          <p>{confirmation.description}</p>
          {formErrorFor(confirmation.request.key)}
          <div className="ea-academic-modal-actions"><button type="button" className="ea-secondary-button" onClick={() => setConfirmation(null)}>Cancel</button><button type="button" className="ea-primary-button" onClick={() => void confirmAction()} disabled={Boolean(pendingAction)}>{pendingAction === confirmation.request.key ? 'Saving…' : confirmation.confirmLabel}</button></div>
        </section>
      </div>}
    </section>
  );
}

export default AcademicManagement;
