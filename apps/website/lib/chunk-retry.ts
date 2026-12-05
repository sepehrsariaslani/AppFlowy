export const CHUNK_RETRY_KEY = 'hambaft-chunk-retry-v1';
export const CHUNK_RETRY_COOLDOWN = 5 * 60 * 1000;
type StorageAccess = () => Pick<Storage, 'getItem' | 'setItem'>;

export function isChunkLoadFailure(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const candidate = error as { name?: unknown; message?: unknown; code?: unknown };

  return candidate.name === 'ChunkLoadError' ||
    candidate.code === 'CSS_CHUNK_LOAD_FAILED' ||
    (typeof candidate.message === 'string' &&
      /(?:Loading (?:CSS )?chunk\b|ChunkLoadError)/i.test(candidate.message));
}

/** Never automatically retry when storage cannot preserve an attempt across reloads. */
export function shouldAutoRetryChunk(getStorage: StorageAccess, now: number): boolean {
  try {
    const storage = getStorage();
    const previous = storage.getItem(CHUNK_RETRY_KEY);
    const time = previous === null ? NaN : Number(previous);

    if (Number.isFinite(time) && now - time < CHUNK_RETRY_COOLDOWN) return false;
    storage.setItem(CHUNK_RETRY_KEY, String(now));
    return storage.getItem(CHUNK_RETRY_KEY) === String(now);
  } catch {
    return false;
  }
}

export function markManualChunkRetry(getStorage: StorageAccess, now: number): void {
  try {
    getStorage().setItem(CHUNK_RETRY_KEY, String(now));
  } catch {
    // An explicit manual retry is still available with storage disabled.
  }
}
