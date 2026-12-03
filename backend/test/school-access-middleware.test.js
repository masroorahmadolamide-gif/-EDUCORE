const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../models/user');
const School = require('../models/School');
const AuthSession = require('../models/AuthSession');
const {
  protect,
  protectAllowSchoolUnavailable
} = require('../middleware/authMiddleware');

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

test('expired schools are blocked from protected APIs but may reach renewal routes', async t => {
  const previous = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'school-access-test-secret-with-32-bytes';
  t.after(() => {
    if (previous === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previous;
  });

  const userId = new mongoose.Types.ObjectId();
  const schoolId = new mongoose.Types.ObjectId();
  const tokenId = 'single-session-ownerless-token';
  const token = jwt.sign(
    { id: userId, jti: tokenId },
    process.env.JWT_SECRET,
    { expiresIn: '1h', algorithm: 'HS256' }
  );
  const user = {
    _id: userId,
    role: 'school_admin',
    school: schoolId,
    isActive: true,
    isEmailVerified: true
  };
  t.mock.method(User, 'findById', () => ({ select: async () => user }));
  t.mock.method(AuthSession, 'findOne', async query => {
    assert.equal(
      query.tokenIdHash,
      crypto.createHash('sha256').update(tokenId).digest('hex')
    );
    return { _id: new mongoose.Types.ObjectId() };
  });
  t.mock.method(School, 'findById', () => ({
    select: async () => ({
      isActive: true,
      applicationStatus: 'Approved',
      subscriptionStatus: 'active',
      subscriptionExpiresAt: new Date(Date.now() - 60_000)
    })
  }));
  const request = { headers: { authorization: `Bearer ${token}` } };

  const protectedResponse = makeResponse();
  let protectedNext = false;
  await protect(request, protectedResponse, () => { protectedNext = true; });
  assert.equal(protectedNext, false);
  assert.equal(protectedResponse.statusCode, 403);
  assert.equal(protectedResponse.body.code, 'SUBSCRIPTION_EXPIRED');

  const renewalRequest = { headers: { authorization: `Bearer ${token}` } };
  const renewalResponse = makeResponse();
  let renewalNext = false;
  await protectAllowSchoolUnavailable(
    renewalRequest,
    renewalResponse,
    () => { renewalNext = true; }
  );
  assert.equal(renewalNext, true);
  assert.equal(renewalRequest.schoolAccess.subscriptionStatus, 'expired');
});
