
const crypto = require('crypto');
const SchoolInvitation = require('../models/SchoolInvitation');
const School = require('../models/School');

const safeErrorCode = error => (
  typeof error?.code === 'string' &&
  /^[a-z0-9_-]{1,40}$/i.test(error.code)
    ? error.code
    : 'INVITATION_GENERATION_FAILED'
);

const generateInvitation = async (req, res) => {
  try {
    const { allowedRole, maxUses, expiresInDays } = req.body;

    if (allowedRole !== 'teacher') {
      return res.status(400).json({
        success: false,
        message: 'School onboarding invitations are available for teachers only.'
      });
    }

    const uses = Number(maxUses ?? 1);
    const days = Number(expiresInDays ?? 7);

    if (
      !Number.isInteger(uses) || uses < 1 || uses > 500 ||
      !Number.isInteger(days) || days < 1 || days > 90
    ) {
      return res.status(400).json({
        success: false,
        message: 'Uses must be 1–500 and expiry must be 1–90 days.'
      });
    }

    const school = await School.findById(req.user.school);

    if (!school || !school.isActive) {
      return res.status(403).json({
        success: false,
        message: 'Your school is unavailable.'
      });
    }

    // Generate a random code and store only its hash.
    const code = crypto.randomBytes(32).toString('hex').toUpperCase();
    const codeHash = crypto
      .createHash('sha256')
      .update(code)
      .digest('hex');

    const expiresAt = new Date(
      Date.now() + days * 24 * 60 * 60 * 1000
    );

    await SchoolInvitation.create({
      school: school._id,
      codeHash,
      allowedRole,
      maxUses: uses,
      expiresAt,
      createdBy: req.user._id
    });

    return res.status(201).json({
      success: true,
      message: 'Invitation code generated successfully.',
      invitation: {
        code,
        allowedRole,
        maxUses: uses,
        expiresAt
      }
    });

  } catch (error) {
    console.error('Invitation generation failed.', {
      errorCode: safeErrorCode(error)
    });

    return res.status(500).json({
      success: false,
      message: 'Unable to generate invitation.'
    });
  }
};

module.exports = { generateInvitation };
