const crypto = require('crypto');
const mongoose = require('mongoose');
const School = require('../models/School');
const SchoolRegistrationLock = require('../models/SchoolRegistrationLock');
const User = require('../models/user');
const bcrypt = require('bcryptjs');
const {
  isEmailConfigured
} = require('../services/emailService');
const {
  isEmailOutboxEncryptionConfigured,
  queuePendingRegistrationEmails
} = require('../services/emailOutboxService');

const safeErrorCode = (error, fallback) => (
  typeof error?.code === 'string' &&
  /^[a-z0-9_-]{1,40}$/i.test(error.code)
    ? error.code
    : fallback
);

const pendingRegistrationResponse = () => ({
  success: true,
  pending: true,
  message: 'A matching registration is already pending. Use resend verification to queue or retry delivery; do not register again.'
});

const recoverPendingRegistration = async ({
  school,
  admin,
  adminName,
  normalizedCode,
  normalizedSchoolEmail,
  normalizedAdminEmail,
  adminPassword
}) => {
  if (
    !school ||
    school.schoolCode !== normalizedCode ||
    school.email !== normalizedSchoolEmail ||
    !school.isActive ||
    (admin && (
      admin.email !== normalizedAdminEmail ||
      admin.role !== 'school_admin' ||
      String(admin.school) !== String(school._id) ||
      !admin.isActive
    )) ||
    (!admin && normalizedAdminEmail !== normalizedSchoolEmail)
  ) {
    return false;
  }

  if (admin) {
    const passwordMatches = await bcrypt.compare(adminPassword, admin.password);
    if (!passwordMatches || (school.isEmailVerified && admin.isEmailVerified)) {
      return false;
    }
  }

  const hashedPassword = admin
    ? null
    : await bcrypt.hash(adminPassword, 12);
  const schoolEmailKey = crypto
    .createHash('sha256')
    .update(normalizedSchoolEmail)
    .digest('hex');
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const currentSchool = await School.findById(school._id).session(session);
      let currentAdmin = admin
        ? await User.findById(admin._id).session(session)
        : await User.findOne({ email: normalizedAdminEmail }).session(session);
      if (
        !currentSchool ||
        !currentSchool.isActive ||
        currentSchool.schoolCode !== normalizedCode ||
        currentSchool.email !== normalizedSchoolEmail
      ) {
        const error = new Error('Pending registration no longer matches.');
        error.code = 'PENDING_REGISTRATION_MISMATCH';
        throw error;
      }

      if (admin) {
        if (
          !currentAdmin ||
          !currentAdmin.isActive ||
          currentAdmin.role !== 'school_admin' ||
          String(currentAdmin.school) !== String(currentSchool._id) ||
          currentAdmin.email !== normalizedAdminEmail
        ) {
          const error = new Error('Pending registration no longer matches.');
          error.code = 'PENDING_REGISTRATION_MISMATCH';
          throw error;
        }
      } else {
        if (currentAdmin) {
          const error = new Error('A matching administrator already exists.');
          error.code = 'PENDING_REGISTRATION_MISMATCH';
          throw error;
        }
        await SchoolRegistrationLock.create(
          [{ _id: schoolEmailKey }],
          { session }
        );
        const admins = await User.create(
          [{
            fullName: adminName,
            email: normalizedAdminEmail,
            password: hashedPassword,
            role: 'school_admin',
            school: currentSchool._id,
            isEmailVerified: false
          }],
          { session }
        );
        currentAdmin = admins[0];
      }

      await queuePendingRegistrationEmails({
        user: currentAdmin,
        school: currentSchool,
        session
      });
    });
  } finally {
    await session.endSession();
  }
  return true;
};

const registerSchool = async (req, res) => {
  try {
    const {
      schoolName,
      schoolCode,
      email,
      phone,
      address,
      adminName,
      adminEmail,
      adminPassword
    } = req.body;

    if (
      typeof schoolName !== 'string' ||
      typeof schoolCode !== 'string' ||
      typeof email !== 'string' ||
      typeof adminName !== 'string' ||
      typeof adminEmail !== 'string' ||
      typeof adminPassword !== 'string' ||
      !schoolName.trim() ||
      !schoolCode.trim() ||
      !email.trim() ||
      !adminName.trim() ||
      !adminEmail.trim() ||
      !adminPassword
    ) {
      return res.status(400).json({
        success: false,
        message: 'Please fill in all required fields.'
      });
    }

    if (adminName.trim().length > 100) {
      return res.status(400).json({
        success: false,
        message: 'Administrator name must be 100 characters or fewer.'
      });
    }

    if (
      adminPassword.length < 8 ||
      Buffer.byteLength(adminPassword, 'utf8') > 72
    ) {
      return res.status(400).json({
        success: false,
        message: 'Admin password must be at least 8 characters and no more than 72 bytes.'
      });
    }

    if (!isEmailConfigured() || !isEmailOutboxEncryptionConfigured()) {
      return res.status(503).json({
        success: false,
        message: 'School registration is temporarily unavailable because verification email delivery is not configured.'
      });
    }

    const normalizedCode = schoolCode.trim().toUpperCase();
    const normalizedAdminEmail = adminEmail.trim().toLowerCase();
    const normalizedSchoolEmail = email.trim().toLowerCase();

    const existingSchool = await School.findOne({
      $or: [
        { schoolCode: normalizedCode },
        { email: normalizedSchoolEmail }
      ]
    });
    const existingAdmin = await User.findOne({
      email: normalizedAdminEmail
    });

    if (existingSchool || existingAdmin) {
      try {
        const recovered = await recoverPendingRegistration({
          school: existingSchool,
          admin: existingAdmin,
          adminName: adminName.trim(),
          normalizedCode,
          normalizedSchoolEmail,
          normalizedAdminEmail,
          adminPassword
        });
        if (recovered) {
          return res.status(202).json(pendingRegistrationResponse());
        }
      } catch (error) {
        if (error.code !== 'PENDING_REGISTRATION_MISMATCH') throw error;
      }

      return res.status(409).json({
        success: false,
        message: 'A school or administrator with these details already exists. If this is your pending registration, use resend verification with the administrator email.'
      });
    }

    const hashedPassword = await bcrypt.hash(adminPassword, 12);
    const schoolEmailKey = crypto
      .createHash('sha256')
      .update(normalizedSchoolEmail)
      .digest('hex');
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        await SchoolRegistrationLock.create(
          [{ _id: schoolEmailKey }],
          { session }
        );
        const schools = await School.create(
          [{
            schoolName: schoolName.trim(),
            schoolCode: normalizedCode,
            email: normalizedSchoolEmail,
            phone: typeof phone === 'string' ? phone.trim() : '',
            address: typeof address === 'string' ? address.trim() : '',
            isEmailVerified: false
          }],
          { session }
        );
        const school = schools[0];
        const admins = await User.create(
          [{
            fullName: adminName.trim(),
            email: normalizedAdminEmail,
            password: hashedPassword,
            role: 'school_admin',
            school: school._id,
            isEmailVerified: false
          }],
          { session }
        );

        await queuePendingRegistrationEmails({
          user: admins[0],
          school,
          session
        });
      });
    } finally {
      await session.endSession();
    }

    return res.status(202).json({
      success: true,
      pending: true,
      message: 'Registration has been saved. Verification email delivery is queued; it may take a few minutes.'
    });
  } catch (error) {
    const errorCode = error.code === 11000
      ? 'DUPLICATE_KEY'
      : safeErrorCode(error, 'REGISTRATION_FAILED');
    console.error('School registration failed.', { errorCode });

    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: 'A school or administrator with these details already exists. If this is your pending registration, use resend verification with the administrator email.'
      });
    }

    return res.status(500).json({
      success: false,
      message: 'Unable to register school right now. Please try again or contact support.'
    });
  }
};

module.exports = { registerSchool };
