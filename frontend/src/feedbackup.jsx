
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState
} from 'react';
import API_BASE_URL from './api';
import './feed.css';

const API_URL = `${API_BASE_URL}/feed`;

async function readApiResponse(response, fallbackMessage) {
  let data = {};

  try {
    data = await response.json();
  } catch {
    // Retain fallback message if response is not JSON.
  }

  if (!response.ok) {
    throw new Error(data?.message || fallbackMessage);
  }

  return data;
}

/* =====================================
   PHOTO CAROUSEL
===================================== */

function FeedImageCarousel({ images = [], postId }) {
  const usableImages = Array.isArray(images)
    ? images.filter(image =>
        typeof image === 'string' && image.trim()
      )
    : [];

  const [activeIndex, setActiveIndex] = useState(0);
  const touchStartX = useRef(null);
  const imageCount = usableImages.length;

  useEffect(() => {
    setActiveIndex(current =>
      Math.min(current, Math.max(0, imageCount - 1))
    );
  }, [imageCount]);

  if (imageCount === 0) return null;

  const goTo = (index) => {
    setActiveIndex((index + imageCount) % imageCount);
  };

  const handleKeyDown = (event) => {
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      goTo(activeIndex - 1);
    }

    if (event.key === 'ArrowRight') {
      event.preventDefault();
      goTo(activeIndex + 1);
    }
  };

  const handleTouchStart = (event) => {
    touchStartX.current =
      event.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (event) => {
    if (touchStartX.current === null) return;

    const endX = event.changedTouches[0]?.clientX;

    if (typeof endX !== 'number') {
      touchStartX.current = null;
      return;
    }

    const distance = endX - touchStartX.current;
    touchStartX.current = null;

    if (Math.abs(distance) < 45 || imageCount < 2) return;

    goTo(distance < 0
      ? activeIndex + 1
      : activeIndex - 1
    );
  };

  return (
    <div
      className={`feed-carousel${
        imageCount > 1 ? ' feed-carousel-multiple' : ''
      }`}
      role="region"
      aria-roledescription={
        imageCount > 1 ? 'carousel' : 'image'
      }
      aria-label={`Post ${postId} photos`}
      tabIndex={imageCount > 1 ? 0 : undefined}
      onKeyDown={imageCount > 1 ? handleKeyDown : undefined}
      onTouchStart={imageCount > 1 ? handleTouchStart : undefined}
      onTouchEnd={imageCount > 1 ? handleTouchEnd : undefined}
    >
      <div className="feed-carousel-window">
        <div
          className="feed-carousel-track"
          style={{
            transform: `translateX(-${activeIndex * 100}%)`
          }}
        >
          {usableImages.map((image, index) => (
            <div
              className="feed-carousel-slide"
              key={`${postId}-${index}`}
            >
              <img
                src={image}
                alt={`Post photo ${index + 1} of ${imageCount}`}
                loading="lazy"
                draggable="false"
              />
            </div>
          ))}
        </div>
      </div>

      {imageCount > 1 && (
        <>
          <span
            className="feed-carousel-counter"
            aria-live="polite"
          >
            {activeIndex + 1} / {imageCount}
          </span>

          <button
            type="button"
            className="feed-carousel-arrow feed-carousel-previous"
            onClick={() => goTo(activeIndex - 1)}
            aria-label="Previous photo"
          >
            <span aria-hidden="true">‹</span>
          </button>

          <button
            type="button"
            className="feed-carousel-arrow feed-carousel-next"
            onClick={() => goTo(activeIndex + 1)}
            aria-label="Next photo"
          >
            <span aria-hidden="true">›</span>
          </button>

          <div
            className="feed-carousel-dots"
            aria-label="Choose a photo"
          >
            {usableImages.map((_, index) => (
              <button
                type="button"
                key={`${postId}-dot-${index}`}
                className={
                  index === activeIndex ? 'is-active' : ''
                }
                onClick={() => goTo(index)}
                aria-label={`Show photo ${index + 1}`}
                aria-current={
                  index === activeIndex ? 'true' : undefined
                }
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/* =====================================
   INDIVIDUAL FEED POST
===================================== */

function FeedPostCard({
  post,
  user,
  token,
  onPostUpdated,
  onDeletePost,
  onSessionExpired
}) {
  const [busyAction, setBusyAction] = useState('');
  const [textExpanded, setTextExpanded] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [localError, setLocalError] = useState('');
  const [localStatus, setLocalStatus] = useState('');

  const comments = Array.isArray(post.comments)
    ? post.comments
    : [];

  const likesCount = Number.isFinite(post.likesCount)
    ? post.likesCount
    : 0;

  const commentsCount = Number.isFinite(post.commentsCount)
    ? post.commentsCount
    : comments.length;

  const currentUserId = String(
    user?.id || user?._id || ''
  );

  /* API REQUEST */

  const requestPostUpdate = async (
    url,
    options,
    fallbackMessage
  ) => {
    const response = await fetch(url, {
      ...options,
      headers: {
        ...(options?.headers || {}),
        Authorization: `Bearer ${token}`
      }
    });

    if (response.status === 401) {
      onSessionExpired?.();

      throw new Error(
        'Your session has expired. Please log in again.'
      );
    }

    return readApiResponse(response, fallbackMessage);
  };

  /* LIKE AND UNLIKE */

  const handleLike = async () => {
    if (busyAction) return;

    const action = post.isLiked ? 'unlike' : 'like';

    setBusyAction(action);
    setLocalError('');
    setLocalStatus('');

    try {
      const data = await requestPostUpdate(
        `${API_URL}/${post._id}/like`,
        {
          method: post.isLiked ? 'DELETE' : 'PUT'
        },
        'Could not update this like.'
      );

      if (!data.post) {
        throw new Error(
          'The server returned an invalid post update.'
        );
      }

      onPostUpdated(data.post);

    } catch (error) {
      setLocalError(error.message);
    } finally {
      setBusyAction('');
    }
  };

  /* ADD COMMENT */

  const handleAddComment = async (event) => {
    event.preventDefault();

    const cleanText = commentText.trim();

    if (
      !cleanText ||
      cleanText.length > 1000 ||
      busyAction
    ) {
      return;
    }

    setBusyAction('comment');
    setLocalError('');
    setLocalStatus('');

    try {
      const data = await requestPostUpdate(
        `${API_URL}/${post._id}/comments`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            text: cleanText
          })
        },
        'Could not add your comment.'
      );

      if (!data.post) {
        throw new Error(
          'The server returned an invalid post update.'
        );
      }

      onPostUpdated(data.post);
      setCommentText('');
      setCommentsOpen(true);

    } catch (error) {
      setLocalError(error.message);
    } finally {
      setBusyAction('');
    }
  };

  /* DELETE COMMENT */

  const handleDeleteComment = async (commentId) => {
    if (busyAction) return;

    if (!window.confirm('Delete this comment?')) {
      return;
    }

    setBusyAction(`delete-comment-${commentId}`);
    setLocalError('');
    setLocalStatus('');

    try {
      const data = await requestPostUpdate(
        `${API_URL}/${post._id}/comments/${commentId}`,
        {
          method: 'DELETE'
        },
        'Could not delete this comment.'
      );

      if (!data.post) {
        throw new Error(
          'The server returned an invalid post update.'
        );
      }

      onPostUpdated(data.post);
      setLocalStatus('Comment deleted.');

    } catch (error) {
      setLocalError(error.message);
    } finally {
      setBusyAction('');
    }
  };

  /* SHARE DETAILS */

  const getShareDetails = () => {
    const shareUrl = new URL(window.location.href);

    shareUrl.hash = 'school-feed';

    const excerpt = (
      post.content ||
      'View this school announcement on EDUCORE.'
    )
      .trim()
      .slice(0, 180);

    return {
      url: shareUrl.toString(),
      text: `${post.author?.fullName || 'A school member'} shared an announcement: ${excerpt}`
    };
  };

  /* COPY LINK */

  const copyShareLink = async () => {
    const { url } = getShareDetails();

    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
      } else {
        const temporaryInput =
          document.createElement('textarea');

        temporaryInput.value = url;
        temporaryInput.setAttribute('readonly', '');

        temporaryInput.style.position = 'absolute';
        temporaryInput.style.left = '-9999px';

        document.body.appendChild(temporaryInput);
        temporaryInput.select();

        const copied = document.execCommand('copy');

        temporaryInput.remove();

        if (!copied) {
          throw new Error('Clipboard unavailable.');
        }
      }

      setLocalStatus(
        'School feed link copied. Recipients must sign in and belong to this school to view its posts.'
      );

      setShareOpen(false);

    } catch {
      setLocalError(
        'Could not copy the link. Please try again.'
      );
    }
  };

  /* WHATSAPP SHARE */

  const shareToWhatsApp = () => {
    const { url, text } = getShareDetails();

    const whatsappUrl =
      `https://wa.me/?text=${encodeURIComponent(
        `${text} ${url}`
      )}`;

    window.open(
      whatsappUrl,
      '_blank',
      'noopener,noreferrer'
    );

    setShareOpen(false);
  };

  /* NATIVE SHARE */

  const shareNatively = async () => {
    const { url, text } = getShareDetails();

    if (!navigator.share) {
      setLocalError(
        'Native sharing is unavailable. Use WhatsApp or Copy link.'
      );

      return;
    }

    try {
      await navigator.share({
        title: 'ADMC School announcement',
        text,
        url
      });

      setShareOpen(false);

    } catch (error) {
      if (error.name !== 'AbortError') {
        setLocalError(
          'Could not open the share menu.'
        );
      }
    }
  };

  /* POST DISPLAY */

  return (
    <article
      className="feed-post"
      id={`feed-post-${post._id}`}
    >
      <div className="feed-post-header">

        <div className="feed-avatar">
          {post.author?.fullName?.charAt(0).toUpperCase() || 'U'}
        </div>

        <div className="feed-author">
          <strong>
            {post.author?.fullName || 'School member'}
          </strong>

          <p>
            {post.author?.role === 'school_admin'
              ? 'School proprietor'
              : post.author?.role === 'teacher'
                ? 'Teacher'
                : 'Student'}
            {' · '}
            {post.createdAt
              ? new Date(post.createdAt).toLocaleString()
              : 'Just now'}
          </p>
        </div>

        {user?.role === 'school_admin' && (
          <button
            type="button"
            className="feed-delete"
            onClick={() => onDeletePost(post._id)}
          >
            Delete
          </button>
        )}

      </div>

      {/* POST TEXT */}
      {/* POST PHOTO CAROUSEL */}

      {post.images?.length > 0 && (
        <FeedImageCarousel
          images={post.images}
          postId={post._id}
        />
      )}

      {/* POST TEXT */}

      {post.content && (
        <div className="feed-post-content-wrap">
          <p
            className={`feed-post-content ${
              textExpanded ? 'is-expanded' : 'is-collapsed'
            }`}
          >
            {post.content}
          </p>

          {post.content.length > 160 && (
            <button
              type="button"
              className="feed-read-more"
              onClick={() =>
                setTextExpanded(previous => !previous)
              }
              aria-expanded={textExpanded}
            >
              {textExpanded ? 'Show less' : 'Read more'}
            </button>
          )}
        </div>
      )}
      {/* POST PHOTO CAROUSEL */}

      {post.images?.length > 0 && (
        <FeedImageCarousel
          images={post.images}
          postId={post._id}
        />
      )}

      {/* COUNTS */}

      <div className="feed-post-counts">

        <span>
          <span className="feed-count-heart" aria-hidden="true">
            ♥
          </span>

          {likesCount} {likesCount === 1 ? 'like' : 'likes'}
        </span>

        <button
          type="button"
          onClick={() =>
            setCommentsOpen(previous => !previous)
          }
          aria-expanded={commentsOpen}
        >
          {commentsCount}{' '}
          {commentsCount === 1 ? 'comment' : 'comments'}
        </button>

      </div>

      {/* ACTION BUTTONS */}

      <div className="feed-post-actions">

        <button
          type="button"
          className={`feed-action feed-like-action${
            post.isLiked ? ' is-liked' : ''
          }`}
          onClick={handleLike}
          disabled={Boolean(busyAction)}
          aria-pressed={Boolean(post.isLiked)}
        >
          <span className="feed-heart" aria-hidden="true">
            {post.isLiked ? '♥' : '♡'}
          </span>

          <span>
            {busyAction === 'like'
              ? 'Liking...'
              : busyAction === 'unlike'
                ? 'Updating...'
                : post.isLiked
                  ? 'Liked'
                  : 'Like'}
          </span>
        </button>

        <button
          type="button"
          className="feed-action"
          onClick={() =>
            setCommentsOpen(previous => !previous)
          }
          aria-expanded={commentsOpen}
        >
          <span aria-hidden="true">💬</span>
          <span>Comment</span>
        </button>

        <button
          type="button"
          className="feed-action"
          onClick={() =>
            setShareOpen(previous => !previous)
          }
          aria-expanded={shareOpen}
        >
          <span aria-hidden="true">↗</span>
          <span>Share</span>
        </button>

      </div>

      {/* SHARE OPTIONS */}

      {shareOpen && (
        <div
          className="feed-share-menu"
          aria-label="Share this post"
        >
          <button
            type="button"
            onClick={shareToWhatsApp}
          >
            WhatsApp
          </button>

          <button
            type="button"
            onClick={shareNatively}
          >
            Share…
          </button>

          <button
            type="button"
            onClick={copyShareLink}
          >
            Copy link
          </button>
        </div>
      )}

      {/* FEEDBACK */}

      {(localStatus || localError) && (
        <p
          className={
            localError
              ? 'feed-post-error'
              : 'feed-inline-status'
          }
          role="status"
        >
          {localError || localStatus}
        </p>
      )}

      {/* COMMENTS */}

      {commentsOpen && (
        <section
          className="feed-comments"
          aria-label="Post comments"
        >

          {comments.length === 0 ? (
            <p className="feed-comments-empty">
              No comments yet. Start the conversation.
            </p>
          ) : (
            <div className="feed-comment-list">

              {comments.map(comment => {
                const commentAuthorId = String(
                  comment.author?._id ||
                  comment.author ||
                  ''
                );

                const canDeleteComment =
                  user?.role === 'school_admin' ||
                  (
                    currentUserId &&
                    commentAuthorId === currentUserId
                  );

                return (
                  <div
                    className="feed-comment"
                    key={comment._id}
                  >

                    <div className="feed-comment-avatar">
                      {comment.author?.fullName
                        ?.charAt(0)
                        .toUpperCase() || 'U'}
                    </div>

                    <div className="feed-comment-body">

                      <p className="feed-comment-meta">
                        <strong>
                          {comment.author?.fullName ||
                            'School member'}
                        </strong>

                        <span>
                          {comment.author?.role === 'school_admin'
                            ? 'Proprietor'
                            : comment.author?.role === 'teacher'
                              ? 'Teacher'
                              : 'Student'}
                        </span>

                        <time dateTime={comment.createdAt || undefined}>
                          {comment.createdAt
                            ? new Date(comment.createdAt).toLocaleString()
                            : 'Just now'}
                        </time>
                      </p>

                      <p className="feed-comment-text">
                        {comment.text}
                      </p>

                    </div>

                    {canDeleteComment && (
                      <button
                        type="button"
                        className="feed-comment-delete"
                        onClick={() =>
                          handleDeleteComment(comment._id)
                        }
                        disabled={Boolean(busyAction)}
                        aria-label="Delete comment"
                        title="Delete comment"
                      >
                        ×
                      </button>
                    )}

                  </div>
                );
              })}

            </div>
          )}

          {/* NEW COMMENT FORM */}

          <form
            className="feed-comment-form"
            onSubmit={handleAddComment}
          >
            <label
              className="feed-sr-only"
              htmlFor={`comment-${post._id}`}
            >
              Write a comment
            </label>

            <input
              id={`comment-${post._id}`}
              type="text"
              value={commentText}
              onChange={event =>
                setCommentText(event.target.value)
              }
              placeholder="Write a comment..."
              maxLength={1000}
              disabled={Boolean(busyAction)}
            />

            <button
              type="submit"
              disabled={
                !commentText.trim() ||
                Boolean(busyAction)
              }
            >
              {busyAction === 'comment'
                ? 'Posting...'
                : 'Post'}
            </button>

          </form>

        </section>
      )}

    </article>
  );
}

/* =====================================
   MAIN SCHOOL FEED
===================================== */

function Feed({ user, onSessionExpired }) {
  const imageInputId = useId();

  const [posts, setPosts] = useState([]);
  const [content, setContent] = useState('');
  const [selectedImages, setSelectedImages] = useState([]);
  const [imagePreviews, setImagePreviews] = useState([]);

  const previewUrlsRef = useRef(new Set());

  const [loading, setLoading] = useState(true);
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const token = localStorage.getItem('educoreToken');

  const canPublish =
    user?.role === 'school_admin' ||
    (
      user?.role === 'teacher' &&
      user?.canPostToFeed === true
    );

  /* LOAD FEED */

  const loadFeed = useCallback(async (signal) => {
    try {
      const response = await fetch(API_URL, {
        signal,
        headers: {
          Authorization: `Bearer ${token}`
        }
      });

      if (response.status === 401) {
        onSessionExpired?.();

        throw new Error(
          'Your session has expired. Please log in again.'
        );
      }

      const data = await readApiResponse(
        response,
        'Could not load school feed.'
      );

      if (!Array.isArray(data.posts)) {
        throw new Error(
          'The server returned an invalid feed response.'
        );
      }

      if (!signal.aborted) {
        setPosts(
          data.posts.filter(
            post => post && typeof post === 'object'
          )
        );
      }

    } catch (err) {
      if (
        err.name !== 'AbortError' &&
        !signal.aborted
      ) {
        setError(err.message);
      }

    } finally {
      if (!signal.aborted) {
        setLoading(false);
      }
    }
  }, [token, onSessionExpired]);

  useEffect(() => {
    const controller = new AbortController();

    void loadFeed(controller.signal);

    return () => controller.abort();
  }, [loadFeed]);

  /* CLEAN UP PREVIEW URLS */

  useEffect(() => {
    return () => {
      previewUrlsRef.current.forEach(url => {
        URL.revokeObjectURL(url);
      });

      previewUrlsRef.current.clear();
    };
  }, []);

  const clearImagePreviews = () => {
    imagePreviews.forEach(url => {
      URL.revokeObjectURL(url);
      previewUrlsRef.current.delete(url);
    });

    setImagePreviews([]);
    setSelectedImages([]);
  };

  /* SELECT IMAGES */

  const handleImageSelection = (event) => {
    const files = Array.from(
      event.target.files || []
    );

    if (selectedImages.length + files.length > 5) {
      setError(
        'You can select a maximum of 5 images.'
      );

      event.target.value = '';
      return;
    }

    const validFiles = files.filter(file =>
      ['image/jpeg', 'image/png', 'image/webp'].includes(file.type) &&
      file.size <= 5 * 1024 * 1024
    );

    if (validFiles.length !== files.length) {
      setError(
        'Only JPG, PNG and WEBP images up to 5MB are allowed.'
      );
    } else {
      setError('');
    }

    const newPreviews = validFiles.map(file => {
      const url = URL.createObjectURL(file);

      previewUrlsRef.current.add(url);

      return url;
    });

    setSelectedImages(previous => [
      ...previous,
      ...validFiles
    ]);

    setImagePreviews(previous => [
      ...previous,
      ...newPreviews
    ]);

    event.target.value = '';
  };

  /* REMOVE IMAGE */

  const removeImage = (index) => {
    const previewToRemove = imagePreviews[index];

    if (previewToRemove) {
      URL.revokeObjectURL(previewToRemove);
      previewUrlsRef.current.delete(previewToRemove);
    }

    setSelectedImages(previous =>
      previous.filter((_, i) => i !== index)
    );

    setImagePreviews(previous =>
      previous.filter((_, i) => i !== index)
    );
  };

  /* PUBLISH POST */

  const publishPost = async (event) => {
    event.preventDefault();

    if (!canPublish) {
      setError(
        'You are not authorized to publish feed posts.'
      );

      return;
    }

    if (!content.trim() && selectedImages.length === 0) {
      setError(
        'Write something or select an image.'
      );

      return;
    }

    try {
      setPublishing(true);
      setError('');
      setSuccess('');

      const formData = new FormData();

      formData.append('content', content);

      selectedImages.forEach(image => {
        formData.append('images', image);
      });

      const response = await fetch(API_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`
        },
        body: formData
      });

      if (response.status === 401) {
        onSessionExpired?.();

        throw new Error(
          'Your session has expired. Please log in again.'
        );
      }

      const data = await readApiResponse(
        response,
        'Could not publish post.'
      );

      if (
        !data.post ||
        typeof data.post !== 'object' ||
        Array.isArray(data.post)
      ) {
        throw new Error(
          'The server returned an invalid published post.'
        );
      }

      setPosts(previous => [
        data.post,
        ...previous
      ]);

      setContent('');
      clearImagePreviews();

      setSuccess(
        'Announcement published successfully!'
      );

    } catch (err) {
      setError(err.message);

    } finally {
      setPublishing(false);
    }
  };

  /* DELETE POST */

  const deletePost = async (postId) => {
    if (
      !window.confirm(
        'Are you sure you want to delete this post?'
      )
    ) {
      return;
    }

    try {
      const response = await fetch(
        `${API_URL}/${postId}`,
        {
          method: 'DELETE',
          headers: {
            Authorization: `Bearer ${token}`
          }
        }
      );

      if (response.status === 401) {
        onSessionExpired?.();

        throw new Error(
          'Your session has expired. Please log in again.'
        );
      }

      const data = await readApiResponse(
        response,
        'Could not delete post.'
      );

      setPosts(previous =>
        previous.filter(post => post._id !== postId)
      );

      setSuccess(
        data.message || 'Post deleted successfully!'
      );

    } catch (err) {
      setError(err.message);
    }
  };

  /* UPDATE POST AFTER LIKE OR COMMENT */

  const updatePostInList = (updatedPost) => {
    setPosts(previous =>
      previous.map(post =>
        post._id === updatedPost._id
          ? updatedPost
          : post
      )
    );
  };

  /* RENDER */

  return (
    <section className="educore-feed">

      {/* FEED HEADING */}

      <div className="feed-heading">
        <div>
          <p>SCHOOL COMMUNITY</p>
          <h2>School Feed</h2>
          <span>
            Stay updated with what's happening in your school.
          </span>
        </div>

        <div
          className="feed-heading-icon"
          aria-hidden="true"
        >
          ◉
        </div>
      </div>

      {/* POST CREATOR */}

      {canPublish && (
        <form
          className="feed-create-card"
          onSubmit={publishPost}
        >

          <div className="feed-create-header">

            <div className="feed-avatar">
              {user?.fullName?.charAt(0).toUpperCase() || 'U'}
            </div>

            <div>
              <strong>
                {user?.fullName || 'School proprietor'}
              </strong>

              <p>School announcement</p>
            </div>

          </div>

          <textarea
            placeholder="What's happening in your school?"
            value={content}
            onChange={event =>
              setContent(event.target.value)
            }
            maxLength={5000}
            rows={4}
          />

          {/* IMAGE UPLOAD */}

          <div className="feed-image-upload">

            <input
              id={imageInputId}
              className="feed-image-input"
              type="file"
              accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
              multiple
              disabled={
                publishing ||
                selectedImages.length >= 5
              }
              onChange={handleImageSelection}
              aria-label="Choose up to 5 images"
            />

            <label
              className="feed-image-picker"
              htmlFor={imageInputId}
              aria-disabled={
                publishing ||
                selectedImages.length >= 5
              }
            >
              <span aria-hidden="true">📷</span>
              Add photos
            </label>

            <p className="feed-image-help">
              JPG, PNG or WEBP · Up to 5 images, 5MB each
            </p>

          </div>

          {/* IMAGE PREVIEWS */}

          {imagePreviews.length > 0 && (
            <div className="feed-image-previews">

              {imagePreviews.map((preview, index) => (
                <div
                  className="feed-image-preview"
                  key={preview}
                >
                  <img
                    src={preview}
                    alt={`Selected image ${index + 1}`}
                  />

                  <button
                    type="button"
                    onClick={() => removeImage(index)}
                    aria-label={`Remove selected image ${index + 1}`}
                  >
                    ×
                  </button>
                </div>
              ))}

            </div>
          )}

          {/* PUBLISH BUTTON */}

          <div className="feed-create-footer">

            <span>
              {content.length}/5000 · {selectedImages.length}/5 images
            </span>

            <button
              type="submit"
              disabled={
                publishing ||
                (
                  !content.trim() &&
                  selectedImages.length === 0
                )
              }
            >
              {publishing
                ? 'Publishing...'
                : 'Publish announcement'}
            </button>

          </div>

        </form>
      )}

      {/* VIEWER PERMISSION MESSAGE */}

      {!canPublish && (
        <div className="feed-empty">
          <h3>School announcements</h3>
          <p>
            You can view announcements from your school here.
          </p>
        </div>
      )}

      {/* FEEDBACK */}

      {error && (
        <p className="feed-error" role="alert">
          {error}
        </p>
      )}

      {success && (
        <p className="feed-success" role="status">
          {success}
        </p>
      )}

      {/* POSTS */}

      <div className="feed-posts">

        {loading ? (
          <p
            className="feed-empty feed-loading"
            role="status"
          >
            Loading school feed...
          </p>
        ) : posts.length === 0 ? (
          <div className="feed-empty">
            <span>📢</span>
            <h3>No announcements yet</h3>
            <p>
              School announcements will appear here.
            </p>
          </div>
        ) : (
          posts.map(post => (
            <FeedPostCard
              key={post._id}
              post={post}
              user={user}
              token={token}
              onPostUpdated={updatePostInList}
              onDeletePost={deletePost}
              onSessionExpired={onSessionExpired}
            />
          ))
        )}

      </div>

    </section>
  );
}

export default Feed;
