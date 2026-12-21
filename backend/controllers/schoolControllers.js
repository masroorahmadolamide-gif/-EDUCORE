const crypto = require('crypto');
const mongoose = require('mongoose');
const School = require('../models/School');
const SchoolRegistrationLock = require('../models/SchoolRegistrationLock');
const User = require('../models/user');
const bcrypt = require('bcryptjs');
const RedeemCode = require('../models/RedeemCode');
const SubscriptionRedemption = require('../models/SubscriptionRedemption');
const AdministrativeAuditLog = require('../models/AdministrativeAuditLog');
const cloudinary = require('../config/cloudinary');
const safeErrorCode = (error, fallback) => (
  typeof error?.code === 'string' &&
  /^[a-z0-9_-]{1,40}$/i.test(error.code)
    ? error.code
    : fallback
);

const pendingRegistrationResponse = () => ({
  success: true,
  pending: true,
  message: 'A matching registration is already pending review. Please do not register again.'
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
    (school.applicationStatus && school.applicationStatus !== 'Pending') ||
    (admin && (
      admin.email !== normalizedAdminEmail ||
      admin.role !== 'school_admin' ||
      String(admin.school) !== String(school._id) ||
      !      admin.isActive
    )) ||
    (!admin && normalizedAdminEmail !== normalizedSchoolEmail)
  ) {
    return false;
  }

  if (admin) {
    const passwordMatches = await bcrypt.compare(adminPassword, admin.password);
    if (!passwordMatches) return false;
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
        (currentSchool.applicationStatus && currentSchool.applicationStatus !== 'Pending') ||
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
            school: currentSchool._id
          }],
          { session }
        );
        currentAdmin = admins[0];
      }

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
        message: 'A school or administrator with these details already exists. Sign in with the existing administrator account or contact EDUCORE support.'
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
            applicationStatus: 'Pending',
            isActive: false,
            subscriptionStatus: 'inactive',
            subscriptionExpiresAt: null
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
            school: school._id
          }],
          { session }
        );
      });
    } finally {
      await session.endSession();
    }

    return res.status(202).json({
      success: true,
      pending: true,
      message: 'Registration submitted successfully. Your application is awaiting review, normally within 1–24 hours.'
    });
  } catch (error) {
    const errorCode = error.code === 11000
      ? 'DUPLICATE_KEY'
      : safeErrorCode(error, 'REGISTRATION_FAILED');
    console.error('School registration failed.', { errorCode });

    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: 'A school or administrator with these details already exists. Sign in with the existing administrator account or contact EDUCORE support.'
      });
    }

    return res.status(500).json({
      success: false,
      message: 'Unable to register school right now. Please try again or contact support.'
    });
  }
};

const redeemSubscription = async (req, res) => {
  let session;
  try {
    const rawCode = typeof req.body.code === 'string'
      ? req.body.code.trim().toUpperCase()
      : '';
    if (!rawCode || rawCode.length > 128) {
      return res.status(400).json({ success: false, message: 'Enter a valid subscription redeem code.' });
    }
    const codeHash = crypto.createHash('sha256').update(rawCode).digest('hex');
    let result;
    session = await mongoose.startSession();
    await session.withTransaction(async () => {
      const school = await School.findById(req.user.school).session(session);
      if (!school) {
        const error = new Error('School not found.');
        error.statusCode = 404;
        throw error;
      }
      if (school.applicationStatus !== 'Approved') {
        const error = new Error('Only approved schools can redeem subscription codes.');
        error.statusCode = 403;
        error.code = 'SCHOOL_NOT_APPROVED';
        throw error;
      }

      const now = new Date();
      const code = await RedeemCode.findOneAndUpdate(
        {
          codeHash,
          school: school._id,
          status: 'unused',
          expiresAt: { $gt: now }
        },
        {
          $set: {
            status: 'redeemed',
            redeemedAt: now,
            redeemedBySchool: school._id,
            redeemedByUser: req.user._id
          }
        },
        { returnDocument: 'after', session }
      );
      if (!code) {
        const error = new Error('Invalid, expired, revoked, already used or unassigned code for this school.');
        error.statusCode = 400;
        throw error;
      }

      const previousExpiry =
        school.subscriptionStatus === 'active' &&
        school.subscriptionExpiresAt &&
        new Date(school.subscriptionExpiresAt) > now
          ? new Date(school.subscriptionExpiresAt)
          : now;
      const newExpiry = new Date(
        previousExpiry.getTime() + code.durationDays * 24 * 60 * 60 * 1000
      );

      school.subscriptionStatus = 'active';
      school.subscriptionStartedAt = school.subscriptionStartedAt || now;
      school.subscriptionExpiresAt = newExpiry;
      await school.save({ session });

      await SubscriptionRedemption.create([{
        school: school._id,
        redeemedBy: req.user._id,
        codeIssuer: code.createdBy,
        redeemCode: code._id,
        durationDays: code.durationDays,
        redeemedAt: now,
        previousExpiry: previousExpiry === now ? null : previousExpiry,
        newExpiry
      }], { session });
      await AdministrativeAuditLog.create([{
        action: 'subscription.redeemed',
        actor: req.user._id,
        school: school._id,
        details: { durationDays: code.durationDays, newExpiry, redeemCode: code._id },
        ipAddress: req.ip || ''
      }], { session });

      result = {
        success: true,
        message: 'Subscription activated successfully.',
        subscriptionExpiresAt: newExpiry,
        subscriptionStatus: 'active'
      };
    });

    return res.json(result);
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({
        success: false,
        ...(error.code ? { code: error.code } : {}),
        message: error.message
      });
    }
    console.error('Redeem subscription failed.', {
      errorCode: safeErrorCode(error, 'SUBSCRIPTION_REDEMPTION_FAILED')
    });
    return res.status(500).json({ success: false, message: 'Could not redeem subscription.' });
  } finally {
    if (session) await session.endSession();
  }
};

const createStudent = async (req, res) => {
  let uploadedPublicId = null;
  let failureStage = 'student account creation';
  try {
    const fullName = typeof req.body.fullName === 'string' ? req.body.fullName.trim() : '';
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const className = typeof req.body.className === 'string' ? req.body.className.trim() : '';
    const homeAddress = typeof req.body.homeAddress === 'string' ? req.body.homeAddress.trim() : '';
    if (!fullName || fullName.length > 100 || className.length > 100 || homeAddress.length > 300) {
      return res.status(400).json({ success: false, message: 'Provide a valid student name and optional student details.' });
    }
    if (email && (!email.includes('@') || email.length > 254)) {
      return res.status(400).json({ success: false, message: 'Provide a valid student email or leave it blank.' });
    }

    const school = await School.findById(req.user.school);
    if (!school || school.applicationStatus !== 'Approved') {
      return res.status(403).json({ success: false, message: 'Only approved schools can provision students.' });
    }

    let profileImage = '';
    if (req.file) {
      failureStage = 'student photo upload';
      const upload = await new Promise((resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream(
          { folder: 'educore/students', resource_type: 'image', timeout: 120000 },
          (error, result) => error ? reject(error) : resolve(result)
        );
        stream.end(req.file.buffer);
      });
      profileImage = upload.secure_url;
      uploadedPublicId = upload.public_id;
    }

    failureStage = 'student ID allocation';
    let studentId;
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const candidate = `STU-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
      if (!await User.exists({ studentId: candidate })) {
        studentId = candidate;
        break;
      }
    }
    if (!studentId) {
      if (uploadedPublicId) await cloudinary.uploader.destroy(uploadedPublicId);
      return res.status(500).json({ success: false, message: 'Could not allocate a unique Student ID.' });
    }

    failureStage = 'student account persistence';
    const temporaryPassword = crypto.randomBytes(9).toString('base64url');
    const hashedPassword = await bcrypt.hash(temporaryPassword, 12);
    const studentData = {
      fullName,
      email: email || undefined,
      password: hashedPassword,
      role: 'student',
      school: school._id,
      studentId,
      className,
      homeAddress,
      profileImage,
      profileImageLocked: Boolean(profileImage),
      createdBy: req.user._id,
      mustChangePassword: true,
      isActive: true
    };
    const auditLog = {
      action: 'student.created',
      actor: req.user._id,
      school: school._id,
      details: { studentId },
      ipAddress: req.ip || ''
    };
    let student;
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        failureStage = 'student account persistence';
        [student] = await User.create([studentData], { session });
        failureStage = 'student audit logging';
        await AdministrativeAuditLog.create([{
          ...auditLog,
          details: { ...auditLog.details, student: student._id }
        }], { session });
      });
    } finally {
      await session.endSession();
    }

    return res.status(201).json({
      success: true,
      message: 'Student account created.',
      student: {
        id: student._id,
        fullName: student.fullName,
        email: student.email,
        studentId,
        className,
        schoolCode: school.schoolCode,
        temporaryPassword,
        mustChangePassword: true
      }
    });
  } catch (error) {
    if (uploadedPublicId) {
      await Promise.allSettled([cloudinary.uploader.destroy(uploadedPublicId)]);
    }
    console.error('Create student failed.', {
      stage: failureStage,
      errorCode: safeErrorCode(error, 'STUDENT_PROVISIONING_FAILED')
    });
    const photoUploadFailed = failureStage === 'student photo upload';
    return res.status(error.code === 11000 ? 409 : photoUploadFailed ? 502 : 500).json({
      success: false,
      ...(photoUploadFailed ? { code: 'STUDENT_PHOTO_UPLOAD_FAILED' } : {}),
      message: error.code === 11000
        ? 'A student with these details already exists.'
        : photoUploadFailed
          ? 'Could not upload the student photo. Please try another image or retry.'
          : 'Could not create student account.'
    });
  }
};

const listSchoolStudents = async (req, res) => {
  try {
    if (!req.user.school) {
      return res.status(403).json({ success: false, message: 'You do not belong to a school.' });
    }

    const requestedPage = Number.parseInt(req.query.page, 10);
    const page = Number.isInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
    const pageSize = 50;
    const filter = { school: req.user.school, role: 'student' };
    const [students, total, active, inactive] = await Promise.all([
      User.find(filter)
        .select('fullName email studentId className profileImage isActive createdAt deactivatedAt')
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * pageSize)
        .limit(pageSize)
        .lean(),
      User.countDocuments(filter),
      User.countDocuments({ ...filter, isActive: { $ne: false } }),
      User.countDocuments({ ...filter, isActive: false })
    ]);

    return res.json({
      success: true,
      students,
      counts: { total, active, inactive },
      pagination: { page, pageSize, pages: Math.max(1, Math.ceil(total / pageSize)) }
    });
  } catch (error) {
    console.error('List school students failed.', {
      errorCode: safeErrorCode(error, 'STUDENT_LIST_FAILED')
    });
    return res.status(500).json({ success: false, message: 'Could not load student accounts.' });
  }
};

const deactivateStudent = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.studentId)) {
      return res.status(400).json({ success: false, message: 'Invalid student ID.' });
    }
    const student = await User.findOne({
      _id: req.params.studentId,
      school: req.user.school,
      role: 'student'
    });
    if (!student) return res.status(404).json({ success: false, message: 'Student not found in your school.' });
    student.isActive = false;
    student.deactivatedAt = new Date();
    await student.save();
    await AdministrativeAuditLog.create({
      action: 'student.deactivated',
      actor: req.user._id,
      school: req.user.school,
      details: { studentId: student.studentId, student: student._id },
      ipAddress: req.ip || ''
    });
    return res.json({ success: true, message: 'Student account deactivated. Its Student ID will not be recycled.' });
  } catch (error) {
    console.error('Deactivate student failed.');
    return res.status(500).json({ success: false, message: 'Could not deactivate student.' });
  }
};

const reactivateStudent = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.studentId)) {
      return res.status(400).json({ success: false, message: 'Invalid student ID.' });
    }
    const student = await User.findOne({
      _id: req.params.studentId,
      school: req.user.school,
      role: 'student'
    });
    if (!student) return res.status(404).json({ success: false, message: 'Student not found in your school.' });
    student.isActive = true;
    student.deactivatedAt = null;
    await student.save();
    await AdministrativeAuditLog.create({
      action: 'student.reactivated',
      actor: req.user._id,
      school: req.user.school,
      details: { studentId: student.studentId, student: student._id },
      ipAddress: req.ip || ''
    });
    return res.json({ success: true, message: 'Student account reactivated.' });
  } catch (error) {
    console.error('Reactivate student failed.', {
      errorCode: safeErrorCode(error, 'STUDENT_REACTIVATION_FAILED')
    });
    return res.status(500).json({ success: false, message: 'Could not reactivate student.' });
  }
};

module.exports = {
  registerSchool,
  redeemSubscription,
  createStudent,
  listSchoolStudents,
  deactivateStudent,
  reactivateStudent
};
