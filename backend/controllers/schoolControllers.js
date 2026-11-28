
const crypto = require('crypto');
const mongoose = require('mongoose');
const School = require('../models/School');
const User = require('../models/user');
const bcrypt = require('bcryptjs');
const {
  isEmailConfigured,
  sendVerificationEmail
} = require('../services/emailService');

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

    if (
      adminPassword.length < 8 ||
      Buffer.byteLength(adminPassword, 'utf8') > 72
    ) {
      return res.status(400).json({
        success: false,
        message: 'Admin password must be at least 8 characters and no more than 72 bytes.'
      });
    }

    if (!isEmailConfigured()) {
      return res.status(503).json({
        success: false,
        message: 'School registration is temporarily unavailable because email verification is not configured.'
      });
    }

    const normalizedCode = schoolCode.trim().toUpperCase();
    const normalizedAdminEmail = adminEmail.trim().toLowerCase();
    const normalizedSchoolEmail = email.trim().toLowerCase();
    const makeVerification = () => {
      const token = crypto.randomBytes(32).toString('hex');
      return {
        token,
        hash: crypto.createHash('sha256').update(token).digest('hex'),
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000)
      };
    };
    const adminVerification = makeVerification();
    const schoolVerification = normalizedAdminEmail === normalizedSchoolEmail
      ? adminVerification
      : makeVerification();

    const existingSchool = await School.findOne({
      $or: [
        { schoolCode: normalizedCode },
        { email: normalizedSchoolEmail }
      ]
    });

    if (existingSchool) {
      return res.status(409).json({
        success: false,
        message: 'A school with this code or email already exists.'
      });
    }

    const existingAdmin = await User.findOne({
      email: normalizedAdminEmail
    });

    if (existingAdmin) {
      return res.status(409).json({
        success: false,
        message: 'This admin email is already registered.'
      });
    }

    const hashedPassword = await bcrypt.hash(adminPassword, 12);
    let school;
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        const schools = await School.create(
          [{
            schoolName,
            schoolCode: normalizedCode,
            email: normalizedSchoolEmail,
            phone,
            address,
            isEmailVerified: false,
            emailVerificationTokenHash: schoolVerification.hash,
            emailVerificationExpiresAt: schoolVerification.expiresAt
          }],
          { session }
        );
        school = schools[0];

        await User.create(
          [{
            fullName: adminName,
            email: normalizedAdminEmail,
            password: hashedPassword,
            role: 'school_admin',
            school: school._id,
            isEmailVerified: false,
            emailVerificationTokenHash: adminVerification.hash,
            emailVerificationExpiresAt: adminVerification.expiresAt
          }],
          { session }
        );
      });
    } finally {
      await session.endSession();
    }

    try {
      const messages = [
        sendVerificationEmail(normalizedAdminEmail, adminVerification.token, {
          schoolName: school.schoolName,
          adminEmail: normalizedAdminEmail
        })
      ];
      if (normalizedAdminEmail !== normalizedSchoolEmail) {
        messages.push(
          sendVerificationEmail(normalizedSchoolEmail, schoolVerification.token, {
            schoolName: school.schoolName,
            adminEmail: normalizedAdminEmail
          })
        );
      }

      const results = await Promise.allSettled(messages);
      if (results.some(result => result.status === 'rejected')) {
        throw new Error('One or more verification messages could not be sent.');
      }
    } catch (error) {
      console.error('School verification email delivery failed:', error.message);
      return res.status(503).json({
        success: false,
        message: 'The registration is pending. Could not send verification email; use resend verification or contact support.'
      });
    }

    return res.status(202).json({
      success: true,
      message: normalizedAdminEmail === normalizedSchoolEmail
        ? 'Registration started. Verify this email address to activate the school administrator account.'
        : 'Registration started. Verify both the administrator and school email addresses to activate the account.'
    });

  } catch (error) {
    console.error('School registration error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to register school.'
    });
  }
};

module.exports = { registerSchool };
