// Safe defaults for what the API sends back, so a missing field (an empty database, an older
// account without a location, a deleted author) can never crash a page. If the API answers with
// something unexpected (e.g. an HTML page when VITE_API_URL is wrong), pages get empty lists.
export const list = (v) => (Array.isArray(v) ? v : []);
export const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});

const NOBODY = { id: null, name: 'Unnamed user', avatar: null, figure: null };
export const author = (a) => ({ ...NOBODY, ...obj(a), name: obj(a).name || NOBODY.name });

export const safePost = (p) => {
  const post = obj(p);
  return { ...post, author: author(post.author), tags: list(post.tags), category: post.category || 'Other', text: post.text || '' };
};
export const safePosts = (v) => list(v).filter((p) => p && p.id).map(safePost);

// GET /api/map -> { posts, free, campus, center, university }
export const safeMap = (d) => {
  const data = obj(d);
  return {
    ...data,
    posts: safePosts(data.posts).filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng)),
    free: list(data.free).filter((f) => f && Number.isFinite(f.lat) && Number.isFinite(f.lng)),
    campus: list(data.campus).filter((e) => e && Number.isFinite(e.lat) && Number.isFinite(e.lng)),
  };
};

// GET /api/nearby -> { places: [{ posts }], ... }
export const safeNearby = (d) => {
  const data = obj(d);
  return { ...data, places: list(data.places).filter(Boolean).map((pl) => ({ ...pl, posts: safePosts(pl.posts) })) };
};

// GET /api/users/:id -> a person
export const safePerson = (u) => {
  const user = obj(u);
  return { ...user, name: user.name || 'Unnamed user', interests: list(user.interests), skills: list(user.skills), categories: list(user.categories) };
};
