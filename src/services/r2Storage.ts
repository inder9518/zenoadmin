import { R2UploadResponse } from '../types';
import { optimizeImageFast, fileToBase64Fast, formatBytes } from './imageOptimizer';
import { getApiUrl } from '../config/api';

export interface StorageStatus {
  configured: boolean;
  bucketName: string | null;
  publicDomain: string | null;
  instructionsAvailable: boolean;
}

// Check Cloudflare R2 connection status from backend
export async function checkR2Status(): Promise<StorageStatus> {
  try {
    const res = await fetch(getApiUrl('/api/r2/status'));
    if (!res.ok) throw new Error('Status endpoint unavailable');
    return await res.json();
  } catch (err) {
    return {
      configured: false,
      bucketName: null,
      publicDomain: null,
      instructionsAvailable: true,
    };
  }
}

// Convert a File object to Base64 (fast fallback)
export function fileToBase64(file: File): Promise<string> {
  return fileToBase64Fast(file);
}

export function getAdminAuthHeader(): Record<string, string> {
  try {
    const code = sessionStorage.getItem('lumina_admin_passcode') || localStorage.getItem('cf_admin_passcode_v1');
    if (code) return { 'x-admin-passcode': code };
  } catch {}
  return {};
}

export interface ScannedR2Photo {
  key: string;
  fileName: string;
  title: string;
  url: string;
  thumbnailUrl: string;
  size?: number;
  lastModified?: string;
}

export interface R2FolderScanResult {
  success: boolean;
  folderPrefix: string;
  publicBaseUrl?: string;
  totalCount: number;
  totalSize: number;
  photos: ScannedR2Photo[];
  error?: string;
}

// Scans an R2 folder link or prefix and retrieves all high-res photos
export async function scanR2Folder(folderUrlOrPrefix: string): Promise<R2FolderScanResult> {
  const res = await fetch(getApiUrl('/api/r2/scan-folder'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ folderUrlOrPrefix: folderUrlOrPrefix.trim() }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.success) {
    throw new Error(data.error || `Server returned status ${res.status}`);
  }

  return data;
}

export interface UploadProgressInfo {
  status: string;
  originalSize?: number;
  optimizedSize?: number;
  savedPercentage?: number;
}

// Ultra-Fast Zero-Lag Direct Binary Streaming Upload (100% Original DSLR Quality Preservation + Abortable)
export async function uploadPhotoFast(
  file: File,
  onProgress?: (info: UploadProgressInfo) => void,
  enableTurboOptimization: boolean = false,
  signal?: AbortSignal
): Promise<R2UploadResponse & { originalSize?: number; optimizedSize?: number }> {
  if (signal?.aborted) {
    throw new DOMException('Upload aborted by user', 'AbortError');
  }

  const originalSize = file.size;
  let optimizedSize = file.size;

  if (onProgress) {
    onProgress({
      status: `Streaming original photograph (${formatBytes(originalSize)})...`,
      originalSize,
      optimizedSize,
    });
  }

  // METHOD 1 (PRIMARY): Direct raw binary streaming to /api/r2/upload-raw
  // This bypasses Base64 encoding completely, prevents memory bloat, avoids UI lag,
  // and uploads the photo at 100% original full camera resolution and quality!
  try {
    const rawResponse = await fetch(getApiUrl('/api/r2/upload-raw'), {
      method: 'POST',
      headers: {
        'x-file-name': encodeURIComponent(file.name),
        'content-type': file.type || 'image/jpeg',
        ...getAdminAuthHeader(),
      },
      body: file,
      signal,
    });

    if (rawResponse.ok) {
      const result: R2UploadResponse = await rawResponse.json();
      const resolvedUrl = result.url?.startsWith('/api/') ? getApiUrl(result.url) : result.url;
      return {
        ...result,
        url: resolvedUrl,
        originalSize,
        optimizedSize,
      };
    }
  } catch (rawErr: any) {
    if (rawErr?.name === 'AbortError' || signal?.aborted) {
      throw rawErr;
    }
    // If raw streaming fails (e.g. proxy or old server), seamlessly fall back to Method 2 below
    console.warn('Direct binary upload fallback to standard:', rawErr);
  }

  if (signal?.aborted) {
    throw new DOMException('Upload aborted by user', 'AbortError');
  }

  // METHOD 2 (FALLBACK): Base64 JSON upload to /api/r2/upload
  if (onProgress) onProgress({ status: 'Encoding original photo...' });
  const base64Data = await fileToBase64Fast(file);

  try {
    const response = await fetch(getApiUrl('/api/r2/upload'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAdminAuthHeader(),
      },
      body: JSON.stringify({
        base64Data,
        fileName: file.name,
        contentType: file.type || 'image/jpeg',
      }),
      signal,
    });

    if (response.ok) {
      const result: R2UploadResponse = await response.json();
      const resolvedUrl = result.url?.startsWith('/api/') ? getApiUrl(result.url) : result.url;
      return {
        ...result,
        url: resolvedUrl,
        originalSize,
        optimizedSize,
      };
    }
    const errBody = await response.json().catch(() => ({} as any));
    throw new Error(errBody?.error || `Upload failed (HTTP ${response.status})`);
  } catch (err: any) {
    if (err?.name === 'AbortError' || signal?.aborted) {
      throw err;
    }
    console.error('Backend upload failed:', err);
    throw new Error(`Upload to storage server failed (${err.message || 'Server error'}). Please ensure backend is running.`);
  }

  throw new Error('Upload to storage server failed. Please check backend connection.');
}

// Upload a raw photo file to Cloudflare R2 (backwards compatible + fast optimized)
export async function uploadPhotoToR2(
  file: File,
  onProgress?: (status: string) => void,
  signal?: AbortSignal
): Promise<R2UploadResponse> {
  const res = await uploadPhotoFast(file, info => {
    if (onProgress) onProgress(info.status);
  }, false, signal);
  return res;
}

// Concurrent Parallel Batch Upload Engine (High-Throughput, Non-blocking 4x Parallel + Instant Cancel)
export async function uploadPhotosInParallel(
  files: File[],
  concurrency: number = 4,
  onFileUpdate?: (index: number, status: string, isDone: boolean, result?: R2UploadResponse) => void | Promise<void>,
  signal?: AbortSignal
): Promise<R2UploadResponse[]> {
  const results: (R2UploadResponse | null)[] = new Array(files.length).fill(null);
  let currentIndex = 0;

  async function worker() {
    while (currentIndex < files.length) {
      if (signal?.aborted) {
        break;
      }

      const idx = currentIndex++;
      const file = files[idx];

      if (onFileUpdate) {
        await onFileUpdate(idx, 'Starting upload...', false);
      }

      try {
        const res = await uploadPhotoFast(file, info => {
          if (!signal?.aborted && onFileUpdate) onFileUpdate(idx, info.status, false);
        }, false, signal);

        results[idx] = res;
        if (!signal?.aborted && onFileUpdate) {
          await onFileUpdate(idx, 'Uploaded in original quality', true, res);
        }
      } catch (err: any) {
        if (err?.name === 'AbortError' || signal?.aborted) {
          if (onFileUpdate) {
            await onFileUpdate(idx, 'Upload cancelled', true, undefined);
          }
          break; // Stop worker loop immediately when user clicks Cancel!
        }
        console.warn(`Parallel upload error for photo #${idx + 1} (${file.name}):`, err);
        const errorMsg = err?.message || 'Upload failed';
        if (onFileUpdate) {
          await onFileUpdate(idx, errorMsg, true, undefined);
        }
        // Resilient: Continue remaining files so batch does not fail!
      }

      if (signal?.aborted) {
        break;
      }

      // Micro-yield to browser event loop to guarantee 60fps UI smoothness
      await new Promise(r => setTimeout(r, 15));
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, files.length) }, () => worker());
  await Promise.all(workers);

  return results.filter(Boolean) as R2UploadResponse[];
}

// Delete a single photo file from Cloudflare R2 (handles key or public URL)
export async function deletePhotoFromR2(storageKeyOrUrl?: string | null): Promise<boolean> {
  if (!storageKeyOrUrl) return true;
  if (storageKeyOrUrl.startsWith('data:') || storageKeyOrUrl.includes('images.unsplash.com')) {
    return true;
  }

  try {
    const res = await fetch(getApiUrl('/api/r2/delete'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAdminAuthHeader(),
      },
      body: JSON.stringify({
        key: storageKeyOrUrl,
        url: storageKeyOrUrl,
      }),
    });
    return res.ok;
  } catch (err) {
    console.warn('Could not delete photo from R2:', err);
    return false;
  }
}

// Delete batch photos from Cloudflare R2 (e.g. when an event is deleted)
export async function deletePhotosFromR2(storageKeysOrUrls: string[]): Promise<{ success: boolean; deletedCount: number }> {
  if (!storageKeysOrUrls || storageKeysOrUrls.length === 0) {
    return { success: true, deletedCount: 0 };
  }

  const validTargets = storageKeysOrUrls.filter(
    item => Boolean(item) && !item.startsWith('data:') && !item.includes('images.unsplash.com')
  );

  if (validTargets.length === 0) {
    return { success: true, deletedCount: 0 };
  }

  try {
    const res = await fetch(getApiUrl('/api/r2/delete'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAdminAuthHeader(),
      },
      body: JSON.stringify({
        keys: validTargets,
        urls: validTargets,
      }),
    });

    if (!res.ok) {
      console.warn('Batch R2 delete returned non-200 status');
      return { success: false, deletedCount: 0 };
    }

    const data = await res.json().catch(() => ({ deletedCount: validTargets.length }));
    return { success: true, deletedCount: data.deletedCount ?? validTargets.length };
  } catch (err) {
    console.warn('Failed batch R2 deletion:', err);
    return { success: false, deletedCount: 0 };
  }
}

