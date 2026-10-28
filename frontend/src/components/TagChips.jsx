// Read-only chips for someone's skills & interests (labels from User.interests)
export default function TagChips({ tags }) {
  return (
    <div className="flex flex-wrap gap-2">
      {tags.map((label) => (
        <span key={label} className="rounded-full bg-soft px-3 py-1 text-sm font-medium text-on-soft">
          {label}
        </span>
      ))}
    </div>
  );
}
