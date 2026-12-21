import { isDatabaseRestoreFinalizingError, userFriendlyErrorMessage } from '@/application/errors/error-message';

import { retryWhileDatabaseRestoreFinalizes } from '../database-restore-retry';

const message = 'database restore finalization is in progress for workspace 7e8bd98c-3982-4671-968b-f5a9d5ad6729';
const restoring = { sourceDomain: 'appflowy.server', code: -5, httpStatus: 200, diagnosticMessage: message };

describe('database restore finalization reads', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('recognizes only the Cloud restore fence and provides localized guidance', () => {
    expect(isDatabaseRestoreFinalizingError(restoring)).toBe(true);
    expect(isDatabaseRestoreFinalizingError({ response: { status: 200, data: { code: -5, message } } })).toBe(true);
    expect(isDatabaseRestoreFinalizingError({ ...restoring, code: 403 })).toBe(false);
    expect(isDatabaseRestoreFinalizingError({ ...restoring, sourceDomain: 'http' })).toBe(false);
    expect(isDatabaseRestoreFinalizingError({ ...restoring, diagnosticMessage: 'another retry later error' })).toBe(false);
    expect(userFriendlyErrorMessage(restoring, { locale: 'fa' })).not.toContain('7e8bd98c');
    expect(userFriendlyErrorMessage(restoring, { locale: 'en' })).toContain('database restore is finishing');
  });

  it('retries a read after finalization and returns the result', async () => {
    const read = jest.fn().mockRejectedValueOnce(restoring).mockResolvedValueOnce('page');
    const result = retryWhileDatabaseRestoreFinalizes(read);

    await jest.advanceTimersByTimeAsync(1999);
    expect(read).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(1);
    await expect(result).resolves.toBe('page');
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('does not retry a permission failure', async () => {
    const denied = { sourceDomain: 'appflowy.server', code: 1010, message };
    const read = jest.fn().mockRejectedValue(denied);

    await expect(retryWhileDatabaseRestoreFinalizes(read)).rejects.toBe(denied);
    expect(read).toHaveBeenCalledTimes(1);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('stops waiting when the caller cancels', async () => {
    const controller = new AbortController();
    const read = jest.fn().mockRejectedValue(restoring);
    const result = retryWhileDatabaseRestoreFinalizes(read, controller.signal);
    const rejected = expect(result).rejects.toBe('navigation cancelled');

    await Promise.resolve();
    controller.abort('navigation cancelled');
    await rejected;
    expect(read).toHaveBeenCalledTimes(1);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('stops after the restore window and preserves the server error', async () => {
    const read = jest.fn().mockRejectedValue(restoring);
    const result = retryWhileDatabaseRestoreFinalizes(read);
    const rejected = expect(result).rejects.toBe(restoring);

    await jest.advanceTimersByTimeAsync(150_000);
    await rejected;
    expect(read.mock.calls.length).toBeGreaterThan(1);
    expect(jest.getTimerCount()).toBe(0);
  });
});
