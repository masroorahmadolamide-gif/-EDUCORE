const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const AuthSession = require('../models/AuthSession');
const User = require('../models/user');
const { generateToken } = require('./authController');

const dummyPasswordHash = bcrypt.hashSync(
  crypto.randomBytes(32).toString('hex'),
  12
);

const serializeOwner = user => ({
  id: String(user._id),
  fullName: user.fullName,
  email: user.email,
  role: 'super_admin'
});

exports.login = async (req, res) => {
  const email = typeof req.body.email === 'string'
    ? req.body.email.trim().toLowerCase()
    : '';
  const password = typeof req.body.password === 'string'
    ? req.body.password
    : '';

  if (!email || !email.includes('@') || !password ||
      Buffer.byteLength(password, 'utf8') > 72) {
    return res.status(400).json({
      success: false,
      message: 'Enter a valid owner email and password.'
    });
  }

  try {
    const user = await User.findOne({ email, role: 'super_admin' });
    const passwordMatches = await bcrypt.compare(
      password,
      user?.password || dummyPasswordHash
    );

    if (!user || !user.isActive || !passwordMatches) {
      return res.status(401).json({
        success: false,
        message: 'Invalid owner email or password.'
      });
    }

    const token = await generateToken(user);
    res.set('Cache-Control', 'no-store');
    return res.json({
      success: true,
      token,
      user: serializeOwner(user)
    });
  } catch (error) {
    console.error('Owner login failed.', {
      errorCode: typeof error?.code === 'string' ? error.code : 'OWNER_LOGIN_FAILED'
    });
    return res.status(500).json({
      success: false,
      message: 'Owner sign-in is temporarily unavailable.'
    });
  }
};

exports.currentOwner = (req, res) => {
  res.set('Cache-Control', 'no-store');
  return res.json({ success: true, user: serializeOwner(req.user) });
};

exports.logout = async (req, res) => {
  try {
    await AuthSession.updateOne(
      { _id: req.authSession._id, revokedAt: null },
      { $set: { revokedAt: new Date() } }
    );
    return res.json({ success: true, message: 'Owner session ended.' });
  } catch (error) {
    console.error('Owner logout failed.', {
      errorCode: typeof error?.code === 'string' ? error.code : 'OWNER_LOGOUT_FAILED'
    });
    return res.status(500).json({
      success: false,
      message: 'Could not end the owner session.'
    });
  }
};
