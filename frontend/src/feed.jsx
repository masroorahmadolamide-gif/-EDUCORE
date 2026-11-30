
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import API_BASE_URL from './api';
import './feed.css';

const API_URL = `${API_BASE_URL}/feed`;
const MAX_IMAGE_SIZE = 5 * 1024 * 1024;
const MAX_IMAGE_DIMENSION = 1600;

async function compressImage(file) {
  const imageUrl = URL.createObjectURL(file);

  try {
    const image = new Image();
    image.src = imageUrl;
    await image.decode();

    const scale = Math.min(
      1,
      MAX_IMAGE_DIMENSION / Math.max(image.naturalWidth, image.naturalHeight)
    );
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));

    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Your browser could not prepare the selected image.');
    }

    context.drawImage(image, 0, 0, canvas.width, canvas.height);

    const blob = await new Promise((resolve, reject) => {
      canvas.toBlob(
        result => result
          ? resolve(result)
          : reject(new Error('Your browser could not compress the selected image.')),
        'image/webp',
        0.82
      );
    });

    if (blob.size >= file.size && scale === 1) {
      return file;
    }

    const baseName = file.name.replace(/\.[^.]+$/, '') || 'image';
    const extension = blob.type === 'image/png'
      ? 'png'
      : blob.type === 'image/webp'
        ? 'webp'
        : 'jpg';
    return new File([blob], `${baseName}.${extension}`, {
      type: blob.type,
      lastModified: Date.now()
    });
  } finally {
    URL.revokeObjectURL(imageUrl);
  }
}

async function apiRequest(url, options = {}, onSessionExpired) {
  const token = localStorage.getItem('educoreToken');

  const response = await fetch(url, {
    ...options,
    headers: {
      ...(options.headers || {}),
      Authorization: `Bearer ${token}`
    }
  });

  if (response.status === 401) {
    onSessionExpired?.();
    throw new Error('Session expired. Please log in again.');
  }

  let data = {};
  try {
    data = await response.json();
  } catch {
    // Keep fallback error message.
  }

  if (!response.ok) {
    throw new Error(data.message || 'Something went wrong.');
  }

  return data;
}

function getInitial(name) {
  return name?.trim()?.charAt(0)?.toUpperCase() || 'U';
}

function formatDate(date) {
  if (!date) return 'Just now';

  return new Date(date).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short'
  });
}

function Avatar({ name, size = 'normal' }) {
  return (
    <div className={`new-feed-avatar ${size}`}>
      {getInitial(name)}
    </div>
  );
}


function ImageGallery({ images = [], postId }) {
  const [active, setActive] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const touchStartX = useRef(null);

  const photos = Array.isArray(images)
    ? images.filter(image => typeof image === 'string' && image.trim())
    : [];
  const activeIndex = photos.length ? active % photos.length : 0;

  useEffect(() => {
    if (!lightboxOpen) return;

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setLightboxOpen(false);
      }

      if (event.key === 'ArrowRight') {
        event.preventDefault();
        setActive(current => (current + 1) % photos.length);
      }

      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        setActive(current => (current - 1 + photos.length) % photos.length);
      }
    };

    window.addEventListener('keydown', handleKeyDown);

    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [lightboxOpen, photos.length]);

  if (!photos.length) return null;

  const nextImage = () => {
    setActive(current => (current + 1) % photos.length);
  };

  const previousImage = () => {
    setActive(current => (current - 1 + photos.length) % photos.length);
  };

  const handleKeyDown = event => {
    if (photos.length < 2) return;
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      nextImage();
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      previousImage();
    }
  };

  const handleTouchStart = event => {
    touchStartX.current = event.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = event => {
    if (touchStartX.current === null) return;

    const distance = event.changedTouches[0]?.clientX - touchStartX.current;
    touchStartX.current = null;

    if (photos.length < 2 || typeof distance !== 'number' || Math.abs(distance) < 45) {
      return;
    }

    if (distance < 0) nextImage();
    else previousImage();
  };

  return (
    <>
    <div
      className="new-feed-gallery"
      role="region"
      aria-roledescription="carousel"
      aria-label={`Photos for post ${postId}`}
      tabIndex={photos.length > 1 ? 0 : undefined}
      onKeyDown={photos.length > 1 ? handleKeyDown : undefined}
      onTouchStart={photos.length > 1 ? handleTouchStart : undefined}
      onTouchEnd={photos.length > 1 ? handleTouchEnd : undefined}
    >
      <div className="new-feed-gallery-stage">
        <button
          type="button"
          className="new-feed-gallery-image-button"
          onClick={() => setLightboxOpen(true)}
          aria-label={`Open image ${activeIndex + 1} in full-screen viewer`}
        >
          <img
            src={photos[activeIndex]}
            alt={`Post image ${activeIndex + 1}`}
            loading="lazy"
          />
        </button>

        {photos.length > 1 && (
          <>
            <button
              type="button"
              className="new-feed-gallery-arrow previous"
              onClick={previousImage}
              aria-label="Previous image"
            >
              ‹
            </button>

            <button
              type="button"
              className="new-feed-gallery-arrow next"
              onClick={nextImage}
              aria-label="Next image"
            >
              ›
            </button>

            <span className="new-feed-gallery-count">
              {activeIndex + 1} / {photos.length}
            </span>
          </>
        )}
      </div>

      {photos.length > 1 && (
        <div className="new-feed-thumbnails">
          {photos.map((photo, index) => (
            <button
              type="button"
              key={`${postId}-${index}`}
              className={activeIndex === index ? 'active' : ''}
              onClick={() => setActive(index)}
              aria-label={`View image ${index + 1}`}
            >
              <img src={photo} alt="" />
            </button>
          ))}
        </div>
      )}
    </div>

      {lightboxOpen && createPortal(
  (
    <div
      className="new-feed-lightbox"
      onClick={() => setLightboxOpen(false)}
    >
      <button
        type="button"
        className="new-feed-lightbox-close"
        onClick={() => setLightboxOpen(false)}
        aria-label="Close image viewer"
      >
        ×
      </button>

      {photos.length > 1 && (
        <button
          type="button"
          className="new-feed-lightbox-arrow previous"
          onClick={(event) => {
            event.stopPropagation();
            previousImage();
          }}
          aria-label="Previous image"
        >
          ‹
        </button>
      )}

      <img
        src={photos[activeIndex]}
        alt={`Full-size post image ${activeIndex + 1}`}
        onClick={(event) => event.stopPropagation()}
      />

      {photos.length > 1 && (
        <button
          type="button"
          className="new-feed-lightbox-arrow next"
          onClick={(event) => {
            event.stopPropagation();
            nextImage();
          }}
          aria-label="Next image"
        >
          ›
        </button>
      )}

      <span className="new-feed-lightbox-count">
        {activeIndex + 1} / {photos.length}
      </span>
    </div>
  ),
  document.body
)}
    </>
  );
}

function PostCard({
  post,
  user,
  onUpdate,
  onDelete,
  onSessionExpired
}) {
  const [comment, setComment] = useState('');
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const comments = Array.isArray(post.comments) ? post.comments : [];
  const currentUserId = String(user?.id || user?._id || '');

  const updatePost = async (url, options = {}) => {
    const data = await apiRequest(url, options, onSessionExpired);

    if (!data.post) {
      throw new Error('Invalid response from the server.');
    }

    onUpdate(data.post);
  };

  const handleLike = async () => {
    if (busy) return;

    setBusy(true);
    setMessage('');

    try {
      await updatePost(`${API_URL}/${post._id}/like`, {
        method: post.isLiked ? 'DELETE' : 'PUT'
      });
    } catch (error) {
      setMessage(error.message);
    } finally {
      setBusy(false);
    }
  };

  const handleComment = async event => {
    event.preventDefault();

    const cleanComment = comment.trim();
    if (!cleanComment || busy) return;

    setBusy(true);
    setMessage('');

    try {
      await updatePost(`${API_URL}/${post._id}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: cleanComment })
      });

      setComment('');
      setCommentsOpen(true);
    } catch (error) {
      setMessage(error.message);
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteComment = async commentId => {
    if (busy || !window.confirm('Delete this comment?')) return;

    setBusy(true);
    setMessage('');

    try {
      await updatePost(
        `${API_URL}/${post._id}/comments/${commentId}`,
        { method: 'DELETE' }
      );
    } catch (error) {
      setMessage(error.message);
    } finally {
      setBusy(false);
    }
  };

  const shareText = `${post.author?.fullName || 'A school member'} shared an announcement: ${(post.content || 'View this school announcement.').slice(0, 180)}`;

  const copyLink = async () => {
    try {
      const url = `${window.location.origin}${window.location.pathname}#school-feed`;

      await navigator.clipboard.writeText(url);
      setMessage('Feed link copied. Recipients must sign in to view school posts.');
      setShareOpen(false);
    } catch {
      setMessage('Could not copy the link.');
    }
  };

  const shareWhatsApp = () => {
    const url = `${window.location.origin}${window.location.pathname}#school-feed`;

    window.open(
      `https://wa.me/?text=${encodeURIComponent(`${shareText} ${url}`)}`,
      '_blank',
      'noopener,noreferrer'
    );

    setShareOpen(false);
  };

  const shareNative = async () => {
    if (!navigator.share) {
      setMessage('Native sharing is unavailable on this device.');
      return;
    }

    try {
      await navigator.share({
        title: 'ADMC School announcement',
        text: shareText,
        url: window.location.href
      });
      setShareOpen(false);
    } catch (error) {
      if (error.name !== 'AbortError') {
        setMessage('Could not open the share menu.');
      }
    }
  };

  const likesCount = Number.isFinite(post.likesCount) ? post.likesCount : 0;
  const commentsCount = Number.isFinite(post.commentsCount)
    ? post.commentsCount
    : comments.length;

  return (
    <article className="new-feed-post">
      <header className="new-feed-post-header">
        <Avatar name={post.author?.fullName} />

        <div className="new-feed-author-info">
          <strong>{post.author?.fullName || 'School member'}</strong>
          <span>
            {post.author?.role === 'school_admin'
              ? 'School proprietor'
              : post.author?.role === 'teacher'
                ? 'Teacher'
                : 'Student'}
            {' · '}
            {formatDate(post.createdAt)}
          </span>
        </div>

        {user?.role === 'school_admin' && (
          <button
            type="button"
            className="new-feed-delete"
            onClick={() => onDelete(post._id)}
          >
            Delete
          </button>
        )}
      </header>

      {post.images?.length > 0 && (
        <ImageGallery key={post._id} images={post.images} postId={post._id} />
      )}

      {post.content && (
        <div className="new-feed-post-text">
          <p className={!expanded ? 'clamped' : ''}>
            {post.content}
          </p>

          {post.content.length > 220 && (
            <button
              type="button"
              className="new-feed-read-more"
              onClick={() => setExpanded(value => !value)}
            >
              {expanded ? 'Show less' : 'Read more'}
            </button>
          )}
        </div>
      )}

      <div className="new-feed-stats">
        <span>♥ {likesCount} {likesCount === 1 ? 'like' : 'likes'}</span>
        <button
          type="button"
          onClick={() => setCommentsOpen(value => !value)}
        >
          {commentsCount} {commentsCount === 1 ? 'comment' : 'comments'}
        </button>
      </div>

      <div className="new-feed-actions">
        <button
          type="button"
          className={post.isLiked ? 'liked' : ''}
          onClick={handleLike}
          disabled={busy}
        >
          <span>♥</span> {post.isLiked ? 'Liked' : 'Like'}
        </button>

        <button
          type="button"
          onClick={() => setCommentsOpen(value => !value)}
        >
          <span>▢</span> Comment
        </button>

        <button
          type="button"
          onClick={() => setShareOpen(value => !value)}
        >
          <span>↗</span> Share
        </button>
      </div>

      {shareOpen && (
        <div className="new-feed-share-menu">
          <button type="button" onClick={shareWhatsApp}>WhatsApp</button>
          <button type="button" onClick={shareNative}>Share…</button>
          <button type="button" onClick={copyLink}>Copy link</button>
        </div>
      )}

      {message && (
        <p className="new-feed-message" role="status">{message}</p>
      )}

      {commentsOpen && (
        <section className="new-feed-comments">
          {comments.length === 0 ? (
            <p className="new-feed-no-comments">
              No comments yet. Start the conversation.
            </p>
          ) : (
            comments.map(item => {
              const authorId = String(
                item.author?._id || item.author || ''
              );

              const canDelete =
                user?.role === 'school_admin' ||
                (currentUserId && currentUserId === authorId);

              return (
                <div className="new-feed-comment" key={item._id}>
                  <Avatar name={item.author?.fullName} size="small" />

                  <div className="new-feed-comment-content">
                    <strong>{item.author?.fullName || 'School member'}</strong>
                    <p>{item.text}</p>
                    <span>{formatDate(item.createdAt)}</span>
                  </div>

                  {canDelete && (
                    <button
                      type="button"
                      onClick={() => handleDeleteComment(item._id)}
                      disabled={busy}
                      aria-label="Delete comment"
                    >
                      ×
                    </button>
                  )}
                </div>
              );
            })
          )}

          <form className="new-feed-comment-form" onSubmit={handleComment}>
            <input
              value={comment}
              onChange={event => setComment(event.target.value)}
              placeholder="Write a comment..."
              maxLength={1000}
            />
            <button type="submit" disabled={!comment.trim() || busy}>
              Post
            </button>
          </form>
        </section>
      )}
    </article>
  );
}

function Feed({ user, onSessionExpired }) {
  const imageInputId = useId();
  const previewUrls = useRef([]);

  const [posts, setPosts] = useState([]);
  const [content, setContent] = useState('');
  const [images, setImages] = useState([]);
  const [previews, setPreviews] = useState([]);
  const [loading, setLoading] = useState(true);
  const [publishing, setPublishing] = useState(false);
  const [processingImages, setProcessingImages] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const canPublish =
    user?.role === 'school_admin' ||
    (user?.role === 'teacher' && user?.canPostToFeed === true);

  useEffect(() => {
    const controller = new AbortController();

    const loadFeed = async () => {
      try {
        const token = localStorage.getItem('educoreToken');

        const response = await fetch(API_URL, {
          signal: controller.signal,
          headers: { Authorization: `Bearer ${token}` }
        });

        if (response.status === 401) {
          onSessionExpired?.();
          throw new Error('Session expired. Please log in again.');
        }

        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.message || 'Could not load the feed.');
        }

        if (!Array.isArray(data.posts)) {
          throw new Error('Invalid feed response from the server.');
        }

        setPosts(data.posts);
      } catch (err) {
        if (err.name !== 'AbortError') setError(err.message);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };

    loadFeed();

    return () => controller.abort();
  }, [onSessionExpired]);

  useEffect(() => {
    return () => {
      previewUrls.current.forEach(url => URL.revokeObjectURL(url));
    };
  }, []);

  const clearImages = () => {
    previewUrls.current.forEach(url => URL.revokeObjectURL(url));
    previewUrls.current = [];
    setImages([]);
    setPreviews([]);
  };

  const selectImages = async event => {
    const chosen = Array.from(event.target.files || []);
    event.target.value = '';

    if (chosen.length === 0) return;

    if (images.length + chosen.length > 5) {
      setError('You can upload a maximum of 5 images.');
      return;
    }

    const valid = chosen.every(file =>
      ['image/jpeg', 'image/png', 'image/webp'].includes(file.type) &&
      file.size <= MAX_IMAGE_SIZE
    );

    if (!valid) {
      setError('Use JPG, PNG or WEBP images up to 5MB each.');
      return;
    }

    setProcessingImages(true);
    setError('');

    try {
      const compressedImages = [];
      for (const file of chosen) {
        compressedImages.push(await compressImage(file));
      }

      const urls = compressedImages.map(file => URL.createObjectURL(file));
      previewUrls.current.push(...urls);
      setImages(previous => [...previous, ...compressedImages]);
      setPreviews(previous => [...previous, ...urls]);
    } catch (compressionError) {
      setError(compressionError.message || 'Could not prepare the selected images.');
    } finally {
      setProcessingImages(false);
    }
  };

  const removeImage = index => {
    const url = previews[index];

    URL.revokeObjectURL(url);
    previewUrls.current = previewUrls.current.filter(item => item !== url);

    setImages(previous => previous.filter((_, i) => i !== index));
    setPreviews(previous => previous.filter((_, i) => i !== index));
  };

  const publishPost = async event => {
    event.preventDefault();

    if (!canPublish) {
      setError('You are not allowed to publish posts.');
      return;
    }

    if (!content.trim() && images.length === 0) {
      setError('Write something or add a photo first.');
      return;
    }

    setPublishing(true);
    setError('');
    setSuccess('');

    try {
      const formData = new FormData();
      formData.append('content', content);

      images.forEach(image => formData.append('images', image));

      const data = await apiRequest(API_URL, {
        method: 'POST',
        body: formData
      }, onSessionExpired);

      if (!data.post) {
        throw new Error('The server did not return the published post.');
      }

      setPosts(previous => [data.post, ...previous]);
      setContent('');
      clearImages();
      setSuccess('Your announcement has been published!');
    } catch (err) {
      setError(err.message);
    } finally {
      setPublishing(false);
    }
  };

  const updatePost = updatedPost => {
    setPosts(previous =>
      previous.map(post =>
        post._id === updatedPost._id ? updatedPost : post
      )
    );
  };

  const deletePost = async postId => {
    if (!window.confirm('Are you sure you want to delete this post?')) {
      return;
    }

    setError('');

    try {
      const data = await apiRequest(`${API_URL}/${postId}`, {
        method: 'DELETE'
      }, onSessionExpired);

      setPosts(previous => previous.filter(post => post._id !== postId));
      setSuccess(data.message || 'Post deleted successfully.');
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <section className="educore-feed new-feed">
      <div className="new-feed-heading">
        <div>
          <span className="new-feed-eyebrow">ADMC SCHOOL COMMUNITY</span>
          <h2>School Feed</h2>
          <p>Announcements, updates and moments from our school.</p>
        </div>
        <div className="new-feed-heading-mark">A</div>
      </div>

      {canPublish && (
        <form className="new-feed-composer" onSubmit={publishPost}>
          <div className="new-feed-composer-heading">
            <Avatar name={user?.fullName} />
            <div>
              <strong>{user?.fullName || 'School administrator'}</strong>
              <span>Share something with your school</span>
            </div>
          </div>

          <textarea
            value={content}
            onChange={event => setContent(event.target.value)}
            placeholder="What's happening in your school?"
            maxLength={5000}
            rows={4}
          />

          {previews.length > 0 && (
            <div className="new-feed-preview-grid">
              {previews.map((preview, index) => (
                <div className="new-feed-preview" key={preview}>
                  <img src={preview} alt={`Selected image ${index + 1}`} />
                  <button
                    type="button"
                    onClick={() => removeImage(index)}
                    aria-label="Remove image"
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="new-feed-composer-footer">
            <div>
              <input
                id={imageInputId}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                hidden
                onChange={selectImages}
                disabled={publishing || processingImages || images.length >= 5}
              />

              <label
                htmlFor={imageInputId}
                aria-disabled={publishing || processingImages || images.length >= 5}
              >
                <span>＋</span> Add photos
              </label>
              <small>
                {processingImages
                  ? 'Preparing photos...'
                  : `${images.length}/5 photos · Up to 5MB each`}
              </small>
            </div>

            <button
              type="submit"
              disabled={publishing || processingImages || (!content.trim() && images.length === 0)}
            >
              {publishing ? 'Publishing...' : 'Publish post'}
            </button>
          </div>
        </form>
      )}

      {!canPublish && (
        <div className="new-feed-viewer-note">
          <strong>Welcome to your school community.</strong>
          <span>Stay updated with announcements from your school.</span>
        </div>
      )}

      {error && <div className="new-feed-alert error">{error}</div>}
      {success && <div className="new-feed-alert success">{success}</div>}

      <div className="new-feed-post-list">
        {loading ? (
          <div className="new-feed-empty">Loading school feed...</div>
        ) : posts.length === 0 ? (
          <div className="new-feed-empty">
            <span>✦</span>
            <h3>No announcements yet</h3>
            <p>School updates will appear here when they are published.</p>
          </div>
        ) : (
          posts.map(post => (
            <PostCard
              key={post._id}
              post={post}
              user={user}
              onUpdate={updatePost}
              onDelete={deletePost}
              onSessionExpired={onSessionExpired}
            />
          ))
        )}
      </div>

      <footer className="new-feed-footer">
        Powered by <strong>EDUCORE</strong>
      </footer>
    </section>
  );
}

export default Feed;
