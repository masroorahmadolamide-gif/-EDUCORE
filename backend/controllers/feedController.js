
const FeedPost = require('../models/FeedPost');
const mongoose = require('mongoose');
const User = require('../models/user');
const cloudinary = require('../config/cloudinary');

const isValidObjectId = value => mongoose.Types.ObjectId.isValid(value);

const serializePost = (post, userId) => {
  const result = post.toObject();
  const likeIds = (result.likes || []).map(like =>
    String(like?._id || like)
  );

  delete result.likes;
  result.likesCount = new Set(likeIds).size;
  result.isLiked = likeIds.includes(String(userId));
  result.commentsCount = result.comments?.length || 0;

  return result;
};

// GET SCHOOL FEED
const getFeed = async (req, res) => {
  try {
    if (!req.user.school) {
      return res.status(403).json({
        success: false,
        message: 'You do not belong to a school.'
      });
    }

    const posts = await FeedPost.find({
      school: req.user.school,
      isDeleted: false
    })
      .populate('author', 'fullName profileImage role')
      .populate('comments.author', 'fullName profileImage role')
      .sort({ createdAt: -1 })
      .limit(50);

    return res.status(200).json({
      success: true,
      count: posts.length,
      posts: posts.map(post => serializePost(post, req.user._id))
    });

  } catch (error) {
    console.error('Get feed error:', error);

    return res.status(500).json({
      success: false,
      message: 'Could not load school feed.'
    });
  }
};

// CREATE FEED POST WITH CLOUDINARY IMAGES
const createPost = async (req, res) => {
  const uploadedPublicIds = [];
  let failureStage = 'feed post creation';

  try {
    const { content = '' } = req.body;

    if (!req.user.school) {
      return res.status(403).json({
        success: false,
        message: 'You do not belong to a school.'
      });
    }

    // Check posting permission
    const isAdmin = req.user.role === 'school_admin';

    const isAuthorizedTeacher =
      req.user.role === 'teacher' &&
      req.user.canPostToFeed === true;

    if (!isAdmin && !isAuthorizedTeacher) {
      return res.status(403).json({
        success: false,
        message: 'You are not authorized to publish feed posts.'
      });
    }

    if (typeof content !== 'string' || content.length > 5000) {
      return res.status(400).json({
        success: false,
        message: 'Invalid post content.'
      });
    }

    const files = req.files || [];

    if (files.length > 5) {
      return res.status(400).json({
        success: false,
        message: 'You can upload a maximum of 5 images.'
      });
    }

    const cleanContent = content.trim();

    if (!cleanContent && files.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Write something or attach an image.'
      });
    }

    const uploadedImages = [];

    // Upload each image to Cloudinary
    failureStage = 'feed image upload';
    for (const file of files) {
      const result = await new Promise((resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream(
          {
            folder: 'educore/feed',
            resource_type: 'image',
            timeout: 120000
          },
          (error, result) => {
            if (error) {
              reject(error);
            } else {
              resolve(result);
            }
          }
        );

        stream.end(file.buffer);
      });

      uploadedImages.push(result.secure_url);
      uploadedPublicIds.push(result.public_id);
    }

    // Save post to MongoDB
    failureStage = 'feed post persistence';
    const post = await FeedPost.create({
      school: req.user.school,
      author: req.user._id,
      content: cleanContent,
      images: uploadedImages
    });

    await post.populate([
      { path: 'author', select: 'fullName profileImage role' },
      { path: 'comments.author', select: 'fullName profileImage role' }
    ]);

    return res.status(201).json({
      success: true,
      message: 'Feed post published successfully.',
      post: serializePost(post, req.user._id)
    });

  } catch (error) {
    console.error('Create post failed.', {
      stage: failureStage,
      errorCode: typeof error?.code === 'string' ? error.code : 'FEED_POST_CREATION_FAILED'
    });

    // Remove uploaded images if post creation fails
    if (uploadedPublicIds.length > 0) {
      await Promise.allSettled(
        uploadedPublicIds.map(publicId =>
          cloudinary.uploader.destroy(publicId)
        )
      );
    }

    const imageUploadFailed = failureStage === 'feed image upload';
    return res.status(imageUploadFailed ? 502 : 500).json({
      success: false,
      ...(imageUploadFailed ? { code: 'FEED_IMAGE_UPLOAD_FAILED' } : {}),
      message: imageUploadFailed
        ? 'Could not upload the feed images. Please try again or remove the images.'
        : 'Could not publish feed post.'
    });
  }
};

// Set the authenticated member's like state idempotently.
const setPostLike = async (req, res) => {
  try {
    if (!req.user.school) {
      return res.status(403).json({
        success: false,
        message: 'You do not belong to a school.'
      });
    }

    if (!isValidObjectId(req.params.postId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid feed post ID.'
      });
    }

    const update = req.method === 'PUT'
      ? { $addToSet: { likes: req.user._id } }
      : { $pull: { likes: req.user._id } };

    const post = await FeedPost.findOneAndUpdate(
      {
        _id: req.params.postId,
        school: req.user.school,
        isDeleted: false
      },
      update,
      { returnDocument: 'after' }
    )
      .populate('author', 'fullName profileImage role')
      .populate('comments.author', 'fullName profileImage role');

    if (!post) {
      return res.status(404).json({
        success: false,
        message: 'Feed post not found.'
      });
    }

    return res.status(200).json({
      success: true,
      post: serializePost(post, req.user._id)
    });
  } catch (error) {
    console.error('Update feed like error:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Could not update the post like.'
    });
  }
};

const addComment = async (req, res) => {
  try {
    if (!req.user.school) {
      return res.status(403).json({
        success: false,
        message: 'You do not belong to a school.'
      });
    }

    if (!isValidObjectId(req.params.postId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid feed post ID.'
      });
    }

    const text = typeof req.body?.text === 'string'
      ? req.body.text.trim()
      : '';

    if (!text || text.length > 1000) {
      return res.status(400).json({
        success: false,
        message: 'Comments must contain 1 to 1000 characters.'
      });
    }

    const now = new Date();
    const commentId = new mongoose.Types.ObjectId();
    const post = await FeedPost.findOneAndUpdate(
      {
        _id: req.params.postId,
        school: req.user.school,
        isDeleted: false
      },
      {
        $push: {
          comments: {
            _id: commentId,
            author: req.user._id,
            text,
            createdAt: now,
            updatedAt: now
          }
        }
      },
      { returnDocument: 'after' }
    )
      .populate('author', 'fullName profileImage role')
      .populate('comments.author', 'fullName profileImage role');

    if (!post) {
      return res.status(404).json({
        success: false,
        message: 'Feed post not found.'
      });
    }

    const serializedPost = serializePost(post, req.user._id);
    const comment = serializedPost.comments.find(
      item => String(item._id) === String(commentId)
    );

    return res.status(201).json({
      success: true,
      comment,
      post: serializedPost
    });
  } catch (error) {
    console.error('Add feed comment error:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Could not add comment.'
    });
  }
};

const deleteComment = async (req, res) => {
  try {
    if (!req.user.school) {
      return res.status(403).json({
        success: false,
        message: 'You do not belong to a school.'
      });
    }

    if (
      !isValidObjectId(req.params.postId) ||
      !isValidObjectId(req.params.commentId)
    ) {
      return res.status(400).json({
        success: false,
        message: 'Invalid post or comment ID.'
      });
    }

    const isModerator = req.user.role === 'school_admin';
    const commentFilter = { _id: req.params.commentId };

    if (!isModerator) {
      commentFilter.author = req.user._id;
    }

    const post = await FeedPost.findOneAndUpdate(
      {
        _id: req.params.postId,
        school: req.user.school,
        isDeleted: false,
        comments: { $elemMatch: commentFilter }
      },
      { $pull: { comments: commentFilter } },
      { returnDocument: 'after' }
    )
      .populate('author', 'fullName profileImage role')
      .populate('comments.author', 'fullName profileImage role');

    if (!post) {
      const commentExists = await FeedPost.exists({
        _id: req.params.postId,
        school: req.user.school,
        isDeleted: false,
        'comments._id': req.params.commentId
      });

      if (commentExists) {
        return res.status(403).json({
          success: false,
          message: 'You can only delete your own comments.'
        });
      }

      return res.status(404).json({
        success: false,
        message: 'Feed post or comment not found.'
      });
    }

    return res.status(200).json({
      success: true,
      post: serializePost(post, req.user._id)
    });
  } catch (error) {
    console.error('Delete feed comment error:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Could not delete comment.'
    });
  }
};

// DELETE FEED POST
// ONLY THE SCHOOL PROPRIETOR CAN DELETE POSTS
const deletePost = async (req, res) => {
  try {
    if (
      req.user.role !== 'school_admin' ||
      !req.user.school
    ) {
      return res.status(403).json({
        success: false,
        message: 'Only the school proprietor can delete posts.'
      });
    }

    const post = await FeedPost.findOne({
      _id: req.params.postId,
      school: req.user.school,
      isDeleted: false
    });

    if (!post) {
      return res.status(404).json({
        success: false,
        message: 'Feed post not found.'
      });
    }

    // Delete associated Cloudinary images
    if (post.images && post.images.length > 0) {
      // Existing image URLs are stored in MongoDB.
      // Image cleanup can be added using stored Cloudinary public IDs.
    }

    post.isDeleted = true;
    await post.save();

    return res.status(200).json({
      success: true,
      message: 'Feed post deleted successfully.'
    });

  } catch (error) {
    console.error('Delete post error:', error);

    return res.status(500).json({
      success: false,
      message: 'Could not delete feed post.'
    });
  }
};

// GRANT OR REVOKE TEACHER POSTING PERMISSION
const updateTeacherPermission = async (req, res) => {
  try {
    const { canPostToFeed } = req.body;

    if (!req.user.school) {
      return res.status(403).json({
        success: false,
        message: 'You do not belong to a school.'
      });
    }

    if (typeof canPostToFeed !== 'boolean') {
      return res.status(400).json({
        success: false,
        message: 'Permission must be true or false.'
      });
    }

    const teacher = await User.findOne({
      _id: req.params.teacherId,
      school: req.user.school,
      role: 'teacher'
    });

    if (!teacher) {
      return res.status(404).json({
        success: false,
        message: 'Teacher not found in your school.'
      });
    }

    teacher.canPostToFeed = canPostToFeed;
    await teacher.save();

    return res.status(200).json({
      success: true,
      message: canPostToFeed
        ? 'Teacher can now publish feed posts.'
        : 'Teacher posting permission revoked.',
      teacher: {
        id: teacher._id,
        fullName: teacher.fullName,
        canPostToFeed: teacher.canPostToFeed
      }
    });

  } catch (error) {
    console.error('Update teacher permission error:', error);

    return res.status(500).json({
      success: false,
      message: 'Could not update teacher permission.'
    });
  }
};

module.exports = {
  createPost,
  getFeed,
  setPostLike,
  addComment,
  deleteComment,
  deletePost,
  updateTeacherPermission
};
