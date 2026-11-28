import { useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { ArrowLeft, CircleCheck, Globe, GraduationCap, ImagePlus, MapPin, MessageCircle, Pencil, Star, Trash2, X } from 'lucide-react';
import { eventTime } from '../utils/campusDraft';
import { getFeedCategory } from '../data/taxonomy';
import { authHeaders, getCurrentUserId } from '../utils/auth';
import { PICTURE_RULE, PICTURE_TYPES, pictureProblem, resizeImage } from '../utils/images';
import { formatEventDate, fromLocalInput, timeAgo, toLocalInput } from '../utils/time';
import DistanceFilter, { NoLocationNotice } from '../components/DistanceFilter';
import SortPicker from '../components/SortPicker';
import LikeButton from '../components/LikeButton';
import PostActivity from '../components/PostActivity';
   import InterestedButton from '../components/InterestedButton';
import SearchBox from '../components/SearchBox';
import VerifiedBadge from '../components/VerifiedBadge';
import StickFigure from '../components/StickFigure';
import { MeetSafelyReminder } from '../components/MeetSafely';
import { matchesAll, searchWords } from '../utils/search';
import { ICON } from '../components/icons';
import { EmptyState, LoadError, Loading } from '../components/PageStates';

const MAX_IMAGES = 4; // matches backend/routes/posts.js
const SEARCH_DELAY_MS = 300; // how long after typing stops the feed search asks the server
const MAX_TEXT = 2000;
// Values match MODES in backend/models/Post.js
const POST_MODES = [
  { value: 'in-person', label: 'In Person', icon: MapPin },
  { value: 'online', label: 'Online', icon: Globe },
];
// "10–15 people needed", "5+ people needed" or "Up to 8 people needed"; '' when not set
function peopleLabel({ peopleNeededMin: lo, peopleNeededMax: hi }) {
  if (lo == null && hi == null) return '';
  if (lo != null && hi != null) return lo === hi ? `${lo} ${lo === 1 ? 'person' : 'people'} needed` : `${lo}–${hi} people needed`;
  return lo != null ? `${lo}+ people needed` : `Up to ${hi} people needed`;
}
// The browser's location, or null when it isn't shared (the post then stands near the author's city)
const currentSpot = () =>
  new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => resolve(null),
      { timeout: 8000, maximumAge: 5 * 60 * 1000 }
    );
  });

// Writes a new post, or edits one when `post` is passed. `draft` pre-fills a new post
// ({ text, mode, eventDate, peopleNeededMin, peopleNeededMax }), e.g. from Make a wish or a campus event.
export function Composer({ category, post, draft, onPosted, onCancel, onUnauthorized }) {
  const start = post || draft || {};
  const [text, setText] = useState(start.text || '');
  const [images, setImages] = useState(post?.images || []);
  const [mode, setMode] = useState(start.mode || 'in-person');
  const [when, setWhen] = useState(toLocalInput(start.eventDate)); // optional event time
  const [notice, setNotice] = useState(''); // e.g. "waiting for a quick review"
  const [peopleMin, setPeopleMin] = useState(start.peopleNeededMin ?? '');
  const [peopleMax, setPeopleMax] = useState(start.peopleNeededMax ?? '');
  const [where, setWhere] = useState('city'); // map spot for in-person posts: 'city' | 'here'
  const [campusEvent, setCampusEvent] = useState(post ? null : draft?.campusEvent || null); // "Go together" tag
  const [error, setError] = useState('');
  const [posting, setPosting] = useState(false);
  const fileInput = useRef(null);
  // Only verified students can create posts (the server checks too). null = still checking.
  const [canPost, setCanPost] = useState(post ? true : null);

  useEffect(() => {
    if (post) return undefined;
    let ignore = false;
    axios
      .get('/api/users/me', { headers: authHeaders() })
      .then((res) => !ignore && setCanPost(Boolean(res.data.verified)))
      .catch(() => !ignore && setCanPost(true)); // let the server decide if this check fails
    return () => {
      ignore = true;
    };
  }, [post]);

  const addImages = async (files) => {
    // Only JPG, PNG and WebP up to 5 MB get in; each one left out says why
    const messages = files.map(pictureProblem).filter(Boolean);
    const ok = files.filter((f) => !pictureProblem(f));
    const room = MAX_IMAGES - images.length;
    if (ok.length > room) messages.push(`You can add up to ${MAX_IMAGES} pictures.`);
    try {
      const resized = await Promise.all(ok.slice(0, room).map((f) => resizeImage(f)));
      setImages((prev) => [...prev, ...resized]);
    } catch (err) {
      messages.push(err.message);
    }
    setError(messages.join(' '));
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!text.trim() && images.length === 0) {
      setError('Write something or add a picture.');
      return;
    }
    setPosting(true);
    setError('');
    setNotice('');
    try {
      if (post) {
                  const people = { peopleNeededMin: peopleMin, peopleNeededMax: peopleMax };
                  const changes = images === post.images ? { text, mode, ...people } : { text, mode, images, ...people };
                  // Only send the date when it changed (an untouched past date stays as it was)
                  if (when !== toLocalInput(post.eventDate)) changes.eventDate = fromLocalInput(when);
                  const res = await axios.put(`/api/posts/${post.id}`, changes, { headers: authHeaders() });
        onPosted(res.data);
        return;
      }
      // "Where I am now": the browser's location (the server moves it 150-300 m before saving)
      const here = mode === 'in-person' && where === 'here' ? await currentSpot() : null;
            const res = await axios.post('/api/posts', { category, text, images, mode, peopleNeededMin: peopleMin, peopleNeededMax: peopleMax, eventDate: fromLocalInput(when) || null, ...(here && { here }), ...(campusEvent && { campusEventId: campusEvent.id }) }, { headers: authHeaders() });
      // Held back by content moderation: say so instead of showing it in the feed yet
      if (res.data.status === 'pending') setNotice(res.data.notice || 'Your post is waiting for a quick review.');
      else onPosted(res.data);
      setText('');
      setImages([]);
      setWhen('');
      setMode('in-person');
      setPeopleMin('');
      setPeopleMax('');
    } catch (err) {
      if (err.response?.status === 401) return onUnauthorized?.();
      setError(err.response?.data?.message || `Could not ${post ? 'save' : 'post'}. Please try again.`);
    } finally {
      setPosting(false);
    }
  };

  const textId = post ? `post-text-${post.id}` : 'post-text';

  if (canPost === null) return null;
  if (!canPost) {
    return (
      <div className="rounded-2xl bg-surface p-5 text-sm shadow-sm ring-1 ring-line">
        <p className="font-medium text-ink">Only verified students can create posts</p>
        <p className="mt-1 text-muted">
          You can still browse, join posts and message people. To post, verify your university email under{' '}
          <a href="/settings" className="text-link hover:underline">
            Settings
          </a>
          .
        </p>
      </div>
    );
  }

  return (
    <form
      onSubmit={submit}
      className="rounded-2xl bg-surface p-5 shadow-sm ring-1 ring-line"
    >
      {campusEvent && (
        <div className="mb-3 flex items-center gap-2 rounded-xl bg-soft px-3 py-2 text-sm text-on-soft">
          <GraduationCap {...ICON} size={16} className="shrink-0" />
          <span className="min-w-0 flex-1">
            <span className="font-semibold">Going together to:</span> {campusEvent.title}
            <span className="block text-xs opacity-80">{eventTime(campusEvent)} · classmates see this under Find › University › Go together</span>
          </span>
          <button type="button" onClick={() => setCampusEvent(null)} aria-label="Remove the campus event tag" className="rounded-full p-1 hover:bg-surface">
            <X {...ICON} size={14} />
          </button>
        </div>
      )}
      <label htmlFor={textId} className="sr-only">
        Your post
      </label>
      <textarea
        id={textId}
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

      <div role="group" aria-label="How this happens" className="mt-3 flex flex-wrap gap-2">
        {POST_MODES.map(({ value, label, icon: Icon }) => (
          <button
            key={value}
            type="button"
            onClick={() => setMode(value)}
            aria-pressed={mode === value}
            className={
              mode === value
                ? 'flex items-center gap-1.5 rounded-full bg-accent px-3 py-1.5 text-sm font-medium text-on-accent'
                : 'flex items-center gap-1.5 rounded-full bg-surface px-3 py-1.5 text-sm font-medium text-ink ring-1 ring-line hover:bg-soft'
            }
          >
            <Icon {...ICON} size={16} />
            {label}
          </button>
        ))}
      </div>

      {!post && mode === 'in-person' && (
        <fieldset className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink">
          <legend className="sr-only">Where on the map</legend>
          <span>Where on the map:</span>
          <label className="flex items-center gap-1.5">
            <input type="radio" name={`${textId}-where`} checked={where === 'city'} onChange={() => setWhere('city')} />
            Around my city
          </label>
          <label className="flex items-center gap-1.5">
            <input type="radio" name={`${textId}-where`} checked={where === 'here'} onChange={() => setWhere('here')} />
            Where I am now
          </label>
          <span className="w-full text-xs text-muted">Never your exact spot: it is moved a little before anyone sees it.</span>
        </fieldset>
      )}
       
                <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-ink">
           <span>People needed (approx.)</span>
           <input
             type="number" min="1" max="1000" value={peopleMin}
             onChange={(e) => setPeopleMin(e.target.value)}
             aria-label="Fewest people needed" placeholder="10"
             className="w-20 rounded-lg border border-line bg-surface px-2 py-1 text-ink focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
           />
           <span>to</span>
           <input
             type="number" min="1" max="1000" value={peopleMax}
             onChange={(e) => setPeopleMax(e.target.value)}
             aria-label="Most people needed" placeholder="15"
             className="w-20 rounded-lg border border-line bg-surface px-2 py-1 text-ink focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
           />
         </div>

      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-ink">
        <label htmlFor={`${textId}-when`}>When (optional)</label>
        <input
          id={`${textId}-when`}
          type="datetime-local"
          value={when}
          min={post ? undefined : toLocalInput(new Date())}
          onChange={(e) => setWhen(e.target.value)}
          className="rounded-lg border border-line bg-surface px-2 py-1 text-ink focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
        />
        {when && (
          <button type="button" onClick={() => setWhen('')} className="text-xs text-link hover:underline">
            Clear
          </button>
        )}
      </div>

      {error && <p className="mt-2 text-sm text-danger">{error}</p>}
      {notice && (
        <p role="status" className="mt-2 text-sm text-primary">
          {notice}
        </p>
      )}

      <div className="mt-3 flex items-center justify-between">
        <input
          ref={fileInput}
          type="file"
          accept={PICTURE_TYPES.join(',')}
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
          <span className="hidden text-xs font-normal text-muted sm:inline">({PICTURE_RULE})</span>
        </button>
        <div className="flex items-center gap-2">
          {post && (
            <button
              type="button"
              onClick={onCancel}
              className="rounded-lg px-3 py-2 text-sm font-medium text-ink hover:bg-soft"
            >
              Cancel
            </button>
          )}
          <button
            type="submit"
            disabled={posting}
            className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-on-primary hover:bg-primary-hover disabled:opacity-50"
          >
            {post ? (posting ? 'Saving…' : 'Save') : posting ? 'Posting…' : 'Post'}
          </button>
        </div>
      </div>
    </form>
  );
}

const ACTION_BUTTON =
  'flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium text-ink hover:bg-soft disabled:opacity-50';

// Edit / Delete / Close, shown only on my own posts. Delete and Close ask first.
function OwnerActions({ post, onEdit, onUpdated, onDeleted, onUnauthorized }) {
  const [confirming, setConfirming] = useState(null); // 'delete' | 'close' | null
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const confirmAction = async () => {
    setBusy(true);
    setError('');
    try {
      if (confirming === 'delete') {
        await axios.delete(`/api/posts/${post.id}`, { headers: authHeaders() });
        onDeleted(post.id);
      } else {
                        const res = await axios.post(`/api/posts/${post.id}/close`, null, { headers: authHeaders() });
                onUpdated(res.data);
        setConfirming(null);
      }
    } catch (err) {
      if (err.response?.status === 401) return onUnauthorized?.();
      setError(err.response?.data?.message || `Could not ${confirming} the post. Please try again.`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-4 border-t border-line pt-3">
      {confirming ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-ink">
            {confirming === 'delete'
              ? 'Delete this post for good?'
              : 'Close this post? It marks the post as done, and you can’t reopen it.'}
          </p>
          <div className="flex gap-1">
            <button type="button" onClick={() => setConfirming(null)} disabled={busy} className={ACTION_BUTTON}>
              Cancel
            </button>
            <button
              type="button"
              onClick={confirmAction}
              disabled={busy}
              className="rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-on-primary hover:bg-primary-hover disabled:opacity-50"
            >
              {confirming === 'delete' ? 'Delete post' : 'Close post'}
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-1">
          <button type="button" onClick={onEdit} className={ACTION_BUTTON}>
            <Pencil {...ICON} size={18} />
            Edit
          </button>
          <button type="button" onClick={() => setConfirming('delete')} className={ACTION_BUTTON}>
            <Trash2 {...ICON} size={18} />
            Delete
          </button>
          {!post.closed && (
            <button type="button" onClick={() => setConfirming('close')} className={ACTION_BUTTON}>
              <CircleCheck {...ICON} size={18} />
              Close
            </button>
          )}
        </div>
      )}
      {error && <p className="mt-2 text-sm text-danger">{error}</p>}
    </div>
  );
}

// Everything a feed search looks through: the post's words, who wrote it, and their skills & interests
const postSearchText = (post) =>
  [post.text, post.author?.name, ...(post.author?.interests || [])].filter(Boolean).join(' ');

// The author's skills & interests that contain one of the searched words, shown on the post
const matchingTags = (post, words) =>
  (post.author?.interests || []).filter((tag) => words.some((w) => tag.toLowerCase().includes(w)));

// One post. Feed.jsx lists these; PostPage.jsx shows one on its own page.
// onOpenPage: adds a "View post" link to the post's own page (left out on that page itself).
// commentsOpen: show the comments straight away.
// "Go together": the campus event a post is about
export function CampusEventTag({ event }) {
  return (
    <p className="mt-3 flex items-center gap-2 rounded-xl bg-soft px-3 py-2 text-sm text-on-soft">
      <GraduationCap {...ICON} size={16} className="shrink-0" />
      <span className="min-w-0">
        <span className="font-semibold">Going together to</span> {event.title}
        <span className="block text-xs opacity-80">{eventTime(event)}{event.location ? ` · ${event.location}` : ''}</span>
      </span>
    </p>
  );
}

export function PostCard({
  post,
  onOpenPage,
  commentsOpen = false,
  onOpenProfile,
  onMessage,
  isMine,
  liked,
  likeError,
  onToggleLike,
  onUpdated,
  onDeleted,
  activity,
  onActivityChange,
  onUnauthorized,
  tagHits = [],
  focused = false,
}) {
  const [editing, setEditing] = useState(false);
  const { author } = post;
  const place = author ? [author.city, author.state].filter(Boolean).join(', ') : '';
  const isOnline = post.mode === 'online';
  const { label: modeLabel, icon: ModeIcon } = POST_MODES.find((m) => m.value === post.mode) || POST_MODES[0];
  // Where someone lives only matters for in-person posts
  const details = [
    post.eventDate ? `When: ${formatEventDate(post.eventDate)}` : '',
    isOnline ? '' : place,
    !isOnline && author?.milesAway != null ? `${author.milesAway} mi away` : '',
    timeAgo(post.createdAt),
  ].filter(Boolean);
  // A real link, so it can be opened in a new tab or copied; a plain click stays in the app
  const openPage = (e) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    onOpenPage(post.id);
  };

  if (editing) {
    return (
      <Composer
        category={post.category}
        post={post}
        onCancel={() => setEditing(false)}
        onUnauthorized={onUnauthorized}
        onPosted={(updated) => {
          onUpdated(updated);
          setEditing(false);
        }}
      />
    );
  }

  return (
    <article
      id={`post-${post.id}`}
      className={`scroll-mt-24 rounded-2xl bg-surface p-5 shadow-sm ${focused ? 'ring-2 ring-primary' : 'ring-1 ring-line'}`}
    >
      {/* On phones Like and Message move under the name when there's no room beside it, instead
          of pushing off the card; from tablets up they stay beside it */}
      <div className="flex flex-wrap items-start justify-between gap-3 sm:flex-nowrap">
        <div className="flex min-w-0 items-start gap-2">
          {author && <StickFigure figure={author.figure} size={36} className="shrink-0" />}
          <div className="min-w-0">
          {author ? (
            <button
              type="button"
              onClick={() => onOpenProfile(author.id)}
              className="break-words text-left font-medium text-ink hover:text-link hover:underline"
            >
              {author.name || 'Unnamed user'}
            </button>
          ) : (
            <span className="font-medium text-muted">Deleted user</span>
          )}
          {author && <VerifiedBadge verified={author.verified} showUnverified className="ml-2 align-middle" />}
          <p className="text-xs text-muted">
            {details.join(' · ')}
            {post.status === 'pending' && <span className="ml-2 rounded-full bg-accent px-2 py-0.5 font-medium text-on-accent">Waiting for review</span>}
            {post.status === 'rejected' && <span className="ml-2 rounded-full bg-danger-soft px-2 py-0.5 font-medium text-danger">Not approved</span>}
            {onOpenPage && (
              <>
                {' · '}
                <a href={`/posts/${post.id}`} onClick={openPage} className="font-medium text-link hover:text-link-hover hover:underline">
                  View post
                </a>
              </>
            )}
          </p>
          <div className="mt-1 flex flex-wrap gap-1">
            <span className="flex items-center gap-1 whitespace-nowrap rounded-full bg-soft px-2 py-0.5 text-xs font-medium text-on-soft">
              <ModeIcon {...ICON} size={14} />
              {modeLabel}
            </span>
            {peopleLabel(post) && (
              <span className="whitespace-nowrap rounded-full bg-soft px-2 py-0.5 text-xs font-medium text-on-soft">
                {peopleLabel(post)}
              </span>
            )}
            {post.closed && (
              <span className="whitespace-nowrap rounded-full bg-soft px-2 py-0.5 text-xs font-medium text-on-soft">
                Closed
              </span>
            )}
          </div>
          </div>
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
      {tagHits.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {tagHits.map((tag) => (
            <span key={tag} className="rounded-full bg-soft px-2.5 py-0.5 text-xs font-medium text-on-soft">
              {tag}
            </span>
          ))}
        </div>
      )}
      {post.campusEvent && <CampusEventTag event={post.campusEvent} />}
      {post.text && (
        <p className="mt-3 whitespace-pre-wrap break-words text-ink">{post.text}</p>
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
      {/* In-person meet-ups: a reminder, and a safety notice before joining (components/MeetSafely.jsx) */}
      {!isOnline && !isMine && author && (
        <MeetSafelyReminder authorName={author.name} authorVerified={Boolean(author.verified)} onOpenAuthor={() => onOpenProfile(author.id)} />
      )}
      <InterestedButton
        postId={post.id}
        isMine={isMine}
        closed={post.closed}
        inPerson={!isOnline}
        author={author}
        onOpenProfile={onOpenProfile}
        onUnauthorized={onUnauthorized}
      />
      <PostActivity
        postId={post.id}
        activity={activity}
        onChange={onActivityChange}
        onOpenProfile={onOpenProfile}
        onUnauthorized={onUnauthorized}
        startOpen={commentsOpen}
      />
      {isMine && (
        <OwnerActions
          post={post}
          onEdit={() => setEditing(true)}
          onUpdated={onUpdated}
          onDeleted={onDeleted}
          onUnauthorized={onUnauthorized}
        />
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
  onOpenPostPage, // opens a post's own page (/posts/:id)
  onUnauthorized,
  focusPostId = null, // opened from a search result: scroll to this post and outline it
  backLabel, // what the Back link says when not the default
}) {
  const [query, setQuery] = useState('');
  const words = searchWords(query);
  // The search the server runs, a moment after typing stops, so it also covers posts
  // not loaded yet. Until then the words below filter the posts already shown.
  const [searched, setSearched] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setSearched(searchWords(query).join(' ')), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [query]);
  const [sort, setSort] = useState('newest');
  // Result of the last fetch, tagged with the category/distance/search it was for,
  // so a stale result reads as "loading" without resetting state in the effect
  const [attempt, setAttempt] = useState(0); // "Try again" bumps this, which loads the feed again
  const composerBox = useRef(null);
  const requestKey = `${category}|${distance}|${searched}|${sort}|${attempt}`;
  // nextCursor: where "Load more" carries on from; null when there are no more posts
  // loadError: the axios error when the feed couldn't load, else null
  const [result, setResult] = useState({ key: null, posts: [], nextCursor: null, loadError: null, locationError: '' });
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState('');
  const loading = result.key !== requestKey;
  const posts = loading ? null : result.posts;
  const { loadError, locationError } = loading ? {} : result;
  const meta = getFeedCategory(category);
  const CategoryIcon = meta?.icon || Star;
  const me = getCurrentUserId();

  const shown = posts && words.length ? posts.filter((p) => matchesAll(words, postSearchText(p))) : posts;

  // Once the posts are in, bring the one picked in search into view
  const focusFound = Boolean(focusPostId && posts?.some((p) => p.id === focusPostId));
  useEffect(() => {
    if (focusFound) document.getElementById(`post-${focusPostId}`)?.scrollIntoView({ block: 'start' });
  }, [focusFound, focusPostId]);

  // Ids of users I've liked; null until loaded
  const [likedIds, setLikedIds] = useState(null);
  const [likesLoadError, setLikesLoadError] = useState('');
  const [likeError, setLikeError] = useState(null); // { postId, message } shown under the post that was clicked
  const likeRequests = useRef(new Set()); // user ids with a like/unlike in flight

  // Reactions and comment counts by post id; a post not in here yet is still loading
  const [activity, setActivity] = useState({});
  const [activityError, setActivityError] = useState('');
  const changeActivity = useCallback((postId, changes) => {
    setActivity((prev) => ({ ...prev, [postId]: { ...prev[postId], ...changes } }));
  }, []);

  // Separate from the posts, so the feed still shows if this part fails
  const loadActivity = useCallback(
    (posts, isCancelled = () => false) => {
      if (posts.length === 0) return;
      axios
        .get('/api/posts/activity', {
          params: { ids: posts.map((p) => p.id).join(',') },
          headers: authHeaders(),
        })
        .then((res) => {
          if (isCancelled()) return;
          setActivity((prev) => ({ ...prev, ...res.data }));
          setActivityError('');
        })
        .catch((err) => {
          if (isCancelled()) return;
          if (err.response?.status === 401) return onUnauthorized?.();
          setActivityError('Could not load reactions and comments. Refresh to try again.');
        });
    },
    [onUnauthorized]
  );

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
    const key = `${category}|${distance}|${searched}|${sort}|${attempt}`;
    axios
      .get('/api/posts', { params: { category, distance, sort, q: searched || undefined }, headers: authHeaders()})
      .then((res) => {
        if (cancelled) return;
        const { posts, nextCursor } = res.data;
        setResult({ key, posts, nextCursor, loadError: null, locationError: '' });
        setMoreError('');
        loadActivity(posts, () => cancelled);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err.response?.status === 401) return onUnauthorized?.();
        const noLocation = err.response?.data?.code === 'NO_LOCATION';
        setResult({
          key,
          posts: [],
          nextCursor: null,
          loadError: noLocation ? null : err,
          locationError: noLocation ? err.response.data.message : '',
        });
      });
    return () => {
      cancelled = true;
    };
  }, [category, distance, sort, searched, attempt, onUnauthorized, loadActivity]);

  // The empty feed's "Write the first post" button
  const focusComposer = () => {
    composerBox.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    composerBox.current?.querySelector('textarea')?.focus({ preventScroll: true });
  };
  // A post picked in Find can be older than the first page: fetch it on its own and put it first
  // (Load more skips it later, as it's already shown)
  const focusFetched = useRef(null);
  const focusMissing = Boolean(focusPostId && posts && !searched && !focusFound);
  useEffect(() => {
    if (!focusMissing || focusFetched.current === `${requestKey}|${focusPostId}`) return;
    focusFetched.current = `${requestKey}|${focusPostId}`;
    const key = requestKey;
    axios
      .get(`/api/posts/${focusPostId}`, { headers: authHeaders() })
      .then((res) => {
        if (res.data.category !== category) return;
        setResult((prev) =>
          prev.key !== key || prev.posts.some((p) => p.id === res.data.id)
            ? prev
            : { ...prev, posts: [res.data, ...prev.posts] }
        );
        loadActivity([res.data]);
      })
      .catch((err) => {
        if (err.response?.status === 401) onUnauthorized?.();
        // Otherwise it was deleted since the search: the feed still shows as normal
      });
  }, [focusMissing, focusPostId, requestKey, category, loadActivity, onUnauthorized]);

  // The next PAGE_SIZE posts (backend/routes/posts.js), added under the ones already shown
  const loadMore = async () => {
    if (loadingMore || !result.nextCursor) return;
    const key = result.key;
    setLoadingMore(true);
    setMoreError('');
    try {
      const res = await axios.get('/api/posts', {
                params: { category, distance, sort, q: searched || undefined, cursor: result.nextCursor }, 
        headers: authHeaders(),
      });
      const { posts, nextCursor } = res.data;
      // Ignore the answer if the category or distance changed while it was loading
      setResult((prev) => {
        if (prev.key !== key) return prev;
        const shown = new Set(prev.posts.map((p) => p.id));
        return { ...prev, posts: [...prev.posts, ...posts.filter((p) => !shown.has(p.id))], nextCursor };
      });
      loadActivity(posts);
    } catch (err) {
      if (err.response?.status === 401) return onUnauthorized?.();
      setMoreError('Could not load more posts. Please try again.');
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <div className="min-h-screen bg-page">
      <header className="border-b border-line bg-surface px-4 py-10 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-2xl">
          <button type="button" onClick={onBack} className="flex items-center gap-1.5 text-sm text-muted hover:text-ink">
            <ArrowLeft {...ICON} size={18} />
            {backLabel || (focusPostId ? 'Back to search' : 'All cards')}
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
        {/* Search first, then where, then the post box */}
        <div>
          <SearchBox
            id="feed-search"
            label={`Search ${category} posts`}
            value={query}
            onChange={setQuery}
            placeholder="Search posts by keyword, person, or skill & interest"
          />
          {words.length > 0 && posts && (
            <p className="mt-2 text-xs text-muted">
              {shown.length === 0
                ? `No posts match "${query.trim()}".`
                : `${shown.length} post${shown.length === 1 ? '' : 's'} match${shown.length === 1 ? 'es' : ''}` +
                  (result.nextCursor ? ' so far. Load more to search older posts.' : '.')}
            </p>
          )}
        </div>

        <div className="mt-4">
          <DistanceFilter value={distance} onChange={onDistanceChange} />
           <div className="mt-3">
            <SortPicker value={sort} onChange={setSort} />
          </div>
          {locationError && <NoLocationNotice message={locationError} />}
        </div>

        <div className="mt-6" ref={composerBox}>
          <Composer
            category={category}
            onUnauthorized={onUnauthorized}
            onPosted={(post) => {
              setResult((prev) => ({ ...prev, posts: [post, ...prev.posts] }));
              changeActivity(post.id, { reactions: {}, myReaction: null, comments: 0 });
            }}
          />
        </div>

        <div className="mt-6 space-y-4">
          {posts === null && <Loading label={searched ? 'Searching…' : 'Loading posts…'} className="" />}
          {loadError && (
            <LoadError error={loadError} what="these posts" onRetry={() => setAttempt((n) => n + 1)} className="" />
          )}
          {likesLoadError && <p className="text-sm text-danger">{likesLoadError}</p>}
          {activityError && <p className="text-sm text-danger">{activityError}</p>}
          {posts?.length === 0 &&
            !searched &&
            !loadError &&
            !locationError &&
            (distance === 'any' ? (
              <EmptyState
                icon={CategoryIcon}
                title={`No posts in ${category} yet`}
                action={{ label: 'Write the first post', onClick: focusComposer }}
                className=""
              >
                Share a project, a plan or a question, and people into {category} can join in.
              </EmptyState>
            ) : (
              <EmptyState
                icon={MapPin}
                title={`No ${category} posts near you yet`}
                action={{ label: 'Show posts from anywhere', onClick: () => onDistanceChange('any') }}
                className=""
              >
                Try a bigger distance, or be the first to post nearby.
              </EmptyState>
            ))}
          {shown?.map((post) => (
            <PostCard
              key={post.id}
              post={post}
              onOpenPage={onOpenPostPage}
              tagHits={words.length ? matchingTags(post, words) : []}
              onOpenProfile={onOpenProfile}
              onMessage={onMessage}
              isMine={post.author?.id === me}
              focused={post.id === focusPostId}
              liked={likedIds && post.author ? likedIds.has(post.author.id) : null}
              likeError={likeError?.postId === post.id ? likeError.message : ''}
              onToggleLike={toggleLike}
              activity={activity[post.id] || null}
              onActivityChange={changeActivity}
              onUpdated={(updated) =>
                setResult((prev) => ({
                  ...prev,
                  posts: prev.posts.map((p) => (p.id === updated.id ? updated : p)),
                }))
              }
              onDeleted={(id) =>
                setResult((prev) => ({ ...prev, posts: prev.posts.filter((p) => p.id !== id) }))
              }
              onUnauthorized={onUnauthorized}
            />
          ))}
          {moreError && <p className="text-sm text-danger">{moreError}</p>}
          {posts?.length > 0 && result.nextCursor && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                onClick={loadMore}
                disabled={loadingMore}
                className="rounded-lg border border-line bg-surface px-5 py-2 text-sm font-medium text-ink hover:bg-soft disabled:opacity-50"
              >
                {loadingMore ? 'Loading…' : 'Load more'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
