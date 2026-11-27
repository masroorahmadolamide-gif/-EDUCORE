
const express = require('express');
const router = express.Router();

const {
  register,
  login,
  currentUser
} = require('../controllers/authController');
const { protect } = require('../middleware/authMiddleware');

// Register
router.post('/register', register);

// Login
router.post('/login', login);

// Restore and validate an existing session.
router.get('/me', protect, currentUser);

module.exports = router;
