const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const mongoose = require('mongoose');
const School = require('../models/School');
const RedeemCode = require('../models/RedeemCode');
const SubscriptionRedemption = require('../models/SubscriptionRedemption');
const AdministrativeAuditLog = require('../models/AdministrativeAuditLog');
const { redeemSubscription } = require('../controllers/schoolControllers');
const { schoolAdminOnly } = require('../middleware/authMiddleware');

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

const makeSession = () => ({
  withTransaction: callback => callback(),
  endSession: async () => {}
});

const createHarness = (t, {
  schoolId = new mongoose.Types.ObjectId(),
  assignedSchoolId = schoolId,
  codeStatus = 'unused',
  codeExpiresAt = new Date(Date.now() + 60_000),
  subscriptionStatus = 'inactive',
  subscriptionExpiresAt = null
} = {}) => {
  const codeText = 'EDU-TEST-ONE-TIME-CODE';
  const codeHash = crypto.createHash('sha256').update(codeText).digest('hex');
  const issuerId = new mongoose.Types.ObjectId();
  const adminId = new mongoose.Types.ObjectId();
  const school = {
    _id: schoolId,
    applicationStatus: 'Approved',
    subscriptionStatus,
    subscriptionExpiresAt,
    save: async () => {}
  };
  const code = {
    _id: new mongoose.Types.ObjectId(),
    school: assignedSchoolId,
    createdBy: issuerId,
    codeHash,
    durationDays: 30,
    status: codeStatus,
    expiresAt: codeExpiresAt
  };
  const redemptions = [];
  const auditLogs = [];
  let schoolSaveCount = 0;
  school.save = async () => { schoolSaveCount += 1; };

  t.mock.method(mongoose, 'startSession', async () => makeSession());
  t.mock.method(School, 'findById', requestedId => {
    assert.equal(String(requestedId), String(schoolId));
    return { session: async () => school };
  });
  t.mock.method(RedeemCode, 'findOneAndUpdate', async (filter, update, options) => {
    assert.equal(filter.codeHash, codeHash);
    assert.equal(String(filter.school), String(schoolId));
    assert.equal(filter.status, 'unused');
    assert.ok(options.session);
    if (
      code.status !== 'unused' ||
      String(code.school) !== String(schoolId) ||
      code.expiresAt <= new Date()
    ) return null;
    Object.assign(code, update.$set);
    return code;
  });
  t.mock.method(SubscriptionRedemption, 'create', async documents => {
    redemptions.push(...documents);
    return documents;
  });
  t.mock.method(AdministrativeAuditLog, 'create', async documents => {
    auditLogs.push(...documents);
    return documents;
  });

  const request = () => ({
    body: { code: codeText },
    user: { _id: adminId, school: schoolId, role: 'school_admin' },
    ip: '127.0.0.1'
  });

  return {
    adminId,
    auditLogs,
    code,
    codeText,
    issuerId,
    redemptions,
    request,
    school,
    schoolSaveCount: () => schoolSaveCount
  };
};

test('assigned code renews an active subscription and records issuer and redemption', async t => {
  const currentExpiry = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000);
  const harness = createHarness(t, {
    subscriptionStatus: 'active',
    subscriptionExpiresAt: currentExpiry
  });
  const response = makeResponse();

  await redeemSubscription(harness.request(), response);

  assert.equal(response.statusCode, 200);
  assert.equal(harness.code.status, 'redeemed');
  assert.equal(String(harness.code.redeemedBySchool), String(harness.school._id));
  assert.equal(String(harness.code.redeemedByUser), String(harness.adminId));
  assert.equal(response.body.subscriptionExpiresAt.getTime(), currentExpiry.getTime() + 30 * 24 * 60 * 60 * 1000);
  assert.equal(harness.redemptions.length, 1);
  assert.equal(String(harness.redemptions[0].school), String(harness.school._id));
  assert.equal(String(harness.redemptions[0].codeIssuer), String(harness.issuerId));
  assert.ok(harness.redemptions[0].redeemedAt instanceof Date);
  assert.equal(harness.redemptions[0].durationDays, 30);
  assert.equal(harness.auditLogs.length, 1);
});

test('a code assigned to another school is not redeemable', async t => {
  const schoolId = new mongoose.Types.ObjectId();
  const assignedSchoolId = new mongoose.Types.ObjectId();
  const harness = createHarness(t, { schoolId, assignedSchoolId });
  const response = makeResponse();

  await redeemSubscription(harness.request(), response);

  assert.equal(response.statusCode, 400);
  assert.equal(harness.code.status, 'unused');
  assert.equal(harness.schoolSaveCount(), 0);
  assert.equal(harness.redemptions.length, 0);
});

test('a redeemed code cannot be reused', async t => {
  const harness = createHarness(t, { codeStatus: 'redeemed' });
  const response = makeResponse();

  await redeemSubscription(harness.request(), response);

  assert.equal(response.statusCode, 400);
  assert.equal(harness.schoolSaveCount(), 0);
  assert.equal(harness.redemptions.length, 0);
});

test('an expired school subscription restarts from successful redemption time', async t => {
  const harness = createHarness(t, {
    subscriptionStatus: 'expired',
    subscriptionExpiresAt: new Date(Date.now() - 24 * 60 * 60 * 1000)
  });
  const startedAt = Date.now();
  const response = makeResponse();

  await redeemSubscription(harness.request(), response);

  assert.equal(response.statusCode, 200);
  assert.equal(harness.school.subscriptionStatus, 'active');
  assert.equal(harness.redemptions[0].previousExpiry, null);
  assert.ok(response.body.subscriptionExpiresAt.getTime() >= startedAt + 30 * 24 * 60 * 60 * 1000);
});

test('concurrent requests can redeem a code only once', async t => {
  const harness = createHarness(t);
  const responses = [makeResponse(), makeResponse()];

  await Promise.all(responses.map(response =>
    redeemSubscription(harness.request(), response)
  ));

  assert.deepEqual(responses.map(response => response.statusCode).sort(), [200, 400]);
  assert.equal(harness.redemptions.length, 1);
});

test('students cannot access the school redeem route', () => {
  const response = makeResponse();
  let nextCalled = false;

  schoolAdminOnly({ user: { role: 'student', school: new mongoose.Types.ObjectId() } }, response, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, false);
  assert.equal(response.statusCode, 403);
});