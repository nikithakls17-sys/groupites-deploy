// Post pictures: only JPG, PNG and WebP, up to 5 MB each (the server checks the same,
// see backend/utils/pictures.js)
export const PICTURE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const MAX_PICTURE_BYTES = 5 * 1024 * 1024;
export const PICTURE_RULE = 'JPG, PNG or WebP, up to 5 MB';

// What's wrong with a picked file, or '' when it can be added to a post
export function pictureProblem(file) {
  if (!PICTURE_TYPES.includes(file.type)) return `${file.name} isn't a JPG, PNG or WebP picture.`;
  if (file.size > MAX_PICTURE_BYTES) return `${file.name} is over 5 MB.`;
  return '';
}

// Shrinks a picture in the browser before upload so posts stay small.
// Returns a JPEG data URL no larger than maxSize px on its longest side.
export function resizeImage(file, maxSize = 1280, quality = 0.8) {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error(`${file.name} is not a picture.`));
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff'; // transparent PNGs get a white background as JPEG
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`Could not read ${file.name}.`));
    };
    img.src = url;
  });
}
