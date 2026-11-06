import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import axios from 'axios';
import { Award, BadgeCheck, ExternalLink, Pencil, Plus, Trash2 } from 'lucide-react';
import { authHeaders } from '../utils/auth';
import { ICON } from './icons';

const INPUT =
  'mt-1 block w-full rounded-lg border border-line bg-surface px-3 py-2 text-ink shadow-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary';
const ACTION_BUTTON =
  'flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium text-ink hover:bg-soft disabled:opacity-50';
const PRIMARY_BUTTON =
  'rounded-lg bg-primary px-4 py-2 text-sm font-medium text-on-primary hover:bg-primary-hover disabled:opacity-50';

// "2025-06-12" -> "Jun 2025". Built from the parts so the time zone can't shift the month.
function formatDate(date) {
  if (!date) return '';
  const [year, month] = date.split('-').map(Number);
  return new Date(year, month - 1).toLocaleDateString([], { month: 'short', year: 'numeric' });
}

// Same order as the API: newest first, undated last
const newestFirst = (list) => [...list].sort((a, b) => b.date.localeCompare(a.date));

// Adds a certification, or edits one when `certification` is passed.
// `skills` are my skills & interests; the certification is linked to one of them.
function CertificationForm({ certification, skills, onSaved, onCancel, onUnauthorized }) {
  const [serverError, setServerError] = useState('');
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    defaultValues: {
      name: certification?.name || '',
      issuer: certification?.issuer || '',
      date: certification?.date || '',
      link: certification?.link || '',
      skill: skills.includes(certification?.skill) ? certification.skill : '',
    },
  });

  const onSubmit = async (data) => {
    setServerError('');
    try {
      const res = certification
        ? await axios.put(`/api/certifications/${certification.id}`, data, { headers: authHeaders() })
        : await axios.post('/api/certifications', data, { headers: authHeaders() });
      onSaved(res.data);
    } catch (err) {
      if (err.response?.status === 401) return onUnauthorized?.();
      setServerError(err.response?.data?.message || 'Could not save. Please try again.');
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 rounded-xl bg-page p-4 ring-1 ring-line">
      {serverError && (
        <p role="alert" className="text-sm text-danger">
          {serverError}
        </p>
      )}
      <div>
        <label htmlFor="cert-name" className="block text-sm font-medium text-ink">
          Certification name
        </label>
        <input
          id="cert-name"
          type="text"
          maxLength={120}
          placeholder="e.g. AWS Cloud Practitioner"
          className={INPUT}
          {...register('name', { validate: (v) => Boolean(v.trim()) || 'Add the certification name' })}
        />
        {errors.name && <p className="mt-1 text-sm text-danger">{errors.name.message}</p>}
      </div>
      <div>
        <label htmlFor="cert-issuer" className="block text-sm font-medium text-ink">
          Issued by
        </label>
        <input
          id="cert-issuer"
          type="text"
          maxLength={120}
          placeholder="e.g. Amazon Web Services"
          className={INPUT}
          {...register('issuer', { validate: (v) => Boolean(v.trim()) || 'Add who issued it' })}
        />
        {errors.issuer && <p className="mt-1 text-sm text-danger">{errors.issuer.message}</p>}
      </div>
      <div>
        <label htmlFor="cert-skill" className="block text-sm font-medium text-ink">
          Skill it shows
        </label>
        <select
          id="cert-skill"
          className={INPUT}
          {...register('skill', { validate: (v) => Boolean(v) || 'Pick the skill this certification is for' })}
        >
          <option value="">Choose one of your skills…</option>
          {skills.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        {errors.skill && <p className="mt-1 text-sm text-danger">{errors.skill.message}</p>}
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="cert-date" className="block text-sm font-medium text-ink">
            Date earned (optional)
          </label>
          <input id="cert-date" type="date" className={INPUT} {...register('date')} />
        </div>
        <div>
          <label htmlFor="cert-link" className="block text-sm font-medium text-ink">
            Link (optional)
          </label>
          <input
            id="cert-link"
            type="text"
            inputMode="url"
            maxLength={500}
            placeholder="https://…"
            className={INPUT}
            {...register('link')}
          />
        </div>
      </div>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className={ACTION_BUTTON}>
          Cancel
        </button>
        <button type="submit" disabled={isSubmitting} className={PRIMARY_BUTTON}>
          {isSubmitting ? 'Saving…' : 'Save'}
        </button>
      </div>
    </form>
  );
}

// A user's certifications: read-only on someone else's profile (hidden when they
// have none), with add / edit / delete on your own Profile page. Each one is linked to
// a skill; `skills` (my skills & interests) fills that choice when editable.
export default function Certifications({
  userId,
  editable = false,
  skills = [],
  onEditSkills,
  className = '',
  onUnauthorized,
}) {
  const [certifications, setCertifications] = useState(null); // null until loaded
  const [loadError, setLoadError] = useState('');
  const [openForm, setOpenForm] = useState(null); // 'new', the id being edited, or null
  const [confirmingId, setConfirmingId] = useState(null); // id waiting on "Delete?"
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  useEffect(() => {
    let cancelled = false;
    axios
      .get(`/api/certifications/user/${userId}`, { headers: authHeaders() })
      .then((res) => {
        if (!cancelled) setCertifications(res.data);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err.response?.status === 401) return onUnauthorized?.();
        setLoadError('Could not load certifications.');
      });
    return () => {
      cancelled = true;
    };
  }, [userId, onUnauthorized]);

  const saved = (certification) => {
    setCertifications((prev) =>
      newestFirst(
        openForm === 'new'
          ? [certification, ...prev]
          : prev.map((c) => (c.id === certification.id ? certification : c))
      )
    );
    setOpenForm(null);
  };

  const remove = async (id) => {
    setDeleting(true);
    setDeleteError('');
    try {
      await axios.delete(`/api/certifications/${id}`, { headers: authHeaders() });
      setCertifications((prev) => prev.filter((c) => c.id !== id));
      setConfirmingId(null);
    } catch (err) {
      if (err.response?.status === 401) return onUnauthorized?.();
      setDeleteError(err.response?.data?.message || 'Could not delete. Please try again.');
    } finally {
      setDeleting(false);
    }
  };

  if (!editable && !loadError && !certifications?.length) return null;

  return (
    <section className={className}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-h3 text-ink">Certifications</h2>
        {editable && certifications && openForm !== 'new' && (
          <button
            type="button"
            onClick={() => {
              setOpenForm('new');
              setConfirmingId(null);
            }}
            className={ACTION_BUTTON}
          >
            <Plus {...ICON} size={18} />
            Add
          </button>
        )}
      </div>

      {loadError && <p className="mt-3 text-sm text-danger">{loadError}</p>}
      {editable && !certifications && !loadError && <p className="mt-3 text-base text-muted">Loading…</p>}

      {openForm === 'new' && skills.length === 0 && (
        <div className="mt-4 rounded-xl bg-page p-4 text-sm text-ink ring-1 ring-line">
          <p>Each certification is linked to one of your skills. Add a skill first.</p>
          <div className="mt-3 flex gap-2">
            <button type="button" onClick={() => setOpenForm(null)} className={ACTION_BUTTON}>
              Cancel
            </button>
            {onEditSkills && (
              <button type="button" onClick={onEditSkills} className={PRIMARY_BUTTON}>
                Add skills &amp; interests
              </button>
            )}
          </div>
        </div>
      )}
      {openForm === 'new' && skills.length > 0 && (
        <div className="mt-4">
          <CertificationForm
            skills={skills}
            onSaved={saved}
            onCancel={() => setOpenForm(null)}
            onUnauthorized={onUnauthorized}
          />
        </div>
      )}

      {certifications?.length === 0 && openForm !== 'new' && (
        <p className="mt-3 text-base text-muted">
          Optional: add any certifications you&apos;d like other members to see.
        </p>
      )}

      {certifications?.length > 0 && (
        <ul className="mt-4 space-y-4">
          {certifications.map((c) =>
            openForm === c.id ? (
              <li key={c.id}>
                <CertificationForm
                  certification={c}
                  skills={skills}
                  onSaved={saved}
                  onCancel={() => setOpenForm(null)}
                  onUnauthorized={onUnauthorized}
                />
              </li>
            ) : (
              <li key={c.id}>
                <div className="flex items-start gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-soft text-primary">
                    <Award {...ICON} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="break-words font-medium text-ink">{c.name}</p>
                    <p className="break-words text-sm text-muted">
                      {[c.issuer, formatDate(c.date)].filter(Boolean).join(' · ')}
                    </p>
                    {c.skill && (
                      <p className="mt-1 inline-flex items-center gap-1 rounded-full bg-soft px-2.5 py-0.5 text-xs font-medium text-on-soft">
                        <BadgeCheck {...ICON} size={14} />
                        {c.skill}
                      </p>
                    )}
                    {editable && !c.skill && (
                      <p className="mt-1 text-xs text-muted">Not linked to a skill yet. Edit it to pick one.</p>
                    )}
                    {c.link && (
                      <a
                        href={c.link}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-1 inline-flex items-center gap-1 text-sm font-medium text-link hover:text-link-hover"
                      >
                        View certificate
                        <ExternalLink {...ICON} size={14} />
                      </a>
                    )}
                  </div>
                </div>

                {editable && confirmingId === c.id && (
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 pl-10">
                    <p className="text-sm text-ink">Delete this certification?</p>
                    <div className="flex gap-1">
                      <button
                        type="button"
                        onClick={() => setConfirmingId(null)}
                        disabled={deleting}
                        className={ACTION_BUTTON}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => remove(c.id)}
                        disabled={deleting}
                        className="rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-on-primary hover:bg-primary-hover disabled:opacity-50"
                      >
                        Delete
                      </button>
                    </div>
                    {deleteError && <p className="w-full text-sm text-danger">{deleteError}</p>}
                  </div>
                )}
                {editable && confirmingId !== c.id && (
                  <div className="mt-1 flex flex-wrap gap-1 pl-10">
                    <button
                      type="button"
                      onClick={() => {
                        setOpenForm(c.id);
                        setConfirmingId(null);
                      }}
                      className={ACTION_BUTTON}
                    >
                      <Pencil {...ICON} size={18} />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmingId(c.id);
                        setDeleteError('');
                      }}
                      className={ACTION_BUTTON}
                    >
                      <Trash2 {...ICON} size={18} />
                      Delete
                    </button>
                  </div>
                )}
              </li>
            )
          )}
        </ul>
      )}
    </section>
  );
}
