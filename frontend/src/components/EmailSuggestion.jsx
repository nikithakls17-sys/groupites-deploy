// "Did you mean jamie@ucmo.edu?" with one click to use it
export default function EmailSuggestion({ suggestions, onPick }) {
  if (!suggestions?.length) return null;
  return (
    <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink">
      Did you mean
      {suggestions.map((s, i) => (
        <span key={s}>
          <button type="button" onClick={() => onPick(s)} className="font-medium text-link underline hover:text-link-hover">
            {s}
          </button>
          {i < suggestions.length - 1 ? ' or' : '?'}
        </span>
      ))}
    </p>
  );
}
