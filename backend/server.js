
require('dotenv').config();

if (
  typeof process.env.JWT_SECRET !== 'string' ||
  Buffer.byteLength(process.env.JWT_SECRET, 'utf8') < 32
) {
  throw new Error('JWT_SECRET must be configured with at least 32 bytes.');
}

const app = require('./app');
const connectDB = require('./config/db');
const User = require('./models/user');
const School = require('./models/School');
const SchoolRegistrationLock = require('./models/SchoolRegistrationLock');
const academicModels = [
  require('./models/AcademicSession'),
  require('./models/AcademicTerm'),
  require('./models/AcademicClass'),
  require('./models/ClassArm'),
  require('./models/AcademicSubject'),
  require('./models/AcademicClassSubject'),
  require('./models/TeacherAssignment'),
  require('./models/StudentAcademicPlacement')
];
const bcrypt = require('bcryptjs');

const safeErrorCode = error => (
  typeof error?.code === 'string' &&
  /^[a-z0-9_-]{1,40}$/i.test(error.code)
    ? error.code
    : 'STARTUP_FAILED'
);

const redactStartupDetails = value => {
  let details = String(value || '');
  for (const [name, secret] of Object.entries(process.env)) {
    if (
      secret &&
      /SECRET|PASSWORD|TOKEN|URI|KEY|CREDENTIAL/i.test(name)
    ) {
      details = details.split(secret).join('[REDACTED]');
    }
  }
  return details.replace(
    /mongodb(?:\+srv)?:\/\/[^\s"'<>]+/gi,
    'mongodb://[REDACTED]'
  );
};

const PORT = process.env.PORT || 5000;
let startupStage = 'initialization';

const initializeSchoolRegistrationLock = async () => {
  try {
    await SchoolRegistrationLock.createCollection();
  } catch (error) {
    if (error.code !== 48 && error.codeName !== 'NamespaceExists') {
      throw error;
    }
  }
  await SchoolRegistrationLock.init();
};

const initializeAcademicIndexes = async () => {
  await Promise.all(academicModels.map(model => model.createIndexes()));
};

const startServer = async () => {
  startupStage = 'MongoDB connection';
  await connectDB();
  startupStage = 'school registration lock initialization';
  await initializeSchoolRegistrationLock();
  startupStage = 'academic management index initialization';
  await initializeAcademicIndexes();
  startupStage = 'school status migration';
  await Promise.all([
    School.collection.updateMany(
      {
        applicationStatus: { $exists: false },
        isEmailVerified: false
      },
      { $set: { applicationStatus: 'Pending', isActive: false } }
    ),
    School.collection.updateMany(
      {
        applicationStatus: { $exists: false },
        isActive: { $ne: false },
        isEmailVerified: { $ne: false }
      },
      { $set: { applicationStatus: 'Approved' } }
    ),
    School.collection.updateMany(
      {
        applicationStatus: { $exists: false },
        isActive: false,
        isEmailVerified: { $ne: false }
      },
      { $set: { applicationStatus: 'Suspended' } }
    ),
    School.collection.updateMany(
      {
        subscriptionStatus: { $exists: false },
        isEmailVerified: false
      },
      { $set: { subscriptionStatus: 'inactive' } }
    ),
    School.collection.updateMany(
      {
        subscriptionStatus: { $exists: false },
        isActive: { $ne: false },
        isEmailVerified: { $ne: false }
      },
      { $set: { subscriptionStatus: 'active' } }
    )
  ]);
  startupStage = 'Super Admin environment validation';
  const ownerEmail = process.env.SUPER_ADMIN_EMAIL;
  const ownerPassword = process.env.SUPER_ADMIN_PASSWORD;
  if (
    process.env.NODE_ENV === 'production' &&
    (!ownerEmail || !ownerPassword)
  ) {
    throw new Error('SUPER_ADMIN_EMAIL and SUPER_ADMIN_PASSWORD must be configured in production.');
  }
  if (Boolean(ownerEmail) !== Boolean(ownerPassword)) {
    throw new Error('SUPER_ADMIN_EMAIL and SUPER_ADMIN_PASSWORD must be configured together.');
  }
  if (ownerEmail && ownerPassword) {
    const email = ownerEmail.trim().toLowerCase();
    const password = ownerPassword;
    if (!email.includes('@') || password.length < 12 || Buffer.byteLength(password, 'utf8') > 72) {
      throw new Error('SUPER_ADMIN_EMAIL and a 12-character SUPER_ADMIN_PASSWORD are required for owner bootstrap.');
    }
    startupStage = 'Super Admin account lookup';
    const existingAccount = await User.findOne({ email });
    if (existingAccount && existingAccount.role !== 'super_admin') {
      throw new Error('SUPER_ADMIN_EMAIL is already assigned to a non-owner account.');
    }
    let owner = existingAccount;
    if (!owner) {
      startupStage = 'Super Admin account bootstrap';
      owner = await User.create({
        fullName: 'EDUCORE Super Admin',
        email,
        password: await bcrypt.hash(password, 12),
        role: 'super_admin',
        isActive: true
      });
      console.log('EDUCORE Super Admin owner account initialized.');
    }
  }
  startupStage = 'HTTP listener binding';
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`EDUCORE server running on port ${PORT}`);
  });
};

startServer().catch(error => {
  console.error('Backend startup failed.', {
    startupStage,
    errorCode: safeErrorCode(error),
    errorName: redactStartupDetails(error?.name || 'Error'),
    errorMessage: redactStartupDetails(error?.message || 'Unknown startup error.'),
    errorStack: redactStartupDetails(error?.stack || '')
  });
  process.exitCode = 1;
});
