/**
 * Pure Cloudflare D1 + R2 Data Service for Admin Panel (Zero Firebase / Zero Firestore)
 * Uses In-Memory + IndexedDB TTL caching and cross-tab BroadcastChannel sync (no polling).
 */
import { getApiUrl, getPublicGalleryBaseUrl } from '../config/api';
import {
  EventItem,
  PhotoItem,
  AboutProfile,
  ContactMessage,
  SiteSettings,
  AppUser,
  SiteReview,
  LinkGallery,
  AlbumItem,
  AlbumPhotographer,
} from '../types';
import { INITIAL_ABOUT, INITIAL_SETTINGS } from '../data/initialData';
import { deletePhotoFromR2, deletePhotosFromR2 } from './r2Storage';
import { sortPhotosNewestFirst, sortEventsNewestFirst, getEventTimestamp } from '../utils/photoSorter';
import { idbGet, idbSet, idbDelete, idbClearPrefix } from '../utils/idbCache';

const ADMIN_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

// LocalStorage keys
const LS_EVENTS_KEY = 'cf_admin_events_v1';
const LS_ABOUT_KEY = 'cf_admin_about_v1';
const LS_MESSAGES_KEY = 'cf_admin_messages_v1';
const LS_SETTINGS_KEY = 'cf_admin_settings_v1';
const LS_PASSCODE_KEY = 'cf_admin_passcode_v1';
const LS_USERS_KEY = 'cf_admin_users_v1';
const LS_LINK_GALLERIES_KEY = 'cf_admin_link_galleries_v1';
const LS_ALBUMS_KEY = 'cf_admin_albums_v1';
const LS_EVENT_COUNTS_KEY = 'cf_admin_event_counts_v1';
const DEFAULT_PASSCODE = 'Inderjeet@8813';

// IndexedDB keys
const IDB_EVENTS_KEY = 'admin_events';
const IDB_PHOTOS_KEY = 'admin_photos_all';
const IDB_EVENT_PHOTOS_PREFIX = 'admin_photos_event_';
const IDB_ALBUMS_KEY = 'admin_albums';
const IDB_ABOUT_KEY = 'admin_about';
const IDB_SETTINGS_KEY = 'admin_settings';

interface MemEntry<T> {
  data: T;
  fetchedAt: number;
}

const memCache: {
  events?: MemEntry<EventItem[]>;
  photos?: MemEntry<PhotoItem[]>;
  about?: MemEntry<AboutProfile>;
  settings?: MemEntry<SiteSettings>;
  albums?: MemEntry<AlbumItem[]>;
  linkGalleries?: MemEntry<LinkGallery[]>;
} = {};

const inFlight = new Map<string, Promise<any>>();

function isFresh(ts: number): boolean {
  return ts > 0 && Date.now() - ts < ADMIN_CACHE_TTL_MS;
}

function dedupe<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const existing = inFlight.get(key);
  if (existing) return existing as Promise<T>;
  const p = fn().finally(() => inFlight.delete(key));
  inFlight.set(key, p);
  return p;
}

export function invalidateAdminCache(scope?: 'events' | 'photos' | 'albums' | 'about' | 'settings' | 'all') {
  if (!scope || scope === 'all' || scope === 'events') {
    delete memCache.events;
    idbDelete(IDB_EVENTS_KEY).catch(() => {});
  }
  if (!scope || scope === 'all' || scope === 'photos') {
    delete memCache.photos;
    idbDelete(IDB_PHOTOS_KEY).catch(() => {});
    idbClearPrefix(IDB_EVENT_PHOTOS_PREFIX).catch(() => {});
  }
  if (!scope || scope === 'all' || scope === 'albums') {
    delete memCache.albums;
    idbDelete(IDB_ALBUMS_KEY).catch(() => {});
  }
  if (!scope || scope === 'all' || scope === 'about') {
    delete memCache.about;
    idbDelete(IDB_ABOUT_KEY).catch(() => {});
  }
  if (!scope || scope === 'all' || scope === 'settings') {
    delete memCache.settings;
    idbDelete(IDB_SETTINGS_KEY).catch(() => {});
  }
}

function getAdminHeaders(): Record<string, string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  try {
    const code = sessionStorage.getItem('lumina_admin_passcode') || localStorage.getItem(LS_PASSCODE_KEY);
    if (code) headers['x-admin-passcode'] = code;
  } catch {}
  return headers;
}

// =============================================================
// Cloudflare D1 Cross-Tab Sync Bus
// =============================================================
export function broadcastD1Sync(type: 'events' | 'photos' | 'albums' | 'about' | 'settings' | 'all', payload?: any) {
  try {
    if (typeof window !== 'undefined') {
      if ('BroadcastChannel' in window) {
        const bc = new BroadcastChannel('zeno_d1_sync');
        bc.postMessage({ type, payload, timestamp: Date.now() });
        bc.close();
      }
      window.dispatchEvent(new CustomEvent('zeno_d1_sync', { detail: { type, payload } }));
      try {
        localStorage.setItem('zeno_last_sync', `${type}:${Date.now()}`);
      } catch {}
    }
  } catch (err) {
    console.warn('Sync broadcast notice:', err);
  }
}

export function listenToD1Sync(
  targetType: 'events' | 'photos' | 'albums' | 'about' | 'settings',
  callback: () => void
): () => void {
  if (typeof window === 'undefined') return () => {};

  let bc: BroadcastChannel | null = null;
  const onBcMessage = (ev: MessageEvent) => {
    if (ev.data?.type === targetType || ev.data?.type === 'all') {
      invalidateAdminCache(targetType);
      callback();
    }
  };

  try {
    if ('BroadcastChannel' in window) {
      bc = new BroadcastChannel('zeno_d1_sync');
      bc.onmessage = onBcMessage;
    }
  } catch {}

  const onWindowEvent = (ev: Event) => {
    const detail = (ev as CustomEvent).detail;
    if (detail?.type === targetType || detail?.type === 'all') {
      invalidateAdminCache(targetType);
      callback();
    }
  };
  window.addEventListener('zeno_d1_sync', onWindowEvent);

  const onStorage = (ev: StorageEvent) => {
    if (ev.key === 'zeno_last_sync' && (ev.newValue?.startsWith(targetType) || ev.newValue?.startsWith('all'))) {
      invalidateAdminCache(targetType);
      callback();
    }
  };
  window.addEventListener('storage', onStorage);

  return () => {
    if (bc) {
      try { bc.close(); } catch {}
    }
    window.removeEventListener('zeno_d1_sync', onWindowEvent);
    window.removeEventListener('storage', onStorage);
  };
}

// =============================================================
// NORMALIZERS & LOCAL MIRRORS
// =============================================================
export const DUMMY_EVENT_IDS = new Set(['event-1', 'event-2', 'event-3', 'event-4']);
export const DUMMY_PHOTO_IDS = new Set([
  'photo-101', 'photo-102', 'photo-103', 'photo-104',
  'photo-201', 'photo-202', 'photo-203',
  'photo-301', 'photo-302', 'photo-303',
  'photo-401', 'photo-402', 'photo-403',
]);

export function isCloudflareConfigured(): boolean {
  return true;
}

export function getCachedEventPhotoCount(eventId: string): number {
  if (!eventId) return 0;
  try {
    const raw = localStorage.getItem(LS_EVENT_COUNTS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (typeof parsed[eventId] === 'number') return parsed[eventId];
    }
  } catch {}
  return 0;
}

export function updateCachedEventPhotoCounts(photos: PhotoItem[]) {
  if (!Array.isArray(photos) || photos.length === 0) return;
  try {
    const counts: Record<string, number> = {};
    for (const p of photos) {
      if (p.eventId) counts[p.eventId] = (counts[p.eventId] || 0) + 1;
    }
    localStorage.setItem(LS_EVENT_COUNTS_KEY, JSON.stringify(counts));
  } catch {}
}

export function normalizeEvent(key: string, raw: any): EventItem {
  const meta = raw?.meta || raw || {};
  const id = meta.id || meta.eventId || raw?.id || key;
  const title = meta.title || meta.name || raw?.title || raw?.name || key;
  const rawCoverImage = String(meta.coverImage || meta.posterUrl || raw?.posterUrl || raw?.coverImage || '').trim();
  const coverImage = rawCoverImage.startsWith('/api/') ? getApiUrl(rawCoverImage) : rawCoverImage;
  const date =
    meta.date ||
    raw?.date ||
    meta.startDateFormatted ||
    (meta.createdAt ? new Date(meta.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : 'Live Event');
  const location = meta.location || raw?.location || '';
  const description = meta.description || raw?.description || '';

  let timestamp = 0;
  if (typeof raw?.timestamp === 'number' && !isNaN(raw.timestamp) && raw.timestamp > 0) timestamp = raw.timestamp;
  else if (typeof meta?.createdAt === 'number' && !isNaN(meta.createdAt) && meta.createdAt > 0) timestamp = meta.createdAt;
  else if (typeof raw?.createdAt === 'number' && !isNaN(raw.createdAt) && raw.createdAt > 0) timestamp = raw.createdAt;
  else if (typeof meta?.timestamp === 'number' && !isNaN(meta.timestamp) && meta.timestamp > 0) timestamp = meta.timestamp;

  if (timestamp === 0) {
    const match = String(id || key || '').match(/(\d{10,14})/);
    if (match?.[1]) {
      const num = parseInt(match[1], 10);
      if (!isNaN(num) && num > 1000000000) timestamp = num < 10000000000 ? num * 1000 : num;
    }
  }
  if (timestamp === 0 && typeof raw?.createdAt === 'string') {
    const parsed = Date.parse(raw.createdAt);
    if (!isNaN(parsed) && parsed > 0) timestamp = parsed;
  }
  if (timestamp === 0) timestamp = 1000000000000;

  const createdAt = raw?.createdAt
    ? (typeof raw.createdAt === 'number' ? new Date(raw.createdAt).toISOString() : String(raw.createdAt))
    : new Date(timestamp).toISOString();

  let aboutEvent = raw?.aboutEvent || meta.aboutEvent;
  if (typeof aboutEvent === 'string' && aboutEvent.trim().startsWith('{')) {
    try { aboutEvent = JSON.parse(aboutEvent); } catch {}
  }

  return {
    id,
    albumId: raw?.albumId || meta.albumId,
    title,
    description,
    date,
    location,
    coverImage,
    featured: Boolean(meta.featured || raw.featured),
    aboutEvent,
    showOnMainSite: meta.showOnMainSite !== false && raw.showOnMainSite !== false,
    faceSearchEnabled: Boolean(meta.faceSearchEnabled || raw.faceSearchEnabled),
    indexedFacesCount: typeof raw?.indexedFacesCount === 'number' ? raw.indexedFacesCount : undefined,
    createdAt,
    timestamp,
    updatedAt: meta.updatedAt ? String(meta.updatedAt) : (raw.updatedAt ? String(raw.updatedAt) : createdAt),
    order: meta.order !== undefined ? meta.order : raw.order,
    photoCount: typeof raw?.photoCount === 'number' ? raw.photoCount : getCachedEventPhotoCount(id),
  };
}

export function normalizePhoto(key: string, raw: any, defaultEventId?: string): PhotoItem {
  const cleanKey = String(raw?.key || raw?.name || key).replace(/_dot_/g, '.');
  const id = raw?.id || cleanKey || key;
  const eventId = raw?.eventId || defaultEventId || 'default';
  const title = raw?.title || raw?.name || cleanKey || 'Photograph';
  const rawUrl = typeof raw?.url === 'string' ? raw.url.trim() : '';
  const rawThumb = typeof raw?.thumbnailUrl === 'string' ? raw.thumbnailUrl.trim() : '';
  const storageKey = raw?.storageKey || raw?.key || cleanKey;

  let thumbnailUrl = '';
  if (rawThumb.startsWith('data:image/')) thumbnailUrl = rawThumb;
  else if (rawThumb.startsWith('http://') || rawThumb.startsWith('https://')) thumbnailUrl = rawThumb;
  else if (rawThumb.startsWith('/api/')) thumbnailUrl = getApiUrl(rawThumb);
  else if (storageKey) thumbnailUrl = getApiUrl(`/api/images?key=${encodeURIComponent(storageKey)}&w=320&q=70`);
  else if (rawUrl) thumbnailUrl = rawUrl;

  let url = '';
  if (rawUrl.startsWith('data:image/')) url = rawUrl;
  else if (rawUrl.startsWith('http://') || rawUrl.startsWith('https://')) url = rawUrl;
  else if (rawUrl.startsWith('/api/')) url = getApiUrl(rawUrl);
  else if (storageKey) url = getApiUrl(`/api/images?key=${encodeURIComponent(storageKey)}`);
  else if (thumbnailUrl) url = thumbnailUrl;

  if (!thumbnailUrl && url) thumbnailUrl = url;
  if (!url && thumbnailUrl) url = thumbnailUrl;

  const timestamp =
    typeof raw?.uploadedAt === 'number'
      ? raw.uploadedAt
      : typeof raw?.uploadedAtUnixMs === 'number'
      ? raw.uploadedAtUnixMs
      : raw?.timestamp || Date.now();

  const dateAdded =
    raw?.uploadedISO ||
    raw?.uploadedAtISO ||
    raw?.dateAdded ||
    new Date(timestamp).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

  let previewUrl = raw?.previewUrl || undefined;
  if (previewUrl && previewUrl.startsWith('/api/')) previewUrl = getApiUrl(previewUrl);

  const isR2Linked = raw?.isR2Linked === true || raw?.source === 'r2_import';
  const source = raw?.source || (isR2Linked ? 'r2_import' : undefined);

  return {
    id,
    eventId,
    title,
    description: raw?.description || '',
    url,
    thumbnailUrl: thumbnailUrl || url,
    previewUrl: previewUrl || undefined,
    isR2Linked: isR2Linked || undefined,
    source,
    storageKey,
    aspectRatio: raw?.aspectRatio || 'wide',
    cameraInfo: raw?.cameraInfo || (raw?.size ? `${Math.round(raw.size / 1024)} KB` : undefined),
    dateAdded,
    createdAt: raw?.uploadedISO || raw?.createdAt || new Date(timestamp).toISOString(),
    updatedAt: raw?.updatedAt ? String(raw.updatedAt) : undefined,
    timestamp,
    featured: Boolean(raw?.featured),
  };
}

export function getLocalEvents(): EventItem[] {
  if (memCache.events) return memCache.events.data;
  try {
    const raw = localStorage.getItem(LS_EVENTS_KEY);
    if (raw) return sortEventsNewestFirst(JSON.parse(raw));
  } catch {}
  return [];
}

function setLocalEvents(events: EventItem[]) {
  const clean = sortEventsNewestFirst(events.filter(e => !DUMMY_EVENT_IDS.has(e.id)));
  memCache.events = { data: clean, fetchedAt: Date.now() };
  idbSet(IDB_EVENTS_KEY, clean).catch(() => {});
  try {
    const lean = clean.map(e =>
      e.coverImage && e.coverImage.startsWith('data:') && e.coverImage.length > 120000
        ? { ...e, coverImage: '' }
        : e
    );
    localStorage.setItem(LS_EVENTS_KEY, JSON.stringify(lean));
  } catch {}
}

export function getLocalPhotos(): PhotoItem[] {
  return memCache.photos?.data || [];
}

function setLocalPhotos(photos: PhotoItem[]) {
  const clean = sortPhotosNewestFirst(photos.filter(p => !DUMMY_PHOTO_IDS.has(p.id) && !DUMMY_EVENT_IDS.has(p.eventId)));
  memCache.photos = { data: clean, fetchedAt: Date.now() };
  updateCachedEventPhotoCounts(clean);
  idbSet(IDB_PHOTOS_KEY, clean).catch(() => {});
}

export function getLocalAbout(): AboutProfile {
  if (memCache.about) return memCache.about.data;
  try {
    const raw = localStorage.getItem(LS_ABOUT_KEY);
    if (raw) {
      const parsed: AboutProfile = JSON.parse(raw);
      parsed.exhibitions = [];
      return parsed;
    }
  } catch {}
  return INITIAL_ABOUT;
}

function setLocalAbout(about: AboutProfile) {
  memCache.about = { data: about, fetchedAt: Date.now() };
  idbSet(IDB_ABOUT_KEY, about).catch(() => {});
  try { localStorage.setItem(LS_ABOUT_KEY, JSON.stringify(about)); } catch {}
}

function normalizeSiteSettingsDomain(settings: SiteSettings): SiteSettings {
  const rawPub = (settings.publicGalleryUrl || '').trim();
  if (
    !rawPub ||
    rawPub.includes('workers.dev') ||
    rawPub.includes('pages.dev') ||
    rawPub.includes('vercel.app')
  ) {
    return { ...settings, publicGalleryUrl: 'https://zenogallery.in' };
  }
  return settings;
}

export function getLocalSettings(): SiteSettings {
  if (memCache.settings) return memCache.settings.data;
  try {
    const raw = localStorage.getItem(LS_SETTINGS_KEY);
    if (raw) return normalizeSiteSettingsDomain({ ...INITIAL_SETTINGS, ...JSON.parse(raw) });
  } catch {}
  return INITIAL_SETTINGS;
}

function setLocalSettings(settings: SiteSettings) {
  memCache.settings = { data: settings, fetchedAt: Date.now() };
  idbSet(IDB_SETTINGS_KEY, settings).catch(() => {});
  try { localStorage.setItem(LS_SETTINGS_KEY, JSON.stringify(settings)); } catch {}
}

function getLocalMessages(): ContactMessage[] {
  try {
    const raw = localStorage.getItem(LS_MESSAGES_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch { return []; }
}

function setLocalMessages(messages: ContactMessage[]) {
  try { localStorage.setItem(LS_MESSAGES_KEY, JSON.stringify(messages)); } catch {}
}

function getLocalPasscode(): string {
  try {
    const saved = localStorage.getItem(LS_PASSCODE_KEY);
    if (saved && saved.trim() && saved.trim() !== '123456') return saved.trim();
  } catch {}
  return DEFAULT_PASSCODE;
}

function setLocalPasscode(passcode: string) {
  try { localStorage.setItem(LS_PASSCODE_KEY, passcode.trim()); } catch {}
}

function getLocalUsers(): AppUser[] {
  try {
    const raw = localStorage.getItem(LS_USERS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch { return []; }
}

function setLocalUsers(users: AppUser[]) {
  try { localStorage.setItem(LS_USERS_KEY, JSON.stringify(users)); } catch {}
}

// =============================================================
// EVENTS OPERATIONS (Cloudflare D1)
// =============================================================
export async function fetchEvents(forceRefresh = false): Promise<EventItem[]> {
  if (!forceRefresh && memCache.events && isFresh(memCache.events.fetchedAt)) {
    return memCache.events.data;
  }

  return dedupe(forceRefresh ? 'admin_fetchEvents_fresh' : 'admin_fetchEvents', async () => {
    try {
      const res = await fetch(getApiUrl(`/api/db/events?fresh=1&_t=${Date.now()}`), {
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache' },
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) {
          const events = data
            .filter((item: any) => item && !DUMMY_EVENT_IDS.has(item.id))
            .map((item: any) => normalizeEvent(item.id, item));
          const sorted = sortEventsNewestFirst(events);
          setLocalEvents(sorted);
          return sorted;
        }
      }
    } catch (d1Err) {
      console.warn('D1 fetchEvents error:', d1Err);
    }

    const stale = await idbGet<EventItem[]>(IDB_EVENTS_KEY);
    if (stale?.value) return sortEventsNewestFirst(stale.value);
    return getLocalEvents();
  });
}

export function subscribeToEvents(
  onUpdate: (events: EventItem[]) => void,
  onError?: (err: any) => void
): () => void {
  if (memCache.events?.data?.length) onUpdate(memCache.events.data);

  fetchEvents().then(onUpdate).catch(err => onError?.(err));

  return listenToD1Sync('events', () => {
    fetchEvents(true).then(onUpdate).catch(() => {});
  });
}

export async function saveEvent(event: EventItem, previousId?: string): Promise<void> {
  const current = getLocalEvents();
  const index = current.findIndex(e => e.id === event.id || (previousId && e.id === previousId));
  const existing = index >= 0 ? current[index] : null;

  let originalTimestamp: number;
  let originalCreatedAt: string;

  if (existing) {
    originalTimestamp = existing.timestamp || getEventTimestamp(existing) || getEventTimestamp(event) || event.timestamp || Date.now();
    originalCreatedAt = existing.createdAt || event.createdAt || new Date(originalTimestamp).toISOString();
  } else if (event.timestamp || event.createdAt || getEventTimestamp(event)) {
    originalTimestamp = getEventTimestamp(event) || event.timestamp || Date.now();
    originalCreatedAt = event.createdAt || new Date(originalTimestamp).toISOString();
  } else {
    originalTimestamp = Date.now();
    originalCreatedAt = new Date(originalTimestamp).toISOString();
  }

  const eventToSave: EventItem = {
    ...event,
    timestamp: originalTimestamp,
    createdAt: originalCreatedAt,
    order: event.order !== undefined ? event.order : existing?.order,
    updatedAt: new Date().toISOString(),
  };

  const updated = index >= 0
    ? current.map((e, i) => (i === index ? eventToSave : e))
    : [eventToSave, ...current];
  setLocalEvents(updated);

  const res = await fetch(getApiUrl('/api/db/events'), {
    method: 'POST',
    headers: getAdminHeaders(),
    body: JSON.stringify(eventToSave),
  });
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({} as any));
    throw new Error(errBody?.error || `Failed to save event to Cloudflare D1 (${res.status})`);
  }
  if (previousId && previousId !== eventToSave.id) {
    await fetch(getApiUrl(`/api/db/events?id=${encodeURIComponent(previousId)}`), {
      method: 'DELETE',
      headers: getAdminHeaders(),
    }).catch(() => {});
  }
  broadcastD1Sync('events', eventToSave);
}

export async function deleteEvent(eventId: string, allPhotos?: PhotoItem[]): Promise<{ deletedPhotoCount: number; r2DeletedCount: number }> {
  const current = getLocalEvents();
  const targetEvent = current.find(e => e.id === eventId);
  setLocalEvents(current.filter(e => e.id !== eventId));

  const currentPhotos = allPhotos || getLocalPhotos();
  const photosToDelete = currentPhotos.filter(p => p.eventId === eventId);
  setLocalPhotos(currentPhotos.filter(p => p.eventId !== eventId));

  const localAlbums = getLocalAlbums();
  const updatedLocalAlbums = localAlbums.map(alb =>
    alb.eventIds?.includes(eventId)
      ? { ...alb, eventIds: alb.eventIds.filter(id => id !== eventId) }
      : alb
  );
  setLocalAlbums(updatedLocalAlbums);

  try {
    await fetch(getApiUrl(`/api/db/events?id=${encodeURIComponent(eventId)}`), {
      method: 'DELETE',
      headers: getAdminHeaders(),
    });
  } catch (d1Err) {
    console.warn('D1 deleteEvent error:', d1Err);
  }

  const r2Targets: string[] = [];
  for (const p of photosToDelete) {
    if (p.isR2Linked || p.source === 'r2_import') continue;
    if (p.storageKey) r2Targets.push(p.storageKey);
    if (p.url) r2Targets.push(p.url);
  }
  if (targetEvent?.coverImage && !targetEvent.coverImage.startsWith('data:')) {
    r2Targets.push(targetEvent.coverImage);
  }

  const uniqueR2 = Array.from(new Set(r2Targets.filter(Boolean)));
  let r2DeletedCount = 0;
  if (uniqueR2.length > 0) {
    try {
      const res = await deletePhotosFromR2(uniqueR2);
      r2DeletedCount = res.deletedCount;
    } catch {}
  }

  invalidateAdminCache('events');
  invalidateAdminCache('photos');
  broadcastD1Sync('events', { deletedId: eventId });
  broadcastD1Sync('photos', { deletedEventId: eventId });
  broadcastD1Sync('albums');

  return { deletedPhotoCount: photosToDelete.length, r2DeletedCount };
}

// =============================================================
// PHOTO OPERATIONS (Cloudflare D1)
// =============================================================
export async function fetchPhotos(eventId?: string, forceRefresh = false): Promise<PhotoItem[]> {
  if (!eventId && !forceRefresh && memCache.photos && isFresh(memCache.photos.fetchedAt)) {
    return memCache.photos.data;
  }

  return dedupe(`admin_fetchPhotos_${eventId || 'all'}`, async () => {
    if (!eventId && !forceRefresh) {
      const cached = await idbGet<PhotoItem[]>(IDB_PHOTOS_KEY);
      if (cached?.value?.length && isFresh(cached.savedAt)) {
        const sorted = sortPhotosNewestFirst(cached.value);
        memCache.photos = { data: sorted, fetchedAt: cached.savedAt };
        return sorted;
      }
    }

    try {
      const url = eventId
        ? getApiUrl(`/api/db/photos?eventId=${encodeURIComponent(eventId)}`)
        : getApiUrl('/api/db/photos');
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) {
          const photos = data
            .filter((item: any) => item && !DUMMY_PHOTO_IDS.has(item.id))
            .map((item: any) => normalizePhoto(item.id, item, item.eventId));
          const sorted = sortPhotosNewestFirst(photos);
          if (!eventId) setLocalPhotos(sorted);
          return sorted;
        }
      }
    } catch (d1Err) {
      console.warn('D1 fetchPhotos notice:', d1Err);
    }

    const stale = await idbGet<PhotoItem[]>(IDB_PHOTOS_KEY);
    if (stale?.value) {
      const sorted = sortPhotosNewestFirst(stale.value);
      return eventId ? sorted.filter(p => p.eventId === eventId) : sorted;
    }
    return [];
  });
}

export function subscribeToPhotos(
  onUpdate: (photos: PhotoItem[]) => void,
  onError?: (err: any) => void
): () => void {
  const local = getLocalPhotos();
  if (local.length > 0) onUpdate(local);

  fetchPhotos().then(pts => {
    if (pts.length > 0) onUpdate(pts);
  }).catch(err => onError?.(err));

  return listenToD1Sync('photos', () => {
    fetchPhotos(undefined, true).then(onUpdate).catch(() => {});
  });
}

export async function savePhoto(photo: PhotoItem): Promise<void> {
  const current = getLocalPhotos();
  const index = current.findIndex(p => p.id === photo.id);
  const updated = index >= 0
    ? current.map((p, i) => (i === index ? photo : p))
    : [photo, ...current];
  setLocalPhotos(updated);

  const res = await fetch(getApiUrl('/api/db/photos'), {
    method: 'POST',
    headers: getAdminHeaders(),
    body: JSON.stringify(photo),
  });
  if (!res.ok) {
    throw new Error(`Failed to save photo to Cloudflare D1 (${res.status})`);
  }
  broadcastD1Sync('photos', photo);
}

export async function savePhotos(newPhotos: PhotoItem[]): Promise<void> {
  if (!newPhotos.length) return;

  const current = getLocalPhotos();
  const currentMap = new Map(current.map(p => [p.id, p]));
  for (const p of newPhotos) currentMap.set(p.id, p);
  setLocalPhotos(Array.from(currentMap.values()));

  for (let i = 0; i < newPhotos.length; i += 50) {
    const chunk = newPhotos.slice(i, i + 50);
    const res = await fetch(getApiUrl('/api/db/photos'), {
      method: 'POST',
      headers: getAdminHeaders(),
      body: JSON.stringify(chunk),
    });
    if (!res.ok) {
      throw new Error(`Failed to save photos batch to Cloudflare D1 (${res.status})`);
    }
  }
  broadcastD1Sync('photos', newPhotos);
}

export async function deletePhoto(
  photoId: string,
  photoUrl?: string,
  storageKey?: string
): Promise<{ success: boolean; r2Deleted: boolean }> {
  const current = getLocalPhotos();
  const targetPhoto = current.find(p => p.id === photoId);
  setLocalPhotos(current.filter(p => p.id !== photoId));

  const isR2Linked = targetPhoto?.isR2Linked === true || targetPhoto?.source === 'r2_import';
  const keyToDelete = storageKey || targetPhoto?.storageKey || targetPhoto?.url || photoUrl || photoId;
  let r2Deleted = false;

  if (keyToDelete && !isR2Linked) {
    try {
      const res = await deletePhotoFromR2(keyToDelete);
      r2Deleted = Boolean((res as any)?.deletedCount > 0 || (res as any)?.success === true || res === true);
    } catch (err) {
      console.warn('[R2 Storage] Photo delete error:', err);
    }
  }

  try {
    await fetch(getApiUrl(`/api/db/photos?id=${encodeURIComponent(photoId)}`), {
      method: 'DELETE',
      headers: getAdminHeaders(),
    });
    broadcastD1Sync('photos', { deletedPhotoId: photoId });
  } catch (d1Err) {
    console.warn('D1 deletePhoto error:', d1Err);
  }

  return { success: true, r2Deleted };
}

export async function deletePhotosBatch(
  photosToDelete: PhotoItem[]
): Promise<{ deletedCount: number; r2DeletedCount: number }> {
  if (!photosToDelete || photosToDelete.length === 0) {
    return { deletedCount: 0, r2DeletedCount: 0 };
  }

  const deleteIds = new Set(photosToDelete.map(p => p.id));
  setLocalPhotos(getLocalPhotos().filter(p => !deleteIds.has(p.id)));

  const r2Targets: string[] = [];
  for (const p of photosToDelete) {
    if (p.isR2Linked === true || p.source === 'r2_import') continue;
    if (p.storageKey) r2Targets.push(p.storageKey);
    if (p.url) r2Targets.push(p.url);
    if (p.thumbnailUrl && !p.thumbnailUrl.startsWith('data:')) r2Targets.push(p.thumbnailUrl);
  }

  let r2DeletedCount = 0;
  if (r2Targets.length > 0) {
    try {
      const res = await deletePhotosFromR2(r2Targets);
      r2DeletedCount = res.deletedCount;
    } catch {}
  }

  try {
    const ids = photosToDelete.map(p => p.id);
    for (let i = 0; i < ids.length; i += 100) {
      const chunk = ids.slice(i, i + 100);
      await fetch(getApiUrl('/api/db/photos'), {
        method: 'DELETE',
        headers: getAdminHeaders(),
        body: JSON.stringify({ ids: chunk }),
      });
    }
    broadcastD1Sync('photos', { deletedCount: photosToDelete.length });
  } catch (d1Err) {
    console.warn('D1 deletePhotosBatch error:', d1Err);
  }

  return { deletedCount: photosToDelete.length, r2DeletedCount };
}

// =============================================================
// ABOUT PROFILE (Cloudflare D1)
// =============================================================
export async function fetchAbout(forceRefresh = false): Promise<AboutProfile> {
  if (!forceRefresh && memCache.about && isFresh(memCache.about.fetchedAt)) {
    return memCache.about.data;
  }

  return dedupe('admin_fetchAbout', async () => {
    try {
      const res = await fetch(getApiUrl('/api/db/about?fresh=1'));
      if (res.ok) {
        const data = await res.json();
        if (data && typeof data === 'object') {
          const about = { ...INITIAL_ABOUT, ...data, exhibitions: [] };
          setLocalAbout(about);
          return about;
        }
      }
    } catch (d1Err) {
      console.warn('D1 fetchAbout error:', d1Err);
    }
    return getLocalAbout();
  });
}

export async function saveAbout(about: AboutProfile): Promise<void> {
  setLocalAbout(about);
  const res = await fetch(getApiUrl('/api/db/about'), {
    method: 'POST',
    headers: getAdminHeaders(),
    body: JSON.stringify(about),
  });
  if (!res.ok) {
    throw new Error(`Failed to save About profile to Cloudflare D1 (${res.status})`);
  }
  broadcastD1Sync('about', about);
}

export function subscribeToAbout(onUpdate: (about: AboutProfile) => void): () => void {
  onUpdate(getLocalAbout());
  fetchAbout().then(onUpdate).catch(() => {});
  return listenToD1Sync('about', () => {
    fetchAbout(true).then(onUpdate).catch(() => {});
  });
}

// =============================================================
// SITE SETTINGS (Cloudflare D1 /api/db/settings)
// =============================================================
export async function fetchSiteSettings(forceRefresh = false): Promise<SiteSettings> {
  if (!forceRefresh && memCache.settings && isFresh(memCache.settings.fetchedAt)) {
    return memCache.settings.data;
  }

  return dedupe('admin_fetchSettings', async () => {
    try {
      const res = await fetch(getApiUrl(`/api/db/settings?fresh=1&_t=${Date.now()}`), {
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache' },
      });
      if (res.ok) {
        const data = await res.json();
        if (data && typeof data === 'object') {
          const settings = normalizeSiteSettingsDomain({ ...INITIAL_SETTINGS, ...data });
          if (settings.heroPosterUrl?.startsWith('/api/')) settings.heroPosterUrl = getApiUrl(settings.heroPosterUrl);
          if (settings.logoUrl?.startsWith('/api/')) settings.logoUrl = getApiUrl(settings.logoUrl);
          setLocalSettings(settings);
          return settings;
        }
      }
    } catch (d1Err) {
      console.warn('D1 fetchSiteSettings error:', d1Err);
    }
    return getLocalSettings();
  });
}

export async function saveSiteSettings(settings: SiteSettings): Promise<SiteSettings> {
  const res = await fetch(getApiUrl('/api/db/settings'), {
    method: 'POST',
    headers: getAdminHeaders(),
    body: JSON.stringify(settings),
  });
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({} as any));
    throw new Error(errBody?.error || `Failed to save Site Settings to Cloudflare D1 (${res.status})`);
  }
  const data = await res.json().catch(() => ({} as any));
  const rawSaved = data?.settings && typeof data.settings === 'object' ? data.settings : settings;
  const normalized = normalizeSiteSettingsDomain({ ...INITIAL_SETTINGS, ...rawSaved });
  if (normalized.heroPosterUrl?.startsWith('/api/')) normalized.heroPosterUrl = getApiUrl(normalized.heroPosterUrl);
  if (normalized.logoUrl?.startsWith('/api/')) normalized.logoUrl = getApiUrl(normalized.logoUrl);
  setLocalSettings(normalized);
  broadcastD1Sync('settings', normalized);
  return normalized;
}

export function subscribeToSiteSettings(onUpdate: (settings: SiteSettings) => void): () => void {
  if (memCache.settings?.data) onUpdate(memCache.settings.data);
  fetchSiteSettings().then(onUpdate).catch(() => {});
  return listenToD1Sync('settings', () => {
    fetchSiteSettings(true).then(onUpdate).catch(() => {});
  });
}

// =============================================================
// ADMIN SECURITY & PASSCODE (Backend /api/admin/login + Local)
// =============================================================
export async function fetchAdminPasscode(): Promise<string> {
  return getLocalPasscode();
}

export async function saveAdminPasscode(newPasscode: string): Promise<void> {
  const clean = newPasscode.trim();
  const res = await fetch(getApiUrl('/api/db/admin-auth'), {
    method: 'POST',
    headers: getAdminHeaders(),
    body: JSON.stringify({ passcode: clean }),
  });
  if (!res.ok) {
    const errData = await res.json().catch(() => ({} as any));
    throw new Error(errData?.error || `Failed to save admin passcode (${res.status})`);
  }
  setLocalPasscode(clean);
}

export async function checkAdminSessionValid(): Promise<boolean> {
  try {
    const res = await fetch(getApiUrl(`/api/admin/session-check?_t=${Date.now()}`), {
      method: 'GET',
      cache: 'no-store',
      headers: getAdminHeaders(),
    });
    if (res.status === 401) {
      try {
        sessionStorage.removeItem('lumina_admin_passcode');
        sessionStorage.removeItem('lumina_admin_session');
        localStorage.removeItem(LS_PASSCODE_KEY);
      } catch {}
      return false;
    }
    return true;
  } catch {
    // Allow existing offline session when network is unreachable
    return true;
  }
}

export async function verifyAdminPasscode(enteredPasscode: string): Promise<boolean> {
  const clean = enteredPasscode.trim();
  if (!clean) return false;

  const localSaved = (() => {
    try { return localStorage.getItem(LS_PASSCODE_KEY)?.trim() || ''; } catch { return ''; }
  })();

  // 1. Always verify against backend /api/admin/login (D1 site_content admin_auth + env default)
  try {
    const res = await fetch(getApiUrl('/api/admin/login'), {
      method: 'POST',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-cache' },
      body: JSON.stringify({ passcode: clean }),
    });
    if (res.ok) {
      const data = await res.json().catch(() => ({}));
      if (data?.success) {
        setLocalPasscode(clean);
        return true;
      }
    }
    if (res.status === 401 || res.status === 400) {
      if (localSaved === clean) {
        try { localStorage.removeItem(LS_PASSCODE_KEY); } catch {}
      }
      return false;
    }
  } catch {}

  // 2. Offline-only fallback if backend is completely unreachable
  if (localSaved && clean === localSaved) return true;
  return clean === DEFAULT_PASSCODE;
}

// =============================================================
// CONTACT MESSAGES
// =============================================================
export async function fetchMessages(): Promise<ContactMessage[]> {
  try {
    const res = await fetch(getApiUrl('/api/db/messages'));
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data)) {
        setLocalMessages(data);
        return data;
      }
    }
  } catch {}
  return getLocalMessages();
}

export async function markMessageAsRead(messageId: string): Promise<void> {
  const updated = getLocalMessages().map(m => (m.id === messageId ? { ...m, read: true } : m));
  setLocalMessages(updated);
  try {
    await fetch(getApiUrl('/api/db/messages'), {
      method: 'POST',
      headers: getAdminHeaders(),
      body: JSON.stringify({ id: messageId, read: true }),
    });
  } catch {}
}

export async function deleteMessage(messageId: string): Promise<void> {
  setLocalMessages(getLocalMessages().filter(m => m.id !== messageId));
  try {
    await fetch(getApiUrl(`/api/db/messages?id=${encodeURIComponent(messageId)}`), {
      method: 'DELETE',
      headers: getAdminHeaders(),
    });
  } catch {}
}

export function subscribeToMessages(onUpdate: (messages: ContactMessage[]) => void): () => void {
  onUpdate(getLocalMessages());
  fetchMessages().then(onUpdate).catch(() => {});
  return () => {};
}

// =============================================================
// USERS & MEMBERS
// =============================================================
export async function fetchUsers(): Promise<AppUser[]> {
  try {
    const res = await fetch(getApiUrl('/api/db/users'));
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data)) {
        setLocalUsers(data);
        return data;
      }
    }
  } catch {}
  return getLocalUsers();
}

export async function saveUser(user: AppUser): Promise<void> {
  const current = getLocalUsers();
  const index = current.findIndex(u => u.id === user.id);
  const updated = index >= 0 ? current.map((u, i) => (i === index ? user : u)) : [user, ...current];
  setLocalUsers(updated);
  try {
    await fetch(getApiUrl('/api/db/users'), {
      method: 'POST',
      headers: getAdminHeaders(),
      body: JSON.stringify(user),
    });
  } catch {}
}

export async function deleteUser(userId: string): Promise<void> {
  setLocalUsers(getLocalUsers().filter(u => u.id !== userId));
  try {
    await fetch(getApiUrl(`/api/db/users?id=${encodeURIComponent(userId)}`), {
      method: 'DELETE',
      headers: getAdminHeaders(),
    });
  } catch {}
}

export function subscribeToUsers(onUpdate: (users: AppUser[]) => void): () => void {
  onUpdate(getLocalUsers());
  fetchUsers().then(onUpdate).catch(() => {});
  return () => {};
}

export async function verifyUploaderLogin(username: string, passcodeOrPassword: string): Promise<AppUser | null> {
  const cleanUser = username.trim().toLowerCase();
  const cleanPass = passcodeOrPassword.trim();
  if (!cleanUser || !cleanPass) return null;

  const users = await fetchUsers();
  return users.find(u => u.username.trim().toLowerCase() === cleanUser && u.password === cleanPass && u.isActive) || null;
}

// =============================================================
// LINK GALLERIES (Cloudflare D1 /api/db/link-galleries)
// =============================================================
export function getLocalLinkGalleries(): LinkGallery[] {
  if (memCache.linkGalleries) return memCache.linkGalleries.data;
  try {
    const raw = localStorage.getItem(LS_LINK_GALLERIES_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch { return []; }
}

export function setLocalLinkGalleries(galleries: LinkGallery[]): void {
  memCache.linkGalleries = { data: galleries, fetchedAt: Date.now() };
  try { localStorage.setItem(LS_LINK_GALLERIES_KEY, JSON.stringify(galleries)); } catch {}
}

function normalizeAdminLinkGallery(raw: any): LinkGallery {
  const rawCover = String(raw?.coverPhotoUrl || '').trim();
  const coverPhotoUrl = rawCover.startsWith('/api/') ? getApiUrl(rawCover) : rawCover;
  const photos = Array.isArray(raw?.photos)
    ? raw.photos.map((p: any) => ({
        ...p,
        url: typeof p?.url === 'string' && p.url.startsWith('/api/') ? getApiUrl(p.url) : (p?.url || ''),
        thumbnailUrl: typeof p?.thumbnailUrl === 'string' && p.thumbnailUrl.startsWith('/api/') ? getApiUrl(p.thumbnailUrl) : (p?.thumbnailUrl || undefined),
      }))
    : [];
  return {
    ...raw,
    coverPhotoUrl,
    photos,
    faceSearchEnabled: Boolean(raw?.faceSearchEnabled),
    indexedFacesCount: Number(raw?.indexedFacesCount) || 0,
  };
}

export async function fetchLinkGalleries(): Promise<LinkGallery[]> {
  try {
    const res = await fetch(getApiUrl(`/api/db/link-galleries?fresh=1&_t=${Date.now()}`), {
      cache: 'no-store',
      headers: { 'Cache-Control': 'no-cache' },
    });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data)) {
        const normalized = data.map(normalizeAdminLinkGallery);
        setLocalLinkGalleries(normalized);
        return normalized;
      }
    }
  } catch (err) {
    console.warn('D1 fetchLinkGalleries notice:', err);
  }
  return getLocalLinkGalleries().map(normalizeAdminLinkGallery);
}

export async function fetchLinkGalleryById(idOrSlug: string): Promise<LinkGallery | null> {
  const cleanId = idOrSlug.trim();
  if (!cleanId) return null;
  try {
    const res = await fetch(getApiUrl(`/api/db/link-galleries?id=${encodeURIComponent(cleanId)}&fresh=1&_t=${Date.now()}`), {
      cache: 'no-store',
      headers: { 'Cache-Control': 'no-cache' },
    });
    if (res.ok) {
      const data = await res.json();
      if (data && data.id) {
        return normalizeAdminLinkGallery(data);
      }
    }
  } catch {}
  return null;
}

export async function saveLinkGallery(
  gallery: LinkGallery & { removedPhotoIds?: string[]; mergeMode?: 'metadata-only' | 'merge' }
): Promise<LinkGallery> {
  const res = await fetch(getApiUrl('/api/db/link-galleries'), {
    method: 'POST',
    headers: getAdminHeaders(),
    body: JSON.stringify(gallery),
  });
  if (!res.ok) {
    if (res.status === 401) {
      throw new Error('Admin passcode changed or session expired. Please sign in again.');
    }
    throw new Error(`Failed to save link gallery to Cloudflare D1 (${res.status})`);
  }

  const data = await res.json().catch(() => ({} as any));
  const savedGallery = normalizeAdminLinkGallery(data?.gallery || gallery);
  const current = getLocalLinkGalleries();
  const index = current.findIndex(g => g.id === savedGallery.id);
  const updated = index >= 0 ? current.map((g, i) => (i === index ? savedGallery : g)) : [savedGallery, ...current];
  setLocalLinkGalleries(updated);
  return savedGallery;
}

export async function deleteLinkGalleryPhotos(
  galleryId: string,
  photoIds: string[]
): Promise<{ deletedCount: number; remainingCount: number; coverPhotoUrl?: string }> {
  const res = await fetch(getApiUrl('/api/db/link-galleries/delete-photos'), {
    method: 'POST',
    headers: getAdminHeaders(),
    body: JSON.stringify({ galleryId, photoIds }),
  });
  if (!res.ok) {
    if (res.status === 401) {
      throw new Error('Admin passcode changed or session expired. Please sign in again.');
    }
    throw new Error(`Failed to delete link gallery photos (${res.status})`);
  }
  return await res.json();
}

export async function getNextLinkGalleryNumericId(): Promise<number> {
  return Math.floor(10000 + Math.random() * 90000);
}

export async function deleteLinkGallery(id: string): Promise<void> {
  const current = getLocalLinkGalleries();
  const targetGallery = current.find(g => g.id === id || g.slug === id);
  setLocalLinkGalleries(current.filter(g => g.id !== id && g.slug !== id));

  const r2Targets: string[] = [];
  if (targetGallery?.coverPhotoUrl && !targetGallery.coverPhotoUrl.startsWith('data:')) {
    r2Targets.push(targetGallery.coverPhotoUrl);
  }
  if (targetGallery?.photos && Array.isArray(targetGallery.photos)) {
    for (const p of targetGallery.photos) {
      if ((p as any).isR2Linked === true || (p as any).source === 'r2_import') continue;
      if (p.storageKey) r2Targets.push(p.storageKey);
      if (p.url) r2Targets.push(p.url);
    }
  }

  const uniqueR2 = Array.from(new Set(r2Targets.filter(Boolean)));
  if (uniqueR2.length > 0) {
    try { await deletePhotosFromR2(uniqueR2); } catch {}
  }

  try {
    await fetch(getApiUrl(`/api/db/link-galleries?id=${encodeURIComponent(id)}`), {
      method: 'DELETE',
      headers: getAdminHeaders(),
    });
  } catch {}
}

export function subscribeToLinkGalleries(
  onUpdate: (galleries: LinkGallery[]) => void,
  onError?: (err: any) => void
): () => void {
  onUpdate(getLocalLinkGalleries());
  fetchLinkGalleries().then(onUpdate).catch(err => onError?.(err));
  return () => {};
}

// =============================================================
// ALBUMS (Cloudflare D1 /api/db/albums)
// =============================================================
export function getCanonicalAlbumId(rawId: string): string {
  if (!rawId) return '';
  let clean = rawId.trim();
  while (clean.startsWith('album-')) clean = clean.slice(6);
  return clean;
}

export function getAlbumShareUrl(albumId: string, customBaseUrl?: string): string {
  const canonical = getCanonicalAlbumId(albumId);
  if (!canonical) return '';
  const base = getPublicGalleryBaseUrl(customBaseUrl);
  return `${base}/#album-${canonical}`;
}

export function normalizeAlbum(key: string, raw: any): AlbumItem {
  const rawId = String(raw?.id || key || '').trim();
  const canonicalId = getCanonicalAlbumId(rawId);
  const title = String(raw?.title || raw?.name || '').trim() || 'Album';
  const rawCover = String(raw?.coverImage || raw?.posterUrl || raw?.coverPhotoUrl || '').trim();
  const coverImage = rawCover.startsWith('/api/') ? getApiUrl(rawCover) : rawCover;
  const description = String(raw?.description || '').trim();
  const date = String(raw?.date || '').trim();

  let eventIds: string[] = [];
  if (Array.isArray(raw?.eventIds)) eventIds = raw.eventIds.filter(Boolean);
  else if (typeof raw?.eventIds === 'string' && raw.eventIds.trim().startsWith('[')) {
    try { eventIds = JSON.parse(raw.eventIds); } catch {}
  }

  const aliasSet = new Set<string>();
  if (Array.isArray(raw?.aliasIds)) {
    for (const a of raw.aliasIds) if (a) aliasSet.add(String(a).trim());
  }
  if (rawId && rawId !== canonicalId) aliasSet.add(rawId);
  aliasSet.add(canonicalId);
  aliasSet.add(`album-${canonicalId}`);

  const createdAt = raw?.createdAt
    ? (typeof raw.createdAt === 'number' ? new Date(raw.createdAt).toISOString() : String(raw.createdAt))
    : new Date().toISOString();
  const updatedAt = raw?.updatedAt
    ? (typeof raw.updatedAt === 'number' ? new Date(raw.updatedAt).toISOString() : String(raw.updatedAt))
    : createdAt;

  let photographer: AlbumPhotographer | undefined = undefined;
  const rawPhotog = raw?.photographer || (Array.isArray(raw?.photographers) ? raw.photographers[0] : undefined);
  if (rawPhotog && typeof rawPhotog === 'object') {
    const pName = String(rawPhotog.name || '').trim();
    const pPhoto = String(rawPhotog.photoUrl || '').trim();
    if (pName || pPhoto || rawPhotog.bio || rawPhotog.title || rawPhotog.instagram || rawPhotog.phone) {
      photographer = {
        name: pName,
        photoUrl: pPhoto,
        title: rawPhotog.title ? String(rawPhotog.title).trim() : undefined,
        bio: rawPhotog.bio ? String(rawPhotog.bio).trim() : undefined,
        instagram: rawPhotog.instagram ? String(rawPhotog.instagram).trim() : undefined,
        phone: rawPhotog.phone ? String(rawPhotog.phone).trim() : undefined,
        email: rawPhotog.email ? String(rawPhotog.email).trim() : undefined,
      };
    }
  }

  return {
    id: canonicalId,
    title,
    coverImage,
    description,
    date,
    createdAt,
    updatedAt,
    eventIds,
    aliasIds: Array.from(aliasSet),
    order: raw?.order !== undefined ? raw.order : undefined,
    faceSearchEnabled: Boolean(raw?.faceSearchEnabled),
    ...(raw?.aboutAlbum ? { aboutAlbum: raw.aboutAlbum } : {}),
    ...(photographer ? { photographer } : {}),
  };
}

export function getLocalAlbums(): AlbumItem[] {
  if (memCache.albums) return memCache.albums.data;
  try {
    const raw = localStorage.getItem(LS_ALBUMS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.map(item => normalizeAlbum(item.id || '', item));
    }
  } catch {}
  return [];
}

export function setLocalAlbums(albums: AlbumItem[]): void {
  const cleanList = albums.map(item => normalizeAlbum(item.id || '', item));
  memCache.albums = { data: cleanList, fetchedAt: Date.now() };
  idbSet(IDB_ALBUMS_KEY, cleanList).catch(() => {});
  try {
    localStorage.setItem(LS_ALBUMS_KEY, JSON.stringify(cleanList));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('studio_local_albums_updated', { detail: cleanList }));
    }
  } catch {}
}

export async function fetchAlbums(forceRefresh = false): Promise<AlbumItem[]> {
  if (!forceRefresh && memCache.albums && isFresh(memCache.albums.fetchedAt)) {
    return memCache.albums.data;
  }

  return dedupe(forceRefresh ? 'admin_fetchAlbums_fresh' : 'admin_fetchAlbums', async () => {
    try {
      const res = await fetch(getApiUrl(`/api/db/albums?fresh=1&_t=${Date.now()}`), {
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache' },
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) {
          const albums = data.map((item: any) => normalizeAlbum(item.id, item));
          albums.sort((a, b) => {
            if (a.order !== undefined && b.order !== undefined) return a.order - b.order;
            return (Date.parse(b.createdAt || '0') || 0) - (Date.parse(a.createdAt || '0') || 0);
          });
          setLocalAlbums(albums);
          return albums;
        }
      }
    } catch (d1Err) {
      console.warn('D1 fetchAlbums error:', d1Err);
    }
    return getLocalAlbums();
  });
}

export async function fetchAlbumById(id: string): Promise<AlbumItem | null> {
  const clean = id.trim();
  if (!clean) return null;
  const canonicalId = getCanonicalAlbumId(clean);
  const slugify = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
  const cleanSlug = slugify(canonicalId);

  const matchAlbum = (a: AlbumItem): boolean =>
    Boolean(
      a.id === canonicalId ||
      a.id === clean ||
      a.id === `album-${canonicalId}` ||
      (a.aliasIds && (a.aliasIds.includes(canonicalId) || a.aliasIds.includes(clean))) ||
      slugify(a.id) === cleanSlug ||
      (a.title && slugify(a.title) === cleanSlug)
    );

  const albums = await fetchAlbums();
  return albums.find(matchAlbum) || null;
}

export async function saveAlbum(album: AlbumItem, previousId?: string): Promise<void> {
  const nowISO = new Date().toISOString();
  const canonicalId = getCanonicalAlbumId(album.id);
  const canonicalPrevId = previousId ? getCanonicalAlbumId(previousId) : undefined;

  const aliasSet = new Set<string>();
  if (Array.isArray(album.aliasIds)) {
    for (const a of album.aliasIds) if (a) aliasSet.add(String(a).trim());
  }
  aliasSet.add(canonicalId);
  aliasSet.add(`album-${canonicalId}`);
  if (previousId) {
    aliasSet.add(previousId.trim());
    aliasSet.add(getCanonicalAlbumId(previousId));
    aliasSet.add(`album-${getCanonicalAlbumId(previousId)}`);
  }

  const albumToSave: AlbumItem = normalizeAlbum(canonicalId, {
    ...album,
    id: canonicalId,
    aliasIds: Array.from(aliasSet),
    updatedAt: nowISO,
  });

  const current = getLocalAlbums();
  const filtered = current.filter(a =>
    a.id !== canonicalId &&
    a.id !== `album-${canonicalId}` &&
    (!canonicalPrevId || (a.id !== canonicalPrevId && a.id !== `album-${canonicalPrevId}`))
  );
  setLocalAlbums([albumToSave, ...filtered]);

  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(new CustomEvent('studio_album_updated', { detail: albumToSave }));
      if ('BroadcastChannel' in window) {
        const bc = new BroadcastChannel('studio_album_sync');
        bc.postMessage({ type: 'ALBUM_SAVED', album: albumToSave });
        bc.close();
      }
    } catch {}
  }

  const res = await fetch(getApiUrl('/api/db/albums'), {
    method: 'POST',
    headers: getAdminHeaders(),
    body: JSON.stringify(albumToSave),
  });
  if (!res.ok) {
    throw new Error(`Failed to save album to Cloudflare D1 (${res.status})`);
  }
  if (canonicalPrevId && canonicalPrevId !== canonicalId) {
    await fetch(getApiUrl(`/api/db/albums?id=${encodeURIComponent(canonicalPrevId)}`), {
      method: 'DELETE',
      headers: getAdminHeaders(),
    }).catch(() => {});
  }
  broadcastD1Sync('albums', albumToSave);
}

export async function deleteAlbum(
  albumId: string,
  options?: {
    cascadeEventsAndPhotos?: boolean;
    allEvents?: EventItem[];
    allPhotos?: PhotoItem[];
  }
): Promise<{ deletedEventsCount: number; deletedPhotosCount: number; deletedR2Count: number }> {
  const canonicalId = getCanonicalAlbumId(albumId);
  const current = getLocalAlbums();
  const targetAlbum = current.find(a => a.id === canonicalId || a.id === albumId || a.id === `album-${canonicalId}`);
  setLocalAlbums(current.filter(a => a.id !== canonicalId && a.id !== albumId && a.id !== `album-${canonicalId}`));

  let deletedEventsCount = 0;
  let deletedPhotosCount = 0;
  let deletedR2Count = 0;

  if (options?.cascadeEventsAndPhotos !== false) {
    const eventIdsToDelete = new Set<string>();
    if (targetAlbum?.eventIds) {
      for (const eId of targetAlbum.eventIds) if (eId) eventIdsToDelete.add(eId);
    }
    const localEvents = options?.allEvents || getLocalEvents();
    for (const e of localEvents) {
      if (e.albumId === canonicalId || e.albumId === albumId || e.albumId === `album-${canonicalId}`) {
        eventIdsToDelete.add(e.id);
      }
    }

    const currentPhotos = options?.allPhotos || getLocalPhotos();
    for (const eId of eventIdsToDelete) {
      try {
        const res = await deleteEvent(eId, currentPhotos);
        deletedEventsCount++;
        deletedPhotosCount += res.deletedPhotoCount;
        deletedR2Count += res.r2DeletedCount;
      } catch {}
    }
  }

  if (targetAlbum?.coverImage && !targetAlbum.coverImage.startsWith('data:')) {
    try {
      const res = await deletePhotoFromR2(targetAlbum.coverImage);
      if ((res as any)?.deletedCount) deletedR2Count += (res as any).deletedCount;
    } catch {}
  }

  try {
    await fetch(getApiUrl(`/api/db/albums?id=${encodeURIComponent(canonicalId)}`), {
      method: 'DELETE',
      headers: getAdminHeaders(),
    });
    broadcastD1Sync('albums', { deletedId: canonicalId });
  } catch (d1Err) {
    console.warn('D1 deleteAlbum error:', d1Err);
  }

  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(new CustomEvent('studio_album_deleted', { detail: { id: canonicalId, aliasIds: targetAlbum?.aliasIds } }));
      if ('BroadcastChannel' in window) {
        const bc = new BroadcastChannel('studio_album_sync');
        bc.postMessage({ type: 'ALBUM_DELETED', albumId: canonicalId });
        bc.close();
      }
    } catch {}
  }

  return { deletedEventsCount, deletedPhotosCount, deletedR2Count };
}

export function subscribeToAlbums(
  onUpdate: (albums: AlbumItem[]) => void,
  onError?: (err: any) => void
): () => void {
  const local = getLocalAlbums();
  if (local.length > 0) onUpdate(local);

  fetchAlbums().then(onUpdate).catch(err => onError?.(err));

  return listenToD1Sync('albums', () => {
    fetchAlbums(true).then(onUpdate).catch(() => {});
  });
}

export async function fetchFaceIndexByEvent(eventId: string): Promise<{ photoId: string; eventId: string; descriptors: number[][] }[]> {
  if (!eventId) return [];
  try {
    const res = await fetch(getApiUrl(`/api/db/faces?eventId=${encodeURIComponent(eventId)}&fresh=1`));
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data)) return data;
    }
  } catch {}
  return [];
}

export async function saveFaceIndexBatch(items: { photoId: string; eventId: string; descriptors: number[][] }[]): Promise<number> {
  if (!items || items.length === 0) return 0;
  let total = 0;
  for (let i = 0; i < items.length; i += 25) {
    const chunk = items.slice(i, i + 25);
    const res = await fetch(getApiUrl('/api/db/faces'), {
      method: 'POST',
      headers: getAdminHeaders(),
      body: JSON.stringify({ items: chunk }),
    });
    if (!res.ok) {
      throw new Error(`Failed to save face index (${res.status})`);
    }
    total += chunk.length;
  }
  return total;
}

export async function deleteFaceIndexByEvent(eventId: string): Promise<void> {
  if (!eventId) return;
  await fetch(getApiUrl(`/api/db/faces?eventId=${encodeURIComponent(eventId)}`), {
    method: 'DELETE',
    headers: getAdminHeaders(),
  });
}

export async function purgeAllDummyData(): Promise<{ deletedEvents: number; deletedPhotos: number }> {
  invalidateAdminCache('all');
  return { deletedEvents: 0, deletedPhotos: 0 };
}
