import { GAME_CONSTRAINTS, type PosterMimeType } from '../types/game';

export interface CompressedPosterResult {
  dataUrl: string;
  mimeType: PosterMimeType;
  width: number;
  height: number;
  sizeKb: number;
}

const MAX_DATA_URL_LENGTH = GAME_CONSTRAINTS.posterData.maxLength - 10000;
const ACCEPTED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read the selected image file.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('The selected file is not a valid image.'));
    img.src = src;
  });
}

/**
 * Resizes and compresses a user-uploaded poster image on an offscreen canvas
 * so it displays crisply in 3:4 cards while staying well below Firestore limits.
 */
export async function compressPosterFile(file: File): Promise<CompressedPosterResult> {
  if (!ACCEPTED_TYPES.has(file.type)) {
    throw new Error('Please choose a JPG, PNG, or WebP poster image.');
  }
  if (file.size > 15 * 1024 * 1024) {
    throw new Error('Poster image must be 15 MB or smaller.');
  }

  const rawUrl = await readFileAsDataUrl(file);
  const img = await loadImage(rawUrl);

  const maxWidth = 600;
  const maxHeight = 800;
  let targetW = img.naturalWidth || maxWidth;
  let targetH = img.naturalHeight || maxHeight;

  const scale = Math.min(1, maxWidth / targetW, maxHeight / targetH);
  targetW = Math.max(1, Math.round(targetW * scale));
  targetH = Math.max(1, Math.round(targetH * scale));

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Image processing is not supported in this browser.');
  }

  const encodeAttempt = (w: number, h: number, quality: number): { url: string; mime: PosterMimeType } => {
    canvas.width = w;
    canvas.height = h;
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);

    const webp = canvas.toDataURL('image/webp', quality);
    if (webp.startsWith('data:image/webp;base64,')) {
      return { url: webp, mime: 'image/webp' };
    }
    const jpeg = canvas.toDataURL('image/jpeg', quality);
    return { url: jpeg, mime: 'image/jpeg' };
  };

  let width = targetW;
  let height = targetH;
  const qualities = [0.84, 0.74, 0.64, 0.52, 0.4];

  for (let pass = 0; pass < 3; pass++) {
    for (const q of qualities) {
      const { url, mime } = encodeAttempt(width, height, q);
      if (url.length <= MAX_DATA_URL_LENGTH && GAME_CONSTRAINTS.posterData.pattern.test(url)) {
        const approxBytes = Math.round((url.length * 3) / 4);
        return {
          dataUrl: url,
          mimeType: mime,
          width,
          height,
          sizeKb: Math.max(1, Math.round(approxBytes / 1024)),
        };
      }
    }
    width = Math.max(240, Math.round(width * 0.78));
    height = Math.max(320, Math.round(height * 0.78));
  }

  throw new Error('Could not compress this poster below the upload limit. Try a smaller image.');
}
