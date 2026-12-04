const crypto = require('crypto');
const mongoose = require('mongoose');
const School = require('../models/School');
const User = require('../models/user');
const RedeemCode = require('../models/RedeemCode');
const SubscriptionRedemption = require('../models/SubscriptionRedemption');
const AdministrativeAuditLog = require('../models/AdministrativeAuditLog');

const audit = (req, action, school, details = {}) =>
  AdministrativeAuditLog.create({
    action,
    actor: req.user._id,
    school: school || null,
    details,
    ipAddress: req.ip || ''
  });

const serializeSchool = school => ({
  _id: school._id,
  schoolName: school.schoolName,
  schoolCode: school.schoolCode,
  email: school.email,
  phone: school.phone,
  address: school.address,
  logo: school.logo,
  applicationStatus: school.applicationStatus || 'Approved',
  isActive: school.isActive,
  subscriptionStatus: school.subscriptionStatus || 'active',
  subscriptionExpiresAt: school.subscriptionExpiresAt || null,
  subscriptionStartedAt: school.subscriptionStartedAt || null,
  approvedAt: school.approvedAt || null,
  rejectedAt: school.rejectedAt || null,
  suspendedAt: school.suspendedAt || null,
  reviewNote: school.reviewNote || '',
  createdAt: school.createdAt,
  updatedAt: school.updatedAt
});

exports.listSchools = async (req, res) => {
  try {
    const [schools, administrators] = await Promise.all([
      School.find()
        .select('schoolName schoolCode email phone address logo applicationStatus isActive subscriptionStatus subscriptionExpiresAt subscriptionStartedAt approvedAt rejectedAt suspendedAt reviewNote createdAt updatedAt')
        .sort({ createdAt: -1 }),
      User.find({ role: 'school_admin' })
        .select('fullName email school isActive createdAt')
        .sort({ createdAt: -1 })
    ]);
    const adminsBySchool = new Map();
    for (const administrator of administrators) {
      const schoolId = String(administrator.school);
      if (!adminsBySchool.has(schoolId)) adminsBySchool.set(schoolId, []);
      adminsBySchool.get(schoolId).push({
        id: administrator._id,
        fullName: administrator.fullName,
        email: administrator.email,
        isActive: administrator.isActive,
        createdAt: administrator.createdAt
      });
    }
    const result = schools.map(school => ({
      ...serializeSchool(school),
      administrators: adminsBySchool.get(String(school._id)) || []
    }));
    return res.json({ success: true, count: result.length, schools: result });
  } catch (error) {
    console.error('List schools failed.');
    return res.status(500).json({ success: false, message: 'Could not load schools.' });
  }
};

exports.getOverview = async (req, res) => {
  try {
    const now = new Date();
    const [schoolStats, userStats, codeStats] = await Promise.all([
      School.aggregate([
        {
          $group: {
            _id: { $ifNull: ['$applicationStatus', 'Approved'] },
            count: { $sum: 1 }
          }
        }
      ]),
      User.aggregate([
        { $match: { role: { $in: ['school_admin', 'teacher', 'student'] } } },
        { $group: { _id: '$role', count: { $sum: 1 } } }
      ]),
      RedeemCode.aggregate([
        { $group: { _id: '$status', count: { $sum: 1 } } }
      ])
    ]);
    const subscriptionStats = await School.aggregate([
      {
        $group: {
          _id: {
            $switch: {
              branches: [
                { case: { $ne: [{ $ifNull: ['$applicationStatus', 'Approved'] }, 'Approved'] }, then: 'unavailable' },
                { case: { $eq: [{ $type: '$subscriptionStatus' }, 'missing'] }, then: 'active' },
                {
                  case: {
                    $and: [
                      { $eq: ['$subscriptionStatus', 'active'] },
                      { $ne: ['$subscriptionExpiresAt', null] },
                      { $lte: ['$subscriptionExpiresAt', now] }
                    ]
                  },
                  then: 'expired'
                }
              ],
              default: '$subscriptionStatus'
            }
          },
          count: { $sum: 1 }
        }
      }
    ]);
    const toMap = rows => Object.fromEntries(rows.map(row => [row._id, row.count]));
    return res.json({
      success: true,
      overview: {
        schools: {
          total: schoolStats.reduce((sum, item) => sum + item.count, 0),
          byApplicationStatus: toMap(schoolStats)
        },
        subscriptions: toMap(subscriptionStats),
        users: toMap(userStats),
        redeemCodes: toMap(codeStats)
      }
    });
  } catch (error) {
    console.error('Load platform overview failed.');
    return res.status(500).json({ success: false, message: 'Could not load platform statistics.' });
  }
};

exports.listUsers = async (req, res) => {
  try {
    const users = await User.find({
      role: { $in: ['school_admin', 'teacher', 'student'] }
    })
      .select('fullName email role school isActive createdAt studentId className')
      .populate('school', 'schoolName schoolCode')
      .sort({ createdAt: -1 })
      .limit(1000);
    return res.json({ success: true, count: users.length, users });
  } catch (error) {
    console.error('List platform users failed.');
    return res.status(500).json({ success: false, message: 'Could not load platform users.' });
  }
};

exports.setUserStatus = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.userId)) {
      return res.status(400).json({ success: false, message: 'Invalid user ID.' });
    }
    if (typeof req.body.isActive !== 'boolean') {
      return res.status(400).json({ success: false, message: 'isActive must be true or false.' });
    }
    const user = await User.findOne({
      _id: req.params.userId,
      role: { $in: ['school_admin', 'teacher', 'student'] }
    });
    if (!user) return res.status(404).json({ success: false, message: 'Platform user not found.' });
    user.isActive = req.body.isActive;
    await user.save();
    await audit(req, req.body.isActive ? 'user.reactivated' : 'user.deactivated', user.school, {
      user: user._id,
      role: user.role
    });
    return res.json({ success: true, message: 'User status updated.' });
  } catch (error) {
    console.error('Update platform user status failed.');
    return res.status(500).json({ success: false, message: 'Could not update user status.' });
  }
};

exports.setSubscription = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.schoolId)) {
      return res.status(400).json({ success: false, message: 'Invalid school ID.' });
    }
    const { status, expiresAt } = req.body;
    if (!['active', 'inactive', 'expired'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Choose active, inactive or expired status.' });
    }
    const expiry = expiresAt === null ? null : new Date(expiresAt);
    if (
      status === 'active' &&
      (!expiry || Number.isNaN(expiry.getTime()) || expiry <= new Date())
    ) {
      return res.status(400).json({ success: false, message: 'An active subscription requires a future expiry date.' });
    }
    const school = await School.findById(req.params.schoolId);
    if (!school) return res.status(404).json({ success: false, message: 'School not found.' });
    school.subscriptionStatus = status;
    school.subscriptionExpiresAt = expiry;
    if (status === 'active' && !school.subscriptionStartedAt) {
      school.subscriptionStartedAt = new Date();
    }
    await school.save();
    await audit(req, 'subscription.updated', school._id, {
      status,
      expiresAt: expiry
    });
    return res.json({
      success: true,
      message: 'Subscription status updated.',
      subscriptionStatus: status,
      subscriptionExpiresAt: expiry
    });
  } catch (error) {
    console.error('Update subscription failed.');
    return res.status(500).json({ success: false, message: 'Could not update subscription.' });
  }
};

exports.approveSchool = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.schoolId)) {
      return res.status(400).json({ success: false, message: 'Invalid school ID.' });
    }
    const school = await School.findById(req.params.schoolId);
    if (!school) return res.status(404).json({ success: false, message: 'School not found.' });
    school.applicationStatus = 'Approved';
    school.isActive = true;
    school.approvedAt = new Date();
    school.reviewedBy = req.user._id;
    school.reviewNote = typeof req.body.note === 'string' ? req.body.note.trim().slice(0, 1000) : '';
    await school.save();
    await audit(req, 'school.approved', school._id, { note: school.reviewNote });
    return res.json({ success: true, message: 'School approved successfully.', school: serializeSchool(school) });
  } catch (error) {
    console.error('Approve school failed.');
    return res.status(500).json({ success: false, message: 'Could not approve school.' });
  }
};

exports.rejectSchool = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.schoolId)) {
      return res.status(400).json({ success: false, message: 'Invalid school ID.' });
    }
    const school = await School.findById(req.params.schoolId);
    if (!school) return res.status(404).json({ success: false, message: 'School not found.' });
    school.applicationStatus = 'Rejected';
    school.isActive = false;
    school.rejectedAt = new Date();
    school.reviewedBy = req.user._id;
    school.reviewNote = typeof req.body.note === 'string' ? req.body.note.trim().slice(0, 1000) : '';
    await school.save();
    await audit(req, 'school.rejected', school._id, { note: school.reviewNote });
    return res.json({ success: true, message: 'School rejected.', school: serializeSchool(school) });
  } catch (error) {
    console.error('Reject school failed.');
    return res.status(500).json({ success: false, message: 'Could not reject school.' });
  }
};

exports.setSchoolSuspension = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.schoolId)) {
      return res.status(400).json({ success: false, message: 'Invalid school ID.' });
    }
    const school = await School.findById(req.params.schoolId);
    if (!school) return res.status(404).json({ success: false, message: 'School not found.' });
    if (typeof req.body.suspended !== 'boolean') {
      return res.status(400).json({ success: false, message: 'Suspended must be true or false.' });
    }
    if (
      (req.body.suspended && school.applicationStatus !== 'Approved') ||
      (!req.body.suspended && school.applicationStatus !== 'Suspended')
    ) {
      return res.status(409).json({
        success: false,
        message: req.body.suspended
          ? 'Only approved schools can be suspended.'
          : 'Only suspended schools can be reactivated.'
      });
    }
    school.applicationStatus = req.body.suspended ? 'Suspended' : 'Approved';
    school.isActive = !req.body.suspended;
    school.suspendedAt = req.body.suspended ? new Date() : null;
    school.reviewedBy = req.user._id;
    await school.save();
    await audit(req, req.body.suspended ? 'school.suspended' : 'school.reactivated', school._id);
    return res.json({ success: true, school: serializeSchool(school) });
  } catch (error) {
    console.error('Update school suspension failed.');
    return res.status(500).json({ success: false, message: 'Could not update school status.' });
  }
};

exports.generateRedeemCode = async (req, res) => {
  try {
    const schoolId = req.body.schoolId;
    if (!mongoose.Types.ObjectId.isValid(schoolId)) {
      return res.status(400).json({ success: false, message: 'Choose a school for this redeem code.' });
    }
    const duration = Number(req.body.durationDays);
    if (!Number.isInteger(duration) || duration < 1 || duration > 3650) {
      return res.status(400).json({ success: false, message: 'Duration must be a whole number from 1 to 3650 days.' });
    }
    const school = await School.findById(schoolId).select('_id schoolName');
    if (!school) return res.status(404).json({ success: false, message: 'School not found.' });
    const rawCode = `EDU-${crypto.randomBytes(18).toString('base64url').toUpperCase()}`;
    const codeHash = crypto.createHash('sha256').update(rawCode).digest('hex');
    const code = await RedeemCode.create({
      codeHash,
      school: school._id,
      durationDays: duration,
      createdBy: req.user._id,
      expiresAt: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000)
    });
    await audit(req, 'subscription.code.generated', school._id, { redeemCodeId: code._id, durationDays: duration });
    return res.status(201).json({
      success: true,
      code: rawCode,
      redeemCode: {
        id: code._id,
        school: { id: school._id, schoolName: school.schoolName },
        durationDays: duration,
        status: code.status,
        expiresAt: code.expiresAt,
        createdAt: code.createdAt
      }
    });
  } catch (error) {
    console.error('Generate redeem code failed.');
    return res.status(500).json({ success: false, message: 'Could not generate redeem code.' });
  }
};

exports.listRedeemCodes = async (req, res) => {
  try {
    const codes = await RedeemCode.find()
      .select('-codeHash')
      .populate('createdBy', 'fullName email')
      .populate('school', 'schoolName schoolCode')
      .populate('redeemedBySchool', 'schoolName schoolCode')
      .populate('redeemedByUser', 'fullName email')
      .sort({ createdAt: -1 })
      .limit(500);
    return res.json({ success: true, count: codes.length, codes });
  } catch (error) {
    console.error('List redeem codes failed.');
    return res.status(500).json({ success: false, message: 'Could not load redeem codes.' });
  }
};

exports.revokeRedeemCode = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.codeId)) {
      return res.status(400).json({ success: false, message: 'Invalid redeem code ID.' });
    }
    const code = await RedeemCode.findOne({ _id: req.params.codeId, status: 'unused' });
    if (!code) return res.status(404).json({ success: false, message: 'Unused redeem code not found.' });
    code.status = 'revoked';
    code.revokedAt = new Date();
    await code.save();
    await audit(req, 'subscription.code.revoked', code.redeemedBySchool, { redeemCodeId: code._id });
    return res.json({
      success: true,
      message: 'Redeem code revoked.',
      code: {
        id: code._id,
        status: code.status,
        revokedAt: code.revokedAt
      }
    });
  } catch (error) {
    console.error('Revoke redeem code failed.');
    return res.status(500).json({ success: false, message: 'Could not revoke redeem code.' });
  }
};

exports.listAuditLogs = async (req, res) => {
  try {
    const logs = await AdministrativeAuditLog.find()
      .populate('actor', 'fullName email role')
      .populate('school', 'schoolName schoolCode')
      .sort({ createdAt: -1 })
      .limit(500);
    return res.json({ success: true, count: logs.length, logs });
  } catch (error) {
    console.error('List audit logs failed.');
    return res.status(500).json({ success: false, message: 'Could not load audit logs.' });
  }
};
