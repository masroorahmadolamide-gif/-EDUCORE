
const express = require('express');
const router = express.Router();

const {
  generateInvitation
} = require('../controllers/invitationController');

const {
  protect,
  schoolAdminOnly
} = require('../middleware/authMiddleware');

router.post(
  '/generate',
  protect,
  schoolAdminOnly,
  generateInvitation
);

module.exports = router;
