
const mongoose = require('mongoose');
const crypto = require('crypto');
const User = require('../models/user');
const School = require('../models/School');
const SchoolInvitation = require('../models/SchoolInvitation');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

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
const generateToken = (user) => {
  return jwt.sign(
    {
      id: user._id,
      role: user.role,
      school: user.school || null
    },
    process.env.JWT_SECRET,
    { expiresIn: '7d' }
  );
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

    if (!fullName || !email || !password || !invitationCode) {
      return res.status(400).json({
        success: false,
        message: 'Name, email, password and invitation code are required.'
      });
    }

    if (typeof password !== 'string' || password.length < 8) {
      return res.status(400).json({
        success: false,
        message: 'Password must be at least 8 characters.'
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
      !/^[A-F0-9]{12}$/.test(normalizedCode)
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

    const token = generateToken(user);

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

    if (!email || !password) {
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

    if (user.role === 'school_admin' && !user.school) {
      return res.status(403).json({
        success: false,
        message: 'This proprietor account is not associated with a school. Contact support; do not register the school again.'
      });
    }

    const schoolIdIsValid =
      user.school && mongoose.Types.ObjectId.isValid(user.school);
    const school = schoolIdIsValid
      ? await School.findById(user.school).select('schoolName schoolCode email phone address')
      : null;

    if (user.role === 'school_admin' && !school) {
      return res.status(403).json({
        success: false,
        message: 'The school associated with this proprietor account could not be found. Contact support; your account has not been changed.'
      });
    }

    const token = generateToken(user);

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

    if (user.role === 'school_admin' && !user.school) {
      return res.status(403).json({
        success: false,
        message: 'This proprietor account is not associated with a school. Contact support; your account has not been changed.'
      });
    }

    const schoolIdIsValid =
      user.school && mongoose.Types.ObjectId.isValid(user.school);
    const school = schoolIdIsValid
      ? await School.findById(user.school).select('schoolName schoolCode email phone address')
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
    console.error('Session restoration error:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Unable to restore the current session.'
    });
  }
};
