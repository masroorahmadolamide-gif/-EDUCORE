const express = require('express');
const router = express.Router();
const { protect, schoolAdminOnly } = require('../middleware/authMiddleware');
const academicController = require('../controllers/academicController');

router.get('/me/records', protect, academicController.studentAcademicRecords);

router.use(protect, schoolAdminOnly);
router.use((req, res, next) => {
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) req.body = {};
  next();
});

router.get('/sessions', academicController.listSessions);
router.post('/sessions', academicController.createSession);
router.patch('/sessions/:sessionId', academicController.updateSession);
router.post('/sessions/:sessionId/activate', academicController.activateSession);

router.get('/sessions/:sessionId/terms', academicController.listTerms);
router.post('/sessions/:sessionId/terms', academicController.createTerm);
router.patch('/terms/:termId', academicController.updateTerm);
router.post('/terms/:termId/activate', academicController.activateTerm);

router.get('/classes', academicController.listClasses);
router.post('/classes', academicController.createClass);
router.patch('/classes/:classId', academicController.updateClass);
router.post('/classes/:classId/arms', academicController.createArm);
router.patch('/arms/:armId', academicController.updateArm);

router.get('/subjects', academicController.listSubjects);
router.post('/subjects', academicController.createSubject);
router.patch('/subjects/:subjectId', academicController.updateSubject);
router.post('/classes/:classId/subjects/:subjectId', academicController.assignSubjectToClass);
router.delete('/classes/:classId/subjects/:subjectId', academicController.removeSubjectFromClass);

router.get('/teachers', academicController.listTeachers);
router.get('/teacher-assignments', academicController.listTeacherAssignments);
router.post('/teacher-assignments', academicController.createTeacherAssignment);
router.patch('/teacher-assignments/:assignmentId', academicController.updateTeacherAssignment);
router.delete('/teacher-assignments/:assignmentId', academicController.removeTeacherAssignment);

router.get('/students', academicController.listStudents);
router.get('/students/:studentId/placements', academicController.listStudentPlacements);
router.post('/students/:studentId/placements', academicController.placeStudent);

module.exports = router;
