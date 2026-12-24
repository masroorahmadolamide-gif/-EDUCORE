const mongoose = require('mongoose');
const AcademicSession = require('../models/AcademicSession');
const AcademicTerm = require('../models/AcademicTerm');
const AcademicClass = require('../models/AcademicClass');
const ClassArm = require('../models/ClassArm');
const AcademicSubject = require('../models/AcademicSubject');
const AcademicClassSubject = require('../models/AcademicClassSubject');
const TeacherAssignment = require('../models/TeacherAssignment');
const StudentAcademicPlacement = require('../models/StudentAcademicPlacement');
const User = require('../models/user');

const schoolId = req => req.user?.school;
const objectIdIsValid = value => mongoose.Types.ObjectId.isValid(value);
const normalizeKey = value => value.trim().toLocaleLowerCase();

const parseDate = value => {
  if (typeof value !== 'string' || !value.trim()) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

const readDateRange = (body, current = {}) => {
  const startDate = body.startDate === undefined ? current.startDate : parseDate(body.startDate);
  const endDate = body.endDate === undefined ? current.endDate : parseDate(body.endDate);
  if (!(startDate instanceof Date) || Number.isNaN(startDate.getTime()) ||
      !(endDate instanceof Date) || Number.isNaN(endDate.getTime())) {
    return { error: 'Enter valid start and end dates.' };
  }
  if (startDate > endDate) return { error: 'The end date must be on or after the start date.' };
  return { startDate, endDate };
};

const validText = (value, label, maxLength, { required = true } = {}) => {
  if (typeof value !== 'string') return required ? `${label} is required.` : null;
  const trimmed = value.trim();
  if (!trimmed && required) return `${label} is required.`;
  if (trimmed.length > maxLength) return `${label} must be ${maxLength} characters or fewer.`;
  return null;
};

const validId = (value, label) => (
  typeof value === 'string' && objectIdIsValid(value)
    ? null
    : `Choose a valid ${label}.`
);

const sendWriteError = (res, error, duplicateMessage, fallbackMessage) => {
  if (error?.code === 11000) {
    return res.status(409).json({ success: false, message: duplicateMessage });
  }
  if (error?.name === 'ValidationError' || error?.name === 'CastError') {
    return res.status(400).json({ success: false, message: 'The academic record contains invalid details.' });
  }
  console.error('Academic management write failed.', {
    errorCode: typeof error?.code === 'string' ? error.code : 'ACADEMIC_WRITE_FAILED'
  });
  return res.status(500).json({ success: false, message: fallbackMessage });
};

const findSchoolSession = (school, id) => AcademicSession.findOne({ _id: id, school });
const findSchoolClass = (school, id) => AcademicClass.findOne({ _id: id, school });

const listSessions = async (req, res) => {
  try {
    const sessions = await AcademicSession.find({ school: schoolId(req) })
      .sort({ startDate: -1, _id: -1 })
      .lean();
    return res.json({ success: true, sessions });
  } catch (error) {
    console.error('Academic sessions could not be loaded.');
    return res.status(500).json({ success: false, message: 'Could not load academic sessions.' });
  }
};

const createSession = async (req, res) => {
  const nameError = validText(req.body.name, 'Session name', 40);
  const dates = readDateRange(req.body);
  if (nameError || dates.error) {
    return res.status(400).json({ success: false, message: nameError || dates.error });
  }

  try {
    const session = await AcademicSession.create({
      school: schoolId(req),
      name: req.body.name.trim(),
      nameKey: normalizeKey(req.body.name),
      startDate: dates.startDate,
      endDate: dates.endDate,
      createdBy: req.user._id
    });
    return res.status(201).json({ success: true, message: 'Academic session created.', session });
  } catch (error) {
    return sendWriteError(res, error, 'A session with that name already exists for your school.', 'Could not create the academic session.');
  }
};

const updateSession = async (req, res) => {
  if (!objectIdIsValid(req.params.sessionId)) {
    return res.status(400).json({ success: false, message: 'Invalid academic session ID.' });
  }
  try {
    const session = await findSchoolSession(schoolId(req), req.params.sessionId);
    if (!session) return res.status(404).json({ success: false, message: 'Academic session not found in your school.' });

    const name = req.body.name === undefined ? session.name : req.body.name;
    const nameError = validText(name, 'Session name', 40);
    const dates = readDateRange(req.body, session);
    if (nameError || dates.error) {
      return res.status(400).json({ success: false, message: nameError || dates.error });
    }
    const termOutsideRange = await AcademicTerm.exists({
      school: schoolId(req),
      academicSession: session._id,
      $or: [
        { startDate: { $lt: dates.startDate } },
        { endDate: { $gt: dates.endDate } }
      ]
    });
    if (termOutsideRange) {
      return res.status(409).json({ success: false, message: 'Adjust the term dates before shortening this session.' });
    }

    session.name = name.trim();
    session.nameKey = normalizeKey(name);
    session.startDate = dates.startDate;
    session.endDate = dates.endDate;
    await session.save();
    return res.json({ success: true, message: 'Academic session updated.', session });
  } catch (error) {
    return sendWriteError(res, error, 'A session with that name already exists for your school.', 'Could not update the academic session.');
  }
};

const activateSession = async (req, res) => {
  if (!objectIdIsValid(req.params.sessionId)) {
    return res.status(400).json({ success: false, message: 'Invalid academic session ID.' });
  }
  const school = schoolId(req);
  try {
    const session = await findSchoolSession(school, req.params.sessionId);
    if (!session) return res.status(404).json({ success: false, message: 'Academic session not found in your school.' });

    const mongoSession = await mongoose.startSession();
    try {
      await mongoSession.withTransaction(async () => {
        await AcademicSession.updateMany(
          { school, _id: { $ne: session._id }, isActive: true },
          { $set: { isActive: false } },
          { session: mongoSession }
        );
        await AcademicTerm.updateMany(
          { school, academicSession: { $ne: session._id }, isActive: true },
          { $set: { isActive: false } },
          { session: mongoSession }
        );
        await AcademicSession.updateOne(
          { _id: session._id, school },
          { $set: { isActive: true } },
          { session: mongoSession }
        );
      });
    } finally {
      await mongoSession.endSession();
    }
    const activeSession = await findSchoolSession(school, session._id);
    return res.json({ success: true, message: `${activeSession.name} is now the active academic session.`, session: activeSession });
  } catch (error) {
    return sendWriteError(res, error, 'Another session was activated at the same time. Refresh and try again.', 'Could not activate the academic session.');
  }
};

const listTerms = async (req, res) => {
  if (!objectIdIsValid(req.params.sessionId)) {
    return res.status(400).json({ success: false, message: 'Invalid academic session ID.' });
  }
  try {
    const session = await findSchoolSession(schoolId(req), req.params.sessionId);
    if (!session) return res.status(404).json({ success: false, message: 'Academic session not found in your school.' });
    const terms = await AcademicTerm.find({ school: schoolId(req), academicSession: session._id })
      .sort({ startDate: 1, _id: 1 })
      .lean();
    return res.json({ success: true, terms });
  } catch (error) {
    console.error('Academic terms could not be loaded.');
    return res.status(500).json({ success: false, message: 'Could not load terms for this session.' });
  }
};

const createTerm = async (req, res) => {
  if (!objectIdIsValid(req.params.sessionId)) {
    return res.status(400).json({ success: false, message: 'Invalid academic session ID.' });
  }
  const nameError = validText(req.body.name, 'Term name', 60);
  const dates = readDateRange(req.body);
  if (nameError || dates.error) {
    return res.status(400).json({ success: false, message: nameError || dates.error });
  }

  try {
    const session = await findSchoolSession(schoolId(req), req.params.sessionId);
    if (!session) return res.status(404).json({ success: false, message: 'Academic session not found in your school.' });
    if (dates.startDate < session.startDate || dates.endDate > session.endDate) {
      return res.status(400).json({ success: false, message: 'Term dates must fall inside the academic session dates.' });
    }
    const term = await AcademicTerm.create({
      school: schoolId(req),
      academicSession: session._id,
      name: req.body.name.trim(),
      nameKey: normalizeKey(req.body.name),
      startDate: dates.startDate,
      endDate: dates.endDate,
      createdBy: req.user._id
    });
    return res.status(201).json({ success: true, message: 'Term created.', term });
  } catch (error) {
    return sendWriteError(res, error, 'A term with that name already exists in this session.', 'Could not create the term.');
  }
};

const updateTerm = async (req, res) => {
  if (!objectIdIsValid(req.params.termId)) {
    return res.status(400).json({ success: false, message: 'Invalid term ID.' });
  }
  try {
    const term = await AcademicTerm.findOne({ _id: req.params.termId, school: schoolId(req) });
    if (!term) return res.status(404).json({ success: false, message: 'Term not found in your school.' });
    const session = await findSchoolSession(schoolId(req), term.academicSession);
    if (!session) return res.status(404).json({ success: false, message: 'The term session was not found in your school.' });

    const name = req.body.name === undefined ? term.name : req.body.name;
    const nameError = validText(name, 'Term name', 60);
    const dates = readDateRange(req.body, term);
    if (nameError || dates.error) return res.status(400).json({ success: false, message: nameError || dates.error });
    if (dates.startDate < session.startDate || dates.endDate > session.endDate) {
      return res.status(400).json({ success: false, message: 'Term dates must fall inside the academic session dates.' });
    }

    term.name = name.trim();
    term.nameKey = normalizeKey(name);
    term.startDate = dates.startDate;
    term.endDate = dates.endDate;
    await term.save();
    return res.json({ success: true, message: 'Term updated.', term });
  } catch (error) {
    return sendWriteError(res, error, 'A term with that name already exists in this session.', 'Could not update the term.');
  }
};

const activateTerm = async (req, res) => {
  if (!objectIdIsValid(req.params.termId)) {
    return res.status(400).json({ success: false, message: 'Invalid term ID.' });
  }
  const school = schoolId(req);
  try {
    const term = await AcademicTerm.findOne({ _id: req.params.termId, school });
    if (!term) return res.status(404).json({ success: false, message: 'Term not found in your school.' });
    const activeSession = await AcademicSession.findOne({
      _id: term.academicSession,
      school,
      isActive: true
    });
    if (!activeSession) {
      return res.status(409).json({ success: false, message: 'Activate this term’s academic session first.' });
    }

    const mongoSession = await mongoose.startSession();
    try {
      await mongoSession.withTransaction(async () => {
        await AcademicTerm.updateMany(
          { school, _id: { $ne: term._id }, isActive: true },
          { $set: { isActive: false } },
          { session: mongoSession }
        );
        await AcademicTerm.updateOne(
          { _id: term._id, school, academicSession: activeSession._id },
          { $set: { isActive: true } },
          { session: mongoSession }
        );
      });
    } finally {
      await mongoSession.endSession();
    }
    const updated = await AcademicTerm.findOne({ _id: term._id, school });
    return res.json({ success: true, message: `${updated.name} is now the active term.`, term: updated });
  } catch (error) {
    return sendWriteError(res, error, 'Another term was activated at the same time. Refresh and try again.', 'Could not activate the term.');
  }
};

const listClasses = async (req, res) => {
  const school = schoolId(req);
  let session = null;
  try {
    if (req.query.sessionId) {
      if (!objectIdIsValid(req.query.sessionId)) {
        return res.status(400).json({ success: false, message: 'Invalid academic session ID.' });
      }
      session = await findSchoolSession(school, req.query.sessionId);
      if (!session) return res.status(404).json({ success: false, message: 'Academic session not found in your school.' });
    } else {
      session = await AcademicSession.findOne({ school, isActive: true });
    }

    const classes = await AcademicClass.find({ school })
      .sort({ sortOrder: 1, nameKey: 1 })
      .lean();
    const classIds = classes.map(item => item._id);
    const [arms, counts] = await Promise.all([
      ClassArm.find({ school, academicClass: { $in: classIds } })
        .sort({ nameKey: 1 })
        .lean(),
      session && classIds.length
        ? StudentAcademicPlacement.aggregate([
          {
            $match: {
              school: new mongoose.Types.ObjectId(String(school)),
              academicSession: new mongoose.Types.ObjectId(String(session._id)),
              isCurrent: true
            }
          },
          { $group: { _id: '$academicClass', studentCount: { $sum: 1 } } }
        ])
        : Promise.resolve([])
    ]);
    const armsByClass = new Map();
    for (const arm of arms) {
      const key = String(arm.academicClass);
      if (!armsByClass.has(key)) armsByClass.set(key, []);
      armsByClass.get(key).push(arm);
    }
    const countsByClass = new Map(counts.map(item => [String(item._id), item.studentCount]));
    return res.json({
      success: true,
      session: session || null,
      classes: classes.map(item => ({
        ...item,
        arms: armsByClass.get(String(item._id)) || [],
        studentCount: countsByClass.get(String(item._id)) || 0
      }))
    });
  } catch (error) {
    console.error('Academic classes could not be loaded.');
    return res.status(500).json({ success: false, message: 'Could not load classes and arms.' });
  }
};

const createClass = async (req, res) => {
  const nameError = validText(req.body.name, 'Class name', 80);
  const levelError = req.body.level === undefined ? null : validText(req.body.level, 'School level', 80, { required: false });
  const sortOrder = req.body.sortOrder === undefined || req.body.sortOrder === '' ? 0 : Number(req.body.sortOrder);
  if (nameError || levelError || !Number.isFinite(sortOrder) || sortOrder < 0 || sortOrder > 10000) {
    return res.status(400).json({ success: false, message: nameError || levelError || 'Enter a valid class order.' });
  }
  try {
    const academicClass = await AcademicClass.create({
      school: schoolId(req),
      name: req.body.name.trim(),
      nameKey: normalizeKey(req.body.name),
      level: typeof req.body.level === 'string' ? req.body.level.trim() : '',
      sortOrder,
      createdBy: req.user._id
    });
    return res.status(201).json({ success: true, message: 'Class created.', academicClass });
  } catch (error) {
    return sendWriteError(res, error, 'A class with that name already exists in your school.', 'Could not create the class.');
  }
};

const updateClass = async (req, res) => {
  if (!objectIdIsValid(req.params.classId)) return res.status(400).json({ success: false, message: 'Invalid class ID.' });
  try {
    const academicClass = await findSchoolClass(schoolId(req), req.params.classId);
    if (!academicClass) return res.status(404).json({ success: false, message: 'Class not found in your school.' });
    const name = req.body.name === undefined ? academicClass.name : req.body.name;
    const level = req.body.level === undefined ? academicClass.level : req.body.level;
    const sortOrder = req.body.sortOrder === undefined ? academicClass.sortOrder : Number(req.body.sortOrder);
    const nameError = validText(name, 'Class name', 80);
    const levelError = validText(level, 'School level', 80, { required: false });
    if (nameError || levelError || !Number.isFinite(sortOrder) || sortOrder < 0 || sortOrder > 10000) {
      return res.status(400).json({ success: false, message: nameError || levelError || 'Enter a valid class order.' });
    }
    if (req.body.isActive !== undefined && typeof req.body.isActive !== 'boolean') {
      return res.status(400).json({ success: false, message: 'Class status must be active or inactive.' });
    }
    academicClass.name = name.trim();
    academicClass.nameKey = normalizeKey(name);
    academicClass.level = level.trim();
    academicClass.sortOrder = sortOrder;
    if (req.body.isActive !== undefined) academicClass.isActive = req.body.isActive;
    await academicClass.save();
    return res.json({ success: true, message: 'Class updated.', academicClass });
  } catch (error) {
    return sendWriteError(res, error, 'A class with that name already exists in your school.', 'Could not update the class.');
  }
};

const createArm = async (req, res) => {
  if (!objectIdIsValid(req.params.classId)) return res.status(400).json({ success: false, message: 'Invalid class ID.' });
  const nameError = validText(req.body.name, 'Arm name', 40);
  if (nameError) return res.status(400).json({ success: false, message: nameError });
  try {
    const academicClass = await findSchoolClass(schoolId(req), req.params.classId);
    if (!academicClass || !academicClass.isActive) {
      return res.status(404).json({ success: false, message: 'Active class not found in your school.' });
    }
    const arm = await ClassArm.create({
      school: schoolId(req),
      academicClass: academicClass._id,
      name: req.body.name.trim(),
      nameKey: normalizeKey(req.body.name),
      createdBy: req.user._id
    });
    return res.status(201).json({ success: true, message: 'Class arm created.', arm });
  } catch (error) {
    return sendWriteError(res, error, 'That arm already exists for this class.', 'Could not create the class arm.');
  }
};

const updateArm = async (req, res) => {
  if (!objectIdIsValid(req.params.armId)) return res.status(400).json({ success: false, message: 'Invalid arm ID.' });
  try {
    const arm = await ClassArm.findOne({ _id: req.params.armId, school: schoolId(req) });
    if (!arm) return res.status(404).json({ success: false, message: 'Class arm not found in your school.' });
    const name = req.body.name === undefined ? arm.name : req.body.name;
    const nameError = validText(name, 'Arm name', 40);
    if (nameError) return res.status(400).json({ success: false, message: nameError });
    if (req.body.isActive !== undefined && typeof req.body.isActive !== 'boolean') {
      return res.status(400).json({ success: false, message: 'Arm status must be active or inactive.' });
    }
    arm.name = name.trim();
    arm.nameKey = normalizeKey(name);
    if (req.body.isActive !== undefined) arm.isActive = req.body.isActive;
    await arm.save();
    return res.json({ success: true, message: 'Class arm updated.', arm });
  } catch (error) {
    return sendWriteError(res, error, 'That arm already exists for this class.', 'Could not update the class arm.');
  }
};

const listSubjects = async (req, res) => {
  try {
    const [subjects, assignments] = await Promise.all([
      AcademicSubject.find({ school: schoolId(req) }).sort({ nameKey: 1 }).lean(),
      AcademicClassSubject.find({ school: schoolId(req) })
        .populate({ path: 'academicClass', select: 'name isActive', match: { school: schoolId(req) } })
        .populate({ path: 'subject', select: 'name code isActive', match: { school: schoolId(req) } })
        .sort({ createdAt: -1 })
        .lean()
    ]);
    return res.json({
      success: true,
      subjects,
      assignments: assignments.filter(item => item.academicClass && item.subject)
    });
  } catch (error) {
    console.error('Academic subjects could not be loaded.');
    return res.status(500).json({ success: false, message: 'Could not load subjects.' });
  }
};

const createSubject = async (req, res) => {
  const nameError = validText(req.body.name, 'Subject name', 100);
  const codeError = validText(req.body.code, 'Subject code', 24);
  if (nameError || codeError) return res.status(400).json({ success: false, message: nameError || codeError });
  try {
    const subject = await AcademicSubject.create({
      school: schoolId(req),
      name: req.body.name.trim(),
      nameKey: normalizeKey(req.body.name),
      code: req.body.code.trim().toUpperCase(),
      codeKey: req.body.code.trim().toUpperCase(),
      createdBy: req.user._id
    });
    return res.status(201).json({ success: true, message: 'Subject created.', subject });
  } catch (error) {
    return sendWriteError(res, error, 'A subject with that name or code already exists in your school.', 'Could not create the subject.');
  }
};

const updateSubject = async (req, res) => {
  if (!objectIdIsValid(req.params.subjectId)) return res.status(400).json({ success: false, message: 'Invalid subject ID.' });
  try {
    const subject = await AcademicSubject.findOne({ _id: req.params.subjectId, school: schoolId(req) });
    if (!subject) return res.status(404).json({ success: false, message: 'Subject not found in your school.' });
    const name = req.body.name === undefined ? subject.name : req.body.name;
    const code = req.body.code === undefined ? subject.code : req.body.code;
    const nameError = validText(name, 'Subject name', 100);
    const codeError = validText(code, 'Subject code', 24);
    if (nameError || codeError) return res.status(400).json({ success: false, message: nameError || codeError });
    subject.name = name.trim();
    subject.nameKey = normalizeKey(name);
    subject.code = code.trim().toUpperCase();
    subject.codeKey = code.trim().toUpperCase();
    await subject.save();
    return res.json({ success: true, message: 'Subject updated.', subject });
  } catch (error) {
    return sendWriteError(res, error, 'A subject with that name or code already exists in your school.', 'Could not update the subject.');
  }
};

const assignSubjectToClass = async (req, res) => {
  if (!objectIdIsValid(req.params.classId) || !objectIdIsValid(req.params.subjectId)) {
    return res.status(400).json({ success: false, message: 'Choose a valid class and subject.' });
  }
  const school = schoolId(req);
  try {
    const [academicClass, subject] = await Promise.all([
      AcademicClass.findOne({ _id: req.params.classId, school, isActive: true }),
      AcademicSubject.findOne({ _id: req.params.subjectId, school, isActive: true })
    ]);
    if (!academicClass) return res.status(404).json({ success: false, message: 'Active class not found in your school.' });
    if (!subject) return res.status(404).json({ success: false, message: 'Active subject not found in your school.' });
    const existing = await AcademicClassSubject.findOne({
      school,
      academicClass: academicClass._id,
      subject: subject._id
    });
    if (existing?.isActive) return res.status(409).json({ success: false, message: 'This subject is already assigned to the class.' });
    if (existing) {
      existing.isActive = true;
      existing.removedAt = null;
      existing.assignedBy = req.user._id;
      await existing.save();
      return res.json({ success: true, message: 'Subject assigned to class.', assignment: existing });
    }
    const assignment = await AcademicClassSubject.create({
      school,
      academicClass: academicClass._id,
      subject: subject._id,
      assignedBy: req.user._id
    });
    return res.status(201).json({ success: true, message: 'Subject assigned to class.', assignment });
  } catch (error) {
    return sendWriteError(res, error, 'This subject is already assigned to the class.', 'Could not assign the subject to the class.');
  }
};

const removeSubjectFromClass = async (req, res) => {
  if (!objectIdIsValid(req.params.classId) || !objectIdIsValid(req.params.subjectId)) {
    return res.status(400).json({ success: false, message: 'Choose a valid class and subject.' });
  }
  try {
    const assignment = await AcademicClassSubject.findOneAndUpdate(
      {
        school: schoolId(req),
        academicClass: req.params.classId,
        subject: req.params.subjectId,
        isActive: true
      },
      { $set: { isActive: false, removedAt: new Date() } },
      { new: true }
    );
    if (!assignment) return res.status(404).json({ success: false, message: 'Active subject assignment not found.' });
    return res.json({ success: true, message: 'Subject removed from the class. Its academic history is retained.' });
  } catch (error) {
    console.error('Subject assignment could not be removed.');
    return res.status(500).json({ success: false, message: 'Could not remove the subject from the class.' });
  }
};

const listTeachers = async (req, res) => {
  try {
    const teachers = await User.find({
      school: schoolId(req),
      role: 'teacher',
      isActive: { $ne: false }
    })
      .select('fullName email teacherId')
      .sort({ fullName: 1, _id: 1 })
      .limit(500)
      .lean();
    return res.json({ success: true, teachers });
  } catch (error) {
    console.error('School teachers could not be loaded.');
    return res.status(500).json({ success: false, message: 'Could not load teachers.' });
  }
};

const readTeacherAssignment = async (req, body, current = null) => {
  const school = schoolId(req);
  const teacherId = body.teacherId === undefined ? String(current?.teacher || '') : body.teacherId;
  const sessionId = body.sessionId === undefined ? String(current?.academicSession || '') : body.sessionId;
  const classId = body.classId === undefined ? String(current?.academicClass || '') : body.classId;
  const subjectId = body.subjectId === undefined
    ? (current?.subject ? String(current.subject) : '')
    : body.subjectId;
  const errors = [
    validId(teacherId, 'teacher'),
    validId(sessionId, 'academic session'),
    validId(classId, 'class'),
    subjectId ? validId(subjectId, 'subject') : null
  ].filter(Boolean);
  if (errors.length) return { error: errors[0] };

  const [teacher, session, academicClass, subject] = await Promise.all([
    User.findOne({ _id: teacherId, school, role: 'teacher', isActive: { $ne: false } }).select('_id fullName email teacherId'),
    AcademicSession.findOne({ _id: sessionId, school }),
    AcademicClass.findOne({ _id: classId, school, isActive: true }),
    subjectId ? AcademicSubject.findOne({ _id: subjectId, school, isActive: true }) : Promise.resolve(null)
  ]);
  if (!teacher) return { error: 'Choose an active teacher from your school.' };
  if (!session) return { error: 'Choose an academic session from your school.' };
  if (!academicClass) return { error: 'Choose an active class from your school.' };
  if (subjectId && !subject) return { error: 'Choose an active subject from your school.' };
  if (subject) {
    const subjectAssigned = await AcademicClassSubject.exists({
      school,
      academicClass: academicClass._id,
      subject: subject._id,
      isActive: true
    });
    if (!subjectAssigned) return { error: 'Assign this subject to the class before assigning a teacher.' };
  }
  return { teacher, session, academicClass, subject };
};

const listTeacherAssignments = async (req, res) => {
  try {
    const filter = { school: schoolId(req) };
    if (req.query.sessionId) {
      if (!objectIdIsValid(req.query.sessionId)) return res.status(400).json({ success: false, message: 'Invalid academic session ID.' });
      const session = await findSchoolSession(schoolId(req), req.query.sessionId);
      if (!session) return res.status(404).json({ success: false, message: 'Academic session not found in your school.' });
      filter.academicSession = session._id;
    }
    const assignments = await TeacherAssignment.find(filter)
      .populate({ path: 'teacher', select: 'fullName email teacherId', match: { school: schoolId(req), role: 'teacher' } })
      .populate({ path: 'academicSession', select: 'name isActive', match: { school: schoolId(req) } })
      .populate({ path: 'academicClass', select: 'name level isActive', match: { school: schoolId(req) } })
      .populate({ path: 'subject', select: 'name code isActive', match: { school: schoolId(req) } })
      .sort({ createdAt: -1 })
      .limit(500)
      .lean();
    return res.json({
      success: true,
      assignments: assignments.filter(item => item.teacher && item.academicSession && item.academicClass)
    });
  } catch (error) {
    console.error('Teacher assignments could not be loaded.');
    return res.status(500).json({ success: false, message: 'Could not load teacher assignments.' });
  }
};

const createTeacherAssignment = async (req, res) => {
  try {
    const values = await readTeacherAssignment(req, req.body);
    if (values.error) return res.status(400).json({ success: false, message: values.error });
    const assignment = await TeacherAssignment.create({
      school: schoolId(req),
      teacher: values.teacher._id,
      academicSession: values.session._id,
      academicClass: values.academicClass._id,
      subject: values.subject?._id || null,
      assignedBy: req.user._id
    });
    return res.status(201).json({ success: true, message: 'Teacher assignment created.', assignment });
  } catch (error) {
    return sendWriteError(res, error, 'This teacher already has that assignment for the selected session.', 'Could not create the teacher assignment.');
  }
};

const updateTeacherAssignment = async (req, res) => {
  if (!objectIdIsValid(req.params.assignmentId)) return res.status(400).json({ success: false, message: 'Invalid teacher assignment ID.' });
  try {
    const assignment = await TeacherAssignment.findOne({ _id: req.params.assignmentId, school: schoolId(req), isActive: true });
    if (!assignment) return res.status(404).json({ success: false, message: 'Active teacher assignment not found in your school.' });
    const values = await readTeacherAssignment(req, req.body, assignment);
    if (values.error) return res.status(400).json({ success: false, message: values.error });
    assignment.teacher = values.teacher._id;
    assignment.academicSession = values.session._id;
    assignment.academicClass = values.academicClass._id;
    assignment.subject = values.subject?._id || null;
    await assignment.save();
    return res.json({ success: true, message: 'Teacher assignment updated.', assignment });
  } catch (error) {
    return sendWriteError(res, error, 'This teacher already has that assignment for the selected session.', 'Could not update the teacher assignment.');
  }
};

const removeTeacherAssignment = async (req, res) => {
  if (!objectIdIsValid(req.params.assignmentId)) return res.status(400).json({ success: false, message: 'Invalid teacher assignment ID.' });
  try {
    const assignment = await TeacherAssignment.findOneAndUpdate(
      { _id: req.params.assignmentId, school: schoolId(req), isActive: true },
      { $set: { isActive: false, removedAt: new Date() } },
      { new: true }
    );
    if (!assignment) return res.status(404).json({ success: false, message: 'Active teacher assignment not found in your school.' });
    return res.json({ success: true, message: 'Teacher assignment removed.' });
  } catch (error) {
    console.error('Teacher assignment could not be removed.');
    return res.status(500).json({ success: false, message: 'Could not remove the teacher assignment.' });
  }
};

const listStudents = async (req, res) => {
  const school = schoolId(req);
  const requestedPage = Number.parseInt(req.query.page, 10);
  const requestedLimit = Number.parseInt(req.query.limit, 10);
  const page = Number.isInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
  const limit = Number.isInteger(requestedLimit) && requestedLimit > 0 ? Math.min(requestedLimit, 100) : 50;
  let session = null;
  try {
    if (req.query.sessionId) {
      if (!objectIdIsValid(req.query.sessionId)) return res.status(400).json({ success: false, message: 'Invalid academic session ID.' });
      session = await findSchoolSession(school, req.query.sessionId);
      if (!session) return res.status(404).json({ success: false, message: 'Academic session not found in your school.' });
    } else {
      session = await AcademicSession.findOne({ school, isActive: true });
    }

    const filter = { school, role: 'student' };
    const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 80) : '';
    if (search) {
      const escapedSearch = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const expression = new RegExp(escapedSearch, 'i');
      filter.$or = [{ fullName: expression }, { studentId: expression }, { email: expression }];
    }
    const [students, total] = await Promise.all([
      User.find(filter)
        .select('fullName email studentId className profileImage isActive createdAt')
        .sort({ fullName: 1, _id: 1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      User.countDocuments(filter)
    ]);
    let placements = [];
    if (session && students.length) {
      placements = await StudentAcademicPlacement.find({
        school,
        student: { $in: students.map(student => student._id) },
        academicSession: session._id,
        isCurrent: true
      })
        .populate({ path: 'academicClass', select: 'name level', match: { school } })
        .populate({ path: 'arm', select: 'name', match: { school } })
        .lean();
    }
    const placementByStudent = new Map(placements.map(item => [String(item.student), item]));
    return res.json({
      success: true,
      students: students.map(student => ({
        ...student,
        currentPlacement: placementByStudent.get(String(student._id)) || null
      })),
      session: session || null,
      pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) }
    });
  } catch (error) {
    console.error('Academic student placements could not be loaded.');
    return res.status(500).json({ success: false, message: 'Could not load students for academic placement.' });
  }
};

const listStudentPlacements = async (req, res) => {
  if (!objectIdIsValid(req.params.studentId)) return res.status(400).json({ success: false, message: 'Invalid student ID.' });
  try {
    const student = await User.findOne({ _id: req.params.studentId, school: schoolId(req), role: 'student' })
      .select('fullName studentId');
    if (!student) return res.status(404).json({ success: false, message: 'Student not found in your school.' });
    const placements = await StudentAcademicPlacement.find({ school: schoolId(req), student: student._id })
      .populate({ path: 'academicSession', select: 'name startDate endDate isActive', match: { school: schoolId(req) } })
      .populate({ path: 'academicClass', select: 'name level', match: { school: schoolId(req) } })
      .populate({ path: 'arm', select: 'name', match: { school: schoolId(req) } })
      .sort({ startedAt: -1, _id: -1 })
      .lean();
    return res.json({
      success: true,
      student: { id: student._id, fullName: student.fullName, studentId: student.studentId },
      placements: placements.filter(item => item.academicSession && item.academicClass)
    });
  } catch (error) {
    console.error('Student academic history could not be loaded.');
    return res.status(500).json({ success: false, message: 'Could not load this student’s academic history.' });
  }
};

const placeStudent = async (req, res) => {
  if (!objectIdIsValid(req.params.studentId)) return res.status(400).json({ success: false, message: 'Invalid student ID.' });
  const errors = [
    validId(req.body.sessionId, 'academic session'),
    validId(req.body.classId, 'class'),
    req.body.armId ? validId(req.body.armId, 'class arm') : null
  ].filter(Boolean);
  if (errors.length) return res.status(400).json({ success: false, message: errors[0] });

  const school = schoolId(req);
  try {
    const [student, session, academicClass] = await Promise.all([
      User.findOne({ _id: req.params.studentId, school, role: 'student', isActive: { $ne: false } }),
      AcademicSession.findOne({ _id: req.body.sessionId, school }),
      AcademicClass.findOne({ _id: req.body.classId, school, isActive: true })
    ]);
    if (!student) return res.status(404).json({ success: false, message: 'Active student not found in your school.' });
    if (!session) return res.status(404).json({ success: false, message: 'Academic session not found in your school.' });
    if (!academicClass) return res.status(404).json({ success: false, message: 'Active class not found in your school.' });

    let arm = null;
    if (req.body.armId) {
      arm = await ClassArm.findOne({
        _id: req.body.armId,
        school,
        academicClass: academicClass._id,
        isActive: true
      });
      if (!arm) return res.status(404).json({ success: false, message: 'Active arm not found for the selected class.' });
    }

    const current = await StudentAcademicPlacement.findOne({
      school,
      student: student._id,
      academicSession: session._id,
      isCurrent: true
    });
    if (current && String(current.academicClass) === String(academicClass._id) && String(current.arm || '') === String(arm?._id || '')) {
      return res.status(409).json({ success: false, message: 'This student already has that placement in the selected session.' });
    }

    let placement;
    const mongoSession = await mongoose.startSession();
    try {
      await mongoSession.withTransaction(async () => {
        const now = new Date();
        await StudentAcademicPlacement.updateMany(
          { school, student: student._id, academicSession: session._id, isCurrent: true },
          { $set: { isCurrent: false, status: 'promoted', endedAt: now } },
          { session: mongoSession }
        );
        [placement] = await StudentAcademicPlacement.create([{
          school,
          student: student._id,
          academicSession: session._id,
          academicClass: academicClass._id,
          arm: arm?._id || null,
          isCurrent: true,
          status: 'current',
          startedAt: now,
          createdBy: req.user._id
        }], { session: mongoSession });
        if (session.isActive) {
          const legacyClassName = `${academicClass.name}${arm ? ` · ${arm.name}` : ''}`;
          await User.updateOne(
            { _id: student._id, school, role: 'student' },
            { $set: { className: legacyClassName } },
            { session: mongoSession }
          );
        }
      });
    } finally {
      await mongoSession.endSession();
    }
    return res.status(current ? 200 : 201).json({
      success: true,
      message: current ? 'Student promoted. Previous placement history was retained.' : 'Student assigned to the class.',
      placement
    });
  } catch (error) {
    return sendWriteError(res, error, 'A current placement already exists for this student and session. Refresh the student record.', 'Could not save the student placement.');
  }
};

const studentAcademicRecords = async (req, res) => {
  if (req.user?.role !== 'student' || !req.user.school) {
    return res.status(403).json({ success: false, message: 'Student academic records are only available to the signed-in student.' });
  }
  try {
    const school = req.user.school;
    const session = await AcademicSession.findOne({ school, isActive: true }).lean();
    const term = session
      ? await AcademicTerm.findOne({ school, academicSession: session._id, isActive: true }).lean()
      : null;
    const placements = await StudentAcademicPlacement.find({
      school,
      student: req.user._id
    })
      .populate({ path: 'academicSession', select: 'name startDate endDate isActive', match: { school } })
      .populate({ path: 'academicClass', select: 'name level', match: { school } })
      .populate({ path: 'arm', select: 'name academicClass', match: { school } })
      .sort({ startedAt: -1, _id: -1 })
      .lean();
    const history = placements.filter(item => item.academicSession && item.academicClass);
    const placement = session
      ? history.find(item => String(item.academicSession._id) === String(session._id) && item.isCurrent) || null
      : null;
    if (placement?.arm && String(placement.arm.academicClass) !== String(placement.academicClass._id)) {
      placement.arm = null;
    }

    let subjects = [];
    let classTeachers = [];
    if (session && placement) {
      const academicClass = placement.academicClass._id;
      const [classSubjectLinks, teacherAssignments] = await Promise.all([
        AcademicClassSubject.find({ school, academicClass, isActive: true })
          .populate({ path: 'subject', select: 'name code isActive', match: { school, isActive: true } })
          .sort({ createdAt: 1, _id: 1 })
          .lean(),
        TeacherAssignment.find({
          school,
          academicSession: session._id,
          academicClass,
          isActive: true
        })
          .populate({
            path: 'teacher',
            select: 'fullName teacherId',
            match: { school, role: 'teacher', isActive: { $ne: false } }
          })
          .populate({ path: 'subject', select: 'name code isActive', match: { school, isActive: true } })
          .lean()
      ]);
      const assignments = teacherAssignments.filter(item => item.teacher);
      classTeachers = assignments.filter(item => !item.subject).map(item => item.teacher);
      subjects = classSubjectLinks
        .filter(item => item.subject)
        .map(item => ({
          ...item.subject,
          teachers: assignments
            .filter(assignment => (
              assignment.subject && String(assignment.subject._id) === String(item.subject._id)
            ))
            .map(assignment => assignment.teacher)
        }));
    }
    return res.json({
      success: true,
      session,
      term,
      placement,
      history,
      subjects,
      classTeachers
    });
  } catch (error) {
    console.error('Student academic summary could not be loaded.');
    return res.status(500).json({ success: false, message: 'Could not load your academic information.' });
  }
};

module.exports = {
  listSessions,
  createSession,
  updateSession,
  activateSession,
  listTerms,
  createTerm,
  updateTerm,
  activateTerm,
  listClasses,
  createClass,
  updateClass,
  createArm,
  updateArm,
  listSubjects,
  createSubject,
  updateSubject,
  assignSubjectToClass,
  removeSubjectFromClass,
  listTeachers,
  listTeacherAssignments,
  createTeacherAssignment,
  updateTeacherAssignment,
  removeTeacherAssignment,
  listStudents,
  listStudentPlacements,
  placeStudent,
  studentAcademicRecords
};
