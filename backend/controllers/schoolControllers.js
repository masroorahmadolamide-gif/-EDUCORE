
const School = require('../models/School');
const User = require('../models/user');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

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
      !schoolName ||
      !schoolCode ||
      !email ||
      !adminName ||
      !adminEmail ||
      !adminPassword
    ) {
      return res.status(400).json({
        success: false,
        message: 'Please fill in all required fields.'
      });
    }

    if (adminPassword.length < 8) {
      return res.status(400).json({
        success: false,
        message: 'Admin password must be at least 8 characters.'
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

    const school = await School.create({
      schoolName,
      schoolCode: normalizedCode,
      email: normalizedSchoolEmail,
      phone,
      address
    });

    const hashedPassword = await bcrypt.hash(adminPassword, 12);

    const admin = await User.create({
      fullName: adminName,
      email: normalizedAdminEmail,
      password: hashedPassword,
      role: 'school_admin',
      school: school._id
    });

    const token = jwt.sign(
      {
        id: admin._id,
        role: admin.role,
        school: school._id
      },
      process.env.JWT_SECRET,
      { expiresIn: '7d' }
    );

    return res.status(201).json({
      success: true,
      message: 'School registered successfully!',
      token,
      user: {
        id: admin._id,
        fullName: admin.fullName,
        email: admin.email,
        role: admin.role,
        school: school._id
      },
      school: {
        id: school._id,
        schoolName: school.schoolName,
        schoolCode: school.schoolCode
      }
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
