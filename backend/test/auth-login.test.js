const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const User = require('../models/user');
const School = require('../models/School');
const SchoolInvitation = require('../models/SchoolInvitation');
const AuthSession = require('../models/AuthSession');
const bcrypt = require('bcryptjs');
const authController = require('../controllers/authController');

const makeResponse = () => ({
  statusCode: null,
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

const withJwtSecret = (t) => {
  const previous = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'unit-test-only-secret-with-at-least-32-bytes';
  t.after(() => {
    if (previous === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previous;
  });
};

test('login authenticates student, teacher and admin against selected role and school', async t => {
  withJwtSecret(t);
  const schoolId = new mongoose.Types.ObjectId();
  const school = {
    _id: schoolId,
    schoolName: 'Test School',
    schoolCode: 'TEST01',
    email: 'school@example.test',
    phone: '',
    address: '',
    isActive: true,
  };
  const users = {
    student: {
      _id: new mongoose.Types.ObjectId(),
      fullName: 'Test Student',
      studentId: 'STU-001',
      email: undefined,
      role: 'student',
      school: schoolId,
      password: 'stored-hash',
      isActive: true
    },
    teacher: {
      _id: new mongoose.Types.ObjectId(),
      fullName: 'Test Teacher',
      email: 'teacher@example.test',
      role: 'teacher',
      school: schoolId,
      password: 'stored-hash',
      isActive: true
    },
    school_admin: {
      _id: new mongoose.Types.ObjectId(),
      fullName: 'Test Admin',
      email: 'admin@example.test',
      role: 'school_admin',
      school: schoolId,
      password: 'stored-hash',
      isActive: true
    }
  };
  const requests = [
    {
      type: 'student',
      body: {
        loginType: 'student',
        schoolCode: ' test01 ',
        studentId: ' stu-001 ',
        password: 'correct-password'
      },
      expectedRole: 'student'
    },
    {
      type: 'teacher',
      body: {
        loginType: 'teacher',
        schoolCode: 'test01',
        email: ' TEACHER@example.test ',
        password: 'correct-password'
      },
      expectedRole: 'teacher'
    },
    {
      type: 'school_admin',
      body: {
        loginType: 'school_admin',
        email: ' ADMIN@example.test ',
        password: 'correct-password'
      },
      expectedRole: 'school_admin'
    }
  ];

  t.mock.method(School, 'findOne', query => {
    assert.equal(query.schoolCode, 'TEST01');
    return { select: async () => school };
  });
  t.mock.method(School, 'findById', id => {
    assert.equal(String(id), String(schoolId));
    return { select: async () => school };
  });
  t.mock.method(User, 'findOne', async query => {
    const user = users[query.role];
    assert.ok(user, 'login query must constrain the requested role');
    assert.equal(String(query.school || schoolId), String(schoolId));
    if (query.role === 'student') assert.equal(query.studentId, 'STU-001');
    if (query.role === 'teacher') {
      assert.equal(query.email, 'teacher@example.test');
      assert.equal(String(query.school), String(schoolId));
    }
    if (query.role === 'school_admin') {
      assert.equal(query.email, 'admin@example.test');
    }
    return user;
  });
  t.mock.method(bcrypt, 'compare', async () => true);
  t.mock.method(AuthSession, 'create', async () => ({ _id: new mongoose.Types.ObjectId() }));

  for (const request of requests) {
    const response = makeResponse();
    await authController.login({ body: request.body }, response);
    assert.equal(response.statusCode, 200);
    assert.equal(response.body.user.role, request.expectedRole);
    assert.ok(response.body.token);
  }
});

test('student login rejects a student ID belonging to a different school', async t => {
  withJwtSecret(t);
  const schoolId = new mongoose.Types.ObjectId();
  const school = {
    _id: schoolId,
    schoolName: 'Selected School',
    schoolCode: 'TEST01',
    email: 'school@example.test',
    phone: '',
    address: '',
    isActive: true
  };

  t.mock.method(School, 'findOne', () => ({ select: async () => school }));
  t.mock.method(User, 'findOne', async query => {
    assert.equal(query.role, 'student');
    assert.equal(query.studentId, 'STU-001');
    assert.equal(String(query.school), String(schoolId));
    return null;
  });

  const response = makeResponse();
  await authController.login({
    body: {
      loginType: 'student',
      schoolCode: 'TEST01',
      studentId: 'STU-001',
      password: 'correct-password'
    }
  }, response);

  assert.equal(response.statusCode, 401);
  assert.match(response.body.message, /Invalid school code/);
});

test('student account creation with a school invitation is rejected', async t => {
  const response = makeResponse();
  await authController.register({
    body: {
      role: 'student',
      fullName: 'Test Student',
      email: 'student@example.test',
      password: 'correct-password',
      invitationCode: 'A'.repeat(64)
    }
  }, response);

  assert.equal(response.statusCode, 400);
  assert.match(response.body.message, /assigned by the school/);
});

test('teacher registration with a valid invitation creates an authenticated session', async t => {
  withJwtSecret(t);
  const schoolId = new mongoose.Types.ObjectId();
  const invitation = { school: schoolId };
  const school = { _id: schoolId, isActive: true };
  const user = {
    _id: new mongoose.Types.ObjectId(),
    fullName: 'Test Teacher',
    email: 'teacher@example.test',
    role: 'teacher',
    school: schoolId,
    canPostToFeed: false
  };
  const session = {
    withTransaction: callback => callback(),
    endSession: async () => {}
  };

  t.mock.method(mongoose, 'startSession', async () => session);
  t.mock.method(User, 'findOne', () => ({ session: async () => null }));
  t.mock.method(SchoolInvitation, 'findOneAndUpdate', async (filter, update, options) => {
    assert.equal(filter.allowedRole, 'teacher');
    assert.equal(filter.isActive, true);
    assert.equal(update.$inc.usedCount, 1);
    assert.equal(options.session, session);
    return invitation;
  });
  t.mock.method(School, 'findById', () => ({ session: async () => school }));
  t.mock.method(bcrypt, 'hash', async () => 'hashed-password');
  t.mock.method(User, 'create', async documents => [documents[0]._id ? documents[0] : user]);
  t.mock.method(AuthSession, 'create', async () => ({ _id: new mongoose.Types.ObjectId() }));

  const response = makeResponse();
  await authController.register({
    body: {
      fullName: 'Test Teacher',
      email: 'TEACHER@example.test',
      password: 'a-correct-password',
      role: 'teacher',
      invitationCode: 'ABCDEF123456'
    }
  }, response);

  assert.equal(response.statusCode, 201);
  assert.equal(response.body.user.role, 'teacher');
  assert.ok(response.body.token);
  assert.equal(response.body.pending, undefined);
});

test('session restoration returns active user data without verification state', async () => {
  const user = {
    _id: new mongoose.Types.ObjectId(),
    fullName: 'Test Teacher',
    email: 'teacher@example.test',
    role: 'teacher',
    school: null,
    isActive: true
  };
  const response = makeResponse();

  await authController.currentUser({ user }, response);

  assert.equal(response.statusCode, 200);
  assert.equal(response.body.user.role, 'teacher');
  assert.equal(response.body.user.email, 'teacher@example.test');
});

test('logout revokes the active session', async t => {
  const sessionId = new mongoose.Types.ObjectId();
  let update;
  t.mock.method(AuthSession, 'updateOne', async (filter, change) => {
    update = { filter, change };
  });
  const response = makeResponse();

  await authController.logout({ authSession: { _id: sessionId } }, response);

  assert.equal(response.statusCode, 200);
  assert.equal(update.filter._id, sessionId);
  assert.equal(update.filter.revokedAt, null);
  assert.ok(update.change.$set.revokedAt instanceof Date);
});
