const upload = require('../middleware/uploadMiddleware');
const express = require('express');
const router = express.Router();

const {
  protect,
  schoolAdminOnly,
  feedPublisherOnly
} = require('../middleware/authMiddleware');

const {
  createPost,
  getFeed,
  setPostLike,
  addComment,
  deleteComment,
  deletePost,
  updateTeacherPermission
} = require('../controllers/feedController');

// View the school's feed
router.get('/', protect, getFeed);

// Publish a feed post
router.post(
  '/',
  protect,
  feedPublisherOnly,
  upload.array('images', 5),
  createPost
);

// Likes are idempotent so retries cannot create duplicate likes.
router.put('/:postId/like', protect, setPostLike);
router.delete('/:postId/like', protect, setPostLike);

// Comments are school-scoped; deletion is restricted to their author or a proprietor.
router.post('/:postId/comments', protect, addComment);
router.delete('/:postId/comments/:commentId', protect, deleteComment);

// Delete a feed post
router.delete('/:postId', protect, deletePost);

// Grant or revoke a teacher's posting permission
router.patch(
  '/teacher-permission/:teacherId',
  protect,
  schoolAdminOnly,
  updateTeacherPermission
);

module.exports = router;
