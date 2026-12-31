/**
 * Centralized API & Backend Configuration
 * Supports hosting Frontend, Backend, and Admin separately (e.g. VPS backend + Cloudflare Pages frontend + Vercel admin)
 */

export function getBackendUrl(): string {
  if (typeof window !== 'undefined') {
    try {
      // Remove any stale or dead backend URLs stored from previous setups
      const stored = localStorage.getItem('lumina_backend_url');
      if (stored) {
        if (
          stored.includes('api.zenogallery.in') ||
          stored.includes('trycloudflare.com') ||
          stored.includes('localhost') ||
          stored.includes('127.0.0.1')
        ) {
          localStorage.removeItem('lumina_backend_url');
        } else if (stored.startsWith('http') && !stored.includes('localhost')) {
          return stored.replace(/\/+$/, '');
        }
      }
    } catch {}

    const envUrl = ((import.meta as any).env?.VITE_BACKEND_URL || '').trim();
    if (
      envUrl &&
      !envUrl.includes('api.zenogallery.in') &&
      !envUrl.includes('trycloudflare.com') &&
      !envUrl.includes('localhost')
    ) {
      return envUrl.replace(/\/+$/, '');
    }
  }
  return 'https://zenogallery.in';
}

export const BACKEND_URL = getBackendUrl();

/**
 * Returns the full URL for an API endpoint on the backend.
 * e.g. getApiUrl('/api/images?key=...') -> 'https://api.yourdomain.com/api/images?key=...'
 */
export function getApiUrl(path: string): string {
  if (!path) return '';
  if (path.startsWith('http://') || path.startsWith('https://') || path.startsWith('data:')) {
    return path;
  }
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  const base = getBackendUrl();
  if (!base) {
    return cleanPath;
  }
  return `${base}${cleanPath}`;
}

/**
 * Returns the Public Website (Cloudflare Pages or custom domain) base URL.
 * Used for generating Album Share Links, Client Selection Gallery Links, and QR codes from the Admin Panel.
 *
 * Priority:
 * 1. customUrl / siteSettings.publicGalleryUrl (configured directly in Admin Panel Site Settings)
 * 2. VITE_PUBLIC_GALLERY_URL / VITE_FRONTEND_URL environment variable
 * 3. Fallback: window.location.origin
 */
export function getPublicGalleryBaseUrl(customUrl?: string | null): string {
  const custom = (customUrl || '').trim().replace(/\/+$/, '');
  const isLegacyOrAdminHost = (u: string) =>
    u.includes('workers.dev') ||
    u.includes('pages.dev') ||
    u.includes('vercel.app') ||
    u.includes('localhost') ||
    u.includes('127.0.0.1');

  if (custom && !isLegacyOrAdminHost(custom)) {
    return custom;
  }

  const envUrl = (
    (import.meta as any).env?.VITE_PUBLIC_GALLERY_URL ||
    (import.meta as any).env?.VITE_FRONTEND_URL ||
    ''
  ).trim().replace(/\/+$/, '');
  if (envUrl && !isLegacyOrAdminHost(envUrl)) {
    return envUrl;
  }

  // Authoritative public website domain
  return 'https://zenogallery.in';
}

/**
 * Returns the full public shareable URL for an album pointing to the Public Gallery website (Cloudflare Pages).
 */
export function getPublicAlbumShareUrl(albumId: string, publicBaseUrl?: string | null): string {
  if (!albumId) return '';
  const canonical = albumId.replace(/^album-/, '').trim();
  if (!canonical) return '';
  const base = getPublicGalleryBaseUrl(publicBaseUrl);
  return `${base}/#album-${canonical}`;
}

/**
 * Returns the full public shareable URL for a client link gallery pointing to the Public Gallery website (Cloudflare Pages).
 */
export function getPublicLinkGalleryShareUrl(slug: string, publicBaseUrl?: string | null): string {
  if (!slug) return '';
  const base = getPublicGalleryBaseUrl(publicBaseUrl);
  return `${base}/#share-${slug}`;
}
