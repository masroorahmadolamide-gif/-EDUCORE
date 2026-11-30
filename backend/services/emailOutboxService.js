const crypto = require('crypto');
const EmailOutbox = require('../models/EmailOutbox');
const SchoolRegistrationLock = require('../models/SchoolRegistrationLock');
const emailService = require('./emailService');

const TOKEN_LIFETIME_MS = 24 * 60 * 60 * 1000;
const MAX_ATTEMPTS = 8;
const MAX_RETRY_DELAY_MS = 30 * 60 * 1000;
const LOCK_DURATION_MS = 60 * 1000;
const POLL_INTERVAL_MS = 3000;

let workerTimer;
let workerRunning = false;
let workerEnabled = false;

const getEncryptionKey = () => {
  const configuredKey = process.env.EMAIL_OUTBOX_ENCRYPTION_KEY;
  if (
    typeof configuredKey !== 'string' ||
    Buffer.byteLength(configuredKey, 'utf8') < 32
  ) {
    throw new Error('Email outbox encryption is not configured.');
  }

  return crypto.createHash('sha256').update(configuredKey, 'utf8').digest();
};

const isEmailOutboxEncryptionConfigured = () =>
  typeof process.env.EMAIL_OUTBOX_ENCRYPTION_KEY === 'string' &&
  Buffer.byteLength(process.env.EMAIL_OUTBOX_ENCRYPTION_KEY, 'utf8') >= 32;

const encryptToken = token => {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getEncryptionKey(), iv);
  const ciphertext = Buffer.concat([
    cipher.update(token, 'utf8'),
    cipher.final()
  ]);

  return {
    ciphertext: ciphertext.toString('base64'),
    iv: iv.toString('base64'),
    authTag: cipher.getAuthTag().toString('base64')
  };
};

const decryptToken = encryptedToken => {
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    getEncryptionKey(),
    Buffer.from(encryptedToken.iv, 'base64')
  );
  decipher.setAuthTag(Buffer.from(encryptedToken.authTag, 'base64'));

  return Buffer.concat([
    decipher.update(Buffer.from(encryptedToken.ciphertext, 'base64')),
    decipher.final()
  ]).toString('utf8');
};

const createVerificationToken = (now = new Date()) => {
  const token = crypto.randomBytes(32).toString('hex');
  return {
    token,
    tokenHash: crypto.createHash('sha256').update(token).digest('hex'),
    expiresAt: new Date(now.getTime() + TOKEN_LIFETIME_MS)
  };
};

const getActiveTokens = (account, now = new Date()) => {
  const tokens = Array.isArray(account.emailVerificationTokens)
    ? account.emailVerificationTokens
      .filter(item =>
        !item.usedAt &&
        item.expiresAt &&
        new Date(item.expiresAt) > now
      )
      .map(item => ({
        tokenHash: item.tokenHash,
        expiresAt: new Date(item.expiresAt)
      }))
    : [];

  if (
    account.emailVerificationTokenHash &&
    account.emailVerificationExpiresAt &&
    new Date(account.emailVerificationExpiresAt) > now &&
    !tokens.some(item => item.tokenHash === account.emailVerificationTokenHash)
  ) {
    tokens.push({
      tokenHash: account.emailVerificationTokenHash,
      expiresAt: new Date(account.emailVerificationExpiresAt)
    });
  }

  return tokens;
};

const appendVerificationToken = (account, verification, now = new Date()) => {
  const tokens = Array.isArray(account.emailVerificationTokens)
    ? account.emailVerificationTokens
      .filter(item => item.expiresAt && new Date(item.expiresAt) > now)
      .map(item => ({
        tokenHash: item.tokenHash,
        expiresAt: new Date(item.expiresAt),
        usedAt: item.usedAt || null
      }))
    : [];
  if (
    account.emailVerificationTokenHash &&
    account.emailVerificationExpiresAt &&
    new Date(account.emailVerificationExpiresAt) > now &&
    !tokens.some(item => item.tokenHash === account.emailVerificationTokenHash)
  ) {
    tokens.push({
      tokenHash: account.emailVerificationTokenHash,
      expiresAt: new Date(account.emailVerificationExpiresAt),
      usedAt: null
    });
  }
  tokens.push({
    tokenHash: verification.tokenHash,
    expiresAt: verification.expiresAt,
    usedAt: null
  });
  account.emailVerificationTokens = tokens;
  account.emailVerificationTokenHash = verification.tokenHash;
  account.emailVerificationExpiresAt = verification.expiresAt;
};

const sessionQuery = (query, session) => (
  session ? query.session(session) : query
);

const getOutboxKey = ({ recipient, user, school, tokenHash }) => (
  crypto.createHash('sha256')
    .update([
      recipient.toLowerCase(),
      user ? String(user._id) : '',
      school ? String(school._id) : '',
      tokenHash
    ].join('\0'))
    .digest('hex')
);

const enqueueVerificationEmail = async ({
  recipient,
  verification,
  user = null,
  school = null,
  details = {},
  session
}) => {
  const expiresAt = new Date(verification.expiresAt.getTime() + 24 * 60 * 60 * 1000);
  const idempotencyKey = getOutboxKey({
    recipient,
    user,
    school,
    tokenHash: verification.tokenHash
  });

  await EmailOutbox.updateOne(
    { idempotencyKey },
    {
      $setOnInsert: {
        idempotencyKey,
        recipient: recipient.toLowerCase(),
        tokenHash: verification.tokenHash,
        encryptedToken: encryptToken(verification.token),
        user: user?._id || null,
        school: school?._id || null,
        details: {
          schoolName: details.schoolName || '',
          adminEmail: details.adminEmail || ''
        },
        tokenExpiresAt: verification.expiresAt,
        status: 'pending',
        attempts: 0,
        nextAttemptAt: new Date(),
        expiresAt
      }
    },
    {
      upsert: true,
      session,
      setDefaultsOnInsert: true
    }
  );
};

const findOutboxForToken = async ({
  recipient,
  tokenHash,
  user,
  school,
  session
}) => sessionQuery(
  EmailOutbox.findOne({
    recipient: recipient.toLowerCase(),
    tokenHash,
    user: user?._id || null,
    school: school?._id || null,
    tokenExpiresAt: { $gt: new Date() }
  }),
  session
);

const queueForAccount = async ({
  account,
  recipient,
  user = null,
  school = null,
  details,
  session,
  forceResend
}) => {
  if (account.isEmailVerified) return false;

  const activeTokens = getActiveTokens(account);
  for (const activeToken of activeTokens) {
    const existing = await findOutboxForToken({
      recipient,
      tokenHash: activeToken.tokenHash,
      user,
      school,
      session
    });

    if (existing) {
      if (
        forceResend &&
        existing.status !== 'pending' &&
        existing.status !== 'processing'
      ) {
        await EmailOutbox.updateOne(
          { _id: existing._id },
          {
            $set: {
              status: 'pending',
              attempts: 0,
              nextAttemptAt: new Date(),
              lockedUntil: null,
              sentAt: null
            },
            $unset: { lastErrorCode: 1 }
          },
          { session }
        );
        return true;
      }
      return false;
    }
  }

  const verification = createVerificationToken();
  appendVerificationToken(account, verification);
  await account.save({ session });
  await enqueueVerificationEmail({
    recipient,
    verification,
    user,
    school,
    details,
    session
  });
  return true;
};

const queuePendingRegistrationEmails = async ({
  user,
  school,
  session,
  forceResend = false
}) => {
  const details = {
    schoolName: school.schoolName,
    adminEmail: user.email
  };
  const sameEmail = user.email === school.email;

  if (
    sameEmail &&
    !user.isEmailVerified &&
    !school.isEmailVerified
  ) {
    const userTokens = getActiveTokens(user);
    const schoolTokens = getActiveTokens(school);
    const sharedToken = userTokens.find(userToken =>
      schoolTokens.some(schoolToken =>
        schoolToken.tokenHash === userToken.tokenHash
      )
    );

    if (sharedToken) {
      const existing = await findOutboxForToken({
        recipient: user.email,
        tokenHash: sharedToken.tokenHash,
        user,
        school,
        session
      });

      if (existing) {
        if (
          forceResend &&
          existing.status !== 'pending' &&
          existing.status !== 'processing'
        ) {
          await EmailOutbox.updateOne(
            { _id: existing._id },
            {
              $set: {
                status: 'pending',
                attempts: 0,
                nextAttemptAt: new Date(),
                lockedUntil: null,
                sentAt: null
              },
              $unset: { lastErrorCode: 1 }
            },
            { session }
          );
          return true;
        }
        return false;
      }
    }

    const verification = createVerificationToken();
    appendVerificationToken(user, verification);
    appendVerificationToken(school, verification);
    await user.save({ session });
    await school.save({ session });
    await enqueueVerificationEmail({
      recipient: user.email,
      verification,
      user,
      school,
      details,
      session
    });
    return true;
  }

  const queuedUser = await queueForAccount({
    account: user,
    recipient: user.email,
    user,
    details,
    session,
    forceResend
  });
  const queuedSchool = await queueForAccount({
    account: school,
    recipient: school.email,
    school,
    details,
    session,
    forceResend
  });

  return queuedUser || queuedSchool;
};

const queueUserVerificationEmail = async ({
  user,
  school,
  session,
  forceResend = false
}) => queueForAccount({
  account: user,
  recipient: user.email,
  user,
  details: {
    schoolName: school.schoolName,
    adminEmail: user.email
  },
  session,
  forceResend
});

const initializeEmailOutbox = async () => {
  for (const model of [EmailOutbox, SchoolRegistrationLock]) {
    try {
      await model.createCollection();
    } catch (error) {
      if (error.code !== 48 && error.codeName !== 'NamespaceExists') {
        throw error;
      }
    }
    await model.init();
  }
};

const safeErrorCode = error => {
  if (
    typeof error?.code === 'string' &&
    /^[a-z0-9_-]{1,40}$/i.test(error.code)
  ) {
    return error.code;
  }
  if (
    typeof error?.name === 'string' &&
    /^[a-z0-9_-]{1,40}$/i.test(error.name)
  ) {
    return error.name;
  }
  return 'DELIVERY_FAILED';
};

const processOneMessage = async () => {
  const now = new Date();
  const message = await EmailOutbox.findOneAndUpdate(
    {
      tokenExpiresAt: { $gt: now },
      $or: [
        { status: 'pending', nextAttemptAt: { $lte: now } },
        { status: 'processing', lockedUntil: { $lt: now } }
      ]
    },
    {
      $set: {
        status: 'processing',
        lockedUntil: new Date(now.getTime() + LOCK_DURATION_MS)
      },
      $inc: { attempts: 1 }
    },
    {
      returnDocument: 'after',
      sort: { nextAttemptAt: 1, createdAt: 1 }
    }
  );

  if (!message) return false;

  try {
    const token = decryptToken(message.encryptedToken);
    await emailService.sendVerificationEmail(
      message.recipient,
      token,
      message.details
    );
    await EmailOutbox.updateOne(
      { _id: message._id, status: 'processing' },
      {
        $set: {
          status: 'sent',
          sentAt: new Date(),
          lockedUntil: null
        },
        $unset: { lastErrorCode: 1 }
      }
    );
  } catch (error) {
    const retryExhausted = message.attempts >= MAX_ATTEMPTS;
    const retryDelay = Math.min(
      1000 * (2 ** Math.max(0, message.attempts - 1)),
      MAX_RETRY_DELAY_MS
    );
    const errorCode = safeErrorCode(error);

    await EmailOutbox.updateOne(
      { _id: message._id, status: 'processing' },
      {
        $set: {
          status: retryExhausted ? 'failed' : 'pending',
          nextAttemptAt: new Date(Date.now() + retryDelay),
          lockedUntil: null,
          lastErrorCode: errorCode
        }
      }
    );
    console.error('Verification email delivery attempt failed.', {
      outboxId: String(message._id),
      attempts: message.attempts,
      errorCode
    });
  }

  return true;
};

const runWorker = async () => {
  if (workerRunning) return;
  workerRunning = true;
  try {
    while (await processOneMessage()) {
      // Drain due messages before waiting for the next poll.
    }
  } catch (error) {
    console.error('Email outbox worker failed.', {
      errorCode: safeErrorCode(error)
    });
  } finally {
    workerRunning = false;
    if (workerEnabled) {
      workerTimer = setTimeout(runWorker, POLL_INTERVAL_MS);
      workerTimer.unref?.();
    }
  }
};

const startEmailOutboxWorker = () => {
  if (!workerEnabled) {
    workerEnabled = true;
    void runWorker();
  }
};

const stopEmailOutboxWorker = () => {
  workerEnabled = false;
  if (workerTimer) clearTimeout(workerTimer);
  workerTimer = undefined;
};

module.exports = {
  appendVerificationToken,
  createVerificationToken,
  decryptToken,
  encryptToken,
  initializeEmailOutbox,
  isEmailOutboxEncryptionConfigured,
  processOneMessage,
  queuePendingRegistrationEmails,
  queueUserVerificationEmail,
  startEmailOutboxWorker,
  stopEmailOutboxWorker
};
