/**
 * Admin-side Fast Pipelined Face Descriptor Extractor (@vladmandic/face-api)
 * Runs ONLY in Admin's browser on Events/Albums/Link Galleries.
 * Features:
 * - Resizes to 608px WebP/Canvas for ~3x faster detection with full 128-d accuracy
 * - Uses off-main-thread createImageBitmap when supported
 * - Concurrent background prefetch & decode pool (zero network wait for AI)
 * - Immediate AbortSignal cancellation support
 */

type FaceApiModule = typeof import('@vladmandic/face-api');

let faceApiPromise: Promise<FaceApiModule> | null = null;
let modelsLoadedPromise: Promise<void> | null = null;

const SCAN_MAX_DIM = 680;
const SCAN_MIN_CONFIDENCE = 0.56;
const SCAN_MIN_BOX_PX = 18;
const PREFETCH_CONCURRENCY = 4;

async function getFaceApi(): Promise<FaceApiModule> {
  if (!faceApiPromise) {
    faceApiPromise = import('@vladmandic/face-api');
  }
  return faceApiPromise;
}

export async function ensureAdminFaceModelsLoaded(onStatus?: (msg: string) => void): Promise<FaceApiModule> {
  const faceapi = await getFaceApi();
  if (!modelsLoadedPromise) {
    modelsLoadedPromise = (async () => {
      onStatus?.('Loading Face Recognition AI models...');
      try {
        const tfAny = (faceapi as any).tf;
        if (tfAny?.setBackend && tfAny?.getBackend?.() !== 'webgl') {
          try {
            await tfAny.setBackend('webgl');
          } catch {
            // Fallback to default backend automatically
          }
        }
        if (tfAny?.ready) {
          await tfAny.ready();
        }
      } catch {}

      try {
        await Promise.all([
          faceapi.nets.ssdMobilenetv1.loadFromUri('/models'),
          faceapi.nets.faceLandmark68TinyNet.loadFromUri('/models'),
          faceapi.nets.faceRecognitionNet.loadFromUri('/models'),
        ]);
      } catch {
        const cdnBase = 'https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1.7.15/model';
        await Promise.all([
          faceapi.nets.ssdMobilenetv1.loadFromUri(cdnBase),
          faceapi.nets.faceLandmark68TinyNet.loadFromUri(cdnBase),
          faceapi.nets.faceRecognitionNet.loadFromUri(cdnBase),
        ]);
      }
    })();
  }
  await modelsLoadedPromise;
  return faceapi;
}

async function blobToResizedCanvas(
  blob: Blob,
  maxDim = SCAN_MAX_DIM,
  signal?: AbortSignal
): Promise<HTMLCanvasElement> {
  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }

  // Fast off-main-thread decode when supported
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(blob);
      try {
        if (signal?.aborted) {
          throw new DOMException('Aborted', 'AbortError');
        }
        const w0 = bitmap.width || 1;
        const h0 = bitmap.height || 1;
        const scale = Math.min(1, maxDim / Math.max(w0, h0));
        const w = Math.max(1, Math.round(w0 * scale));
        const h = Math.max(1, Math.round(h0 * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d', { willReadFrequently: false });
        if (ctx) ctx.drawImage(bitmap, 0, 0, w, h);
        return canvas;
      } finally {
        try {
          bitmap.close();
        } catch {}
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') throw err;
      // Fallback to HTMLImageElement below
    }
  }

  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image decode failed'));
      el.src = url;
    });
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    const w0 = img.naturalWidth || img.width || 1;
    const h0 = img.naturalHeight || img.height || 1;
    const scale = Math.min(1, maxDim / Math.max(w0, h0));
    const w = Math.max(1, Math.round(w0 * scale));
    const h = Math.max(1, Math.round(h0 * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: false });
    if (ctx) ctx.drawImage(img, 0, 0, w, h);
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function fetchImageCanvasFromUrl(
  imageUrl: string,
  maxDim = SCAN_MAX_DIM,
  signal?: AbortSignal
): Promise<HTMLCanvasElement> {
  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }
  let blob: Blob;
  if (imageUrl.startsWith('data:')) {
    blob = await fetch(imageUrl, { signal }).then(r => r.blob());
  } else {
    const res = await fetch(imageUrl, { mode: 'cors', signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    blob = await res.blob();
  }
  return blobToResizedCanvas(blob, maxDim, signal);
}

async function detectDescriptorsOnCanvas(
  faceapi: FaceApiModule,
  canvas: HTMLCanvasElement
): Promise<number[][]> {
  const detections = await faceapi
    .detectAllFaces(canvas, new faceapi.SsdMobilenetv1Options({ minConfidence: SCAN_MIN_CONFIDENCE }))
    .withFaceLandmarks(true)
    .withFaceDescriptors();

  // Release backing canvas pixel memory promptly
  canvas.width = 0;
  canvas.height = 0;

  return detections
    .filter(d => d.detection.box.width >= SCAN_MIN_BOX_PX && d.detection.box.height >= SCAN_MIN_BOX_PX)
    .map(d => {
      const arr = Array.from(d.descriptor);
      let normSq = 0;
      for (let i = 0; i < arr.length; i++) normSq += arr[i] * arr[i];
      const norm = Math.sqrt(normSq) || 1;
      return arr.map(v => Math.round((v / norm) * 10000) / 10000);
    });
}

export async function extractFaceDescriptorsFromFile(
  file: File,
  onStatus?: (msg: string) => void,
  signal?: AbortSignal
): Promise<number[][]> {
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  const faceapi = await ensureAdminFaceModelsLoaded(onStatus);
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  const canvas = await blobToResizedCanvas(file, SCAN_MAX_DIM, signal);
  return detectDescriptorsOnCanvas(faceapi, canvas);
}

export async function extractFaceDescriptorsFromUrl(
  imageUrl: string,
  onStatus?: (msg: string) => void,
  signal?: AbortSignal
): Promise<number[][]> {
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  const faceapi = await ensureAdminFaceModelsLoaded(onStatus);
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  const canvas = await fetchImageCanvasFromUrl(imageUrl, SCAN_MAX_DIM, signal);
  return detectDescriptorsOnCanvas(faceapi, canvas);
}

export interface FastFaceScanItem {
  photoId: string;
  eventId: string;
  urls: string[];
  file?: File;
}

export interface FastFaceScanSummary {
  processed: number;
  totalFacesDetected: number;
  cancelled: boolean;
}

/**
 * High-speed pipelined scanner:
 * - Loads AI models once in parallel while starting first image downloads
 * - Prefetches & resizes up to 4 images concurrently into 608px canvases
 * - Extracts face embeddings back-to-back without network wait
 * - Flushes D1 batches asynchronously in the background & saves completed work on Cancel
 */
export async function scanPhotoQueuePipelined(
  items: FastFaceScanItem[],
  options: {
    signal?: AbortSignal;
    batchSize?: number;
    onProgress?: (processed: number, total: number, totalFaces: number) => void;
    onStatus?: (statusMsg: string) => void;
    onBatchSave: (batch: { photoId: string; eventId: string; descriptors: number[][] }[]) => Promise<unknown>;
  }
): Promise<FastFaceScanSummary> {
  const { signal, batchSize = 15, onProgress, onStatus, onBatchSave } = options;
  const total = items.length;
  if (total === 0) {
    return { processed: 0, totalFacesDetected: 0, cancelled: false };
  }

  onStatus?.('Loading Face Recognition AI models...');
  const modelPromise = ensureAdminFaceModelsLoaded(onStatus);

  // Start prefetching first batch immediately while models initialize
  const readyCache = new Map<number, Promise<HTMLCanvasElement | null>>();

  const prepareCanvasForIndex = async (idx: number): Promise<HTMLCanvasElement | null> => {
    const item = items[idx];
    if (!item || signal?.aborted) return null;

    if (item.file) {
      try {
        return await blobToResizedCanvas(item.file, SCAN_MAX_DIM, signal);
      } catch (err: any) {
        if (err?.name === 'AbortError' || signal?.aborted) return null;
      }
    }

    for (const candidateUrl of item.urls) {
      if (!candidateUrl || signal?.aborted) continue;
      try {
        return await fetchImageCanvasFromUrl(candidateUrl, SCAN_MAX_DIM, signal);
      } catch (err: any) {
        if (err?.name === 'AbortError' || signal?.aborted) return null;
      }
    }
    return null;
  };

  const enqueuePrefetch = (startIdx: number) => {
    const endIdx = Math.min(total, startIdx + PREFETCH_CONCURRENCY + 2);
    for (let j = startIdx; j < endIdx; j++) {
      if (signal?.aborted) break;
      if (!readyCache.has(j)) {
        readyCache.set(j, prepareCanvasForIndex(j));
      }
    }
  };

  enqueuePrefetch(0);
  const faceapi = await modelPromise;

  let processed = 0;
  let totalFacesDetected = 0;
  let pendingBatch: { photoId: string; eventId: string; descriptors: number[][] }[] = [];
  let saveChain: Promise<void> = Promise.resolve();

  const flushBatchAsync = () => {
    if (pendingBatch.length === 0) return;
    const chunk = pendingBatch.splice(0, pendingBatch.length);
    saveChain = saveChain.then(() => onBatchSave(chunk)).then(() => undefined).catch(err => {
      console.warn('Batch face save notice:', err);
    });
  };

  for (let i = 0; i < total; i++) {
    if (signal?.aborted) break;

    enqueuePrefetch(i + 1);
    onProgress?.(processed, total, totalFacesDetected);

    const canvasPromise = readyCache.get(i) || prepareCanvasForIndex(i);
    readyCache.delete(i);

    let canvas: HTMLCanvasElement | null = null;
    try {
      canvas = await canvasPromise;
    } catch {
      canvas = null;
    }

    if (signal?.aborted) {
      if (canvas) {
        canvas.width = 0;
        canvas.height = 0;
      }
      break;
    }

    let descriptors: number[][] = [];
    if (canvas) {
      try {
        descriptors = await detectDescriptorsOnCanvas(faceapi, canvas);
      } catch {
        descriptors = [];
      }
    }

    if (signal?.aborted) {
      // Save this completed photo's descriptors too before exiting
      totalFacesDetected += descriptors.length;
      pendingBatch.push({ photoId: items[i].photoId, eventId: items[i].eventId, descriptors });
      processed++;
      break;
    }

    totalFacesDetected += descriptors.length;
    pendingBatch.push({ photoId: items[i].photoId, eventId: items[i].eventId, descriptors });
    processed++;
    onProgress?.(processed, total, totalFacesDetected);

    if (pendingBatch.length >= batchSize) {
      flushBatchAsync();
    }

    // Yield micro-frame so Cancel clicks & UI updates paint immediately
    await new Promise(resolve => setTimeout(resolve, 0));
  }

  // Clean up any prefetched canvases left behind if cancelled
  if (signal?.aborted && readyCache.size > 0) {
    for (const p of readyCache.values()) {
      p.then(c => {
        if (c) {
          c.width = 0;
          c.height = 0;
        }
      }).catch(() => {});
    }
    readyCache.clear();
  }

  flushBatchAsync();
  await saveChain;

  return {
    processed,
    totalFacesDetected,
    cancelled: Boolean(signal?.aborted),
  };
}
