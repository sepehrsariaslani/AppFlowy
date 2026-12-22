// Retry only explicitly temporary failures. Publication callers reuse the
// same idempotency key for every attempt.
export async function retryWorkerRequest<T>(
  request: () => Promise<T>,
  isCurrent: () => boolean,
  codes: readonly string[],
  wait = (milliseconds: number) => new Promise<void>(resolve => window.setTimeout(resolve, milliseconds))
): Promise<T> {
  const delays = [800, 2000];

  for (let attempt = 0; ; attempt++) {
    try {
      return await request();
    } catch (error) {
      const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
      const delay = delays[attempt];

      if (delay === undefined || !codes.includes(code) || !isCurrent()) throw error;
      await wait(delay);
      if (!isCurrent()) throw error;
    }
  }
}
