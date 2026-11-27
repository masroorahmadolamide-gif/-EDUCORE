
const express = require('express');
const router = express.Router();

const {
  registerSchool
} = require('../controllers/schoolControllers');

router.post('/register', registerSchool);

module.exports = router;
