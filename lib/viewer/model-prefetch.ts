import { publicUrl } from '../public-url';
import { assetUrl } from '../viewer-config';

const MAX_CACHE_ENTRIES = 64;
const MAX_CACHE_BYTES = 64 * 1024 * 1024; // 64 MB RAM cache (entire 39-model catalog is ~16.1 MB!)

type CacheEntry = {
  buffer: ArrayBuffer;
  bytes: number;
};

const bufferCache = new Map<string, CacheEntry>();
const inFlight = new Map<string, Promise<ArrayBuffer>>();
let totalCachedBytes = 0;
let activeForegroundLoads = 0;

function canonicalModelUrl(rawSrc: string | undefined): string | null {
  if (!rawSrc) return null;
  if (rawSrc.startsWith('blob:') || rawSrc.startsWith('data:')) return rawSrc;
  const valid = assetUrl(rawSrc) ?? (rawSrc.startsWith('/') ? rawSrc : null);
  return valid ? publicUrl(valid) : null;
}

function canPrefetchInBackground(): boolean {
  if (typeof navigator === 'undefined') return true;
  const conn = (navigator as Navigator & {
    connection?: { saveData?: boolean; effectiveType?: string };
  }).connection;
  return !conn?.saveData && conn?.effectiveType !== 'slow-2g' && conn?.effectiveType !== '2g';
}

function storeBuffer(url: string, buffer: ArrayBuffer): void {
  const bytes = buffer.byteLength;
  if (bytes <= 0 || bytes > MAX_CACHE_BYTES) return;
  const existing = bufferCache.get(url);
  if (existing) {
    totalCachedBytes -= existing.bytes;
    bufferCache.delete(url);
  }
  while (
    bufferCache.size > 0 &&
    (bufferCache.size >= MAX_CACHE_ENTRIES || totalCachedBytes + bytes > MAX_CACHE_BYTES)
  ) {
    const oldestKey = bufferCache.keys().next().value as string | undefined;
    if (!oldestKey) break;
    const oldest = bufferCache.get(oldestKey);
    bufferCache.delete(oldestKey);
    if (oldest) totalCachedBytes -= oldest.bytes;
  }
  bufferCache.set(url, { buffer, bytes });
  totalCachedBytes += bytes;
}

function touchEntry(url: string): ArrayBuffer | null {
  const entry = bufferCache.get(url);
  if (!entry) return null;
  bufferCache.delete(url);
  bufferCache.set(url, entry);
  return entry.buffer;
}

function startSharedDownload(url: string, priority: 'high' | 'low'): Promise<ArrayBuffer> {
  const existing = inFlight.get(url);
  if (existing) return existing;

  const task = fetch(url, {
    credentials: 'same-origin',
    cache: 'force-cache',
    ...(priority === 'low' ? { priority: 'low' as RequestPriority } : {}),
  })
    .then(async (response) => {
      if (!response.ok) throw new Error('Model download failed');
      const buffer = await response.arrayBuffer();
      storeBuffer(url, buffer);
      return buffer;
    })
    .finally(() => {
      if (inFlight.get(url) === task) {
        inFlight.delete(url);
      }
    });

  inFlight.set(url, task);
  return task;
}

/**
 * Fetch a GLB ArrayBuffer with automatic deduplication against any in-flight hover/idle
 * prefetch and O(1) memory hit on revisited models.
 */
export async function fetchModelArrayBuffer(
  rawUrl: string,
  signal?: AbortSignal,
): Promise<ArrayBuffer> {
  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }
  const url = canonicalModelUrl(rawUrl) ?? rawUrl;
  const cached = touchEntry(url);
  if (cached) return cached;

  // Blob URLs leased from ResourcePrefetcher bypass the persistent URL key cache
  // because Blob URLs can be revoked independently once their lease ends.
  if (url.startsWith('blob:')) {
    const res = await fetch(url, { signal, credentials: 'same-origin' });
    if (!res.ok) throw new Error('Model download failed');
    return res.arrayBuffer();
  }

  activeForegroundLoads++;
  try {
    const shared = startSharedDownload(url, 'high');
    if (!signal) return (await shared).slice(0);
    return await new Promise<ArrayBuffer>((resolve, reject) => {
      const onAbort = () => reject(new DOMException('Aborted', 'AbortError'));
      if (signal.aborted) {
        onAbort();
        return;
      }
      signal.addEventListener('abort', onAbort, { once: true });
      shared.then(
        (buf) => {
          signal.removeEventListener('abort', onAbort);
          resolve(buf.slice(0));
        },
        (err) => {
          signal.removeEventListener('abort', onAbort);
          reject(err);
        },
      );
    });
  } finally {
    activeForegroundLoads = Math.max(0, activeForegroundLoads - 1);
  }
}

/**
 * Warm a single model GLB into memory as soon as the user hovers or focuses its card,
 * eliminating the 150-350 ms pointer-to-click network latency before click even fires.
 */
export function prefetchModelAsset(
  rawSrc: string | undefined,
  mode: 'hover' | 'idle' = 'hover',
): void {
  if (typeof window === 'undefined') return;
  if (mode === 'idle' && (!canPrefetchInBackground() || activeForegroundLoads > 0)) return;
  const url = canonicalModelUrl(rawSrc);
  if (!url || url.startsWith('blob:') || bufferCache.has(url) || inFlight.has(url)) return;
  void startSharedDownload(url, 'low').catch(() => {});
}

/**
 * Quietly pre-warm a list of visible shelf model GLBs one-by-one during browser idle slices,
 * pausing automatically whenever an interactive foreground load is running.
 */
export function scheduleIdleModelPrefetch(sources: readonly (string | undefined)[]): () => void {
  if (typeof window === 'undefined' || !canPrefetchInBackground()) return () => {};
  const queue = sources
    .map((src) => canonicalModelUrl(src))
    .filter((url): url is string => Boolean(url && !bufferCache.has(url)));
  if (!queue.length) return () => {};

  let cancelled = false;
  let timerId: number | undefined;
  let idleId: number | undefined;
  let index = 0;

  const clearPending = () => {
    if (timerId !== undefined) {
      window.clearTimeout(timerId);
      timerId = undefined;
    }
    if (idleId !== undefined && 'cancelIdleCallback' in window) {
      window.cancelIdleCallback(idleId);
      idleId = undefined;
    }
  };

  const step = () => {
    if (cancelled || index >= queue.length) return;
    if (document.hidden || !canPrefetchInBackground()) return;
    if (activeForegroundLoads > 0) {
      timerId = window.setTimeout(scheduleNext, 300);
      return;
    }
    const nextUrl = queue[index++];
    if (!bufferCache.has(nextUrl) && !inFlight.has(nextUrl)) {
      void startSharedDownload(nextUrl, 'low')
        .catch(() => {})
        .finally(() => {
          if (!cancelled && index < queue.length) {
            timerId = window.setTimeout(scheduleNext, 90);
          }
        });
      return;
    }
    scheduleNext();
  };

  const scheduleNext = () => {
    if (cancelled || index >= queue.length) return;
    if (typeof window.requestIdleCallback === 'function') {
      idleId = window.requestIdleCallback(() => {
        idleId = undefined;
        step();
      }, { timeout: 1800 });
    } else {
      timerId = globalThis.setTimeout(() => {
        timerId = undefined;
        step();
      }, 140) as unknown as number;
    }
  };

  timerId = window.setTimeout(scheduleNext, 240);

  return () => {
    cancelled = true;
    clearPending();
  };
}

export function getModelPrefetchDiagnostics(): { entries: number; bytes: number; inFlight: number } {
  return {
    entries: bufferCache.size,
    bytes: totalCachedBytes,
    inFlight: inFlight.size,
  };
}

/**
 * Preload an entire list of catalog GLB sources into the in-memory ArrayBuffer cache
 * using bounded parallel HTTP/2 streams, reporting `(completed, total)` progress for
 * the 1-time Studio startup progress bar ("load once for all").
 */
export async function prefetchStudioCatalogWithProgress(
  rawSources: readonly (string | undefined)[],
  onProgress?: (completed: number, total: number) => void,
  signal?: AbortSignal,
  concurrency = 4,
): Promise<void> {
  if (typeof window === 'undefined') {
    onProgress?.(1, 1);
    return;
  }
  const uniqueUrls: string[] = [];
  const seen = new Set<string>();
  for (const src of rawSources) {
    const url = canonicalModelUrl(src);
    if (!url || url.startsWith('blob:') || seen.has(url)) continue;
    seen.add(url);
    uniqueUrls.push(url);
  }
  const total = uniqueUrls.length;
  if (total === 0) {
    onProgress?.(1, 1);
    return;
  }

  let completed = 0;
  const pendingUrls: string[] = [];
  for (const url of uniqueUrls) {
    if (bufferCache.has(url)) {
      completed += 1;
    } else {
      pendingUrls.push(url);
    }
  }
  onProgress?.(completed, total);
  if (pendingUrls.length === 0 || signal?.aborted) return;

  let cursor = 0;
  const workerCount = Math.max(1, Math.min(concurrency, pendingUrls.length));
  const runWorker = async () => {
    while (!signal?.aborted) {
      const idx = cursor++;
      if (idx >= pendingUrls.length) break;
      const url = pendingUrls[idx];
      try {
        await startSharedDownload(url, 'low');
      } catch {
        // Non-fatal: individual model will retry on explicit click if offline.
      }
      completed += 1;
      onProgress?.(completed, total);
      // Yield briefly to keep progress bar animations at 60 FPS.
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }
  };

  await Promise.all(Array.from({ length: workerCount }, () => runWorker()));
}
