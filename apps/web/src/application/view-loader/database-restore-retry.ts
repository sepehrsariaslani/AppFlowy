import { isDatabaseRestoreFinalizingError } from '@/application/errors/error-message';
import { abortableDelay, throwIfAborted } from '@/application/utils/shared-request';

// A restore can outlive the usual short post-duplication retry window.
const RESTORE_RETRY_WINDOW_MS = 150_000;
const RESTORE_RETRY_INITIAL_DELAY_MS = 2_000;
const RESTORE_RETRY_MAX_DELAY_MS = 10_000;

/** Retry a read only while Cloud explicitly reports the restore fence. */
export async function retryWhileDatabaseRestoreFinalizes<T>(
  read: () => Promise<T>,
  signal?: AbortSignal
): Promise<T> {
  let startedAt: number | undefined;
  let delay = RESTORE_RETRY_INITIAL_DELAY_MS;

  for (;;) {
    try {
      return await read();
    } catch (error) {
      throwIfAborted(signal);
      if (!isDatabaseRestoreFinalizingError(error)) throw error;

      const now = Date.now();

      startedAt ??= now;
      const remaining = RESTORE_RETRY_WINDOW_MS - (now - startedAt);

      if (remaining <= 0) throw error;

      await abortableDelay(Math.min(delay, remaining), signal);
      throwIfAborted(signal);
      if (Date.now() - startedAt >= RESTORE_RETRY_WINDOW_MS) throw error;
      delay = Math.min(delay * 2, RESTORE_RETRY_MAX_DELAY_MS);
    }
  }
}
