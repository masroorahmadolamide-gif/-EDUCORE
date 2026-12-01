
const express = require('express');
const router = express.Router();

const {
  register,
  login,
  currentUser,
  logout,
  verifyEmail,
  resendVerification
} = require('../controllers/authController');
const {
  protect,
  protectForLogout,
  protectAllowSchoolUnavailable
} = require('../middleware/authMiddleware');
const {
  loginLimiter,
  registrationLimiter
} = require('../middleware/rateLimiters');

router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

// Register
router.post('/register', registrationLimiter, register);

// Login
router.post('/login', loginLimiter, login);

router.post('/logout', protectForLogout, logout);
router.post('/verify-email', registrationLimiter, verifyEmail);
router.post('/resend-verification', registrationLimiter, resendVerification);

// Restore and validate an existing session.
router.get('/me', protectAllowSchoolUnavailable, currentUser);

module.exports = router;
