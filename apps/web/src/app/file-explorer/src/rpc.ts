import { isRecord, type ExplorerOperation } from '../contracts';

const pending = new Map<string, { resolve: (value: unknown) => void; reject: (error: Error) => void; timer: number }>();

window.addEventListener('message', (event: MessageEvent<unknown>) => {
  if (event.source !== window.parent || event.origin !== window.location.origin || !isRecord(event.data)) return;
  const message = event.data;
  if (message.type !== 'file-explorer-response' || typeof message.requestId !== 'string') return;
  const request = pending.get(message.requestId);
  if (!request) return;
  pending.delete(message.requestId);
  window.clearTimeout(request.timer);
  if (typeof message.error === 'string') request.reject(new Error(message.error));
  else request.resolve(message.data);
});

export function request<T>(operation: ExplorerOperation): Promise<T> {
  if (window.parent === window) return Promise.reject(new Error('unavailable'));
  const requestId = crypto.randomUUID();
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      pending.delete(requestId);
      reject(new Error('failed'));
    }, 150_000);
    pending.set(requestId, { resolve: (value) => resolve(value as T), reject, timer });
    window.parent.postMessage({ type: 'file-explorer-request', requestId, operation }, window.location.origin);
  });
}
