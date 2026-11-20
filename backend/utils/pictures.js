// Post pictures: only JPG, PNG and WebP, up to 5 MB each (frontend/src/utils/images.js checks the
// same before upload). A picture arrives as a data URL; it's judged by its first bytes, what the
// file really is, not only by the type the data URL claims.
const MAX_PICTURE_BYTES = 5 * 1024 * 1024;
const MAX_DATA_URL_CHARS = Math.ceil(MAX_PICTURE_BYTES / 3) * 4 + 30; // base64 plus the "data:..." prefix
const PICTURE_DATA_URL = /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/;

// The first bytes each kind of file starts with
const LOOKS_LIKE = {
  jpeg: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  png: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  webp: (b) => b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP',
};

// What's wrong with picture number n, or null when it's fine
function pictureProblem(img, n) {
  const name = `Picture ${n}`;
  if (typeof img !== 'string') return `${name} isn't a picture.`;
  if (img.length > MAX_DATA_URL_CHARS) return `${name} is over 5 MB.`;
  const match = img.match(PICTURE_DATA_URL);
  if (!match) return `${name} isn't a JPG, PNG or WebP picture.`;

  const base64 = match[2];
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  if ((base64.length / 4) * 3 - padding > MAX_PICTURE_BYTES) return `${name} is over 5 MB.`;
  const type = match[1] === 'jpg' ? 'jpeg' : match[1];
  if (!LOOKS_LIKE[type](Buffer.from(base64.slice(0, 16), 'base64'))) {
    return `${name} isn't a real JPG, PNG or WebP picture.`;
  }
  return null;
}

// The first problem among several pictures; skip(img) leaves out ones already saved (edits)
const firstPictureProblem = (images, skip = () => false) =>
  images.map((img, i) => (skip(img) ? null : pictureProblem(img, i + 1))).find(Boolean) || null;

module.exports = { pictureProblem, firstPictureProblem, MAX_PICTURE_BYTES };
