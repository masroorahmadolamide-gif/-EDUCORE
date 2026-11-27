
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const User = require('../models/user');

const protect = async (req, res, next) => {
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
    decoded = jwt.verify(token, process.env.JWT_SECRET);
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

    console.error('Authentication token verification failed:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Unable to verify your session right now.'
    });
  }

  if (
    !decoded ||
    typeof decoded !== 'object' ||
    !mongoose.Types.ObjectId.isValid(decoded.id)
  ) {
    return res.status(401).json({
      success: false,
      message: 'Invalid authentication token.'
    });
  }

  let user;

  try {
    user = await User.findById(decoded.id).select('-password');
  } catch (error) {
    console.error('Authentication user lookup failed:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Unable to verify your account right now.'
    });
  }

  if (!user || !user.isActive) {
    return res.status(401).json({
      success: false,
      message: 'Account not found or inactive.'
    });
  }

  req.user = user;
  return next();
};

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

module.exports = { protect, schoolAdminOnly, feedPublisherOnly };
