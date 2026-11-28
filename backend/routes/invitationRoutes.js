
const express = require('express');
const router = express.Router();

const {
  generateInvitation
} = require('../controllers/invitationController');

const {
  protect,
  schoolAdminOnly
} = require('../middleware/authMiddleware');
const { invitationLimiter } = require('../middleware/rateLimiters');

router.post(
  '/generate',
  invitationLimiter,
  protect,
  schoolAdminOnly,
  generateInvitation
);

module.exports = router;
