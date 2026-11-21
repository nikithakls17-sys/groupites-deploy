const crypto = require('crypto');

// Post pictures on Cloudinary, through its web API (no SDK needed). Set CLOUDINARY_CLOUD_NAME,
// CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET in .env. Without them, pictures are kept in
// MongoDB as before, so the app still works on a laptop that has no keys.
const FOLDER = 'groupites/posts';
const TIMEOUT_MS = 20000;

const isConfigured = () =>
  Boolean(process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET);

// Cloudinary checks a SHA-1 of the parameters, sorted by name as a=1&b=2, followed by the secret.
// `unsigned` holds what is sent but not signed (the picture itself).
async function callCloudinary(action, params, unsigned = {}) {
  const toSign = Object.keys(params)
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join('&');
  const signature = crypto.createHash('sha1').update(toSign + process.env.CLOUDINARY_API_SECRET).digest('hex');

  const form = new FormData();
  const fields = { ...params, ...unsigned, api_key: process.env.CLOUDINARY_API_KEY, signature };
  Object.entries(fields).forEach(([key, value]) => form.append(key, value));

  const res = await fetch(`https://api.cloudinary.com/v1_1/${process.env.CLOUDINARY_CLOUD_NAME}/image/${action}`, {
    method: 'POST',
    body: form,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Cloudinary ${action} failed: ${data.error?.message || res.status}`);
  return data;
}

const timestamp = () => Math.floor(Date.now() / 1000);

// "https://res.cloudinary.com/<cloud>/image/upload/v123/groupites/posts/abc.jpg" -> "groupites/posts/abc"
function publicIdOf(url) {
  if (!isConfigured() || typeof url !== 'string') return null;
  const prefix = `https://res.cloudinary.com/${process.env.CLOUDINARY_CLOUD_NAME}/image/upload/`;
  if (!url.startsWith(prefix)) return null; // a picture stored in MongoDB, or someone else's
  const id = url.slice(prefix.length).replace(/^v\d+\//, '').replace(/\.[a-z0-9]+$/i, '');
  return id.startsWith(`${FOLDER}/`) ? id : null;
}

// Removes pictures from Cloudinary. Never throws: a picture left behind shouldn't fail the request.
async function deleteImages(urls) {
  const ids = urls.map(publicIdOf).filter(Boolean);
  await Promise.all(
    ids.map((publicId) =>
      callCloudinary('destroy', { public_id: publicId, timestamp: timestamp() }).catch((err) =>
        console.error(`Could not delete ${publicId} from Cloudinary:`, err.message)
      )
    )
  );
}

let warnedNoKeys = false;

// Uploads pictures (data URLs from the browser) and returns their Cloudinary addresses, in order.
// If any upload fails, the others are removed again and the error is thrown.
async function storeImages(dataUrls) {
  if (dataUrls.length === 0) return [];
  if (!isConfigured()) {
    if (!warnedNoKeys) {
      console.warn('Cloudinary keys are not set in .env, so post pictures are stored in MongoDB');
      warnedNoKeys = true;
    }
    return dataUrls;
  }

  const results = await Promise.allSettled(
    dataUrls.map((file) =>
      // allowed_formats: Cloudinary refuses anything else too, as a second check after utils/pictures.js
      callCloudinary('upload', { allowed_formats: 'jpg,png,webp', folder: FOLDER, timestamp: timestamp() }, { file })
    )
  );
  const uploaded = results.filter((r) => r.status === 'fulfilled').map((r) => r.value.secure_url);
  if (uploaded.length < dataUrls.length) {
    await deleteImages(uploaded);
    throw results.find((r) => r.status === 'rejected').reason;
  }
  return uploaded;
}

// Uploads pictures AND checks them for nudity, violence and the like with Cloudinary's
// "Amazon Rekognition AI Moderation" add-on (set CLOUDINARY_MODERATION=aws_rek after turning the
// add-on on in the Cloudinary console). Added for content moderation; storeImages above is unchanged.
// -> { urls, verdict: 'allowed' | 'rejected' | 'pending', reason }
//   rejected: the pictures were removed again; the post must not be saved
//   pending:  saved, but an admin has to look (no moderation set up, or Cloudinary said pending)
async function storeImagesChecked(dataUrls) {
  if (dataUrls.length === 0) return { urls: [], verdict: 'allowed', reason: '' };
  const moderation = process.env.CLOUDINARY_MODERATION;
  if (!isConfigured() || !moderation) {
    return { urls: await storeImages(dataUrls), verdict: 'pending', reason: 'Pictures need a quick review' };
  }

  const results = await Promise.allSettled(
    dataUrls.map((file) =>
      callCloudinary('upload', { allowed_formats: 'jpg,png,webp', folder: FOLDER, moderation, timestamp: timestamp() }, { file })
    )
  );
  const ok = results.filter((r) => r.status === 'fulfilled').map((r) => r.value);
  if (ok.length < dataUrls.length) {
    await deleteImages(ok.map((u) => u.secure_url));
    throw results.find((r) => r.status === 'rejected').reason;
  }
  const urls = ok.map((u) => u.secure_url);
  const statuses = ok.map((u) => (Array.isArray(u.moderation) ? u.moderation[0]?.status : null) || 'pending');
  if (statuses.includes('rejected')) {
    await deleteImages(urls);
    return { urls: [], verdict: 'rejected', reason: "One of your pictures isn't allowed on Groupites. Please choose a different one." };
  }
  if (statuses.every((s) => s === 'approved')) return { urls, verdict: 'allowed', reason: '' };
  return { urls, verdict: 'pending', reason: 'Pictures need a quick review' };
}

// A small thumbnail of a post's first Cloudinary picture, for lists and pop-ups.
// Pictures stored in MongoDB (older posts, no keys) are skipped: they're too big to send.
function thumbnailOf(images = []) {
  const first = images.find((img) => typeof img === 'string' && img.startsWith('https://res.cloudinary.com/'));
  return first ? first.replace('/image/upload/', '/image/upload/c_fill,w_96,h_96,q_auto,f_auto/') : null;
}

module.exports = { storeImages, storeImagesChecked, deleteImages, isConfigured, thumbnailOf };
