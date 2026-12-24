import { useCallback, useEffect, useMemo, useState } from 'react';
import { requestAcademic } from './academicApi';
import useToast from './useToast';
import './academicManagement.css';

const tabs = [
  { id: 'sessions', label: 'Sessions' },
  { id: 'terms', label: 'Terms' },
  { id: 'classes', label: 'Classes & arms' },
  { id: 'subjects', label: 'Subjects' },
  { id: 'teachers', label: 'Teacher assignments' },
  { id: 'students', label: 'Student placements' }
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
      <span className="ea-academic-skeleton-line ea-academic-skeleton-title" />
      <span className="ea-academic-skeleton-line ea-academic-skeleton-subtitle" />
      <div className="ea-academic-skeleton-tabs">
        {[0, 1, 2, 3, 4].map(item => <span className="ea-academic-skeleton-line" key={item} />)}
      </div>
      <div className="ea-academic-skeleton-grid">
        {[0, 1, 2].map(item => (
          <div className="ea-academic-skeleton-card" key={item}>
            <span className="ea-academic-skeleton-line" />
            <span className="ea-academic-skeleton-line" />
            <span className="ea-academic-skeleton-line" />
          </div>
        ))}
      </div>
    </div>
  );
}

function AcademicManagement({ onSessionExpired }) {
  const toast = useToast();
  const [activeTab, setActiveTab] = useState('sessions');
  const [refreshKey, setRefreshKey] = useState(0);
  const [baseLoading, setBaseLoading] = useState(true);
  const [dataLoading, setDataLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [pendingAction, setPendingAction] = useState('');

  const [sessions, setSessions] = useState([]);
  const [selectedSessionId, setSelectedSessionId] = useState('');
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
  const activeTerm = useMemo(
    () => terms.find(term => term.isActive) || null,
    [terms]
  );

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
    setDataLoading(true);
    setRefreshKey(value => value + 1);
  };

  const performAction = async ({ key, path, method = 'POST', body, successTitle = 'Academic record saved' }) => {
    setPendingAction(key);
    setDataLoading(true);
    try {
      const result = await request(path, { method, body });
      toast.success(successTitle, result.message || 'Your changes have been saved.');
      refresh();
      return result;
    } catch (error) {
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
  const dialogTitle = dialog
    ? `Edit ${dialog.type === 'teacher' ? 'teacher assignment' : dialog.type}`
    : '';

  if (baseLoading) return <AcademicSkeleton />;
  if (loadError && !sessions.length && !classes.length) {
    return (
      <section className="ea-academic-error" role="alert">
        <strong>Academic management could not load</strong>
        <p>{loadError}</p>
        <button type="button" className="ea-secondary-button" onClick={refresh}>Try again</button>
      </section>
    );
  }

  return (
    <section className="ea-academic-page">
      <div className="ea-page-heading ea-academic-heading">
        <div>
          <p className="ea-eyebrow">SCHOOL RECORDS</p>
          <h1>Academic management</h1>
          <p className="ea-page-description">Organize sessions, classes, subjects, teaching assignments and student placements.</p>
        </div>
        <div className="ea-academic-current-status">
          <span className={activeSession ? 'is-active' : ''} />
          {activeSession ? `Active session · ${activeSession.name}` : 'No active academic session'}
          {activeTerm && <small>{activeTerm.name}</small>}
        </div>
      </div>

      {loadError && <p className="ea-academic-inline-error" role="alert">{loadError}</p>}

      <div className="ea-academic-toolbar">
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
          {sessions.map(session => (
            <option value={session._id} key={session._id}>
              {session.name}{session.isActive ? ' · Active' : ''}
            </option>
          ))}
        </select>
        {selectedSession && <span>{formatDate(selectedSession.startDate)} – {formatDate(selectedSession.endDate)}</span>}
        {dataLoading && <span className="ea-academic-refresh-skeleton" role="status" aria-label="Refreshing academic records"><i /><i /></span>}
      </div>

      <nav className="ea-academic-tabs" aria-label="Academic management pages">
        {tabs.map(tab => (
          <button
            type="button"
            key={tab.id}
            className={activeTab === tab.id ? 'is-active' : ''}
            onClick={() => setActiveTab(tab.id)}
            aria-current={activeTab === tab.id ? 'page' : undefined}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      {activeTab === 'sessions' && (
        <div className="ea-academic-section">
          <section className="ea-panel ea-academic-form-panel">
            <div className="ea-panel-heading">
              <span className="ea-panel-icon orange"><span aria-hidden="true">◷</span></span>
              <div><h2>Create academic session</h2><p>Sessions are school-specific. Only one can be active at a time.</p></div>
            </div>
            <form className="ea-academic-form-grid" onSubmit={submitSession}>
              <div className="ea-field"><label htmlFor="academic-session-name">Session name</label><input id="academic-session-name" value={sessionForm.name} onChange={event => setSessionForm(previous => ({ ...previous, name: event.target.value }))} placeholder="e.g. 2026/2027" maxLength="40" required /></div>
              <div className="ea-field"><label htmlFor="academic-session-start">Start date</label><input id="academic-session-start" type="date" value={sessionForm.startDate} onChange={event => setSessionForm(previous => ({ ...previous, startDate: event.target.value }))} required /></div>
              <div className="ea-field"><label htmlFor="academic-session-end">End date</label><input id="academic-session-end" type="date" value={sessionForm.endDate} onChange={event => setSessionForm(previous => ({ ...previous, endDate: event.target.value }))} required /></div>
              <button type="submit" className="ea-primary-button" disabled={Boolean(pendingAction)}>{pendingAction === 'create-session' ? 'Saving…' : 'Create session'}</button>
            </form>
          </section>

          <section className="ea-academic-record-section">
            <div className="ea-section-title"><div><h2>Academic sessions</h2><p>Review previous, current and upcoming sessions.</p></div></div>
            {sessions.length === 0
              ? <div className="ea-academic-empty"><strong>No sessions yet</strong><p>Create an academic session to begin organizing terms and placements.</p></div>
              : <div className="ea-academic-session-grid">{sessions.map(session => (
                <article className={`ea-academic-session-card${session.isActive ? ' is-active' : ''}`} key={session._id}>
                  <div className="ea-academic-record-topline"><span className="ea-academic-eyebrow">ACADEMIC SESSION</span><span className={`ea-academic-status${session.isActive ? ' is-active' : ''}`}>{session.isActive ? 'Active' : 'Inactive'}</span></div>
                  <h3>{session.name}</h3>
                  <p>{formatDate(session.startDate)} – {formatDate(session.endDate)}</p>
                  <div className="ea-academic-actions">
                    <button type="button" className="ea-secondary-button" onClick={() => openEdit('session', session)}>Edit details</button>
                    <button type="button" className="ea-primary-button" onClick={() => void performAction({ key: `activate-${session._id}`, path: `/sessions/${session._id}/activate`, successTitle: 'Active session updated' })} disabled={session.isActive || Boolean(pendingAction)}>{pendingAction === `activate-${session._id}` ? 'Activating…' : session.isActive ? 'Current session' : 'Set active'}</button>
                  </div>
                </article>
              ))}</div>}
          </section>
        </div>
      )}

      {activeTab === 'terms' && (
        <div className="ea-academic-section">
          <section className="ea-panel ea-academic-form-panel">
            <div className="ea-panel-heading">
              <span className="ea-panel-icon blue"><span aria-hidden="true">▤</span></span>
              <div><h2>Add a term</h2><p>Term dates must fall inside the selected academic session.</p></div>
            </div>
            {!selectedSessionId && <p className="ea-academic-inline-error">Create or select an academic session first.</p>}
            <form className="ea-academic-form-grid" onSubmit={submitTerm}>
              <div className="ea-field"><label htmlFor="academic-term-name">Term name</label><input id="academic-term-name" value={termForm.name} onChange={event => setTermForm(previous => ({ ...previous, name: event.target.value }))} placeholder="e.g. Term 1" maxLength="60" required /></div>
              <div className="ea-field"><label htmlFor="academic-term-start">Start date</label><input id="academic-term-start" type="date" value={termForm.startDate} onChange={event => setTermForm(previous => ({ ...previous, startDate: event.target.value }))} required /></div>
              <div className="ea-field"><label htmlFor="academic-term-end">End date</label><input id="academic-term-end" type="date" value={termForm.endDate} onChange={event => setTermForm(previous => ({ ...previous, endDate: event.target.value }))} required /></div>
              <button type="submit" className="ea-primary-button" disabled={!selectedSessionId || Boolean(pendingAction)}>{pendingAction === 'create-term' ? 'Saving…' : 'Create term'}</button>
            </form>
          </section>
          <section className="ea-academic-record-section">
            <div className="ea-section-title"><div><h2>{selectedSession?.name || 'Selected session'} terms</h2><p>Activate the term currently in use. One term can be active across the school.</p></div></div>
            {terms.length === 0
              ? <div className="ea-academic-empty"><strong>No terms for this session</strong><p>Add the school’s term dates above.</p></div>
              : <div className="ea-academic-list">{terms.map(term => (
                <article className="ea-academic-list-row" key={term._id}>
                  <div><strong>{term.name}</strong><span>{formatDate(term.startDate)} – {formatDate(term.endDate)}</span></div>
                  <span className={`ea-academic-status${term.isActive ? ' is-active' : ''}`}>{term.isActive ? 'Active term' : 'Inactive'}</span>
                  <div className="ea-academic-actions">
                    <button type="button" className="ea-secondary-button" onClick={() => openEdit('term', term)}>Edit</button>
                    <button type="button" className="ea-primary-button" onClick={() => void performAction({ key: `activate-term-${term._id}`, path: `/terms/${term._id}/activate`, successTitle: 'Active term updated' })} disabled={!selectedSession?.isActive || term.isActive || Boolean(pendingAction)}>{term.isActive ? 'Current term' : 'Set active'}</button>
                  </div>
                </article>
              ))}</div>}
          </section>
        </div>
      )}

      {activeTab === 'classes' && (
        <div className="ea-academic-section">
          <section className="ea-panel ea-academic-form-panel">
            <div className="ea-panel-heading">
              <span className="ea-panel-icon orange"><span aria-hidden="true">▦</span></span>
              <div><h2>Create a class</h2><p>Use names and school levels that match your own school structure.</p></div>
            </div>
            <form className="ea-academic-form-grid" onSubmit={submitClass}>
              <div className="ea-field"><label htmlFor="academic-class-name">Class name</label><input id="academic-class-name" value={classForm.name} onChange={event => setClassForm(previous => ({ ...previous, name: event.target.value }))} placeholder="e.g. Year 1, JSS 1 or Grade 6" maxLength="80" required /></div>
              <div className="ea-field"><label htmlFor="academic-class-level">School level <span>Optional</span></label><input id="academic-class-level" value={classForm.level} onChange={event => setClassForm(previous => ({ ...previous, level: event.target.value }))} placeholder="e.g. Primary, Junior secondary" maxLength="80" /></div>
              <div className="ea-field"><label htmlFor="academic-class-order">Display order</label><input id="academic-class-order" type="number" min="0" max="10000" value={classForm.sortOrder} onChange={event => setClassForm(previous => ({ ...previous, sortOrder: event.target.value }))} /></div>
              <button type="submit" className="ea-primary-button" disabled={Boolean(pendingAction)}>{pendingAction === 'create-class' ? 'Saving…' : 'Create class'}</button>
            </form>
          </section>
          <section className="ea-academic-record-section">
            <div className="ea-section-title"><div><h2>Classes and arms</h2><p>Student counts use the selected session.</p></div></div>
            {classes.length === 0
              ? <div className="ea-academic-empty"><strong>No classes configured</strong><p>Create the first class above. Class names and levels are fully configurable.</p></div>
              : <div className="ea-academic-class-grid">{classes.map(academicClass => (
                <article className={`ea-academic-class-card${academicClass.isActive ? '' : ' is-inactive'}`} key={academicClass._id}>
                  <div className="ea-academic-class-heading">
                    <div><span className="ea-academic-eyebrow">{academicClass.level || 'SCHOOL CLASS'}</span><h3>{academicClass.name}</h3></div>
                    <div className="ea-academic-class-count"><strong>{academicClass.studentCount || 0}</strong><span>students</span></div>
                  </div>
                  <div className="ea-academic-class-tools">
                    <span className={`ea-academic-status${academicClass.isActive ? ' is-active' : ''}`}>{academicClass.isActive ? 'Active' : 'Inactive'}</span>
                    <button type="button" className="ea-secondary-button" onClick={() => openEdit('class', academicClass)}>Edit class</button>
                    <button type="button" className="ea-secondary-button" onClick={() => void performAction({ key: `class-status-${academicClass._id}`, path: `/classes/${academicClass._id}`, method: 'PATCH', body: { isActive: !academicClass.isActive }, successTitle: academicClass.isActive ? 'Class deactivated' : 'Class activated' })} disabled={Boolean(pendingAction)}>{academicClass.isActive ? 'Deactivate' : 'Reactivate'}</button>
                  </div>
                  <div className="ea-academic-arms">
                    <h4>Arms</h4>
                    {academicClass.arms.length === 0 && <p className="ea-academic-muted">No arms added.</p>}
                    {academicClass.arms.map(arm => (
                      <div className="ea-academic-arm-row" key={arm._id}>
                        <span>{arm.name}</span>
                        <span className={`ea-academic-status${arm.isActive ? ' is-active' : ''}`}>{arm.isActive ? 'Active' : 'Inactive'}</span>
                        <button type="button" className="ea-academic-text-button" onClick={() => openEdit('arm', arm)}>Edit</button>
                        <button type="button" className="ea-academic-text-button" onClick={() => void performAction({ key: `arm-status-${arm._id}`, path: `/arms/${arm._id}`, method: 'PATCH', body: { isActive: !arm.isActive }, successTitle: arm.isActive ? 'Arm deactivated' : 'Arm activated' })} disabled={Boolean(pendingAction)}>{arm.isActive ? 'Deactivate' : 'Reactivate'}</button>
                      </div>
                    ))}
                    {academicClass.isActive && <form className="ea-academic-arm-form" onSubmit={event => void submitArm(event, academicClass)}>
                      <input aria-label={`New arm for ${academicClass.name}`} value={armNames[recordId(academicClass._id)] || ''} onChange={event => setArmNames(current => ({ ...current, [recordId(academicClass._id)]: event.target.value }))} placeholder="Arm name, e.g. A" maxLength="40" required />
                      <button type="submit" className="ea-secondary-button" disabled={Boolean(pendingAction)}>Add arm</button>
                    </form>}
                  </div>
                </article>
              ))}</div>}
          </section>
        </div>
      )}

      {activeTab === 'subjects' && (
        <div className="ea-academic-section">
          <section className="ea-panel ea-academic-form-panel">
            <div className="ea-panel-heading">
              <span className="ea-panel-icon blue"><span aria-hidden="true">◇</span></span>
              <div><h2>Create a subject</h2><p>Subject codes and names must be unique within your school.</p></div>
            </div>
            <form className="ea-academic-form-grid" onSubmit={submitSubject}>
              <div className="ea-field"><label htmlFor="academic-subject-name">Subject name</label><input id="academic-subject-name" value={subjectForm.name} onChange={event => setSubjectForm(previous => ({ ...previous, name: event.target.value }))} placeholder="e.g. Mathematics" maxLength="100" required /></div>
              <div className="ea-field"><label htmlFor="academic-subject-code">Subject code</label><input id="academic-subject-code" value={subjectForm.code} onChange={event => setSubjectForm(previous => ({ ...previous, code: event.target.value.toUpperCase() }))} placeholder="e.g. MATH" maxLength="24" required /></div>
              <button type="submit" className="ea-primary-button" disabled={Boolean(pendingAction)}>{pendingAction === 'create-subject' ? 'Saving…' : 'Create subject'}</button>
            </form>
          </section>

          <section className="ea-panel ea-academic-form-panel">
            <div className="ea-panel-heading"><span className="ea-panel-icon orange"><span aria-hidden="true">↗</span></span><div><h2>Assign a subject to a class</h2><p>Only active assignments can be selected for teacher assignments.</p></div></div>
            <form className="ea-academic-form-grid ea-academic-assignment-form" onSubmit={submitSubjectAssignment}>
              <div className="ea-field"><label htmlFor="subject-class-select">Class</label><select id="subject-class-select" value={subjectClassId} onChange={event => setSubjectClassId(event.target.value)} required><option value="">Choose a class</option>{activeClasses.map(item => <option key={item._id} value={item._id}>{classLabel(item)}</option>)}</select></div>
              <div className="ea-field"><label htmlFor="subject-select">Subject</label><select id="subject-select" value={subjectId} onChange={event => setSubjectId(event.target.value)} required><option value="">Choose a subject</option>{subjects.filter(item => item.isActive).map(item => <option key={item._id} value={item._id}>{item.name} · {item.code}</option>)}</select></div>
              <button type="submit" className="ea-primary-button" disabled={Boolean(pendingAction)}>Assign subject</button>
            </form>
          </section>

          <section className="ea-academic-record-section">
            <div className="ea-section-title"><div><h2>Subjects and class assignments</h2><p>Removing a subject from a class preserves its existing records.</p></div></div>
            {subjects.length === 0
              ? <div className="ea-academic-empty"><strong>No subjects configured</strong><p>Add the school’s first subject above.</p></div>
              : <div className="ea-academic-subject-grid">{subjects.map(subject => {
                const linkedClasses = subjectAssignments.filter(item => recordId(item.subject) === recordId(subject._id));
                return <article className="ea-academic-subject-card" key={subject._id}>
                  <div className="ea-academic-subject-heading"><div><h3>{subject.name}</h3><span>{subject.code}</span></div><button type="button" className="ea-secondary-button" onClick={() => openEdit('subject', subject)}>Edit</button></div>
                  <div className="ea-academic-linked-classes"><strong>Assigned classes</strong>
                    {linkedClasses.length === 0 ? <p className="ea-academic-muted">Not assigned to a class yet.</p> : linkedClasses.map(link => <div className="ea-academic-linked-row" key={link._id}>
                      <span>{link.academicClass?.name || 'Class unavailable'}</span>
                      <span className={`ea-academic-status${link.isActive ? ' is-active' : ''}`}>{link.isActive ? 'Assigned' : 'Removed'}</span>
                      {link.isActive && <button type="button" className="ea-academic-text-button" onClick={() => void performAction({ key: `remove-subject-${link._id}`, path: `/classes/${recordId(link.academicClass)}/subjects/${recordId(subject._id)}`, method: 'DELETE', successTitle: 'Subject removed' })}>Remove</button>}
                    </div>)}
                  </div>
                </article>;
              })}</div>}
          </section>
        </div>
      )}

      {activeTab === 'teachers' && (
        <div className="ea-academic-section">
          <section className="ea-panel ea-academic-form-panel">
            <div className="ea-panel-heading"><span className="ea-panel-icon blue"><span aria-hidden="true">♙</span></span><div><h2>Assign a teacher</h2><p>Leave subject empty to assign a teacher to the whole class.</p></div></div>
            <form className="ea-academic-form-grid ea-academic-assignment-form" onSubmit={submitTeacherAssignment}>
              <div className="ea-field"><label htmlFor="teacher-select">Teacher</label><select id="teacher-select" value={teacherForm.teacherId} onChange={event => setTeacherForm(previous => ({ ...previous, teacherId: event.target.value }))} required><option value="">Choose a teacher</option>{teachers.map(teacher => <option key={teacher._id} value={teacher._id}>{teacher.fullName}{teacher.teacherId ? ` · ${teacher.teacherId}` : ''}</option>)}</select></div>
              <div className="ea-field"><label htmlFor="teacher-session-select">Academic session</label><select id="teacher-session-select" value={teacherForm.sessionId || selectedSessionId} onChange={event => setTeacherForm(previous => ({ ...previous, sessionId: event.target.value }))} required><option value="">Choose a session</option>{sessions.map(session => <option key={session._id} value={session._id}>{session.name}</option>)}</select></div>
              <div className="ea-field"><label htmlFor="teacher-class-select">Class</label><select id="teacher-class-select" value={teacherForm.classId} onChange={event => setTeacherForm(previous => ({ ...previous, classId: event.target.value, subjectId: '' }))} required><option value="">Choose a class</option>{activeClasses.map(item => <option key={item._id} value={item._id}>{classLabel(item)}</option>)}</select></div>
              <div className="ea-field"><label htmlFor="teacher-subject-select">Subject <span>Optional</span></label><select id="teacher-subject-select" value={teacherForm.subjectId} onChange={event => setTeacherForm(previous => ({ ...previous, subjectId: event.target.value }))}><option value="">Whole class</option>{activeSubjectsForSelectedClass.map(subject => <option key={subject._id} value={subject._id}>{subject.name} · {subject.code}</option>)}</select></div>
              <button type="submit" className="ea-primary-button" disabled={!teachers.length || Boolean(pendingAction)}>{pendingAction === 'create-teacher-assignment' ? 'Saving…' : 'Assign teacher'}</button>
              {teachers.length === 0 && <p className="ea-academic-form-note">No active teachers are registered for this school yet.</p>}
            </form>
          </section>
          <section className="ea-academic-record-section">
            <div className="ea-section-title"><div><h2>Teacher assignments</h2><p>Assignments are scoped to one school, session and class.</p></div></div>
            {teacherAssignments.length === 0
              ? <div className="ea-academic-empty"><strong>No teacher assignments yet</strong><p>Assign a teacher to a class or an assigned subject above.</p></div>
              : <div className="ea-academic-list">{teacherAssignments.map(assignment => <article className="ea-academic-list-row" key={assignment._id}>
                <div><strong>{assignment.teacher?.fullName || 'Teacher unavailable'}</strong><span>{assignment.academicSession?.name || 'Session'} · {classLabel(assignment.academicClass)}{assignment.subject ? ` · ${assignment.subject.name}` : ' · Class teacher'}</span></div>
                <span className={`ea-academic-status${assignment.isActive ? ' is-active' : ''}`}>{assignment.isActive ? 'Active' : 'Removed'}</span>
                <div className="ea-academic-actions">{assignment.isActive && <><button type="button" className="ea-secondary-button" onClick={() => openEdit('teacher', assignment)}>Edit</button><button type="button" className="ea-academic-text-button" onClick={() => void performAction({ key: `remove-teacher-${assignment._id}`, path: `/teacher-assignments/${assignment._id}`, method: 'DELETE', successTitle: 'Teacher assignment removed' })}>Remove</button></>}</div>
              </article>)}</div>}
          </section>
        </div>
      )}

      {activeTab === 'students' && (
        <div className="ea-academic-section">
          <section className="ea-panel ea-academic-form-panel">
            <div className="ea-panel-heading"><span className="ea-panel-icon orange"><span aria-hidden="true">⇧</span></span><div><h2>Assign or promote a student</h2><p>Changing a student’s class preserves the previous placement in academic history.</p></div></div>
            <form className="ea-academic-form-grid ea-academic-assignment-form" onSubmit={submitPlacement}>
              <div className="ea-field"><label htmlFor="placement-student">Student</label><select id="placement-student" value={placementForm.studentId} onChange={event => {
                const student = students.find(item => recordId(item._id) === event.target.value);
                if (student) chooseStudent(student);
                else setPlacementForm(previous => ({ ...previous, studentId: '' }));
              }} required><option value="">Choose a student</option>{students.map(student => <option key={student._id} value={student._id}>{student.fullName} · {student.studentId}</option>)}</select></div>
              <div className="ea-field"><label htmlFor="placement-class">Class</label><select id="placement-class" value={placementForm.classId} onChange={event => setPlacementForm(previous => ({ ...previous, classId: event.target.value, armId: '' }))} required><option value="">Choose a class</option>{activeClasses.map(item => <option key={item._id} value={item._id}>{classLabel(item)}</option>)}</select></div>
              <div className="ea-field"><label htmlFor="placement-arm">Arm <span>Optional</span></label><select id="placement-arm" value={placementForm.armId} onChange={event => setPlacementForm(previous => ({ ...previous, armId: event.target.value }))}><option value="">No arm</option>{classes.find(item => recordId(item._id) === placementForm.classId)?.arms.filter(arm => arm.isActive).map(arm => <option key={arm._id} value={arm._id}>{arm.name}</option>)}</select></div>
              <button type="submit" className="ea-primary-button" disabled={!placementForm.studentId || !selectedSessionId || Boolean(pendingAction)}>{pendingAction === 'save-placement' ? 'Saving…' : selectedStudent?.currentPlacement ? 'Promote / update placement' : 'Assign to class'}</button>
              {!selectedSessionId && <p className="ea-academic-form-note">Select an academic session before assigning a student.</p>}
            </form>
            {placementForm.studentId && <div className="ea-academic-history-preview">
              <div><strong>{selectedStudent?.fullName || 'Student'} academic history</strong>{historyLoading ? <span className="ea-academic-history-loading" role="status" aria-label="Loading placement history"><i /><i /></span> : <span>{studentHistory.length} placement record{studentHistory.length === 1 ? '' : 's'}</span>}</div>
              {studentHistoryState.studentId === placementForm.studentId && studentHistoryState.error && <p className="ea-academic-history-error">{studentHistoryState.error}</p>}
              {studentHistory.length > 0 && <ul>{studentHistory.slice(0, 4).map(item => <li key={item._id}><span>{item.academicSession?.name || 'Session'} · {placementLabel(item)}</span><small>{item.isCurrent ? 'Current' : item.status} · {formatDate(item.startedAt)}</small></li>)}</ul>}
            </div>}
          </section>
          <section className="ea-academic-record-section">
            <div className="ea-section-title"><div><h2>Student roster</h2><p>{selectedSession?.name || 'Choose a session'} placements are shown here.</p></div><form className="ea-academic-search" onSubmit={event => { event.preventDefault(); setDataLoading(true); setStudentSearch(studentSearchInput.trim()); setStudentPage(1); }}><input aria-label="Search students" value={studentSearchInput} onChange={event => setStudentSearchInput(event.target.value)} placeholder="Search name or student ID" /><button type="submit" className="ea-secondary-button">Search</button></form></div>
            {students.length === 0
              ? <div className="ea-academic-empty"><strong>No matching students</strong><p>Register student accounts in Student accounts, then assign them to this session.</p></div>
              : <div className="ea-academic-student-list">{students.map(student => <article className="ea-academic-student-row" key={student._id}>
                <span className="ea-academic-student-avatar">{student.fullName?.trim()?.charAt(0)?.toUpperCase() || 'S'}</span>
                <div><strong>{student.fullName}</strong><span>{student.studentId}{student.email ? ` · ${student.email}` : ''}</span></div>
                <span className="ea-academic-student-placement">{placementLabel(student.currentPlacement)}</span>
                <button type="button" className="ea-secondary-button" onClick={() => chooseStudent(student)}>Place / promote</button>
              </article>)}</div>}
            {studentPages > 1 && <div className="ea-student-pagination"><span>Page {studentPage} of {studentPages}</span><div><button type="button" className="ea-secondary-button" onClick={() => { setDataLoading(true); setStudentPage(page => Math.max(1, page - 1)); }} disabled={studentPage <= 1 || dataLoading}>Previous</button><button type="button" className="ea-secondary-button" onClick={() => { setDataLoading(true); setStudentPage(page => Math.min(studentPages, page + 1)); }} disabled={studentPage >= studentPages || dataLoading}>Next</button></div></div>}
          </section>
        </div>
      )}

      {dialog && <div className="ea-academic-modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setDialog(null); }}>
        <section className="ea-academic-modal" role="dialog" aria-modal="true" aria-labelledby="ea-academic-dialog-title">
          <div className="ea-academic-modal-heading"><div><p className="ea-eyebrow">ACADEMIC MANAGEMENT</p><h2 id="ea-academic-dialog-title">{dialogTitle}</h2></div><button type="button" aria-label="Close dialog" onClick={() => setDialog(null)}>×</button></div>
          <form className="ea-academic-modal-form" onSubmit={submitDialog}>
            {(dialog.type === 'session' || dialog.type === 'term') && <>
              <div className="ea-field"><label htmlFor="dialog-record-name">Name</label><input id="dialog-record-name" value={dialogForm.name || ''} onChange={event => setDialogForm(previous => ({ ...previous, name: event.target.value }))} maxLength={dialog.type === 'session' ? 40 : 60} required /></div>
              <div className="ea-field"><label htmlFor="dialog-record-start">Start date</label><input id="dialog-record-start" type="date" value={dialogForm.startDate || ''} onChange={event => setDialogForm(previous => ({ ...previous, startDate: event.target.value }))} required /></div>
              <div className="ea-field"><label htmlFor="dialog-record-end">End date</label><input id="dialog-record-end" type="date" value={dialogForm.endDate || ''} onChange={event => setDialogForm(previous => ({ ...previous, endDate: event.target.value }))} required /></div>
            </>}
            {dialog.type === 'class' && <>
              <div className="ea-field"><label htmlFor="dialog-class-name">Class name</label><input id="dialog-class-name" value={dialogForm.name || ''} onChange={event => setDialogForm(previous => ({ ...previous, name: event.target.value }))} required /></div>
              <div className="ea-field"><label htmlFor="dialog-class-level">School level</label><input id="dialog-class-level" value={dialogForm.level || ''} onChange={event => setDialogForm(previous => ({ ...previous, level: event.target.value }))} /></div>
              <div className="ea-field"><label htmlFor="dialog-class-order">Display order</label><input id="dialog-class-order" type="number" min="0" value={dialogForm.sortOrder || '0'} onChange={event => setDialogForm(previous => ({ ...previous, sortOrder: event.target.value }))} /></div>
            </>}
            {dialog.type === 'arm' && <div className="ea-field"><label htmlFor="dialog-arm-name">Arm name</label><input id="dialog-arm-name" value={dialogForm.name || ''} onChange={event => setDialogForm(previous => ({ ...previous, name: event.target.value }))} required /></div>}
            {dialog.type === 'subject' && <>
              <div className="ea-field"><label htmlFor="dialog-subject-name">Subject name</label><input id="dialog-subject-name" value={dialogForm.name || ''} onChange={event => setDialogForm(previous => ({ ...previous, name: event.target.value }))} required /></div>
              <div className="ea-field"><label htmlFor="dialog-subject-code">Subject code</label><input id="dialog-subject-code" value={dialogForm.code || ''} onChange={event => setDialogForm(previous => ({ ...previous, code: event.target.value.toUpperCase() }))} required /></div>
            </>}
            {dialog.type === 'teacher' && <>
              <div className="ea-field"><label htmlFor="dialog-teacher">Teacher</label><select id="dialog-teacher" value={dialogForm.teacherId || ''} onChange={event => setDialogForm(previous => ({ ...previous, teacherId: event.target.value }))} required><option value="">Choose a teacher</option>{teachers.map(teacher => <option key={teacher._id} value={teacher._id}>{teacher.fullName}</option>)}</select></div>
              <div className="ea-field"><label htmlFor="dialog-teacher-session">Academic session</label><select id="dialog-teacher-session" value={dialogForm.sessionId || ''} onChange={event => setDialogForm(previous => ({ ...previous, sessionId: event.target.value }))} required><option value="">Choose a session</option>{sessions.map(session => <option key={session._id} value={session._id}>{session.name}</option>)}</select></div>
              <div className="ea-field"><label htmlFor="dialog-teacher-class">Class</label><select id="dialog-teacher-class" value={dialogForm.classId || ''} onChange={event => setDialogForm(previous => ({ ...previous, classId: event.target.value, subjectId: '' }))} required><option value="">Choose a class</option>{activeClasses.map(item => <option key={item._id} value={item._id}>{classLabel(item)}</option>)}</select></div>
              <div className="ea-field"><label htmlFor="dialog-teacher-subject">Subject</label><select id="dialog-teacher-subject" value={dialogForm.subjectId || ''} onChange={event => setDialogForm(previous => ({ ...previous, subjectId: event.target.value }))}><option value="">Whole class</option>{subjectAssignments.filter(item => item.isActive && recordId(item.academicClass) === dialogForm.classId).map(item => item.subject).filter(Boolean).map(subject => <option key={subject._id} value={subject._id}>{subject.name} · {subject.code}</option>)}</select></div>
            </>}
            <div className="ea-academic-modal-actions"><button type="button" className="ea-secondary-button" onClick={() => setDialog(null)}>Cancel</button><button type="submit" className="ea-primary-button" disabled={Boolean(pendingAction)}>{pendingAction.startsWith('edit-') ? 'Saving…' : 'Save changes'}</button></div>
          </form>
        </section>
      </div>}
    </section>
  );
}

export default AcademicManagement;
