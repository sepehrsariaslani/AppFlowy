// The host supplies the bridge. No credentials or host APIs are exposed here.
const call = (method, args = {}) => {
  const bridge = globalThis.__hambaftWorkerBridge;
  if (!bridge) return Promise.reject(new Error('worker_bridge_unavailable'));
  return bridge(method, args);
};
export const databases = {
  schema: binding => call('database.schema', { binding }),
  query: (binding, options = {}) => call('database.query', { ...options, binding }),
  get: (binding, rowId) => call('database.get', { binding, rowId }),
  create: (binding, cells) => call('database.create', { binding, cells }),
  update: (binding, rowId, cells, revision) => call('database.update', { binding, rowId, cells, revision }),
};
export const state = {
  get: key => call('state.get', { key }),
  set: (key, value, revision) => call('state.set', { key, value, revision }),
};
export const secrets = { get: name => call('secret.get', { name }) };
export const http = { fetch: (url, options = {}) => call('http.fetch', { url, ...options }) };
export const pacer = { status: name => call('pacer.status',{ name }),
  async wait(name) {
    for (let attempt=0;attempt<100;attempt++) {
      const { retryAfterMs } = await pacer.status(name);
      if (!retryAfterMs) return;
      await new Promise(resolve=>setTimeout(resolve,Math.min(retryAfterMs,60000)));
    }
    throw new Error('worker_rate_limited');
  } };
export const oauth = { fetch: (provider, url, options = {}) => call('oauth.fetch', { ...options, provider, url }) };
export const log = (...values) => call('log', { values });
// Syncs use the same permission-checked database and versioned state APIs.
export const sync = { state, databases, reconcile: (binding, records, mode='incremental') => call('sync.reconcile', { binding, records, mode }) };
// Polling is bounded and permission-checked on every request.
databases.subscribe = (binding, options, listener, onError = () => {}) => {
  let stopped = false, previous, timer;
  const poll = async () => {
    try {
      const result = await databases.query(binding, options);
      const signature = JSON.stringify(result);
      if (!stopped && signature !== previous) { previous = signature; listener(result); }
    } catch (error) { if (!stopped) onError(error); }
    if (!stopped) timer = setTimeout(poll, 15000);
  };
  void poll();
  return () => { stopped = true; clearTimeout(timer); };
};
export default { databases, state, secrets, http, oauth, pacer, log, sync };
