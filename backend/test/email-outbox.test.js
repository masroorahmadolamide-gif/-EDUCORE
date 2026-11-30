const test = require('node:test');
const assert = require('node:assert/strict');
const EmailOutbox = require('../models/EmailOutbox');
const emailService = require('../services/emailService');
const outboxService = require('../services/emailOutboxService');

const setEnvironment = (t, values) => {
  const previous = {};
  for (const [key, value] of Object.entries(values)) {
    previous[key] = process.env[key];
    process.env[key] = value;
  }
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
};

test('outbox tokens are encrypted at rest and decrypt only with the configured key', t => {
  setEnvironment(t, {
    EMAIL_OUTBOX_ENCRYPTION_KEY: 'test-only-encryption-key-at-least-32-bytes'
  });
  const encrypted = outboxService.encryptToken('opaque-verification-token');

  assert.notEqual(encrypted.ciphertext, 'opaque-verification-token');
  assert.equal(
    outboxService.decryptToken(encrypted),
    'opaque-verification-token'
  );
});

test('resending an unexpired token requeues the same link instead of rotating it', async t => {
  setEnvironment(t, {
    EMAIL_OUTBOX_ENCRYPTION_KEY: 'test-only-encryption-key-at-least-32-bytes'
  });
  const expiresAt = new Date(Date.now() + 60_000);
  const tokenHash = 'existing-token-hash';
  const user = {
    _id: 'admin-id',
    email: 'admin@example.test',
    isEmailVerified: false,
    emailVerificationTokens: [{ tokenHash, expiresAt, usedAt: null }]
  };
  const school = {
    _id: 'school-id',
    schoolName: 'Test School',
    email: 'admin@example.test',
    isEmailVerified: false,
    emailVerificationTokens: [{ tokenHash, expiresAt, usedAt: null }]
  };
  const updates = [];

  t.mock.method(EmailOutbox, 'findOne', () => ({
    session: async () => ({
      _id: 'outbox-id',
      status: 'sent'
    })
  }));
  t.mock.method(EmailOutbox, 'updateOne', async (filter, update) => {
    updates.push({ filter, update });
  });

  const queued = await outboxService.queuePendingRegistrationEmails({
    user,
    school,
    session: {},
    forceResend: true
  });

  assert.equal(queued, true);
  assert.equal(user.emailVerificationTokens[0].tokenHash, tokenHash);
  assert.equal(school.emailVerificationTokens[0].tokenHash, tokenHash);
  assert.equal(updates.length, 1);
  assert.equal(updates[0].update.$set.status, 'pending');
});

test('failed SMTP delivery is scheduled for retry without logging message contents', async t => {
  setEnvironment(t, {
    EMAIL_OUTBOX_ENCRYPTION_KEY: 'test-only-encryption-key-at-least-32-bytes'
  });
  const updates = [];
  const token = 'secret-verification-token-for-test';
  const message = {
    _id: 'outbox-id',
    attempts: 1,
    tokenExpiresAt: new Date(Date.now() + 60_000),
    encryptedToken: outboxService.encryptToken(token),
    recipient: 'recipient@example.test',
    details: {}
  };

  t.mock.method(EmailOutbox, 'findOneAndUpdate', async () => message);
  t.mock.method(EmailOutbox, 'updateOne', async (filter, update) => {
    updates.push({ filter, update });
  });
  t.mock.method(emailService, 'sendVerificationEmail', async () => {
    throw Object.assign(new Error('Sensitive SMTP details'), {
      code: 'ETIMEDOUT'
    });
  });
  const log = t.mock.method(console, 'error', () => {});

  assert.equal(await outboxService.processOneMessage(), true);
  assert.equal(updates.length, 1);
  assert.equal(updates[0].update.$set.status, 'pending');
  assert.equal(updates[0].update.$set.lastErrorCode, 'ETIMEDOUT');
  assert.ok(updates[0].update.$set.nextAttemptAt > new Date());
  assert.equal(JSON.stringify(log.mock.calls).includes(token), false);
  assert.equal(JSON.stringify(log.mock.calls).includes('Sensitive SMTP details'), false);
});

test('successful SMTP delivery marks the outbox entry as sent', async t => {
  setEnvironment(t, {
    EMAIL_OUTBOX_ENCRYPTION_KEY: 'test-only-encryption-key-at-least-32-bytes'
  });
  const updates = [];
  const message = {
    _id: 'outbox-id',
    attempts: 1,
    tokenExpiresAt: new Date(Date.now() + 60_000),
    encryptedToken: outboxService.encryptToken('verification-token'),
    recipient: 'recipient@example.test',
    details: {}
  };

  t.mock.method(EmailOutbox, 'findOneAndUpdate', async () => message);
  t.mock.method(EmailOutbox, 'updateOne', async (filter, update) => {
    updates.push(update);
  });
  t.mock.method(emailService, 'sendVerificationEmail', async () => ({}));

  assert.equal(await outboxService.processOneMessage(), true);
  assert.equal(updates[0].$set.status, 'sent');
  assert.ok(updates[0].$set.sentAt instanceof Date);
});

test('SMTP transport uses bounded connection, greeting and socket timeouts', async t => {
  setEnvironment(t, {
    SMTP_HOST: 'smtp.example.test',
    SMTP_PORT: '587',
    SMTP_USER: 'unit-test-user',
    SMTP_PASSWORD: 'unit-test-password'
  });
  let transportOptions;
  let sentMessage;
  const nodemailer = require('nodemailer');
  t.mock.method(nodemailer, 'createTransport', options => {
    transportOptions = options;
    return {
      sendMail: async message => {
        sentMessage = message;
        return { accepted: [message.to] };
      }
    };
  });

  await emailService.sendVerificationEmail(
    'recipient@example.test',
    'verification-token',
    { schoolName: 'Test School' }
  );

  assert.equal(transportOptions.connectionTimeout, 10000);
  assert.equal(transportOptions.greetingTimeout, 10000);
  assert.equal(transportOptions.socketTimeout, 20000);
  assert.match(sentMessage.text, /verification-token/);
});
