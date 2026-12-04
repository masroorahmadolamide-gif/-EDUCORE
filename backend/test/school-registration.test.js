const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const School = require('../models/School');
const User = require('../models/user');
const SchoolRegistrationLock = require('../models/SchoolRegistrationLock');
const { registerSchool } = require('../controllers/schoolControllers');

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

const makeSession = () => ({
  withTransaction: callback => callback(),
  endSession: async () => {}
});

const registrationBody = overrides => ({
  schoolName: 'Test School',
  schoolCode: 'TEST01',
  email: 'admin@example.test',
  phone: '',
  address: '',
  adminName: 'Test Admin',
  adminEmail: 'admin@example.test',
  adminPassword: 'a-strong-test-password',
  ...overrides
});

test('school registration submits an application that awaits approval', async t => {
  const school = {
    _id: 'school-id',
    schoolName: 'Test School',
    email: 'admin@example.test',
    applicationStatus: 'Pending',
    subscriptionStatus: 'inactive',
    isActive: true,
    save: async () => {}
  };
  const admin = {
    _id: 'admin-id',
    email: 'admin@example.test',
    school: 'school-id',
    role: 'school_admin',
    isActive: true,
    save: async () => {}
  };

  t.mock.method(mongoose, 'startSession', async () => makeSession());
  t.mock.method(School, 'findOne', async () => null);
  t.mock.method(User, 'findOne', async () => null);
  t.mock.method(bcrypt, 'hash', async () => 'hashed-password');
  t.mock.method(SchoolRegistrationLock, 'create', async () => []);
  t.mock.method(School, 'create', async () => [school]);
  t.mock.method(User, 'create', async () => [admin]);

  const response = makeResponse();
  await registerSchool({ body: registrationBody() }, response);

  assert.equal(response.statusCode, 202);
  assert.equal(response.body.pending, true);
  assert.equal(school.applicationStatus, 'Pending');
  assert.equal(school.subscriptionStatus, 'inactive');
});

test('school registration supports different school and administrator email addresses', async t => {
  const school = {
    _id: 'school-id',
    schoolName: 'Test School',
    email: 'school@example.test',
    isActive: true,
    save: async () => {}
  };
  const admin = {
    _id: 'admin-id',
    email: 'admin@example.test',
    school: 'school-id',
    role: 'school_admin',
    isActive: true,
    save: async () => {}
  };

  t.mock.method(mongoose, 'startSession', async () => makeSession());
  t.mock.method(School, 'findOne', async () => null);
  t.mock.method(User, 'findOne', async () => null);
  t.mock.method(bcrypt, 'hash', async () => 'hashed-password');
  t.mock.method(SchoolRegistrationLock, 'create', async () => []);
  t.mock.method(School, 'create', async () => [school]);
  t.mock.method(User, 'create', async () => [admin]);

  const response = makeResponse();
  await registerSchool({
    body: registrationBody({ email: 'school@example.test' })
  }, response);

  assert.equal(response.statusCode, 202);
});

test('retrying a matching pending school registration does not create duplicates', async t => {
  const school = {
    _id: 'school-id',
    schoolName: 'Test School',
    schoolCode: 'TEST01',
    email: 'admin@example.test',
    isActive: true,
    save: async () => {}
  };
  const admin = {
    _id: 'admin-id',
    email: 'admin@example.test',
    school: 'school-id',
    role: 'school_admin',
    isActive: true,
    password: 'stored-hash',
    save: async () => {}
  };

  t.mock.method(mongoose, 'startSession', async () => makeSession());
  t.mock.method(School, 'findOne', async () => school);
  t.mock.method(User, 'findOne', async () => admin);
  t.mock.method(School, 'findById', () => ({
    session: async () => school
  }));
  t.mock.method(User, 'findById', () => ({
    session: async () => admin
  }));
  t.mock.method(bcrypt, 'compare', async () => true);
  t.mock.method(School, 'create', async () => {
    assert.fail('A pending retry must not create another school.');
  });
  t.mock.method(User, 'create', async () => {
    assert.fail('A pending retry must not create another administrator.');
  });
  const response = makeResponse();
  await registerSchool({ body: registrationBody() }, response);

  assert.equal(response.statusCode, 202);
  assert.equal(response.body.pending, true);
});

test('a school-only partial registration recovers safely when the administrator controls the school email', async t => {
  const school = {
    _id: 'school-id',
    schoolName: 'Test School',
    schoolCode: 'TEST01',
    email: 'admin@example.test',
    isActive: true,
    save: async () => {}
  };
  let userLookups = 0;

  t.mock.method(mongoose, 'startSession', async () => makeSession());
  t.mock.method(School, 'findOne', async () => school);
  t.mock.method(School, 'findById', () => ({
    session: async () => school
  }));
  t.mock.method(User, 'findOne', () => {
    userLookups += 1;
    return userLookups === 1
      ? Promise.resolve(null)
      : { session: async () => null };
  });
  t.mock.method(bcrypt, 'hash', async () => 'hashed-password');
  t.mock.method(SchoolRegistrationLock, 'create', async () => []);
  t.mock.method(User, 'create', async documents => [{
    ...documents[0],
    _id: 'admin-id',
    save: async () => {}
  }]);

  const response = makeResponse();
  await registerSchool({ body: registrationBody() }, response);

  assert.equal(response.statusCode, 202);
  assert.equal(userLookups, 2);
});

test('a school-only partial registration cannot be claimed through a different administrator email', async t => {
  const school = {
    _id: 'school-id',
    schoolName: 'Test School',
    schoolCode: 'TEST01',
    email: 'school@example.test',
    isActive: true
  };

  t.mock.method(School, 'findOne', async () => school);
  t.mock.method(User, 'findOne', async () => null);
  t.mock.method(User, 'create', async () => {
    assert.fail('A different email cannot claim a partial school registration.');
  });

  const response = makeResponse();
  await registerSchool({
    body: registrationBody({
      email: 'school@example.test',
      adminEmail: 'someone-else@example.test'
    })
  }, response);

  assert.equal(response.statusCode, 409);
});

test('administrator names over the database limit are rejected before writes', async t => {
  const response = makeResponse();
  await registerSchool({
    body: registrationBody({ adminName: 'A'.repeat(101) })
  }, response);

  assert.equal(response.statusCode, 400);
  assert.match(response.body.message, /100 characters or fewer/);
});
