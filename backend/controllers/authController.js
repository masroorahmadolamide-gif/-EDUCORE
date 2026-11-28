
const mongoose = require('mongoose');
const crypto = require('crypto');
const User = require('../models/user');
const School = require('../models/School');
const SchoolInvitation = require('../models/SchoolInvitation');
const AuthSession = require('../models/AuthSession');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const {
  isEmailConfigured,
  sendVerificationEmail
} = require('../services/emailService');

const AUTHORIZED_ROLES = ['student', 'teacher', 'school_admin'];

const getSchoolInfo = (school) => ({
  id: school._id.toString(),
  schoolName: school.schoolName,
  schoolCode: school.schoolCode,
  email: school.email,
  phone: school.phone,
  address: school.address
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
  const session = await mongoose.startSession();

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

    if (!['student', 'teacher'].includes(role)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid registration role.'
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

    let user;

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
          allowedRole: role,
          isActive: true,
          expiresAt: { $gt: new Date() },
          $expr: { $lt: ['$usedCount', '$maxUses'] }
        },
        {
          $inc: { usedCount: 1 }
        },
        {
          new: true,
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

      const createdUsers = await User.create(
        [{
          fullName: normalizedName,
          email: normalizedEmail,
          password: hashedPassword,
          role,
          school: invitation.school
        }],
        { session }
      );

      user = createdUsers[0];
    });

    const token = await generateToken(user);

    return res.status(201).json({
      success: true,
      message: 'School account created successfully.',
      token,
      user: {
        id: user._id,
        fullName: user.fullName,
        email: user.email,
        role: user.role,
        school: user.school,
        canPostToFeed: user.canPostToFeed
      }
    });

  } catch (error) {
    console.error('Registration error:', error.message);

    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.statusCode
        ? error.message
        : 'Registration failed.'
    });

  } finally {
    await session.endSession();
  }
};

// LOGIN USER
exports.login = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (
      typeof email !== 'string' ||
      typeof password !== 'string' ||
      !email.trim() ||
      !password
    ) {
      return res.status(400).json({
        success: false,
        message: 'Email and password are required.'
      });
    }

    const user = await User.findOne({
      email: email.toLowerCase().trim()
    });

    if (!user || !user.isActive) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password.'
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

    if (!AUTHORIZED_ROLES.includes(user.role)) {
      return res.status(403).json({
        success: false,
        message: 'This account role is not authorized to access EDUCORE.'
      });
    }

    if (user.role === 'school_admin' && !user.school) {
      return res.status(403).json({
        success: false,
        message: 'This proprietor account is not associated with a school. Contact support; do not register the school again.'
      });
    }

    const schoolIdIsValid =
      user.school && mongoose.Types.ObjectId.isValid(user.school);
    const school = schoolIdIsValid
      ? await School.findById(user.school).select('schoolName schoolCode email phone address isActive isEmailVerified')
      : null;

    if (user.role === 'school_admin' && !school) {
      return res.status(403).json({
        success: false,
        message: 'The school associated with this proprietor account could not be found. Contact support; your account has not been changed.'
      });
    }

    if (user.school && (!school || !school.isActive)) {
      return res.status(403).json({
        success: false,
        message: 'Your school is unavailable. Contact your school administrator.'
      });
    }

    if (user.role === 'school_admin' && !school.isEmailVerified) {
      return res.status(403).json({
        success: false,
        message: 'Verify your school email address before signing in.'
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
    console.error('Login error:', error.message);

    return res.status(500).json({
      success: false,
      message: 'Login failed.'
    });
  }
};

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
      ? await School.findById(user.school).select('schoolName schoolCode email phone address isEmailVerified')
      : null;

    if (user.role === 'school_admin' && !school) {
      return res.status(403).json({
        success: false,
        message: 'The school associated with this proprietor account could not be found. Contact support; your account has not been changed.'
      });
    }

    if (user.role === 'school_admin' && !school.isEmailVerified) {
      return res.status(403).json({
        success: false,
        message: 'Verify your school email address before signing in.'
      });
    }

    return res.status(200).json({
      success: true,
      user: getAuthUser(user, school ? getSchoolInfo(school) : null)
    });
  } catch (error) {
    console.error('Session restoration error:', error.message);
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
    console.error('Logout error:', error.message);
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
    const expiresAt = { $gt: new Date() };
    const user = await User.findOne({
      emailVerificationTokenHash: tokenHash,
      emailVerificationExpiresAt: expiresAt
    });

    if (user) {
      user.isEmailVerified = true;
      user.emailVerificationTokenHash = null;
      user.emailVerificationExpiresAt = null;
      await user.save();

      if (user.role === 'school_admin') {
        await School.updateOne(
          {
            email: user.email,
            emailVerificationTokenHash: tokenHash,
            emailVerificationExpiresAt: expiresAt
          },
          {
            $set: {
              isEmailVerified: true,
              emailVerificationTokenHash: null,
              emailVerificationExpiresAt: null
            }
          }
        );
      }

      return res.status(200).json({
        success: true,
        message: 'Your account email has been verified.'
      });
    }

    const school = await School.findOne({
      emailVerificationTokenHash: tokenHash,
      emailVerificationExpiresAt: expiresAt
    });

    if (school) {
      school.isEmailVerified = true;
      school.emailVerificationTokenHash = null;
      school.emailVerificationExpiresAt = null;
      await school.save();
      return res.status(200).json({
        success: true,
        message: 'Your school email has been verified.'
      });
    }

    return res.status(400).json({
      success: false,
      message: 'This verification link is invalid or has expired.'
    });
  } catch (error) {
    console.error('Email verification error:', error.message);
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
      'Request received. If a pending registration matches that address, check the associated inbox for verification instructions.';

    if (!email || !email.includes('@')) {
      return res.status(200).json({ success: true, message: genericMessage });
    }

    if (!isEmailConfigured()) {
      return res.status(503).json({
        success: false,
        message: 'Email verification is temporarily unavailable.'
      });
    }

    const user = await User.findOne({
      email,
      role: 'school_admin'
    });

    if (!user) {
      return res.status(200).json({ success: true, message: genericMessage });
    }

    const school = await School.findById(user.school);
    if (!school || !school.isActive ||
        (user.isEmailVerified && school.isEmailVerified)) {
      return res.status(200).json({ success: true, message: genericMessage });
    }

    const createToken = () => {
      const token = crypto.randomBytes(32).toString('hex');
      return {
        token,
        hash: crypto.createHash('sha256').update(token).digest('hex'),
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000)
      };
    };

    const sameEmail = user.email === school.email;
    const messages = [];
    const previousUserVerification = {
      tokenHash: user.emailVerificationTokenHash,
      expiresAt: user.emailVerificationExpiresAt
    };
    const previousSchoolVerification = {
      tokenHash: school.emailVerificationTokenHash,
      expiresAt: school.emailVerificationExpiresAt
    };

    if (sameEmail && (!user.isEmailVerified || !school.isEmailVerified)) {
      const verification = createToken();
      if (!user.isEmailVerified) {
        user.emailVerificationTokenHash = verification.hash;
        user.emailVerificationExpiresAt = verification.expiresAt;
        await user.save();
      }
      if (!school.isEmailVerified) {
        school.emailVerificationTokenHash = verification.hash;
        school.emailVerificationExpiresAt = verification.expiresAt;
        await school.save();
      }
      messages.push(sendVerificationEmail(email, verification.token));
    } else {
      if (!user.isEmailVerified) {
        const verification = createToken();
        user.emailVerificationTokenHash = verification.hash;
        user.emailVerificationExpiresAt = verification.expiresAt;
        await user.save();
        messages.push(sendVerificationEmail(user.email, verification.token));
      }

      if (!school.isEmailVerified) {
        const verification = createToken();
        school.emailVerificationTokenHash = verification.hash;
        school.emailVerificationExpiresAt = verification.expiresAt;
        await school.save();
        messages.push(sendVerificationEmail(school.email, verification.token));
      }
    }

    const results = await Promise.allSettled(messages);
    if (results.some(result => result.status === 'rejected')) {
      console.error('Verification resend failed.');
      if (!user.isEmailVerified) {
        user.emailVerificationTokenHash = previousUserVerification.tokenHash;
        user.emailVerificationExpiresAt = previousUserVerification.expiresAt;
        await user.save();
      }
      if (!school.isEmailVerified) {
        school.emailVerificationTokenHash = previousSchoolVerification.tokenHash;
        school.emailVerificationExpiresAt = previousSchoolVerification.expiresAt;
        await school.save();
      }
      return res.status(202).json({ success: true, message: genericMessage });
    }

    return res.status(202).json({ success: true, message: genericMessage });
  } catch (error) {
    console.error('Verification resend error:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Could not send verification instructions.'
    });
  }
};
