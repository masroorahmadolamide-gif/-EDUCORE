
const express = require('express');
const router = express.Router();

const {
  registerSchool
} = require('../controllers/schoolControllers');
const { schoolRegistrationLimiter } = require('../middleware/rateLimiters');

router.post('/register', schoolRegistrationLimiter, registerSchool);

module.exports = router;
