
const mongoose = require('mongoose');
const crypto = require('crypto');
const User = require('../models/user');
const School = require('../models/School');
const SchoolInvitation = require('../models/SchoolInvitation');
const AuthSession = require('../models/AuthSession');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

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
  studentId: user.studentId || '',
  className: user.className || '',
  profileImage: user.profileImage || '',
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

    let createdUser;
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
          school: school._id
        }],
        { session }
      );
      createdUser = createdUsers[0];
    });

    const token = await generateToken(createdUser);
    return res.status(201).json({
      success: true,
      message: 'Teacher account created successfully.',
      token,
      user: getAuthUser(createdUser)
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
      }).select('schoolName schoolCode email phone address isActive applicationStatus subscriptionStatus subscriptionExpiresAt');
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
        }).select('schoolName schoolCode email phone address isActive applicationStatus subscriptionStatus subscriptionExpiresAt');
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
          .select('schoolName schoolCode email phone address isActive applicationStatus subscriptionStatus subscriptionExpiresAt')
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
      ? await School.findById(user.school).select('schoolName schoolCode email phone address applicationStatus subscriptionStatus subscriptionExpiresAt')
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

