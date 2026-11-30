
require('dotenv').config();

if (
  typeof process.env.JWT_SECRET !== 'string' ||
  Buffer.byteLength(process.env.JWT_SECRET, 'utf8') < 32
) {
  throw new Error('JWT_SECRET must be configured with at least 32 bytes.');
}

const app = require('./app');
const connectDB = require('./config/db');
const {
  initializeEmailOutbox,
  startEmailOutboxWorker
} = require('./services/emailOutboxService');

const safeErrorCode = error => (
  typeof error?.code === 'string' &&
  /^[a-z0-9_-]{1,40}$/i.test(error.code)
    ? error.code
    : 'STARTUP_FAILED'
);

const PORT = process.env.PORT || 5000;

const startServer = async () => {
  await connectDB();
  await initializeEmailOutbox();
  startEmailOutboxWorker();

  app.listen(PORT, () => {
    console.log(`EDUCORE server running on port ${PORT}`);
  });
};

startServer().catch(error => {
  console.error('Backend startup failed.', {
    errorCode: safeErrorCode(error)
  });
  process.exitCode = 1;
});
