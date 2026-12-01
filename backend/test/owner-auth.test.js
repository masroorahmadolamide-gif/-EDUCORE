const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const User = require('../models/user');
const AuthSession = require('../models/AuthSession');
const ownerController = require('../controllers/ownerController');
const authController = require('../controllers/authController');
const { superAdminOnly } = require('../middleware/authMiddleware');

const makeResponse = () => ({
  statusCode: 200,
  body: null,
  headers: {},
  status(code) {
    this.statusCode = code;
    return this;
  },
  set(name, value) {
    this.headers[name] = value;
    return this;
  },
  json(body) {
    this.body = body;
    return this;
  }
});

const withJwtSecret = t => {
  const previous = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'owner-test-secret-with-at-least-32-bytes';
  t.after(() => {
    if (previous === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previous;
  });
};

test('dedicated owner login only issues a session for an active owner account', async t => {
  withJwtSecret(t);
  const owner = {
    _id: new mongoose.Types.ObjectId(),
    fullName: 'Platform Owner',
    email: 'owner@example.test',
    password: 'stored-hash',
    role: 'super_admin',
    isActive: true
  };
  t.mock.method(User, 'findOne', async query => {
    assert.deepEqual(query, { email: 'owner@example.test', role: 'super_admin' });
    return owner;
  });
  t.mock.method(bcrypt, 'compare', async () => true);
  t.mock.method(AuthSession, 'create', async () => ({ _id: new mongoose.Types.ObjectId() }));

  const response = makeResponse();
  await ownerController.login({
    body: { email: ' OWNER@example.test ', password: 'owner-password' }
  }, response);

  assert.equal(response.statusCode, 200);
  assert.equal(response.body.user.role, 'super_admin');
  assert.ok(response.body.token);
  assert.equal(response.headers['Cache-Control'], 'no-store');
});

test('owner login rejects invalid credentials without disclosing whether the email exists', async t => {
  t.mock.method(User, 'findOne', async () => null);
  t.mock.method(bcrypt, 'compare', async () => false);
  const response = makeResponse();

  await ownerController.login({
    body: { email: 'unknown@example.test', password: 'wrong-password' }
  }, response);

  assert.equal(response.statusCode, 401);
  assert.equal(response.body.message, 'Invalid owner email or password.');
});

test('ordinary accounts cannot use the owner authorization guard', () => {
  let nextCalled = false;
  const response = makeResponse();
  superAdminOnly({ user: { role: 'school_admin' } }, response, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, false);
  assert.equal(response.statusCode, 403);
});

test('public account login does not accept a super admin login type', async () => {
  const response = makeResponse();
  await authController.login({
    body: {
      loginType: 'super_admin',
      email: 'owner@example.test',
      password: 'owner-password'
    }
  }, response);

  assert.equal(response.statusCode, 400);
});
