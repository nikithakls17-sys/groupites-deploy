import { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { Laugh, Lightbulb, MessageSquare, PartyPopper, ThumbsUp, Trash2 } from 'lucide-react';
import { authHeaders, getCurrentUserId } from '../utils/auth';
import { timeAgo } from '../utils/time';
import { ICON } from './icons';

const MAX_COMMENT = 1000; // matches backend/routes/postActivity.js
// Values match REACTIONS in backend/models/Reaction.js
const REACTIONS = [
  { kind: 'thumbs-up', label: 'Thumbs up', icon: ThumbsUp },
  { kind: 'celebrate', label: 'Celebrate', icon: PartyPopper },
  { kind: 'funny', label: 'Funny', icon: Laugh },
  { kind: 'idea', label: 'Great idea', icon: Lightbulb },
];

// The list and the "add a comment" box. Only mounted while open, so opening reloads it.
function Comments({ postId, count, onChange, onOpenProfile, onUnauthorized }) {
  const [comments, setComments] = useState(null); // null until loaded
  const [loadError, setLoadError] = useState('');
  const [text, setText] = useState('');
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState('');
  const [confirmingId, setConfirmingId] = useState(null); // comment waiting on "Delete?"
  const [deleting, setDeleting] = useState(false);
  const me = getCurrentUserId();

  useEffect(() => {
    let cancelled = false;
    axios
      .get(`/api/posts/${postId}/comments`, { headers: authHeaders() })
      .then((res) => {
        if (cancelled) return;
        setComments(res.data.comments);
        onChange(postId, { comments: res.data.total }); // others may have commented since the feed loaded
      })
      .catch((err) => {
        if (cancelled) return;
        if (err.response?.status === 401) return onUnauthorized?.();
        setLoadError('Could not load comments.');
      });
    return () => {
      cancelled = true;
    };
  }, [postId, onChange, onUnauthorized]);

  const submit = async (e) => {
    e.preventDefault();
    if (!text.trim()) return;
    setPosting(true);
    setError('');
    try {
      const res = await axios.post(`/api/posts/${postId}/comments`, { text }, { headers: authHeaders() });
      setComments((prev) => [...prev, res.data]);
      onChange(postId, { comments: count + 1 });
      setText('');
    } catch (err) {
      if (err.response?.status === 401) return onUnauthorized?.();
      setError(err.response?.data?.message || 'Could not add your comment. Please try again.');
    } finally {
      setPosting(false);
    }
  };

  const remove = async (id) => {
    setDeleting(true);
    setError('');
    try {
      await axios.delete(`/api/posts/${postId}/comments/${id}`, { headers: authHeaders() });
      setComments((prev) => prev.filter((c) => c.id !== id));
      onChange(postId, { comments: Math.max(0, count - 1) });
      setConfirmingId(null);
    } catch (err) {
      if (err.response?.status === 401) return onUnauthorized?.();
      setError(err.response?.data?.message || 'Could not delete your comment. Please try again.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="mt-3">
      {loadError && <p className="text-sm text-danger">{loadError}</p>}
      {!comments && !loadError && <p className="text-sm text-muted">Loading comments…</p>}
      {comments?.length === 0 && <p className="text-sm text-muted">No comments yet. Be the first!</p>}

      {comments?.length > 0 && (
        <ul className="space-y-3">
          {comments.map((c) => (
            <li key={c.id}>
              <div className="flex items-start justify-between gap-2">
                <p className="min-w-0 text-xs text-muted">
                  {c.author ? (
                    <button
                      type="button"
                      onClick={() => onOpenProfile(c.author.id)}
                      className="text-sm font-medium text-ink hover:text-link hover:underline"
                    >
                      {c.author.name || 'Unnamed user'}
                    </button>
                  ) : (
                    <span className="text-sm font-medium">Deleted user</span>
                  )}
                  {' · '}
                  {timeAgo(c.createdAt)}
                </p>
                {c.author?.id === me && confirmingId !== c.id && (
                  <button
                    type="button"
                    onClick={() => setConfirmingId(c.id)}
                    aria-label="Delete your comment"
                    className="shrink-0 rounded-lg p-1 text-muted hover:bg-soft hover:text-ink"
                  >
                    <Trash2 {...ICON} size={16} />
                  </button>
                )}
              </div>
              <p className="whitespace-pre-wrap break-words text-sm text-ink">{c.text}</p>
              {confirmingId === c.id && (
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <p className="text-sm text-ink">Delete this comment?</p>
                  <button
                    type="button"
                    onClick={() => setConfirmingId(null)}
                    disabled={deleting}
                    className="rounded-lg px-2 py-1 text-sm font-medium text-ink hover:bg-soft disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => remove(c.id)}
                    disabled={deleting}
                    className="rounded-lg bg-primary px-2 py-1 text-sm font-medium text-on-primary hover:bg-primary-hover disabled:opacity-50"
                  >
                    Delete
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {error && <p className="mt-2 text-sm text-danger">{error}</p>}

      {comments && (
        <form onSubmit={submit} className="mt-3 flex items-center gap-2">
          <label htmlFor={`comment-${postId}`} className="sr-only">
            Add a comment
          </label>
          <input
            id={`comment-${postId}`}
            type="text"
            maxLength={MAX_COMMENT}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Add a comment…"
            className="min-w-0 flex-1 rounded-full border border-line bg-surface px-4 py-2 text-sm text-ink focus:border-primary focus:ring-2 focus:ring-primary/30 focus:outline-none"
          />
          <button
            type="submit"
            disabled={posting || !text.trim()}
            className="shrink-0 rounded-lg bg-primary px-3 py-2 text-sm font-medium text-on-primary hover:bg-primary-hover disabled:opacity-50"
          >
            {posting ? 'Posting…' : 'Comment'}
          </button>
        </form>
      )}
    </div>
  );
}

// The reaction buttons and comments under a post.
// activity: { reactions, myReaction, comments }, or null while loading (buttons disabled)
// startOpen: show the comments straight away (the post page)
export default function PostActivity({ postId, activity, onChange, onOpenProfile, onUnauthorized, startOpen = false }) {
  const [open, setOpen] = useState(startOpen);
  const [reactError, setReactError] = useState('');
  const reacting = useRef(false); // ignore clicks until the server answers

  const react = async (kind) => {
    if (reacting.current) return;
    reacting.current = true;
    const before = activity;
    const next = before.myReaction === kind ? null : kind; // clicking my reaction again removes it

    // Show the change right away; undo it if the server says no
    const reactions = { ...before.reactions };
    if (before.myReaction) reactions[before.myReaction] -= 1;
    if (next) reactions[next] = (reactions[next] || 0) + 1;
    onChange(postId, { reactions, myReaction: next });
    setReactError('');

    try {
      const res = next
        ? await axios.put(`/api/posts/${postId}/reaction`, { kind: next }, { headers: authHeaders() })
        : await axios.delete(`/api/posts/${postId}/reaction`, { headers: authHeaders() });
      onChange(postId, res.data);
    } catch (err) {
      if (err.response?.status === 401) return onUnauthorized?.();
      onChange(postId, { reactions: before.reactions, myReaction: before.myReaction });
      setReactError(err.response?.data?.message || 'Could not save your reaction. Please try again.');
    } finally {
      reacting.current = false;
    }
  };

  const commentCount = activity?.comments ?? 0;

  return (
    <div className="mt-4 border-t border-line pt-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="group" aria-label="Reactions" className="flex flex-wrap gap-1.5">
          {REACTIONS.map(({ kind, label, icon: Icon }) => {
            const mine = activity?.myReaction === kind;
            const total = activity?.reactions[kind] || 0;
            return (
              <button
                key={kind}
                type="button"
                onClick={() => react(kind)}
                disabled={!activity}
                aria-pressed={mine}
                aria-label={`${label}: ${total}`}
                title={label}
                className={
                  mine
                    ? 'flex items-center gap-1 rounded-full bg-accent px-2.5 py-1 text-sm font-medium text-on-accent'
                    : 'flex items-center gap-1 rounded-full bg-surface px-2.5 py-1 text-sm font-medium text-ink ring-1 ring-line hover:bg-soft disabled:opacity-50'
                }
              >
                <Icon {...ICON} size={16} />
                {total > 0 && total}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          aria-expanded={open}
          className="flex items-center gap-1.5 rounded-lg px-2 py-1 text-sm font-medium text-ink hover:bg-soft"
        >
          <MessageSquare {...ICON} size={18} />
          {commentCount === 1 ? '1 comment' : commentCount > 1 ? `${commentCount} comments` : 'Comment'}
        </button>
      </div>
      {reactError && <p className="mt-2 text-sm text-danger">{reactError}</p>}
      {open && (
        <Comments
          postId={postId}
          count={commentCount}
          onChange={onChange}
          onOpenProfile={onOpenProfile}
          onUnauthorized={onUnauthorized}
        />
      )}
    </div>
  );
}
