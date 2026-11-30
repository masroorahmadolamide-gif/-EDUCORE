
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const User = require('../models/user');
const School = require('../models/School');
const AuthSession = require('../models/AuthSession');

const safeErrorCode = (error, fallback) => (
  typeof error?.code === 'string' &&
  /^[a-z0-9_-]{1,40}$/i.test(error.code)
    ? error.code
    : fallback
);

const authenticateSession = async (
  req,
  res,
  next,
  { allowUnavailableAccount = false } = {}
) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      success: false,
      message: 'Authentication required.'
    });
  }

  const token = authHeader.slice('Bearer '.length).trim();

  if (!token) {
    return res.status(401).json({
      success: false,
      message: 'Authentication required.'
    });
  }

  let decoded;

  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET, {
      algorithms: ['HS256']
    });
  } catch (error) {
    if (
      ['JsonWebTokenError', 'TokenExpiredError', 'NotBeforeError']
        .includes(error.name)
    ) {
      return res.status(401).json({
        success: false,
        message: 'Invalid or expired authentication token.'
      });
    }

    console.error('Authentication token verification failed.', {
      errorCode: safeErrorCode(error, 'TOKEN_VERIFICATION_FAILED')
    });
    return res.status(500).json({
      success: false,
      message: 'Unable to verify your session right now.'
    });
  }

  if (
    !decoded ||
    typeof decoded !== 'object' ||
    !mongoose.Types.ObjectId.isValid(decoded.id) ||
    typeof decoded.jti !== 'string'
  ) {
    return res.status(401).json({
      success: false,
      message: 'Invalid authentication token.'
    });
  }

  let user;
  let authSession;

  try {
    const tokenIdHash = crypto
      .createHash('sha256')
      .update(decoded.jti)
      .digest('hex');
    [user, authSession] = await Promise.all([
      User.findById(decoded.id).select('-password'),
      AuthSession.findOne({
        user: decoded.id,
        tokenIdHash,
        revokedAt: null,
        expiresAt: { $gt: new Date() }
      })
    ]);
  } catch (error) {
    console.error('Authentication user lookup failed.', {
      errorCode: safeErrorCode(error, 'AUTH_USER_LOOKUP_FAILED')
    });
    return res.status(500).json({
      success: false,
      message: 'Unable to verify your account right now.'
    });
  }

  if (!authSession) {
    return res.status(401).json({
      success: false,
      message: 'This session is no longer active. Please sign in again.'
    });
  }

  if (allowUnavailableAccount) {
    req.user = user;
    req.authSession = authSession;
    return next();
  }

  if (!user || !user.isActive) {
    return res.status(401).json({
      success: false,
      message: 'Account not found or inactive.'
    });
  }

  if (!user.isEmailVerified) {
    return res.status(403).json({
      success: false,
      message: 'Verify your email address before using this account.'
    });
  }

  if (user.school) {
    let school;
    try {
      school = await School.findById(user.school)
        .select('isActive isEmailVerified');
    } catch (error) {
      console.error('Authentication school lookup failed.', {
        errorCode: safeErrorCode(error, 'AUTH_SCHOOL_LOOKUP_FAILED')
      });
      return res.status(500).json({
        success: false,
        message: 'Unable to verify your school right now.'
      });
    }

    if (!school || !school.isActive) {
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
  }

  req.user = user;
  req.authSession = authSession;
  return next();
};

const protect = (req, res, next) =>
  authenticateSession(req, res, next);

const protectForLogout = (req, res, next) =>
  authenticateSession(req, res, next, { allowUnavailableAccount: true });

const schoolAdminOnly = (req, res, next) => {
  if (req.user && req.user.role === 'school_admin' && req.user.school) {
    return next();
  }

  return res.status(403).json({
    success: false,
    message: 'Only school administrators can perform this action.'
  });
};

const feedPublisherOnly = (req, res, next) => {
  const canPublish =
    req.user?.school &&
    (
      req.user.role === 'school_admin' ||
      (req.user.role === 'teacher' && req.user.canPostToFeed === true)
    );

  if (canPublish) {
    return next();
  }

  return res.status(403).json({
    success: false,
    message: 'You are not authorized to publish feed posts.'
  });
};

module.exports = {
  protect,
  protectForLogout,
  schoolAdminOnly,
  feedPublisherOnly
};
