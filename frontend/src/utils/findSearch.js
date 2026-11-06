// Everything Find remembers. Kept in App.jsx, so coming Back from a result shows the same search.
export const EMPTY_SEARCH = {
  view: 'search', // search | fun
  q: '',
  type: 'all', // all | people | posts
  tag: '',
  tagKind: 'any', // any | skill | interest
  certified: false,
  card: '',
  mode: '', // '' | in-person | online
  open: false,
  university: false,
  distance: 'any',
};
