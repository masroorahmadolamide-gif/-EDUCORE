const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const School = require('../models/School');
const User = require('../models/user');
const EmailOutbox = require('../models/EmailOutbox');
const SchoolRegistrationLock = require('../models/SchoolRegistrationLock');
const emailService = require('../services/emailService');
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

const withEmailEnvironment = t => {
  const keys = [
    'SMTP_HOST',
    'SMTP_PORT',
    'SMTP_USER',
    'SMTP_PASSWORD',
    'EMAIL_OUTBOX_ENCRYPTION_KEY'
  ];
  const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  process.env.SMTP_HOST = 'smtp.example.test';
  process.env.SMTP_PORT = '587';
  process.env.SMTP_USER = 'unit-test-user';
  process.env.SMTP_PASSWORD = 'unit-test-password';
  process.env.EMAIL_OUTBOX_ENCRYPTION_KEY =
    'unit-test-encryption-key-at-least-32-bytes';

  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
};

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

test('school registration commits records and encrypted outbox before returning without sending SMTP inline', async t => {
  withEmailEnvironment(t);
  const outboxRows = [];
  const school = {
    _id: 'school-id',
    schoolName: 'Test School',
    email: 'admin@example.test',
    isEmailVerified: false,
    isActive: true,
    save: async () => {}
  };
  const admin = {
    _id: 'admin-id',
    email: 'admin@example.test',
    school: 'school-id',
    role: 'school_admin',
    isEmailVerified: false,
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
  t.mock.method(EmailOutbox, 'updateOne', async (filter, update) => {
    outboxRows.push(update.$setOnInsert);
  });
  t.mock.method(emailService, 'sendVerificationEmail', async () => {
    throw new Error('SMTP must be called only by the background worker.');
  });

  const response = makeResponse();
  await registerSchool({ body: registrationBody() }, response);

  assert.equal(response.statusCode, 202);
  assert.equal(response.body.pending, true);
  assert.equal(outboxRows.length, 1);
  assert.ok(outboxRows[0].encryptedToken.ciphertext);
  assert.equal(Object.hasOwn(outboxRows[0], 'token'), false);
  assert.equal(school.emailVerificationTokens.length, 1);
  assert.equal(admin.emailVerificationTokens.length, 1);
});

test('different administrator and school emails are queued independently', async t => {
  withEmailEnvironment(t);
  const outboxRows = [];
  const school = {
    _id: 'school-id',
    schoolName: 'Test School',
    email: 'school@example.test',
    isEmailVerified: false,
    isActive: true,
    save: async () => {}
  };
  const admin = {
    _id: 'admin-id',
    email: 'admin@example.test',
    school: 'school-id',
    role: 'school_admin',
    isEmailVerified: false,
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
  t.mock.method(EmailOutbox, 'updateOne', async (filter, update) => {
    outboxRows.push(update.$setOnInsert);
  });
  t.mock.method(emailService, 'sendVerificationEmail', async () => {
    throw new Error('SMTP must not be awaited by registration.');
  });

  const response = makeResponse();
  await registerSchool({
    body: registrationBody({ email: 'school@example.test' })
  }, response);

  assert.equal(response.statusCode, 202);
  assert.equal(outboxRows.length, 2);
  assert.deepEqual(
    outboxRows.map(row => row.recipient).sort(),
    ['admin@example.test', 'school@example.test']
  );
});

test('retrying a matching pending school registration does not create duplicates', async t => {
  withEmailEnvironment(t);
  const school = {
    _id: 'school-id',
    schoolName: 'Test School',
    schoolCode: 'TEST01',
    email: 'admin@example.test',
    isEmailVerified: false,
    isActive: true,
    emailVerificationTokens: [{
      tokenHash: 'pending-token-hash',
      expiresAt: new Date(Date.now() + 60_000),
      usedAt: null
    }],
    save: async () => {}
  };
  const admin = {
    _id: 'admin-id',
    email: 'admin@example.test',
    school: 'school-id',
    role: 'school_admin',
    isEmailVerified: false,
    isActive: true,
    password: 'stored-hash',
    emailVerificationTokens: [{
      tokenHash: 'pending-token-hash',
      expiresAt: new Date(Date.now() + 60_000),
      usedAt: null
    }],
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
  t.mock.method(EmailOutbox, 'findOne', () => ({
    session: async () => ({
      _id: 'outbox-id',
      status: 'pending'
    })
  }));

  const response = makeResponse();
  await registerSchool({ body: registrationBody() }, response);

  assert.equal(response.statusCode, 202);
  assert.equal(response.body.pending, true);
});

test('a school-only partial registration recovers safely when the administrator controls the school email', async t => {
  withEmailEnvironment(t);
  const school = {
    _id: 'school-id',
    schoolName: 'Test School',
    schoolCode: 'TEST01',
    email: 'admin@example.test',
    isEmailVerified: false,
    isActive: true,
    save: async () => {}
  };
  let userLookups = 0;
  const outboxRows = [];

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
  t.mock.method(EmailOutbox, 'updateOne', async (filter, update) => {
    outboxRows.push(update.$setOnInsert);
  });

  const response = makeResponse();
  await registerSchool({ body: registrationBody() }, response);

  assert.equal(response.statusCode, 202);
  assert.equal(userLookups, 2);
  assert.equal(outboxRows.length, 1);
  assert.equal(outboxRows[0].recipient, 'admin@example.test');
});

test('a school-only partial registration cannot be claimed through a different administrator email', async t => {
  withEmailEnvironment(t);
  const school = {
    _id: 'school-id',
    schoolName: 'Test School',
    schoolCode: 'TEST01',
    email: 'school@example.test',
    isEmailVerified: false,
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
  withEmailEnvironment(t);
  const response = makeResponse();
  await registerSchool({
    body: registrationBody({ adminName: 'A'.repeat(101) })
  }, response);

  assert.equal(response.statusCode, 400);
  assert.match(response.body.message, /100 characters or fewer/);
});
