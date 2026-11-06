// Words of a search, normalised; a match needs every word (in any order)
export const searchWords = (query) => query.trim().toLowerCase().split(/\s+/).filter(Boolean);

export const matchesAll = (words, haystack) => {
  const text = haystack.toLowerCase();
  return words.every((w) => text.includes(w));
};
