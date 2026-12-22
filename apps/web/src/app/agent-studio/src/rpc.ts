export function rpc<T>(operation: string, value?: unknown): Promise<T> {
  const id = crypto.randomUUID();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { removeEventListener('message', receive); reject(new Error('unavailable')); }, 65000);
    function receive(event: MessageEvent) {
      if (event.source !== parent || event.origin !== location.origin ||
          event.data?.type !== 'agent-studio-response' || event.data.id !== id) return;
      clearTimeout(timer);
      removeEventListener('message', receive);
      if (event.data.error) reject(new Error(String(event.data.error)));
      else resolve(event.data.result as T);
    }
    addEventListener('message', receive);
    parent.postMessage({ type: 'agent-studio-request', id, operation, value }, location.origin);
  });
}
