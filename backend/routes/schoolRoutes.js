
const express = require('express');
const router = express.Router();

const {
  registerSchool,
  redeemSubscription,
  createStudent,
  listSchoolStudents,
  deactivateStudent,
  reactivateStudent
} = require('../controllers/schoolControllers');
const { schoolRegistrationLimiter } = require('../middleware/rateLimiters');
const upload = require('../middleware/uploadMiddleware');
const {
  protect,
  protectAllowSchoolUnavailable,
  schoolAdminOnly
} = require('../middleware/authMiddleware');

router.post('/register', schoolRegistrationLimiter, registerSchool);
router.post('/subscription/redeem', protectAllowSchoolUnavailable, schoolAdminOnly, redeemSubscription);
router.post('/students', protect, schoolAdminOnly, upload.single('photo'), createStudent);
router.get('/students', protect, schoolAdminOnly, listSchoolStudents);
router.patch('/students/:studentId/deactivate', protect, schoolAdminOnly, deactivateStudent);
router.patch('/students/:studentId/reactivate', protect, schoolAdminOnly, reactivateStudent);

module.exports = router;
