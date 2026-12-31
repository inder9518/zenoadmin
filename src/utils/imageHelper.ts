import { getApiUrl } from '../config/api';

/**
 * High-Speed Image Endpoint URL Resolver
 * Routes /api/images requests to the fastest possible path:
 * 1. When on Cloudflare Worker (zenogallery.inderjeetrao544.workers.dev), uses relative same-origin path (/api/images)
 *    for 0ms TLS/DNS handshake and Cloudflare Edge Cache hits.
 * 2. When on external domains, routes to the authoritative public gallery worker domain or backend.
 */
export function getFastImageEndpointUrl(path: string): string {
  if (!path) return '';
  if (path.startsWith('data:')) return path;

  // Clean dead/deprecated subdomains or tunnel hosts
  let cleaned = path
    .replace(/^https?:\/\/api\.zenogallery\.in/, '')
    .replace(/^https?:\/\/[a-zA-Z0-9-]+\.trycloudflare\.com/, '');

  if (cleaned.startsWith('http://') || cleaned.startsWith('https://')) {
    if (cleaned.includes('zenogallery.in/api/images') || cleaned.includes('workers.dev/api/images')) {
      const match = cleaned.match(/(\/api\/images.*)$/);
      if (match) cleaned = match[1];
      else return cleaned;
    } else {
      return cleaned;
    }
  }
  const cleanPath = cleaned.startsWith('/') ? cleaned : `/${cleaned}`;
  if (typeof window !== 'undefined' && window.location) {
    const origin = window.location.origin;
    if (
      origin.includes('zenogallery.in') ||
      origin.includes('workers.dev') ||
      origin.includes('pages.dev') ||
      origin.includes('localhost') ||
      origin.includes('127.0.0.1')
    ) {
      return cleanPath;
    }
  }
  return getApiUrl(cleanPath);
}

/**
 * Image Optimization, Thumbnail & Cache Busting Helper
 * Converts high-res raw image URLs into featherweight thumbnails
 * and provides URL versioning (?v=...) for instant CDN cache busting.
 */

export const FALLBACK_COVER_IMAGE =
  'https://images.unsplash.com/photo-1519741497674-611481863552?auto=format&fit=crop&w=1200&q=80';

/**
 * Returns a lightweight, high-performance thumbnail URL.
 * - For Unsplash images: converts large 4K files (3MB-8MB) into ~30KB-50KB WebP thumbnails.
 * - For data URLs: returns directly.
 * - For Cloudflare / other URLs: returns as-is or thumbnail variant.
 */
export function getFastThumbnailUrl(
  url?: string | null,
  targetWidth: number = 320,
  quality: number = 70
): string {
  if (!url || typeof url !== 'string') {
    return FALLBACK_COVER_IMAGE;
  }

  const trimmed = url.trim();
  if (!trimmed) return FALLBACK_COVER_IMAGE;

  // Unsplash images support fast dynamic resizing parameters
  if (trimmed.includes('images.unsplash.com')) {
    try {
      const baseUrl = trimmed.split('?')[0];
      return `${baseUrl}?auto=format&fit=crop&w=${targetWidth}&q=${quality}`;
    } catch {
      return trimmed;
    }
  }

  return trimmed;
}

/**
 * Returns the best compressed thumbnail for grid display.
 * Prefers photo.thumbnailUrl (low-overhead WebP), falling back to optimized photo.url.
 */
export function getGridThumbnailUrl(
  photo?: { url?: string | null; thumbnailUrl?: string | null; storageKey?: string | null } | null,
  targetWidth: number = 320,
  quality: number = 70
): string {
  if (!photo) return FALLBACK_COVER_IMAGE;

  // 1. Data URLs (Instant 0ms display)
  if (photo.thumbnailUrl && photo.thumbnailUrl.startsWith('data:image/')) {
    return photo.thumbnailUrl;
  }
  if (photo.url && photo.url.startsWith('data:image/')) {
    return photo.url;
  }

  const thumb = photo.thumbnailUrl?.trim() || '';
  const rawUrl = photo.url?.trim() || '';
  const storageKey = (photo as any).storageKey?.trim() || '';

  let candidate = thumb || rawUrl;
  if (!candidate) return FALLBACK_COVER_IMAGE;

  // 2. Unsplash dynamic resize
  if (candidate.includes('images.unsplash.com')) {
    const baseUrl = candidate.split('?')[0];
    return `${baseUrl}?auto=format&fit=crop&w=${targetWidth}&q=${quality}`;
  }

  // 3. Clean dummy/unreachable domains and map directly to /api/images
  if (candidate.includes('7eb32d9b99b34f4b9365a8ed7624754a') || candidate.includes('example.com')) {
    const keyMatch = candidate.match(/(gallery\/[^?#]+)/) || candidate.match(/\.r2\.dev\/([^?#]+)/);
    const extractedKey = storageKey || (keyMatch ? keyMatch[1] : '');
    if (extractedKey) {
      return getFastImageEndpointUrl(`/api/images?key=${encodeURIComponent(extractedKey)}&w=${targetWidth}&q=${quality}`);
    }
  }

  if (storageKey && (candidate.startsWith('http://localhost') || candidate.includes('dummy') || !candidate)) {
    return getFastImageEndpointUrl(`/api/images?key=${encodeURIComponent(storageKey)}&w=${targetWidth}&q=${quality}`);
  }

  // 4. Attach target width & quality for fast compressed thumbnail delivery
  if (candidate.includes('/api/images')) {
    let clean = candidate;
    if (!clean.includes('w=')) {
      const sep = clean.includes('?') ? '&' : '?';
      clean = `${clean}${sep}w=${targetWidth}&q=${quality}`;
    }
    return getFastImageEndpointUrl(clean);
  }

  if (candidate.startsWith('/api/')) {
    return getFastImageEndpointUrl(candidate);
  }

  return candidate;
}

/**
 * Appends a version query parameter (?v=...) to an image URL for CDN cache busting.
 * When an image or data is updated, this guarantees users never see stale cached data.
 * If the URL is empty or already a data: URI, returns it as-is.
 */
export function getVersionedImageUrl(
  url?: string | null,
  version?: string | number | null
): string {
  if (!url || typeof url !== 'string') return '';
  let trimmed = url.trim();
  if (!trimmed || trimmed.startsWith('data:')) return trimmed;

  // Route relative /api/ URLs through the fast edge image resolver
  if (trimmed.startsWith('/api/')) {
    trimmed = getFastImageEndpointUrl(trimmed);
  }

  // Preserve signed URLs (e.g. S3 presigned URLs where modifying params invalidates the signature)
  if (trimmed.includes('X-Amz-') || trimmed.includes('Signature=') || trimmed.includes('sig=')) {
    return trimmed;
  }

  const v = version ? String(version) : '';
  if (!v) return trimmed;

  const separator = trimmed.includes('?') ? '&' : '?';
  return `${trimmed}${separator}v=${encodeURIComponent(v)}`;
}

/**
 * Resolves the 100% original full-resolution DSLR image URL for viewing in full screen or modal.
 * - Handles raw data URIs untouched.
 * - Automatically detects and cleans dummy/mock placeholder R2 domains (e.g. pub-7eb32d9b99b34f4b9365a8ed7624754a.r2.dev),
 *   converting them to stream directly from `/api/images?key=...`.
 * - Falls back cleanly to `/api/images?key=...` if storageKey is known.
 * - Never returns a low-resolution thumbnail unless absolutely no original photo exists.
 */
export function getResolvedFullImageUrl(
  photo?: { url?: string | null; storageKey?: string | null; thumbnailUrl?: string | null } | null
): string {
  if (!photo) return '';
  const url = photo.url?.trim() || '';
  const storageKey = photo.storageKey?.trim() || '';

  // 1. Data URLs are already 100% full original image
  if (url.startsWith('data:')) return url;

  // 2. If URL contains known dummy / fake placeholder domain, extract key and route through /api/images
  if (url.includes('7eb32d9b99b34f4b9365a8ed7624754a') || url.includes('example.com')) {
    const keyMatch = url.match(/(gallery\/[^?#]+)/) || url.match(/\.r2\.dev\/(.+)$/);
    const extractedKey = storageKey || (keyMatch ? keyMatch[1] : '');
    if (extractedKey) {
      return getFastImageEndpointUrl(`/api/images?key=${encodeURIComponent(extractedKey)}`);
    }
  }

  // 3. If url is relative /api/ endpoint, route through fast edge resolver!
  if (url.startsWith('/api/')) {
    return getFastImageEndpointUrl(url);
  }

  // 4. If url is valid and not dummy, return direct url
  if (url) {
    return url;
  }

  // 5. If url is empty or dummy, but storageKey exists
  if (storageKey) {
    return getFastImageEndpointUrl(`/api/images?key=${encodeURIComponent(storageKey)}`);
  }

  // 6. Fallback to thumbnailUrl only if no full url exists
  const fallback = photo.thumbnailUrl?.trim() || '';
  if (fallback.startsWith('/api/')) {
    return getFastImageEndpointUrl(fallback);
  }
  return fallback;
}

/**
 * Preload an image into the browser cache
 */
export function preloadImageElement(src: string): Promise<void> {
  return new Promise(resolve => {
    if (!src) return resolve();
    const img = new Image();
    img.src = src;
    img.onload = () => resolve();
    img.onerror = () => resolve();
  });
}
