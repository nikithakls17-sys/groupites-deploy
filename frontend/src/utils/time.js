// "just now", "5m ago", "3h ago", "2d ago"
export function timeAgo(date) {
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
