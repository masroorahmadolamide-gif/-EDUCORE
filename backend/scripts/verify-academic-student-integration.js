const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const path = require('node:path');
const express = require('express');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

if (process.env.ACADEMIC_TEST_USE_LOCAL_ENV === '1') {
  require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
}

const School = require('../models/School');
const User = require('../models/user');
const AuthSession = require('../models/AuthSession');
const AcademicSession = require('../models/AcademicSession');
const AcademicTerm = require('../models/AcademicTerm');
const AcademicClass = require('../models/AcademicClass');
const ClassArm = require('../models/ClassArm');
const AcademicSubject = require('../models/AcademicSubject');
const AcademicClassSubject = require('../models/AcademicClassSubject');
const TeacherAssignment = require('../models/TeacherAssignment');
const StudentAcademicPlacement = require('../models/StudentAcademicPlacement');
const academicController = require('../controllers/academicController');
const { protect } = require('../middleware/authMiddleware');

const createTestDatabaseUri = () => {
  if (process.env.ACADEMIC_TEST_USE_LOCAL_ENV !== '1') {
    const explicitUri = process.env.ACADEMIC_TEST_MONGODB_URI;
    if (!explicitUri) throw new Error('Set ACADEMIC_TEST_MONGODB_URI or opt in to an isolated local-env test database.');
    const explicitUrl = new URL(explicitUri);
    if (!/^\/ea_acad_test_[a-z0-9_-]+$/i.test(explicitUrl.pathname)) {
      throw new Error('ACADEMIC_TEST_MONGODB_URI must target a database named ea_acad_test_<suffix>.');
    }
    return explicitUri;
  }

  if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI is not configured in backend/.env.');
  const databaseUrl = new URL(process.env.MONGODB_URI);
  const suffix = crypto.randomBytes(8).toString('hex');
  databaseUrl.pathname = `/ea_acad_test_${suffix}`;
  return databaseUrl.toString();
};

const responseFor = () => ({
  statusCode: 200,
  body: null,
  status(code) { this.statusCode = code; return this; },
  json(body) { this.body = body; return this; }
});

const runController = async (handler, request) => {
  const response = responseFor();
  await handler({ body: {}, params: {}, query: {}, ...request }, response);
  assert.ok(response.statusCode < 400, response.body?.message || 'Academic controller request failed.');
  return response.body;
};

const createSchool = async (label, code) => School.create({
  schoolName: label,
  schoolCode: code,
  email: `${code.toLowerCase()}@example.test`,
  isActive: true,
  applicationStatus: 'Approved',
  subscriptionStatus: 'active',
  subscriptionExpiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000)
});

const createUser = (school, { name, role, email, idField, idValue }) => User.create({
  school,
  fullName: name,
  email,
  password: 'integration-test-only-password',
  role,
  ...(idField ? { [idField]: idValue } : {})
});

const createToken = async user => {
  const tokenId = crypto.randomBytes(32).toString('hex');
  const token = jwt.sign(
    { id: user._id, role: user.role, school: user.school, jti: tokenId },
    process.env.JWT_SECRET,
    { expiresIn: '5m', algorithm: 'HS256' }
  );
  await AuthSession.create({
    user: user._id,
    tokenIdHash: crypto.createHash('sha256').update(tokenId).digest('hex'),
    expiresAt: new Date(Date.now() + 5 * 60 * 1000)
  });
  return token;
};

const main = async () => {
  const databaseUri = createTestDatabaseUri();
  let server;
  let databaseConnected = false;
  let stage = 'connect to isolated test database';
  try {
    await mongoose.connect(databaseUri, { serverSelectionTimeoutMS: 15000 });
    databaseConnected = true;
    stage = 'initialize test database indexes';
    const models = [
      School,
      User,
      AuthSession,
      AcademicSession,
      AcademicTerm,
      AcademicClass,
      ClassArm,
      AcademicSubject,
      AcademicClassSubject,
      TeacherAssignment,
      StudentAcademicPlacement
    ];
    await Promise.all(models.map(model => model.createIndexes()));

    stage = 'create temporary school and user records';
    const suffix = crypto.randomBytes(5).toString('hex').toUpperCase();
    const school = await createSchool('Academic Integration School', `AIT${suffix}`);
    const otherSchool = await createSchool('Other Integration School', `OTI${suffix}`);
    const admin = await createUser(school._id, {
      name: 'Academic Test Admin',
      role: 'school_admin',
      email: `admin-${suffix}@example.test`
    });
    const teacher = await createUser(school._id, {
      name: 'Subject Teacher',
      role: 'teacher',
      email: `teacher-${suffix}@example.test`,
      idField: 'teacherId',
      idValue: `T-${suffix}`
    });
    const classTeacher = await createUser(school._id, {
      name: 'Class Teacher',
      role: 'teacher',
      email: `classteacher-${suffix}@example.test`,
      idField: 'teacherId',
      idValue: `CT-${suffix}`
    });
    const student = await createUser(school._id, {
      name: 'Academic Test Student',
      role: 'student',
      email: `student-${suffix}@example.test`,
      idField: 'studentId',
      idValue: `S-${suffix}`
    });
    const otherStudent = await createUser(otherSchool._id, {
      name: 'Other School Student',
      role: 'student',
      email: `otherstudent-${suffix}@example.test`,
      idField: 'studentId',
      idValue: `OS-${suffix}`
    });

    const session = (await runController(academicController.createSession, {
      user: admin,
      body: { name: 'Integration 2026/2027', startDate: '2026-08-31', endDate: '2027-07-01' }
    })).session;
    stage = 'create and activate academic records';
    await runController(academicController.activateSession, {
      user: admin,
      params: { sessionId: String(session._id) }
    });
    const term = (await runController(academicController.createTerm, {
      user: admin,
      params: { sessionId: String(session._id) },
      body: { name: 'Integration Term 1', startDate: '2026-08-31', endDate: '2026-12-18' }
    })).term;
    await runController(academicController.activateTerm, {
      user: admin,
      params: { termId: String(term._id) }
    });
    const academicClass = (await runController(academicController.createClass, {
      user: admin,
      body: { name: 'Integration Year 1', level: 'Primary' }
    })).academicClass;
    const arm = (await runController(academicController.createArm, {
      user: admin,
      params: { classId: String(academicClass._id) },
      body: { name: 'A' }
    })).arm;
    const subject = (await runController(academicController.createSubject, {
      user: admin,
      body: { name: 'Integration Mathematics', code: `M${suffix}` }
    })).subject;
    await runController(academicController.assignSubjectToClass, {
      user: admin,
      params: { classId: String(academicClass._id), subjectId: String(subject._id) }
    });
    await runController(academicController.createTeacherAssignment, {
      user: admin,
      body: { teacherId: String(teacher._id), sessionId: String(session._id), classId: String(academicClass._id), subjectId: String(subject._id) }
    });
    await runController(academicController.createTeacherAssignment, {
      user: admin,
      body: { teacherId: String(classTeacher._id), sessionId: String(session._id), classId: String(academicClass._id), subjectId: '' }
    });
    await runController(academicController.placeStudent, {
      user: admin,
      params: { studentId: String(student._id) },
      body: { sessionId: String(session._id), classId: String(academicClass._id), armId: String(arm._id) }
    });

    const api = express();
    stage = 'read academic records through authenticated student API';
    api.get('/academic/me/records', protect, academicController.studentAcademicRecords);
    server = await new Promise((resolve, reject) => {
      const listener = api.listen(0, '127.0.0.1', () => resolve(listener));
      listener.once('error', reject);
    });
    const port = server.address().port;
    const getStudentRecords = async account => {
      const token = await createToken(account);
      const response = await fetch(`http://127.0.0.1:${port}/academic/me/records`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const payload = await response.json();
      assert.equal(response.status, 200, payload.message || 'Student academic endpoint failed.');
      return payload;
    };

    const studentRecords = await getStudentRecords(student);
    assert.equal(studentRecords.session.name, 'Integration 2026/2027');
    assert.equal(studentRecords.term.name, 'Integration Term 1');
    assert.equal(String(studentRecords.placement.academicClass._id), String(academicClass._id));
    assert.equal(String(studentRecords.placement.arm._id), String(arm._id));
    assert.equal(studentRecords.subjects.length, 1);
    assert.equal(studentRecords.subjects[0].name, 'Integration Mathematics');
    assert.equal(studentRecords.subjects[0].teachers[0].fullName, 'Subject Teacher');
    assert.equal(studentRecords.classTeachers[0].fullName, 'Class Teacher');

    const otherRecords = await getStudentRecords(otherStudent);
    assert.equal(otherRecords.session, null);
    assert.equal(otherRecords.placement, null);
    assert.deepEqual(otherRecords.subjects, []);
    assert.deepEqual(otherRecords.classTeachers, []);

    console.log('Real MongoDB workflow passed: session, term, class, arm, subject, subject teacher, class teacher, student placement, authenticated student read, and cross-school isolation.');
  } catch (error) {
    console.error('Academic integration workflow failed.', {
      stage,
      errorName: error?.name || 'Error',
      errorCode: typeof error?.code === 'string' ? error.code : 'ACADEMIC_INTEGRATION_FAILED',
      mongoCodeName: typeof error?.codeName === 'string' ? error.codeName : undefined
    });
    process.exitCode = 1;
  } finally {
    if (server) await new Promise(resolve => server.close(resolve));
    if (databaseConnected) {
      try {
        await mongoose.connection.dropDatabase();
      } catch (error) {
        console.error('Could not remove the isolated academic test database.', {
          errorName: error?.name || 'Error',
          mongoCodeName: typeof error?.codeName === 'string' ? error.codeName : undefined
        });
        process.exitCode = 1;
      } finally {
        await mongoose.disconnect();
      }
    }
  }
};

main();
