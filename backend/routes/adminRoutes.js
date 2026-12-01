const express = require('express');
const router = express.Router();
const { protect, superAdminOnly } = require('../middleware/authMiddleware');
const admin = require('../controllers/adminController');

router.use(protect, superAdminOnly);
router.get('/overview', admin.getOverview);
router.get('/schools', admin.listSchools);
router.get('/users', admin.listUsers);
router.patch('/users/:userId/status', admin.setUserStatus);
router.patch('/schools/:schoolId/approve', admin.approveSchool);
router.patch('/schools/:schoolId/reject', admin.rejectSchool);
router.patch('/schools/:schoolId/suspension', admin.setSchoolSuspension);
router.patch('/schools/:schoolId/subscription', admin.setSubscription);
router.post('/redeem-codes', admin.generateRedeemCode);
router.get('/redeem-codes', admin.listRedeemCodes);
router.patch('/redeem-codes/:codeId/revoke', admin.revokeRedeemCode);
router.get('/audit-logs', admin.listAuditLogs);

module.exports = router;
