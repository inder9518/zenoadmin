import { PhotoItem, EventItem } from '../types';

/**
 * Extracts a numeric epoch millisecond timestamp representing when the event was originally created.
 * Hierarchy:
 * 1. Explicit numeric creation timestamp `event.timestamp`
 * 2. Full ISO string creation timestamp `event.createdAt`
 * 3. Timestamp embedded in `event.id` (e.g. slug-1794060116153 or event-1794060116153)
 *    - This is the immutable original birth timestamp stamped at initial creation time.
 * Note: `event.date` is deliberately NOT parsed here so editing historical display dates (e.g. "2023", "2020")
 * never causes events to shuffle, jump or lose their #1 position!
 */
export function getEventTimestamp(event: EventItem): number {
  if (!event) return 0;

  // 1. Explicit numeric creation timestamp
  if (typeof event.timestamp === 'number' && !isNaN(event.timestamp) && event.timestamp > 0) {
    return event.timestamp;
  }

  // 2. Full ISO string timestamp (createdAt)
  if (event.createdAt) {
    const parsed = Date.parse(event.createdAt);
    if (!isNaN(parsed) && parsed > 0) {
      return parsed;
    }
  }

  // 3. Embedded timestamp in event.id (e.g. slug-1794060116153)
  if (event.id) {
    const idMatch = event.id.match(/(\d{10,14})/);
    if (idMatch && idMatch[1]) {
      const num = parseInt(idMatch[1], 10);
      if (!isNaN(num) && num > 1000000000) {
        return num < 10000000000 ? num * 1000 : num;
      }
    }
  }

  return 0;
}

/**
 * Sorts an array of events so that newly created events appear FIRST at the top (index 0),
 * and older events appear after (descending order).
 * Editing an event preserves its original creation position and never shuffles the order.
 * Safe, immutable, returns a newly sorted array.
 */
export function sortEventsNewestFirst(events: EventItem[]): EventItem[] {
  if (!events || !Array.isArray(events) || events.length <= 1) {
    return events || [];
  }

  return [...events].sort((a, b) => {
    // 1. Explicit manual order override (if assigned)
    if (typeof a.order === 'number' && typeof b.order === 'number' && a.order !== b.order) {
      return a.order - b.order;
    }

    const timeA = getEventTimestamp(a);
    const timeB = getEventTimestamp(b);

    if (timeB !== timeA) {
      return timeB - timeA; // Descending: newer timestamp first
    }

    // Tie-breaker: ID descending (newer IDs first)
    return (b.id || '').localeCompare(a.id || '');
  });
}

/**
 * Extracts a numeric epoch millisecond timestamp representing when the photo was added/uploaded.
 * Hierarchy:
 * 1. Explicit `photo.timestamp` (number)
 * 2. ISO / date string `photo.createdAt`
 * 3. Timestamp embedded in `photo.id` (e.g., photo-1727221234567-0-xyz)
 * 4. Timestamp embedded in `photo.storageKey` or `photo.url` (e.g., /gallery/1727221234567-xyz.jpg)
 * 5. ISO / date string `photo.dateAdded`
 * 6. Fallback: 0
 */
export function getPhotoTimestamp(photo: PhotoItem): number {
  if (!photo) return 0;

  // 1. Explicit numeric timestamp
  if (typeof photo.timestamp === 'number' && !isNaN(photo.timestamp) && photo.timestamp > 0) {
    return photo.timestamp;
  }

  // 2. Full ISO string timestamp (createdAt)
  if (photo.createdAt) {
    const parsed = Date.parse(photo.createdAt);
    if (!isNaN(parsed) && parsed > 0) {
      return parsed;
    }
  }

  // 3. Embedded timestamp in photo.id (e.g. photo-1727221234567...)
  if (photo.id) {
    const idMatch = photo.id.match(/(?:photo-|img-)?(\d{10,14})/);
    if (idMatch && idMatch[1]) {
      const num = parseInt(idMatch[1], 10);
      if (!isNaN(num) && num > 1000000000) {
        // If 10 digits (seconds), convert to ms
        return num < 10000000000 ? num * 1000 : num;
      }
    }
  }

  // 4. Embedded timestamp in storageKey or URL
  const path = photo.storageKey || photo.url;
  if (path) {
    const urlMatch = path.match(/(\d{10,14})/);
    if (urlMatch && urlMatch[1]) {
      const num = parseInt(urlMatch[1], 10);
      if (!isNaN(num) && num > 1000000000) {
        return num < 10000000000 ? num * 1000 : num;
      }
    }
  }

  // 5. dateAdded string (e.g., '2026-09-24' or ISO string)
  if (photo.dateAdded) {
    const parsed = Date.parse(photo.dateAdded);
    if (!isNaN(parsed) && parsed > 0) {
      return parsed;
    }
  }

  return 0;
}

/**
 * Sorts an array of photos so that newly uploaded photos appear at the top / upper part (index 0).
 * Safe, immutable, returns a newly sorted array.
 */
export function sortPhotosNewestFirst(photos: PhotoItem[]): PhotoItem[] {
  if (!photos || !Array.isArray(photos) || photos.length <= 1) {
    return photos || [];
  }

  return [...photos].sort((a, b) => {
    const timeA = getPhotoTimestamp(a);
    const timeB = getPhotoTimestamp(b);

    if (timeB !== timeA) {
      return timeB - timeA; // Descending: newer timestamp first
    }

    // Tie-breaker: ID descending (newer IDs first)
    return (b.id || '').localeCompare(a.id || '');
  });
}
