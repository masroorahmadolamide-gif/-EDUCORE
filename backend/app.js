
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');

const authRoutes = require('./routes/authRoutes');
const schoolRoutes = require('./routes/schoolRoutes');
const invitationRoutes = require('./routes/invitationRoutes');
const feedRoutes = require('./routes/feedRoutes');
const adminRoutes = require('./routes/adminRoutes');
const ownerRoutes = require('./routes/ownerRoutes');
const academicRoutes = require('./routes/academicRoutes');

const app = express();

const allowedOrigins = (
  process.env.ALLOWED_ORIGINS ||
  'http://localhost:5173,http://127.0.0.1:5173'
)
  .split(',')
  .map(origin => origin.trim())
  .filter(Boolean);

if (allowedOrigins.includes('*')) {
  throw new Error('ALLOWED_ORIGINS must not contain a wildcard.');
}
if (
  process.env.NODE_ENV === 'production' &&
  (!process.env.ALLOWED_ORIGINS || !allowedOrigins.length)
) {
  throw new Error('ALLOWED_ORIGINS must be configured in production.');
}
if (process.env.NODE_ENV === 'production' && !process.env.FRONTEND_URL) {
  throw new Error('FRONTEND_URL must be configured in production.');
}
if (
  process.env.NODE_ENV === 'production' &&
  !allowedOrigins.every(origin => origin.startsWith('https://'))
) {
  throw new Error('Production ALLOWED_ORIGINS must use HTTPS.');
}
if (
  process.env.NODE_ENV === 'production' &&
  !process.env.FRONTEND_URL.startsWith('https://')
) {
  throw new Error('Production FRONTEND_URL must use HTTPS.');
}

const trustProxyHops = Number(process.env.TRUST_PROXY_HOPS || 0);
if (!Number.isInteger(trustProxyHops) || trustProxyHops < 0) {
  throw new Error('TRUST_PROXY_HOPS must be a non-negative integer.');
}

app.set('trust proxy', trustProxyHops);
app.disable('x-powered-by');
app.use(helmet({
  strictTransportSecurity: process.env.NODE_ENV === 'production'
    ? undefined
    : false
}));
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) {
      return callback(null, true);
    }
    return callback(null, false);
  }
}));
app.use(express.json());

app.get('/', (req, res) => {
  res.json({
    success: true,
    message: 'Welcome to EDUCORE API 🚀'
  });
});

// Authentication routes
app.use('/api/auth', authRoutes);
app.use('/api/schools', schoolRoutes);
app.use('/api/invitations', invitationRoutes);
app.use('/api/feed', feedRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/owner', ownerRoutes);
app.use('/api/academic', academicRoutes);

module.exports = app;
