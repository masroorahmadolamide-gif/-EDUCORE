
const express = require('express');
const router = express.Router();

const {
  registerSchool,
  redeemSubscription,
  createStudent,
  deactivateStudent
} = require('../controllers/schoolControllers');
const { schoolRegistrationLimiter } = require('../middleware/rateLimiters');
const upload = require('../middleware/uploadMiddleware');
const { protect, schoolAdminOnly } = require('../middleware/authMiddleware');

router.post('/register', schoolRegistrationLimiter, registerSchool);
router.post('/subscription/redeem', protect, schoolAdminOnly, redeemSubscription);
router.post('/students', protect, schoolAdminOnly, upload.single('photo'), createStudent);
router.patch('/students/:studentId/deactivate', protect, schoolAdminOnly, deactivateStudent);

module.exports = router;
