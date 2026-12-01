const express = require('express');
const router = express.Router();
const owner = require('../controllers/ownerController');
const {
  protect,
  protectForLogout,
  superAdminOnly
} = require('../middleware/authMiddleware');
const { ownerLoginLimiter } = require('../middleware/rateLimiters');

router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

router.post('/login', ownerLoginLimiter, owner.login);
router.get('/me', protect, superAdminOnly, owner.currentOwner);
router.post('/logout', protectForLogout, superAdminOnly, owner.logout);

module.exports = router;
