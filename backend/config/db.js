
const mongoose = require('mongoose');

const safeDiagnostic = (value, fallback) => (
  typeof value === 'string' &&
  /^[a-z0-9_-]{1,40}$/i.test(value)
    ? value
    : fallback
);

const classifyConnectionFailure = error => {
  const message = typeof error?.message === 'string'
    ? error.message
    : '';
  if (/bad auth|authentication failed/i.test(message)) {
    return 'AUTHENTICATION_FAILED';
  }
  if (/server selection|timed out|ETIMEDOUT/i.test(message)) {
    return 'CONNECTION_TIMEOUT';
  }
  if (/ENOTFOUND|getaddrinfo|DNS/i.test(message)) {
    return 'DNS_FAILURE';
  }
  if (/ECONNREFUSED|ECONNRESET|network/i.test(message)) {
    return 'NETWORK_FAILURE';
  }
  return 'DB_CONNECTION_FAILED';
};

const connectDB = async () => {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('EDUCORE MongoDB connected successfully!');
  } catch (error) {
    console.error('MongoDB connection failed.', {
      errorName: safeDiagnostic(error.name, 'MongoError'),
      errorCode: Number.isInteger(error.code)
        ? String(error.code)
        : safeDiagnostic(error.codeName || error.code, 'UNKNOWN'),
      failureType: classifyConnectionFailure(error)
    });
    throw error;
  }
};

module.exports = connectDB;
