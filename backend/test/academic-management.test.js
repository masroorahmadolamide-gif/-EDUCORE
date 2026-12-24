const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const User = require('../models/user');
const AcademicSession = require('../models/AcademicSession');
const AcademicTerm = require('../models/AcademicTerm');
const AcademicClass = require('../models/AcademicClass');
const ClassArm = require('../models/ClassArm');
const AcademicSubject = require('../models/AcademicSubject');
const AcademicClassSubject = require('../models/AcademicClassSubject');
const TeacherAssignment = require('../models/TeacherAssignment');
const StudentAcademicPlacement = require('../models/StudentAcademicPlacement');
const academicController = require('../controllers/academicController');
const academicRoutes = require('../routes/academicRoutes');
const { protect, schoolAdminOnly } = require('../middleware/authMiddleware');

const makeResponse = () => ({
  statusCode: 200,
  body: null,
  status(code) {
    this.statusCode = code;
    return this;
  },
  json(body) {
    this.body = body;
    return this;
  }
});

const hasPartialUniqueIndex = (model, keys, partialFilterExpression) => (
  model.schema.indexes().some(([indexKeys, options]) => (
    options.unique === true &&
    JSON.stringify(indexKeys) === JSON.stringify(keys) &&
    JSON.stringify(options.partialFilterExpression) === JSON.stringify(partialFilterExpression)
  ))
);

const hasUniqueIndex = (model, keys) => (
  model.schema.indexes().some(([indexKeys, options]) => (
    options.unique === true && JSON.stringify(indexKeys) === JSON.stringify(keys)
  ))
);

test('academic models enforce one active session, term and placement per school scope', () => {
  assert.equal(hasUniqueIndex(AcademicSession, { school: 1, nameKey: 1 }), true);
  assert.equal(hasUniqueIndex(AcademicTerm, { school: 1, academicSession: 1, nameKey: 1 }), true);
  assert.equal(hasUniqueIndex(AcademicClass, { school: 1, nameKey: 1 }), true);
  assert.equal(hasUniqueIndex(ClassArm, { school: 1, academicClass: 1, nameKey: 1 }), true);
  assert.equal(hasUniqueIndex(AcademicSubject, { school: 1, nameKey: 1 }), true);
  assert.equal(hasUniqueIndex(AcademicSubject, { school: 1, codeKey: 1 }), true);
  assert.equal(
    hasPartialUniqueIndex(AcademicSession, { school: 1, isActive: 1 }, { isActive: true }),
    true
  );
  assert.equal(
    hasPartialUniqueIndex(AcademicTerm, { school: 1, isActive: 1 }, { isActive: true }),
    true
  );
  assert.equal(
    hasPartialUniqueIndex(
      StudentAcademicPlacement,
      { school: 1, student: 1, academicSession: 1 },
      { isCurrent: true }
    ),
    true
  );
  assert.equal(
    hasPartialUniqueIndex(
      AcademicClassSubject,
      { school: 1, academicClass: 1, subject: 1 },
      { isActive: true }
    ),
    true
  );
  assert.equal(
    hasPartialUniqueIndex(
      TeacherAssignment,
      { school: 1, teacher: 1, academicSession: 1, academicClass: 1, subject: 1 },
      { isActive: true }
    ),
    true
  );
});

test('classes accept school-defined levels and names without a fixed grade enum', async () => {
  const academicClass = new AcademicClass({
    school: new mongoose.Types.ObjectId(),
    createdBy: new mongoose.Types.ObjectId(),
    name: 'Foundation Stage 2',
    nameKey: 'foundation stage 2',
    level: 'Early Years'
  });
  await assert.doesNotReject(academicClass.validate());
});

test('session creation uses the authenticated school and ignores a supplied school ID', async t => {
  const school = new mongoose.Types.ObjectId();
  const suppliedSchool = new mongoose.Types.ObjectId();
  const actor = new mongoose.Types.ObjectId();
  let createdRecord;
  t.mock.method(AcademicSession, 'create', async document => {
    createdRecord = document;
    return { _id: new mongoose.Types.ObjectId(), ...document };
  });
  const response = makeResponse();

  await academicController.createSession({
    user: { _id: actor, school },
    body: {
      school: String(suppliedSchool),
      name: '2026/2027',
      startDate: '2026-09-01',
      endDate: '2027-07-15'
    }
  }, response);

  assert.equal(response.statusCode, 201);
  assert.equal(String(createdRecord.school), String(school));
  assert.equal(String(createdRecord.school) === String(suppliedSchool), false);
  assert.equal(createdRecord.nameKey, '2026/2027');
});

test('invalid academic session date ranges are rejected before database writes', async t => {
  let called = false;
  t.mock.method(AcademicSession, 'create', async () => {
    called = true;
    return {};
  });
  const response = makeResponse();

  await academicController.createSession({
    user: { _id: new mongoose.Types.ObjectId(), school: new mongoose.Types.ObjectId() },
    body: { name: '2026/2027', startDate: '2027-08-01', endDate: '2026-09-01' }
  }, response);

  assert.equal(response.statusCode, 400);
  assert.match(response.body.message, /end date/i);
  assert.equal(called, false);
});

test('session lists are always filtered by the authenticated school', async t => {
  const school = new mongoose.Types.ObjectId();
  const otherSchool = new mongoose.Types.ObjectId();
  t.mock.method(AcademicSession, 'find', filter => {
    assert.equal(String(filter.school), String(school));
    assert.equal(String(filter.school) === String(otherSchool), false);
    return { sort: () => ({ lean: async () => [] }) };
  });
  const response = makeResponse();

  await academicController.listSessions({
    user: { school },
    query: { schoolId: String(otherSchool) }
  }, response);

  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.body.sessions, []);
});

test('session updates stay school-scoped and reject date changes that exclude existing terms', async t => {
  const school = new mongoose.Types.ObjectId();
  const sessionId = new mongoose.Types.ObjectId();
  const session = {
    _id: sessionId,
    school,
    name: '2026/2027',
    startDate: new Date('2026-09-01T00:00:00.000Z'),
    endDate: new Date('2027-07-15T00:00:00.000Z'),
    save: async () => {}
  };
  t.mock.method(AcademicSession, 'findOne', query => {
    assert.equal(String(query.school), String(school));
    return session;
  });
  t.mock.method(AcademicTerm, 'exists', async query => {
    assert.equal(String(query.school), String(school));
    return true;
  });
  const response = makeResponse();

  await academicController.updateSession({
    user: { school },
    params: { sessionId: String(sessionId) },
    body: { startDate: '2026-10-01', endDate: '2027-07-15' }
  }, response);

  assert.equal(response.statusCode, 409);
  assert.match(response.body.message, /term dates/i);
});

test('activating a session deactivates the previous session and its term in one school transaction', async t => {
  const school = new mongoose.Types.ObjectId();
  const sessionId = new mongoose.Types.ObjectId();
  const session = { _id: sessionId, school, name: '2026/2027', isActive: false };
  const queries = [];
  t.mock.method(AcademicSession, 'findOne', async query => {
    assert.equal(String(query.school), String(school));
    return session;
  });
  t.mock.method(AcademicSession, 'updateMany', async (filter, update, options) => {
    queries.push({ model: 'sessions', filter, update, session: options.session });
  });
  t.mock.method(AcademicSession, 'updateOne', async (filter, update, options) => {
    queries.push({ model: 'active-session', filter, update, session: options.session });
    session.isActive = true;
  });
  t.mock.method(AcademicTerm, 'updateMany', async (filter, update, options) => {
    queries.push({ model: 'terms', filter, update, session: options.session });
  });
  let transactionUsed = false;
  t.mock.method(mongoose, 'startSession', async () => ({
    withTransaction: async callback => {
      transactionUsed = true;
      await callback();
    },
    endSession: async () => {}
  }));
  const response = makeResponse();

  await academicController.activateSession({ user: { school }, params: { sessionId: String(sessionId) } }, response);

  assert.equal(response.statusCode, 200);
  assert.equal(transactionUsed, true);
  assert.equal(queries.length, 3);
  assert.ok(queries.every(query => query.session));
  assert.equal(String(queries[0].filter.school), String(school));
  assert.equal(String(queries[1].filter.school), String(school));
  assert.equal(response.body.session.isActive, true);
});

test('term activation is limited to a term in the active school session', async t => {
  const school = new mongoose.Types.ObjectId();
  const sessionId = new mongoose.Types.ObjectId();
  const termId = new mongoose.Types.ObjectId();
  const term = { _id: termId, school, academicSession: sessionId, name: 'Term 1' };
  const queries = [];
  t.mock.method(AcademicTerm, 'findOne', async query => {
    assert.equal(String(query.school), String(school));
    return term;
  });
  t.mock.method(AcademicSession, 'findOne', async query => {
    assert.equal(String(query.school), String(school));
    assert.equal(query.isActive, true);
    return { _id: sessionId };
  });
  t.mock.method(AcademicTerm, 'updateMany', async (filter, update, options) => {
    queries.push({ filter, update, session: options.session });
  });
  t.mock.method(AcademicTerm, 'updateOne', async (filter, update, options) => {
    queries.push({ filter, update, session: options.session });
  });
  t.mock.method(mongoose, 'startSession', async () => ({
    withTransaction: async callback => callback(),
    endSession: async () => {}
  }));
  const response = makeResponse();

  await academicController.activateTerm({ user: { school }, params: { termId: String(termId) } }, response);

  assert.equal(response.statusCode, 200);
  assert.equal(queries.length, 2);
  assert.ok(queries.every(query => query.session));
  assert.equal(String(queries[0].filter.school), String(school));
  assert.equal(String(queries[1].filter.academicSession), String(sessionId));
  assert.equal(response.body.term.name, 'Term 1');
});

test('term creation verifies the owning session and its date boundaries', async t => {
  const school = new mongoose.Types.ObjectId();
  const sessionId = new mongoose.Types.ObjectId();
  const actor = new mongoose.Types.ObjectId();
  const session = {
    _id: sessionId,
    school,
    startDate: new Date('2026-09-01T00:00:00.000Z'),
    endDate: new Date('2027-07-15T00:00:00.000Z')
  };
  let created;
  t.mock.method(AcademicSession, 'findOne', query => {
    assert.equal(String(query.school), String(school));
    return session;
  });
  t.mock.method(AcademicTerm, 'create', async document => {
    created = document;
    return { _id: new mongoose.Types.ObjectId(), ...document };
  });
  const response = makeResponse();

  await academicController.createTerm({
    user: { _id: actor, school },
    params: { sessionId: String(sessionId) },
    body: { name: 'Term 1', startDate: '2026-09-01', endDate: '2026-12-15' }
  }, response);

  assert.equal(response.statusCode, 201);
  assert.equal(String(created.school), String(school));
  assert.equal(String(created.academicSession), String(sessionId));
  assert.equal(created.name, 'Term 1');
});

test('class and arm creation use only school-owned records', async t => {
  const school = new mongoose.Types.ObjectId();
  const actor = new mongoose.Types.ObjectId();
  const classId = new mongoose.Types.ObjectId();
  let createdClass;
  let createdArm;
  t.mock.method(AcademicClass, 'create', async document => {
    createdClass = document;
    return { _id: classId, ...document };
  });
  const classResponse = makeResponse();
  await academicController.createClass({
    user: { _id: actor, school },
    body: { school: new mongoose.Types.ObjectId(), name: 'Foundation Stage 2', level: 'Early Years' }
  }, classResponse);
  assert.equal(classResponse.statusCode, 201);
  assert.equal(String(createdClass.school), String(school));

  t.mock.method(AcademicClass, 'findOne', query => {
    assert.equal(String(query.school), String(school));
    return { _id: classId, name: 'Foundation Stage 2', isActive: true };
  });
  t.mock.method(ClassArm, 'create', async document => {
    createdArm = document;
    return { _id: new mongoose.Types.ObjectId(), ...document };
  });
  const armResponse = makeResponse();
  await academicController.createArm({
    user: { _id: actor, school },
    params: { classId: String(classId) },
    body: { name: 'A' }
  }, armResponse);
  assert.equal(armResponse.statusCode, 201);
  assert.equal(String(createdArm.school), String(school));
  assert.equal(String(createdArm.academicClass), String(classId));
});

test('subject creation normalizes its unique keys and uses the authenticated school', async t => {
  const school = new mongoose.Types.ObjectId();
  let created;
  t.mock.method(AcademicSubject, 'create', async document => {
    created = document;
    return { _id: new mongoose.Types.ObjectId(), ...document };
  });
  const response = makeResponse();

  await academicController.createSubject({
    user: { _id: new mongoose.Types.ObjectId(), school },
    body: { school: new mongoose.Types.ObjectId(), name: '  Mathematics  ', code: ' math ' }
  }, response);

  assert.equal(response.statusCode, 201);
  assert.equal(String(created.school), String(school));
  assert.equal(created.name, 'Mathematics');
  assert.equal(created.nameKey, 'mathematics');
  assert.equal(created.code, 'MATH');
  assert.equal(created.codeKey, 'MATH');
});

test('subject assignment is created only after both class and subject are confirmed in the same school', async t => {
  const school = new mongoose.Types.ObjectId();
  const classId = new mongoose.Types.ObjectId();
  const subjectId = new mongoose.Types.ObjectId();
  const actor = new mongoose.Types.ObjectId();
  let created;
  t.mock.method(AcademicClass, 'findOne', query => {
    assert.equal(String(query.school), String(school));
    return { _id: classId, isActive: true };
  });
  t.mock.method(AcademicSubject, 'findOne', query => {
    assert.equal(String(query.school), String(school));
    return { _id: subjectId, isActive: true };
  });
  t.mock.method(AcademicClassSubject, 'findOne', async () => null);
  t.mock.method(AcademicClassSubject, 'create', async document => {
    created = document;
    return { _id: new mongoose.Types.ObjectId(), ...document };
  });
  const response = makeResponse();

  await academicController.assignSubjectToClass({
    user: { _id: actor, school },
    params: { classId: String(classId), subjectId: String(subjectId) }
  }, response);

  assert.equal(response.statusCode, 201);
  assert.equal(String(created.school), String(school));
  assert.equal(String(created.academicClass), String(classId));
  assert.equal(String(created.subject), String(subjectId));
});

test('subject removal is school-scoped and keeps the assignment as inactive history', async t => {
  const school = new mongoose.Types.ObjectId();
  const classId = new mongoose.Types.ObjectId();
  const subjectId = new mongoose.Types.ObjectId();
  let update;
  t.mock.method(AcademicClassSubject, 'findOneAndUpdate', async (filter, changes, options) => {
    assert.equal(String(filter.school), String(school));
    assert.equal(String(filter.academicClass), String(classId));
    assert.equal(String(filter.subject), String(subjectId));
    assert.equal(filter.isActive, true);
    update = { changes, options };
    return { _id: new mongoose.Types.ObjectId(), isActive: false };
  });
  const response = makeResponse();

  await academicController.removeSubjectFromClass({
    user: { school },
    params: { classId: String(classId), subjectId: String(subjectId) }
  }, response);

  assert.equal(response.statusCode, 200);
  assert.equal(update.changes.$set.isActive, false);
  assert.ok(update.changes.$set.removedAt instanceof Date);
  assert.equal(update.options.new, true);
  assert.match(response.body.message, /history is retained/i);
});

test('teacher assignments validate school membership and retain the session and class scope', async t => {
  const school = new mongoose.Types.ObjectId();
  const teacherId = new mongoose.Types.ObjectId();
  const sessionId = new mongoose.Types.ObjectId();
  const classId = new mongoose.Types.ObjectId();
  const actor = new mongoose.Types.ObjectId();
  let created;
  t.mock.method(User, 'findOne', query => {
    assert.equal(String(query.school), String(school));
    assert.equal(query.role, 'teacher');
    return { select: async () => ({ _id: teacherId, fullName: 'Taylor Teacher' }) };
  });
  t.mock.method(AcademicSession, 'findOne', query => {
    assert.equal(String(query.school), String(school));
    return { _id: sessionId };
  });
  t.mock.method(AcademicClass, 'findOne', query => {
    assert.equal(String(query.school), String(school));
    return { _id: classId, isActive: true };
  });
  t.mock.method(TeacherAssignment, 'create', async document => {
    created = document;
    return { _id: new mongoose.Types.ObjectId(), ...document };
  });
  const response = makeResponse();

  await academicController.createTeacherAssignment({
    user: { _id: actor, school },
    body: { teacherId: String(teacherId), sessionId: String(sessionId), classId: String(classId), subjectId: '' }
  }, response);

  assert.equal(response.statusCode, 201);
  assert.equal(String(created.school), String(school));
  assert.equal(String(created.teacher), String(teacherId));
  assert.equal(String(created.academicSession), String(sessionId));
  assert.equal(String(created.academicClass), String(classId));
  assert.equal(created.subject, null);
});

test('removing a teacher assignment is scoped to the school and preserves the record', async t => {
  const school = new mongoose.Types.ObjectId();
  const assignmentId = new mongoose.Types.ObjectId();
  let update;
  t.mock.method(TeacherAssignment, 'findOneAndUpdate', async (filter, changes, options) => {
    assert.equal(String(filter.school), String(school));
    assert.equal(String(filter._id), String(assignmentId));
    assert.equal(filter.isActive, true);
    update = { changes, options };
    return { _id: assignmentId, isActive: false };
  });
  const response = makeResponse();

  await academicController.removeTeacherAssignment({
    user: { school },
    params: { assignmentId: String(assignmentId) }
  }, response);

  assert.equal(response.statusCode, 200);
  assert.equal(update.changes.$set.isActive, false);
  assert.ok(update.changes.$set.removedAt instanceof Date);
  assert.equal(update.options.new, true);
});

test('student promotion preserves the old placement and writes the new active placement transactionally', async t => {
  const school = new mongoose.Types.ObjectId();
  const studentId = new mongoose.Types.ObjectId();
  const sessionId = new mongoose.Types.ObjectId();
  const previousClassId = new mongoose.Types.ObjectId();
  const nextClassId = new mongoose.Types.ObjectId();
  const actor = new mongoose.Types.ObjectId();
  const oldPlacement = { _id: new mongoose.Types.ObjectId(), academicClass: previousClassId, arm: null };
  const queries = [];
  let created;
  t.mock.method(User, 'findOne', query => {
    assert.equal(String(query.school), String(school));
    assert.equal(query.role, 'student');
    return { _id: studentId };
  });
  t.mock.method(User, 'updateOne', async (filter, update) => {
    queries.push({ model: 'student', filter, update });
  });
  t.mock.method(AcademicSession, 'findOne', query => {
    assert.equal(String(query.school), String(school));
    return { _id: sessionId, isActive: true };
  });
  t.mock.method(AcademicClass, 'findOne', query => {
    assert.equal(String(query.school), String(school));
    return { _id: nextClassId, name: 'Year 2', isActive: true };
  });
  t.mock.method(StudentAcademicPlacement, 'findOne', async query => {
    assert.equal(String(query.school), String(school));
    return oldPlacement;
  });
  t.mock.method(StudentAcademicPlacement, 'updateMany', async (filter, update) => {
    queries.push({ model: 'history', filter, update });
  });
  t.mock.method(StudentAcademicPlacement, 'create', async documents => {
    created = documents[0];
    return [{ _id: new mongoose.Types.ObjectId(), ...created }];
  });
  t.mock.method(mongoose, 'startSession', async () => ({
    withTransaction: async callback => callback(),
    endSession: async () => {}
  }));
  const response = makeResponse();

  await academicController.placeStudent({
    user: { _id: actor, school },
    params: { studentId: String(studentId) },
    body: { sessionId: String(sessionId), classId: String(nextClassId), armId: null }
  }, response);

  assert.equal(response.statusCode, 200);
  assert.equal(created.status, 'current');
  assert.equal(created.isCurrent, true);
  assert.equal(String(created.school), String(school));
  assert.equal(String(created.student), String(studentId));
  assert.equal(String(created.academicClass), String(nextClassId));
  assert.equal(queries[0].model, 'history');
  assert.equal(queries[0].update.$set.status, 'promoted');
  assert.equal(String(queries[1].update.$set.className), 'Year 2');
  assert.match(response.body.message, /history was retained/i);
});

test('subject assignment rejects class IDs that do not resolve inside the authenticated school', async t => {
  const school = new mongoose.Types.ObjectId();
  const classId = new mongoose.Types.ObjectId();
  const subjectId = new mongoose.Types.ObjectId();
  t.mock.method(AcademicClass, 'findOne', query => {
    assert.equal(String(query.school), String(school));
    assert.equal(query.isActive, true);
    return null;
  });
  t.mock.method(AcademicSubject, 'findOne', query => {
    assert.equal(String(query.school), String(school));
    assert.equal(query.isActive, true);
    return null;
  });
  const response = makeResponse();

  await academicController.assignSubjectToClass({
    user: { _id: new mongoose.Types.ObjectId(), school },
    params: { classId: String(classId), subjectId: String(subjectId) }
  }, response);

  assert.equal(response.statusCode, 404);
  assert.match(response.body.message, /class/i);
});

test('student academic endpoint rejects non-student roles', async () => {
  const response = makeResponse();
  await academicController.studentAcademicRecords({
    user: { role: 'teacher', school: new mongoose.Types.ObjectId() }
  }, response);
  assert.equal(response.statusCode, 403);
});

test('student academic records include only their school class subjects and assigned teachers', async t => {
  const school = new mongoose.Types.ObjectId();
  const studentId = new mongoose.Types.ObjectId();
  const sessionId = new mongoose.Types.ObjectId();
  const classId = new mongoose.Types.ObjectId();
  const subjectId = new mongoose.Types.ObjectId();
  const teacherId = new mongoose.Types.ObjectId();
  const classTeacherId = new mongoose.Types.ObjectId();
  const session = { _id: sessionId, name: '2026/2027', isActive: true };
  const term = { _id: new mongoose.Types.ObjectId(), name: 'Term 1', isActive: true };
  const academicClass = { _id: classId, name: 'Year 1', level: 'Primary' };
  const subject = { _id: subjectId, name: 'Mathematics', code: 'MATH' };
  const teacher = { _id: teacherId, fullName: 'Taylor Teacher', teacherId: 'T-101' };
  const classTeacher = { _id: classTeacherId, fullName: 'Morgan Teacher', teacherId: 'T-102' };
  const placement = {
    _id: new mongoose.Types.ObjectId(),
    academicSession: session,
    academicClass,
    arm: { _id: new mongoose.Types.ObjectId(), name: 'A', academicClass: classId },
    isCurrent: true
  };
  const query = records => ({
    populate() { return this; },
    sort() { return this; },
    lean: async () => records
  });
  t.mock.method(AcademicSession, 'findOne', filter => {
    assert.equal(String(filter.school), String(school));
    assert.equal(filter.isActive, true);
    return { lean: async () => session };
  });
  t.mock.method(AcademicTerm, 'findOne', filter => {
    assert.equal(String(filter.school), String(school));
    assert.equal(String(filter.academicSession), String(sessionId));
    assert.equal(filter.isActive, true);
    return { lean: async () => term };
  });
  t.mock.method(StudentAcademicPlacement, 'find', filter => {
    assert.equal(String(filter.school), String(school));
    assert.equal(String(filter.student), String(studentId));
    return query([placement]);
  });
  t.mock.method(AcademicClassSubject, 'find', filter => {
    assert.equal(String(filter.school), String(school));
    assert.equal(String(filter.academicClass), String(classId));
    assert.equal(filter.isActive, true);
    return query([{ _id: new mongoose.Types.ObjectId(), subject }]);
  });
  t.mock.method(TeacherAssignment, 'find', filter => {
    assert.equal(String(filter.school), String(school));
    assert.equal(String(filter.academicSession), String(sessionId));
    assert.equal(String(filter.academicClass), String(classId));
    assert.equal(filter.isActive, true);
    return query([
      { _id: new mongoose.Types.ObjectId(), subject, teacher },
      { _id: new mongoose.Types.ObjectId(), subject: null, teacher: classTeacher }
    ]);
  });
  const response = makeResponse();

  await academicController.studentAcademicRecords({
    user: { _id: studentId, role: 'student', school }
  }, response);

  assert.equal(response.statusCode, 200);
  assert.equal(response.body.session.name, '2026/2027');
  assert.equal(response.body.term.name, 'Term 1');
  assert.equal(response.body.placement.academicClass.name, 'Year 1');
  assert.equal(response.body.placement.arm.name, 'A');
  assert.equal(response.body.subjects.length, 1);
  assert.equal(response.body.subjects[0].name, 'Mathematics');
  assert.equal(response.body.subjects[0].teachers[0].fullName, 'Taylor Teacher');
  assert.equal(response.body.classTeachers[0].fullName, 'Morgan Teacher');
});

test('school admin middleware denies non-admins and accounts without a school', () => {
  const teacherResponse = makeResponse();
  let teacherPassed = false;
  schoolAdminOnly({ user: { role: 'teacher', school: new mongoose.Types.ObjectId() } }, teacherResponse, () => {
    teacherPassed = true;
  });
  assert.equal(teacherPassed, false);
  assert.equal(teacherResponse.statusCode, 403);

  const schoollessAdminResponse = makeResponse();
  let schoollessAdminPassed = false;
  schoolAdminOnly({ user: { role: 'school_admin', school: null } }, schoollessAdminResponse, () => {
    schoollessAdminPassed = true;
  });
  assert.equal(schoollessAdminPassed, false);
  assert.equal(schoollessAdminResponse.statusCode, 403);
});

test('school-admin academic routes have authentication and school-admin guards', () => {
  const stack = academicRoutes.stack;
  const protectIndex = stack.findIndex(layer => layer.handle === protect);
  const adminIndex = stack.findIndex(layer => layer.handle === schoolAdminOnly);
  const sessionRouteIndex = stack.findIndex(layer => layer.route?.path === '/sessions');
  const studentRoute = stack.find(layer => layer.route?.path === '/me/records');

  assert.ok(protectIndex >= 0);
  assert.ok(adminIndex > protectIndex);
  assert.ok(sessionRouteIndex > adminIndex);
  assert.ok(studentRoute);
  assert.equal(studentRoute.route.stack.some(layer => layer.handle === protect), true);
});
