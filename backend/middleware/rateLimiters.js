const rateLimit = require('express-rate-limit');

const createLimiter = (windowMs, limit, message) => rateLimit({
  windowMs,
  limit,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: {
    success: false,
    message
  }
});

const loginLimiter = createLimiter(
  15 * 60 * 1000,
  10,
  'Too many sign-in attempts. Please try again later.'
);

const ownerLoginLimiter = createLimiter(
  15 * 60 * 1000,
  5,
  'Too many owner sign-in attempts. Please try again later.'
);

const registrationLimiter = createLimiter(
  60 * 60 * 1000,
  10,
  'Too many registration attempts. Please try again later.'
);

const schoolRegistrationLimiter = createLimiter(
  60 * 60 * 1000,
  3,
  'Too many school registration attempts. Please try again later.'
);

const invitationLimiter = createLimiter(
  60 * 60 * 1000,
  30,
  'Too many invitation requests. Please try again later.'
);

module.exports = {
  loginLimiter,
  ownerLoginLimiter,
  registrationLimiter,
  schoolRegistrationLimiter,
  invitationLimiter
};
