import { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { ArrowLeft, Heart, ImagePlus, MessageCircle, Star, X } from 'lucide-react';
import { getFeedCategory } from '../data/taxonomy';
import { authHeaders, getCurrentUserId } from '../utils/auth';
import { resizeImage } from '../utils/images';
import DistanceFilter, { NoLocationNotice } from '../components/DistanceFilter';
import { ICON } from '../components/icons';

const MAX_IMAGES = 4; // matches backend/routes/posts.js
const MAX_TEXT = 2000;

function timeAgo(date) {
  const seconds = Math.floor((Date.now() - new Date(date).getTime()) / 1000);
  if (seconds < 60) return 'just now';
  const units = [
    ['d', 86400],
    ['h', 3600],
    ['m', 60],
  ];
  const [label, size] = units.find(([, s]) => seconds >= s);
  return `${Math.floor(seconds / size)}${label} ago`;
}

function Composer({ category, onPosted, onUnauthorized }) {
  const [text, setText] = useState('');
  const [images, setImages] = useState([]);
  const [error, setError] = useState('');
  const [posting, setPosting] = useState(false);
  const fileInput = useRef(null);

  const addImages = async (files) => {
    setError('');
    const room = MAX_IMAGES - images.length;
    if (files.length > room) setError(`You can add up to ${MAX_IMAGES} pictures.`);
    try {
      const resized = await Promise.all(files.slice(0, room).map((f) => resizeImage(f)));
      setImages((prev) => [...prev, ...resized]);
    } catch (err) {
      setError(err.message);
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!text.trim() && images.length === 0) {
      setError('Write something or add a picture.');
      return;
    }
    setPosting(true);
    setError('');
    try {
      const res = await axios.post('/api/posts', { category, text, images }, { headers: authHeaders() });
      onPosted(res.data);
      setText('');
      setImages([]);
    } catch (err) {
      if (err.response?.status === 401) return onUnauthorized?.();
      setError(err.response?.data?.message || 'Could not post. Please try again.');
    } finally {
      setPosting(false);
    }
  };

  return (
    <form
      onSubmit={submit}
      className="rounded-2xl bg-surface p-5 shadow-sm ring-1 ring-line"
    >
      <label htmlFor="post-text" className="sr-only">
        Your post
      </label>
      <textarea
        id="post-text"
        rows={3}
        maxLength={MAX_TEXT}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={`Share a project or say hi to the ${category} crowd…`}
        className="block w-full resize-y rounded-lg border border-line bg-surface px-3 py-2 text-ink focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
      />

      {images.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-3">
          {images.map((src, i) => (
            <div key={i} className="relative">
              <img src={src} alt={`Attachment ${i + 1}`} className="h-24 w-24 rounded-lg object-cover" />
              <button
                type="button"
                onClick={() => setImages((prev) => prev.filter((_, j) => j !== i))}
                aria-label={`Remove picture ${i + 1}`}
                className="absolute -right-2 -top-2 rounded-full bg-primary p-1 text-on-primary"
              >
                <X {...ICON} size={16} />
              </button>
            </div>
          ))}
        </div>
      )}

      {error && <p className="mt-2 text-sm text-danger">{error}</p>}

      <div className="mt-3 flex items-center justify-between">
        <input
          ref={fileInput}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => {
            addImages(Array.from(e.target.files || []));
            e.target.value = ''; // allow picking the same file again
          }}
        />
        <button
          type="button"
          onClick={() => fileInput.current?.click()}
          disabled={images.length >= MAX_IMAGES}
          className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-ink hover:bg-soft disabled:opacity-50"
        >
          <ImagePlus {...ICON} />
          Add pictures
        </button>
        <button
          type="submit"
          disabled={posting}
          className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-on-primary hover:bg-primary-hover disabled:opacity-50"
        >
          {posting ? 'Posting…' : 'Post'}
        </button>
      </div>
    </form>
  );
}

// liked: true/false, or null while my likes are still loading (button disabled)
function LikeButton({ liked, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={liked === null}
      aria-pressed={Boolean(liked)}
      className={
        liked
          ? 'flex shrink-0 items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-sm font-medium text-on-accent hover:bg-accent-hover'
          : 'flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium text-ink hover:bg-soft disabled:opacity-50'
      }
    >
      <Heart {...ICON} fill={liked ? 'currentColor' : 'none'} />
      {liked ? 'Liked' : 'Like'}
    </button>
  );
}

function PostCard({ post, onOpenProfile, onMessage, isMine, liked, likeError, onToggleLike }) {
  const { author } = post;
  const place = author ? [author.city, author.state].filter(Boolean).join(', ') : '';
  const details = [
    place,
    author?.milesAway != null ? `${author.milesAway} mi away` : '',
    timeAgo(post.createdAt),
  ].filter(Boolean);

  return (
    <article className="rounded-2xl bg-surface p-5 shadow-sm ring-1 ring-line">
      <div className="flex items-start justify-between gap-3">
        <div>
          {author ? (
            <button
              type="button"
              onClick={() => onOpenProfile(author.id)}
              className="font-medium text-ink hover:text-link hover:underline"
            >
              {author.name || 'Unnamed user'}
            </button>
          ) : (
            <span className="font-medium text-muted">Deleted user</span>
          )}
          <p className="text-xs text-muted">{details.join(' · ')}</p>
        </div>
        {/* You can't like or message yourself (the API rejects both), so no buttons on your own posts */}
        {author && !isMine && (
          <div className="flex shrink-0 gap-1">
            <LikeButton liked={liked} onClick={() => onToggleLike(post.id, author.id)} />
            <button
              type="button"
              onClick={() => onMessage({ id: author.id, name: author.name })}
              className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium text-ink hover:bg-soft"
            >
              <MessageCircle {...ICON} />
              Message
            </button>
          </div>
        )}
      </div>
      {likeError && <p className="mt-2 text-sm text-danger">{likeError}</p>}
      {post.text && (
        <p className="mt-3 whitespace-pre-wrap text-ink">{post.text}</p>
      )}
      {post.images.length > 0 && (
        <div className={`mt-3 grid gap-2 ${post.images.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}>
          {post.images.map((src, i) => (
            <img
              key={i}
              src={src}
              alt={`Picture ${i + 1} from ${author?.name || 'a user'}`}
              className="max-h-96 w-full rounded-lg object-cover"
            />
          ))}
        </div>
      )}
    </article>
  );
}

export default function Feed({
  category,
  distance,
  onDistanceChange,
  onBack,
  onOpenProfile,
  onMessage,
  onUnauthorized,
}) {
  // Result of the last fetch, tagged with the category/distance it was for,
  // so a stale result reads as "loading" without resetting state in the effect
  const requestKey = `${category}|${distance}`;
  const [result, setResult] = useState({ key: null, posts: [], loadError: '', locationError: '' });
  const loading = result.key !== requestKey;
  const posts = loading ? null : result.posts;
  const { loadError, locationError } = loading ? {} : result;
  const meta = getFeedCategory(category);
  const CategoryIcon = meta?.icon || Star;
  const me = getCurrentUserId();

  // Ids of users I've liked; null until loaded
  const [likedIds, setLikedIds] = useState(null);
  const [likesLoadError, setLikesLoadError] = useState('');
  const [likeError, setLikeError] = useState(null); // { postId, message } shown under the post that was clicked
  const likeRequests = useRef(new Set()); // user ids with a like/unlike in flight

  useEffect(() => {
    let cancelled = false;
    axios
      .get('/api/likes', { headers: authHeaders() })
      .then((res) => {
        if (!cancelled) setLikedIds(new Set(res.data));
      })
      .catch((err) => {
        if (cancelled) return;
        if (err.response?.status === 401) return onUnauthorized?.();
        setLikesLoadError('Could not load your likes. Refresh to try again.');
      });
    return () => {
      cancelled = true;
    };
  }, [onUnauthorized]);

  const toggleLike = async (postId, userId) => {
    if (likeRequests.current.has(userId)) return; // ignore double clicks until the server answers
    const wasLiked = likedIds.has(userId);
    const setLiked = (liked) =>
      setLikedIds((prev) => {
        const next = new Set(prev);
        if (liked) next.add(userId);
        else next.delete(userId);
        return next;
      });

    // Show the change right away; undo it if the server says no
    setLiked(!wasLiked);
    setLikeError(null);
    likeRequests.current.add(userId);
    try {
      if (wasLiked) await axios.delete(`/api/likes/${userId}`, { headers: authHeaders() });
      else await axios.post(`/api/likes/${userId}`, null, { headers: authHeaders() });
    } catch (err) {
      if (err.response?.status === 401) return onUnauthorized?.();
      setLiked(wasLiked);
      setLikeError({
        postId,
        message: err.response?.data?.message || `Could not ${wasLiked ? 'unlike' : 'like'}. Please try again.`,
      });
    } finally {
      likeRequests.current.delete(userId);
    }
  };

  useEffect(() => {
    let cancelled = false;
    const key = `${category}|${distance}`;
    axios
      .get('/api/posts', { params: { category, distance }, headers: authHeaders() })
      .then((res) => {
        if (!cancelled) setResult({ key, posts: res.data, loadError: '', locationError: '' });
      })
      .catch((err) => {
        if (cancelled) return;
        if (err.response?.status === 401) return onUnauthorized?.();
        const noLocation = err.response?.data?.code === 'NO_LOCATION';
        setResult({
          key,
          posts: [],
          loadError: noLocation ? '' : 'Could not load posts. Please try again.',
          locationError: noLocation ? err.response.data.message : '',
        });
      });
    return () => {
      cancelled = true;
    };
  }, [category, distance, onUnauthorized]);

  return (
    <div className="min-h-screen bg-page">
      <header className="border-b border-line bg-surface px-4 py-10 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-2xl">
          <button type="button" onClick={onBack} className="flex items-center gap-1.5 text-sm text-muted hover:text-ink">
            <ArrowLeft {...ICON} size={18} />
            All cards
          </button>
          <h1 className="mt-3 flex items-center gap-3 text-ink">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-soft text-primary">
              <CategoryIcon {...ICON} />
            </span>
            {category}
          </h1>
          {meta && <p className="mt-1 text-muted">{meta.blurb}</p>}
        </div>
      </header>

      <div className="mx-auto max-w-2xl px-4 py-8 sm:px-0">
        <DistanceFilter value={distance} onChange={onDistanceChange} />
        {locationError && <NoLocationNotice message={locationError} />}

        <div className="mt-6">
          <Composer
            category={category}
            onUnauthorized={onUnauthorized}
            onPosted={(post) => setResult((prev) => ({ ...prev, posts: [post, ...prev.posts] }))}
          />
        </div>

        <div className="mt-6 space-y-4">
          {posts === null && <p className="text-muted">Loading posts…</p>}
          {loadError && <p className="text-sm text-danger">{loadError}</p>}
          {likesLoadError && <p className="text-sm text-danger">{likesLoadError}</p>}
          {posts?.length === 0 && !loadError && !locationError && (
            <p className="text-muted">
              {distance === 'any'
                ? 'No posts yet. Be the first to share something!'
                : 'No posts near you yet. Try a bigger distance, or be the first to post!'}
            </p>
          )}
          {posts?.map((post) => (
            <PostCard
              key={post.id}
              post={post}
              onOpenProfile={onOpenProfile}
              onMessage={onMessage}
              isMine={post.author?.id === me}
              liked={likedIds && post.author ? likedIds.has(post.author.id) : null}
              likeError={likeError?.postId === post.id ? likeError.message : ''}
              onToggleLike={toggleLike}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
