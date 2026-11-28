
require('dotenv').config();

if (
  typeof process.env.JWT_SECRET !== 'string' ||
  Buffer.byteLength(process.env.JWT_SECRET, 'utf8') < 32
) {
  throw new Error('JWT_SECRET must be configured with at least 32 bytes.');
}

const app = require('./app');
const connectDB = require('./config/db');

const PORT = process.env.PORT || 5000;

const startServer = async () => {
  await connectDB();

  app.listen(PORT, () => {
    console.log(`EDUCORE server running on port ${PORT}`);
  });
};

startServer();
