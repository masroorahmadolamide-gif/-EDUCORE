
const mongoose = require('mongoose');
const crypto = require('crypto');
const User = require('../models/user');
const School = require('../models/School');
const SchoolInvitation = require('../models/SchoolInvitation');
const AuthSession = require('../models/AuthSession');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const {
  isEmailConfigured
} = require('../services/emailService');
const {
  isEmailOutboxEncryptionConfigured,
  queuePendingRegistrationEmails,
  queueUserVerificationEmail
} = require('../services/emailOutboxService');

const AUTHORIZED_ROLES = ['student', 'teacher', 'school_admin'];

const safeErrorCode = (error, fallback) => (
  typeof error?.code === 'string' &&
  /^[a-z0-9_-]{1,40}$/i.test(error.code)
    ? error.code
    : fallback
);

const getSchoolInfo = (school) => ({
  id: school._id.toString(),
  schoolName: school.schoolName,
  schoolCode: school.schoolCode,
  email: school.email,
  phone: school.phone,
  address: school.address,
  applicationStatus: school.applicationStatus || 'Approved',
  subscriptionStatus: school.subscriptionStatus === undefined
    ? 'active'
    : school.subscriptionStatus === 'active' &&
      school.subscriptionExpiresAt &&
      new Date(school.subscriptionExpiresAt) <= new Date()
      ? 'expired'
      : school.subscriptionStatus,
  subscriptionExpiresAt: school.subscriptionExpiresAt || null
});

const getAuthUser = (user, schoolInfo = null) => ({
  id: user._id.toString(),
  fullName: user.fullName,
  email: user.email,
  role: user.role,
  school: user.school ? user.school.toString() : null,
  canPostToFeed: user.canPostToFeed,
  schoolInfo
});

const verificationTokenMatch = (tokenHash, now) => ({
  $or: [
    {
      emailVerificationTokenHash: tokenHash,
      emailVerificationExpiresAt: { $gt: now }
    },
    {
      emailVerificationTokens: {
        $elemMatch: {
          tokenHash,
          expiresAt: { $gt: now },
          usedAt: null
        }
      }
    }
  ]
});

const usedVerificationTokenMatch = (tokenHash, now) => ({
  emailVerificationTokens: {
    $elemMatch: {
      tokenHash,
      expiresAt: { $gt: now },
      usedAt: { $ne: null }
    }
  }
});

const markVerificationTokensUsed = (account, now) => {
  const tokens = Array.isArray(account.emailVerificationTokens)
    ? [...account.emailVerificationTokens]
    : [];
  if (
    account.emailVerificationTokenHash &&
    account.emailVerificationExpiresAt &&
    new Date(account.emailVerificationExpiresAt) > now &&
    !tokens.some(item =>
      item.tokenHash === account.emailVerificationTokenHash
    )
  ) {
    tokens.push({
      tokenHash: account.emailVerificationTokenHash,
      expiresAt: account.emailVerificationExpiresAt,
      usedAt: null
    });
  }

  for (const token of tokens) {
    token.usedAt = now;
  }
  account.emailVerificationTokens = tokens;
  account.emailVerificationTokenHash = null;
  account.emailVerificationExpiresAt = null;
};

// Generate JWT token
const generateToken = async (user) => {
  const tokenId = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const token = jwt.sign(
    {
      id: user._id,
      role: user.role,
      school: user.school || null,
      jti: tokenId
    },
    process.env.JWT_SECRET,
    { expiresIn: '7d', algorithm: 'HS256' }
  );

  await AuthSession.create({
    user: user._id,
    tokenIdHash: crypto.createHash('sha256').update(tokenId).digest('hex'),
    expiresAt
  });

  return token;
};

// REGISTER USER
exports.register = async (req, res) => {
  let session;
  try {
    const {
      fullName,
      email,
      password,
      role,
      invitationCode
    } = req.body;

    if (
      typeof fullName !== 'string' ||
      typeof email !== 'string' ||
      typeof password !== 'string' ||
      typeof invitationCode !== 'string' ||
      !fullName.trim() ||
      !email.trim() ||
      !password ||
      !invitationCode.trim()
    ) {
      return res.status(400).json({
        success: false,
        message: 'Name, email, password and invitation code are required.'
      });
    }

    if (password.length < 8 || Buffer.byteLength(password, 'utf8') > 72) {
      return res.status(400).json({
        success: false,
        message: 'Password must be at least 8 characters and no more than 72 bytes.'
      });
    }

    if (role === 'student') {
      return res.status(400).json({
        success: false,
        message: 'Student accounts are assigned by the school. Sign in with your Student ID and school code.'
      });
    }

    if (role !== 'teacher') {
      return res.status(400).json({
        success: false,
        message: 'Invalid registration role.'
      });
    }

    if (!isEmailConfigured() || !isEmailOutboxEncryptionConfigured()) {
      return res.status(503).json({
        success: false,
        message: 'Teacher registration is temporarily unavailable because verification email delivery is not configured.'
      });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const normalizedName = fullName.trim();
    const normalizedCode = invitationCode.trim().toUpperCase();

    if (
      !normalizedName ||
      normalizedName.length > 100 ||
      !/^(?:[A-F0-9]{12}|[A-F0-9]{64})$/.test(normalizedCode)
    ) {
      return res.status(400).json({
        success: false,
        message: 'Please provide valid registration details and invitation code.'
      });
    }

    const codeHash = crypto
      .createHash('sha256')
      .update(normalizedCode)
      .digest('hex');

    const hashedPassword = await bcrypt.hash(password, 12);

    session = await mongoose.startSession();
    await session.withTransaction(async () => {
      const existingUser = await User.findOne({
        email: normalizedEmail
      }).session(session);

      if (existingUser) {
        const error = new Error('Email already registered.');
        error.statusCode = 409;
        throw error;
      }

      // Atomically validate and consume one invitation use.
      const invitation = await SchoolInvitation.findOneAndUpdate(
        {
          codeHash,
          allowedRole: 'teacher',
          isActive: true,
          expiresAt: { $gt: new Date() },
          $expr: { $lt: ['$usedCount', '$maxUses'] }
        },
        {
          $inc: { usedCount: 1 }
        },
        {
          returnDocument: 'after',
          session
        }
      );

      if (!invitation) {
        const error = new Error(
          'Invalid, expired, exhausted or incorrect-role invitation code.'
        );
        error.statusCode = 400;
        throw error;
      }

      const school = await School.findById(invitation.school).session(session);
      if (!school || !school.isActive) {
        const error = new Error('The school associated with this invitation is unavailable.');
        error.statusCode = 403;
        throw error;
      }

      const createdUsers = await User.create(
        [{
          fullName: normalizedName,
          email: normalizedEmail,
          password: hashedPassword,
          role,
          school: school._id,
          isEmailVerified: false
        }],
        { session }
      );

      await queueUserVerificationEmail({
        user: createdUsers[0],
        school,
        session
      });
    });

    return res.status(202).json({
      success: true,
      pending: true,
      message: 'Teacher account created. Verification email delivery is queued.'
    });

  } catch (error) {
    const errorCode = error.code === 11000
      ? 'DUPLICATE_KEY'
      : safeErrorCode(error, 'USER_REGISTRATION_FAILED');
    console.error('User registration failed.', { errorCode });
    return res.status(error.statusCode || (error.code === 11000 ? 409 : 500)).json({
      success: false,
      message: error.statusCode
        ? error.message
        : error.code === 11000
          ? 'This email is already registered.'
          : 'Registration failed. Please try again.'
    });
  } finally {
    if (session) await session.endSession();
  }
};

// LOGIN USER
exports.login = async (req, res) => {
  try {
    const {
      loginType = 'school_admin',
      schoolCode,
      studentId,
      email,
      password
    } = req.body;

    if (!['student', 'teacher', 'school_admin'].includes(loginType)) {
      return res.status(400).json({
        success: false,
        message: 'Choose a valid account type.'
      });
    }

    if (typeof password !== 'string' || !password) {
      return res.status(400).json({
        success: false,
        message: 'Password is required.'
      });
    }

    let school = null;
    let userQuery;
    if (loginType === 'student') {
      if (
        typeof studentId !== 'string' ||
        typeof schoolCode !== 'string' ||
        !studentId.trim() ||
        !schoolCode.trim()
      ) {
        return res.status(400).json({
          success: false,
          message: 'Student ID, school code and password are required.'
        });
      }

      school = await School.findOne({
        schoolCode: schoolCode.trim().toUpperCase(),
        isActive: true
      }).select('schoolName schoolCode email phone address isActive isEmailVerified applicationStatus subscriptionStatus subscriptionExpiresAt');
      if (!school) {
        return res.status(401).json({
          success: false,
          message: 'Invalid school code, Student ID or password.'
        });
      }

      userQuery = {
        studentId: studentId.trim().toUpperCase(),
        school: school._id,
        role: 'student'
      };
    } else {
      if (typeof email !== 'string' || !email.trim()) {
        return res.status(400).json({
          success: false,
          message: 'Email and password are required.'
        });
      }

      const normalizedEmail = email.trim().toLowerCase();
      if (loginType === 'teacher') {
        if (typeof schoolCode !== 'string' || !schoolCode.trim()) {
          return res.status(400).json({
            success: false,
            message: 'School code, teacher email and password are required.'
          });
        }

        school = await School.findOne({
          schoolCode: schoolCode.trim().toUpperCase(),
          isActive: true
        }).select('schoolName schoolCode email phone address isActive isEmailVerified applicationStatus subscriptionStatus subscriptionExpiresAt');
        if (!school) {
          return res.status(401).json({
            success: false,
            message: 'Invalid school code, email or password.'
          });
        }

        userQuery = {
          email: normalizedEmail,
          school: school._id,
          role: 'teacher'
        };
      } else {
        userQuery = {
          email: normalizedEmail,
          role: 'school_admin'
        };
      }
    }

    if (school && ['student', 'teacher'].includes(loginType)) {
      const applicationStatus = school.applicationStatus || 'Approved';
      if (applicationStatus !== 'Approved') {
        return res.status(403).json({
          success: false,
          code: applicationStatus === 'Pending'
            ? 'SCHOOL_PENDING'
            : applicationStatus === 'Rejected'
              ? 'SCHOOL_REJECTED'
              : 'SCHOOL_SUSPENDED',
          applicationStatus,
          message: 'Your school is not currently approved for dashboard access.'
        });
      }
      const now = new Date();
      const subscriptionActive =
        school.subscriptionStatus === undefined ||
        (
          school.subscriptionStatus === 'active' &&
          (
            !school.subscriptionExpiresAt ||
            new Date(school.subscriptionExpiresAt) > now
          )
        );
      if (!subscriptionActive) {
        return res.status(403).json({
          success: false,
          code: school.subscriptionStatus === 'expired' ||
            (school.subscriptionExpiresAt && new Date(school.subscriptionExpiresAt) <= now)
            ? 'SUBSCRIPTION_EXPIRED'
            : 'SUBSCRIPTION_INACTIVE',
          applicationStatus,
          subscriptionStatus: 'expired',
          subscriptionExpiresAt: school.subscriptionExpiresAt || null,
          message: 'Your school subscription is not active.'
        });
      }
    }

    const user = await User.findOne(userQuery);

    if (!user || !user.isActive) {
      return res.status(401).json({
        success: false,
        message: loginType === 'student'
          ? 'Invalid school code, Student ID or password.'
          : loginType === 'teacher'
            ? 'Invalid school code, email or password.'
            : 'Invalid email or password.'
      });
    }

    const passwordMatches = await bcrypt.compare(
      password,
      user.password
    );

    if (!passwordMatches) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password.'
      });
    }

    if (!user.isEmailVerified) {
      return res.status(403).json({
        success: false,
        message: 'Verify your email address before signing in.'
      });
    }

    if (
      user.role !== loginType ||
      (['student', 'teacher'].includes(loginType) &&
        (!school || String(user.school) !== String(school._id)))
    ) {
      return res.status(401).json({
        success: false,
        message: 'Invalid account credentials.'
      });
    }

    if (loginType === 'school_admin' && !user.school) {
      return res.status(403).json({
        success: false,
        message: 'This proprietor account is not associated with a school. Contact support; do not register the school again.'
      });
    }

    if (loginType === 'school_admin') {
      const schoolIdIsValid =
        user.school && mongoose.Types.ObjectId.isValid(user.school);
      school = schoolIdIsValid
        ? await School.findById(user.school)
          .select('schoolName schoolCode email phone address isActive isEmailVerified applicationStatus subscriptionStatus subscriptionExpiresAt')
        : null;
    }

    if (loginType === 'school_admin' && !school) {
      return res.status(403).json({
        success: false,
        message: 'The school associated with this proprietor account could not be found. Contact support; your account has not been changed.'
      });
    }

    if (loginType === 'school_admin' && school && school.applicationStatus === 'Rejected') {
      return res.status(403).json({
        success: false,
        code: 'SCHOOL_REJECTED',
        applicationStatus: 'Rejected',
        message: 'Your school application was rejected.'
      });
    }

    if (loginType === 'school_admin' && school && school.applicationStatus === 'Suspended') {
      return res.status(403).json({
        success: false,
        code: 'SCHOOL_SUSPENDED',
        applicationStatus: 'Suspended',
        message: 'Your school has been suspended.'
      });
    }

    const token = await generateToken(user);

    return res.status(200).json({
      success: true,
      message: 'Login successful.',
      token,
      user: getAuthUser(user, school ? getSchoolInfo(school) : null)
    });

  } catch (error) {
    console.error('Login failed.', {
      errorCode: safeErrorCode(error, 'LOGIN_FAILED')
    });

    return res.status(500).json({
      success: false,
      message: 'Login failed.'
    });
  }
};

exports.generateToken = generateToken;

// Restore the current session from the authoritative MongoDB user record.
exports.currentUser = async (req, res) => {
  try {
    const user = req.user;

    if (!AUTHORIZED_ROLES.includes(user.role)) {
      return res.status(403).json({
        success: false,
        message: 'This account role is not authorized to access EDUCORE.'
      });
    }

    if (user.role === 'school_admin' && !user.school) {
      return res.status(403).json({
        success: false,
        message: 'This proprietor account is not associated with a school. Contact support; your account has not been changed.'
      });
    }

    const schoolIdIsValid =
      user.school && mongoose.Types.ObjectId.isValid(user.school);
    const school = schoolIdIsValid
      ? await School.findById(user.school).select('schoolName schoolCode email phone address isEmailVerified applicationStatus subscriptionStatus subscriptionExpiresAt')
      : null;

    if (user.role === 'school_admin' && !school) {
      return res.status(403).json({
        success: false,
        message: 'The school associated with this proprietor account could not be found. Contact support; your account has not been changed.'
      });
    }

    return res.status(200).json({
      success: true,
      user: getAuthUser(user, school ? getSchoolInfo(school) : null)
    });
  } catch (error) {
    console.error('Session restoration failed.', {
      errorCode: safeErrorCode(error, 'SESSION_RESTORATION_FAILED')
    });
    return res.status(500).json({
      success: false,
      message: 'Unable to restore the current session.'
    });
  }
};

exports.logout = async (req, res) => {
  try {
    await AuthSession.updateOne(
      { _id: req.authSession._id, revokedAt: null },
      { $set: { revokedAt: new Date() } }
    );

    return res.status(200).json({
      success: true,
      message: 'Signed out successfully.'
    });
  } catch (error) {
    console.error('Logout failed.', {
      errorCode: safeErrorCode(error, 'LOGOUT_FAILED')
    });
    return res.status(500).json({
      success: false,
      message: 'Could not revoke this session.'
    });
  }
};

exports.verifyEmail = async (req, res) => {
  try {
    const { token } = req.body;
    if (typeof token !== 'string' || !token) {
      return res.status(400).json({
        success: false,
        message: 'A valid verification link is required.'
      });
    }

    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const now = new Date();
    const session = await mongoose.startSession();
    let result;

    try {
      await session.withTransaction(async () => {
        const user = await User.findOne({
          ...verificationTokenMatch(tokenHash, now)
        }).session(session);

        if (user) {
          user.isEmailVerified = true;
          markVerificationTokensUsed(user, now);
          await user.save({ session });

          let registrationComplete = true;
          if (user.role === 'school_admin') {
            const school = await School.findOne({
              email: user.email,
              ...verificationTokenMatch(tokenHash, now)
            }).session(session);
            if (school) {
              school.isEmailVerified = true;
              markVerificationTokensUsed(school, now);
              await school.save({ session });
            }

            const linkedSchool = await School.findById(user.school).session(session);
            registrationComplete = Boolean(
              linkedSchool?.isEmailVerified && user.isEmailVerified
            );
          }
          result = { kind: 'account', registrationComplete };
          return;
        }

        const previouslyVerifiedUser = await User.findOne({
          isEmailVerified: true,
          ...usedVerificationTokenMatch(tokenHash, now)
        }).session(session);
        if (previouslyVerifiedUser) {
          const linkedSchool = previouslyVerifiedUser.role === 'school_admin'
            ? await School.findById(previouslyVerifiedUser.school).session(session)
            : null;
          result = {
            kind: 'already',
            registrationComplete: previouslyVerifiedUser.role !== 'school_admin' ||
              Boolean(linkedSchool?.isEmailVerified)
          };
          return;
        }

        const school = await School.findOne(
          verificationTokenMatch(tokenHash, now)
        ).session(session);
        if (school) {
          school.isEmailVerified = true;
          markVerificationTokensUsed(school, now);
          await school.save({ session });
          const admin = await User.findOne({
            school: school._id,
            role: 'school_admin'
          }).session(session);
          result = {
            kind: 'school',
            registrationComplete: Boolean(admin?.isEmailVerified)
          };
          return;
        }

        const previouslyVerifiedSchool = await School.findOne({
          isEmailVerified: true,
          ...usedVerificationTokenMatch(tokenHash, now)
        }).session(session);
        if (previouslyVerifiedSchool) {
          const admin = await User.findOne({
            school: previouslyVerifiedSchool._id,
            role: 'school_admin'
          }).session(session);
          result = {
            kind: 'already',
            registrationComplete: Boolean(admin?.isEmailVerified)
          };
        } else {
          result = { kind: 'invalid', registrationComplete: false };
        }
      });
    } finally {
      await session.endSession();
    }

    if (result?.kind === 'account' || result?.kind === 'school') {
      return res.status(200).json({
        success: true,
        registrationComplete: result.registrationComplete,
        message: result.kind === 'account'
          ? 'Your account email has been verified.'
          : 'Your school email has been verified.'
      });
    }

    if (result?.kind === 'already') {
      return res.status(200).json({
        success: true,
        registrationComplete: result.registrationComplete,
        message: 'This email address has already been verified.'
      });
    }

    return res.status(400).json({
      success: false,
      message: 'This verification link is invalid or has expired.'
    });
  } catch (error) {
    console.error('Email verification failed.', {
      errorCode: safeErrorCode(error, 'EMAIL_VERIFICATION_FAILED')
    });
    return res.status(500).json({
      success: false,
      message: 'Could not verify this email address.'
    });
  }
};

exports.resendVerification = async (req, res) => {
  try {
    const email = typeof req.body.email === 'string'
      ? req.body.email.trim().toLowerCase()
      : '';
    const genericMessage =
      'If a pending registration matches that address, verification email delivery has been queued or retried.';

    if (!email || !email.includes('@')) {
      return res.status(200).json({ success: true, message: genericMessage });
    }

    if (!isEmailConfigured() || !isEmailOutboxEncryptionConfigured()) {
      return res.status(503).json({
        success: false,
        message: 'Email verification is temporarily unavailable.'
      });
    }

    const user = await User.findOne({
      email,
      role: { $in: ['school_admin', 'teacher'] }
    });

    if (!user) {
      return res.status(200).json({ success: true, message: genericMessage });
    }

    const school = await School.findById(user.school);
    if (
      !school ||
      !school.isActive ||
      (user.isEmailVerified &&
        (user.role === 'teacher' || school.isEmailVerified))
    ) {
      return res.status(200).json({ success: true, message: genericMessage });
    }

    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        const currentUser = await User.findById(user._id).session(session);
        const currentSchool = currentUser?.school
          ? await School.findById(currentUser.school).session(session)
          : null;
        if (
          currentUser &&
          currentSchool &&
          currentSchool.isActive
        ) {
          if (currentUser.role === 'teacher') {
            await queueUserVerificationEmail({
              user: currentUser,
              school: currentSchool,
              session,
              forceResend: true
            });
          } else if (
            currentUser.role === 'school_admin' &&
            !(currentUser.isEmailVerified && currentSchool.isEmailVerified)
          ) {
            await queuePendingRegistrationEmails({
              user: currentUser,
              school: currentSchool,
              session,
              forceResend: true
            });
          }
        }
      });
    } finally {
      await session.endSession();
    }

    return res.status(202).json({ success: true, message: genericMessage });
  } catch (error) {
    console.error('Verification resend failed.', {
      errorCode: safeErrorCode(error, 'VERIFICATION_RESEND_FAILED')
    });
    return res.status(500).json({
      success: false,
      message: 'Could not send verification instructions.'
    });
  }
};
