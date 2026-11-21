// Everything Find remembers. Kept in App.jsx, so coming Back from a result shows the same search.
export const EMPTY_SEARCH = {
  view: 'search', // search | fun | surprise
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
  from: '', // YYYY-MM-DD: posts happening on or after this day
  to: '', // ...and on or before this day
  people: '', // posts whose people-needed range includes this number
};
