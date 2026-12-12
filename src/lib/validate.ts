// Server-side validation for user-supplied gallery data (GA-04).
// Everything here ends up in HTML attributes / CSS on every visitor's page.

const PUBLIC_IMAGE_PREFIX = 'https://img.penumbrae.uk/';
const LEGACY_IMAGE_PREFIX = '/images/posts/';
const LQIP_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const UNLISTED_TOKEN_RE = /^[A-Za-z0-9_-]{12,64}$/;

export function isValidStackId(id: unknown): id is string {
  return typeof id === 'string' && ID_RE.test(id);
}

export function isValidUnlistedToken(token: unknown): token is string {
  return typeof token === 'string' && UNLISTED_TOKEN_RE.test(token);
}

export function cleanCategory(val: unknown): string {
  if (typeof val !== 'string') return '';
  const cleaned = val.replace(/[\u0000-\u001F\u007F]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60);
  if (!cleaned || cleaned.toLowerCase() === 'general') return '';
  return cleaned;
}

function cleanDimension(val: unknown): number | null {
  const num = typeof val === 'number' ? val : typeof val === 'string' && /^\d+$/.test(val) ? Number(val) : NaN;
  return Number.isInteger(num) && num >= 1 && num <= 30000 ? num : null;
}

export function isValidImageUrl(url: unknown): url is string {
  if (typeof url !== 'string') return false;
  if (url.startsWith(LEGACY_IMAGE_PREFIX)) return !url.includes('..') && /^[A-Za-z0-9_./%-]+$/.test(url);
  if (!url.startsWith(PUBLIC_IMAGE_PREFIX)) return false;
  try {
    return new URL(url).hostname === 'img.penumbrae.uk';
  } catch {
    return false;
  }
}

export interface CleanImage {
  photoId: number | null;
  url: string;
  thumbnail_url: string | null;
  lqip: string | null;
  isPortrait: boolean | null;
  width: number | null;
  height: number | null;
}

/**
 * Normalises one image entry (string URL or object). Returns null if the main URL is not acceptable.
 * Optional fields that fail validation are dropped rather than rejected.
 */
export function cleanImage(img: unknown): CleanImage | null {
  const obj: any = typeof img === 'string' ? { url: img } : img;
  if (!obj || typeof obj !== 'object' || !isValidImageUrl(obj.url)) return null;
  const rawPid = obj.photoId;
  const parsedPid =
    typeof rawPid === 'number' && Number.isInteger(rawPid) && rawPid > 0
      ? rawPid
      : typeof rawPid === 'string' && /^\d+$/.test(rawPid)
      ? Number(rawPid)
      : null;
  const width = cleanDimension(obj.width);
  const height = cleanDimension(obj.height);
  const explicitPortrait = typeof obj.isPortrait === 'boolean' ? obj.isPortrait : null;
  const derivedPortrait = explicitPortrait !== null ? explicitPortrait : width && height ? height > width : null;
  return {
    photoId: parsedPid,
    url: obj.url,
    thumbnail_url: isValidImageUrl(obj.thumbnail_url) ? obj.thumbnail_url : null,
    lqip: typeof obj.lqip === 'string' && LQIP_RE.test(obj.lqip) ? obj.lqip : null,
    isPortrait: derivedPortrait,
    width,
    height,
  };
}

/** All-or-nothing: returns null if any entry is invalid, so a stack is never partially rewritten. */
export function cleanImages(images: unknown): CleanImage[] | null {
  if (!Array.isArray(images)) return null;
  const out: CleanImage[] = [];
  for (const img of images) {
    const c = cleanImage(img);
    if (!c) return null;
    out.push(c);
  }
  return out;
}

export function validateText(val: unknown, maxLen: number, fieldName: string): string {
  if (typeof val !== 'string') {
    throw new Error(`${fieldName} must be a string`);
  }
  if (val.length > maxLen) {
    throw new Error(`${fieldName} exceeds maximum length of ${maxLen}`);
  }
  return val;
}
