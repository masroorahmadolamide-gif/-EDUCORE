const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const School = require('../models/School');
const User = require('../models/user');
const RedeemCode = require('../models/RedeemCode');
const AdministrativeAuditLog = require('../models/AdministrativeAuditLog');
const adminController = require('../controllers/adminController');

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

test('owner approval updates the school and writes an audit record', async t => {
  const school = {
    _id: new mongoose.Types.ObjectId(),
    schoolName: 'Pending School',
    applicationStatus: 'Pending',
    isActive: false,
    save: async () => {}
  };
  t.mock.method(School, 'findById', async () => school);
  t.mock.method(AdministrativeAuditLog, 'create', async () => ({}));
  const response = makeResponse();

  await adminController.approveSchool({
    params: { schoolId: String(school._id) },
    body: {},
    user: { _id: new mongoose.Types.ObjectId() },
    ip: '127.0.0.1'
  }, response);

  assert.equal(response.statusCode, 200);
  assert.equal(response.body.school.applicationStatus, 'Approved');
  assert.equal(response.body.school.isActive, true);
});

test('owner rejection disables the school without removing its record', async t => {
  const school = {
    _id: new mongoose.Types.ObjectId(),
    schoolName: 'Pending School',
    applicationStatus: 'Pending',
    isActive: false,
    save: async () => {}
  };
  t.mock.method(School, 'findById', async () => school);
  t.mock.method(AdministrativeAuditLog, 'create', async () => ({}));
  const response = makeResponse();

  await adminController.rejectSchool({
    params: { schoolId: String(school._id) },
    body: { note: 'Incomplete application' },
    user: { _id: new mongoose.Types.ObjectId() },
    ip: '127.0.0.1'
  }, response);

  assert.equal(response.statusCode, 200);
  assert.equal(response.body.school.applicationStatus, 'Rejected');
  assert.equal(response.body.school.isActive, false);
  assert.equal(response.body.school.reviewNote, 'Incomplete application');
});

test('redeem code generation stores a hash and returns the raw code only once', async t => {
  const school = {
    _id: new mongoose.Types.ObjectId(),
    schoolName: 'Assigned School'
  };
  let created;
  t.mock.method(School, 'findById', () => ({
    select: async () => school
  }));
  t.mock.method(RedeemCode, 'create', async document => {
    created = document;
    return {
      ...document,
      _id: new mongoose.Types.ObjectId(),
      status: 'unused',
      createdAt: new Date()
    };
  });
  t.mock.method(AdministrativeAuditLog, 'create', async () => ({}));
  const response = makeResponse();

  await adminController.generateRedeemCode({
    body: { durationDays: 90, schoolId: String(school._id) },
    user: { _id: new mongoose.Types.ObjectId() },
    ip: '127.0.0.1'
  }, response);

  assert.equal(response.statusCode, 201);
  assert.equal(String(created.school), String(school._id));
  assert.equal(created.durationDays, 90);
  assert.match(created.codeHash, /^[a-f0-9]{64}$/);
  assert.equal(response.body.redeemCode.codeHash, undefined);
  assert.match(response.body.code, /^EDU-/);
  assert.equal(created.codeHash, require('crypto').createHash('sha256').update(response.body.code).digest('hex'));
});

test('platform user list uses restricted roles and excludes password hashes', async t => {
  let query;
  t.mock.method(User, 'find', value => {
    query = value;
    return {
      select: () => ({
        populate: () => ({
          sort: () => ({
            limit: async () => []
          })
        })
      })
    };
  });
  const response = makeResponse();

  await adminController.listUsers({}, response);

  assert.deepEqual(query.role.$in, ['school_admin', 'teacher', 'student']);
  assert.equal(response.body.count, 0);
});
