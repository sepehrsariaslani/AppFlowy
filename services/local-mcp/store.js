import { mkdir, open, readFile, rename, rm } from 'node:fs/promises';
import { dirname } from 'node:path';

const EMPTY_STATE = () => ({
  version: 1,
  clients: {},
  codes: {},
  sessions: {},
  workspaces: {},
  requests: [],
});

function sameSessionHashes(previous, next) {
  const ids = Object.keys(next);
  return ids.length === Object.keys(previous).length && ids.every((id) =>
    Object.hasOwn(previous, id) && previous[id]?.access_hash === next[id]?.access_hash);
}

function ownEntry(state, collection, id) {
  const entries = Object.hasOwn(state, collection) ? state[collection] : undefined;
  return entries && Object.hasOwn(entries, id) ? entries[id] : undefined;
}

function selectEntries(state, collection, match, fields, { oneOf = {}, orderBy, limit } = {}) {
  // Filter and order before copying payloads. orderBy is descending.
  const entries = Object.hasOwn(state, collection) ? state[collection] : undefined;
  const conditions = Object.entries(match);
  const choices = Object.entries(oneOf);
  let selected = Object.entries(entries ?? {}).filter(([, entry]) => entry &&
    conditions.every(([key, value]) => Object.hasOwn(entry, key) && entry[key] === value) &&
    choices.every(([key, values]) => Object.hasOwn(entry, key) && values.includes(entry[key])));
  if (orderBy) selected.sort((a, b) => b[1][orderBy] - a[1][orderBy]);
  if (limit !== undefined) selected = selected.slice(0, limit);
  return selected.map(([id, entry]) => {
    const projection = {};
    for (const key of fields) if (Object.hasOwn(entry, key)) {
      Object.defineProperty(projection, key, { value: entry[key], enumerable: true, writable: true, configurable: true });
    }
    return [id, projection];
  });
}

// Keep compatibility with stores that only implement the selector API.
export async function readStoreEntry(store, collection, id) {
  if (typeof store.readEntry === 'function') return store.readEntry(collection, id);
  return store.read((state) => ownEntry(state, collection, id));
}

// Clone only the collections used by a selector when the store supports it.
// Other store implementations continue to receive their usual full snapshot.
export async function readStoreCollections(store, collections, select) {
  if (typeof store.readCollections === 'function') return store.readCollections(collections, select);
  return store.read(select);
}

export async function readStoreEntries(store, collection, match, fields, options) {
  if (typeof store.readEntries === 'function') return store.readEntries(collection, match, fields, options);
  return store.read((state) => selectEntries(state, collection, match, fields, options));
}

/** Durable, single-instance storage. Credentials are represented only by hashes. */
export class JsonStore {
  #path;
  #state = EMPTY_STATE();
  #queue = Promise.resolve();
  #sessionIndex;
  #touchBatch;

  constructor(path) {
    this.#path = path;
  }

  async open() {
    await mkdir(dirname(this.#path), { recursive: true, mode: 0o700 });
    try {
      const state = JSON.parse(await readFile(this.#path, 'utf8'));
      if (state?.version !== 1 || typeof state.clients !== 'object' || typeof state.sessions !== 'object') {
        throw new Error('Unsupported or invalid MCP store format');
      }
      this.#state = { ...EMPTY_STATE(), ...state };
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error;
      await this.#persist(this.#state);
    }
    this.#sessionIndex = undefined;
    return this;
  }

  async read(select) {
    this.#touchBatch = undefined;
    await this.#queue;
    return select(structuredClone(this.#state));
  }

  async readEntry(collection, id) {
    this.#touchBatch = undefined;
    await this.#queue;
    return structuredClone(ownEntry(this.#state, collection, id));
  }

  async readCollections(collections, select) {
    this.#touchBatch = undefined;
    await this.#queue;
    const snapshot = Object.fromEntries(collections
      .filter((name) => Object.hasOwn(this.#state, name))
      .map((name) => [name, this.#state[name]]));
    return select(structuredClone(snapshot));
  }

  async readEntries(collection, match, fields, options) {
    this.#touchBatch = undefined;
    await this.#queue;
    return structuredClone(selectEntries(this.#state, collection, match, fields, options));
  }

  // Index IDs only. Resolve the current session on every lookup so expiry,
  // rotation and revocation are checked against the latest committed state.
  async sessionsByAccessHash(hash) {
    this.#touchBatch = undefined;
    await this.#queue;
    if (!this.#sessionIndex) {
      this.#sessionIndex = new Map();
      for (const [id, session] of Object.entries(this.#state.sessions)) {
        if (typeof session?.access_hash !== 'string') continue;
        const ids = this.#sessionIndex.get(session.access_hash);
        if (ids) ids.push(id);
        else this.#sessionIndex.set(session.access_hash, [id]);
      }
    }
    const sessions = (this.#sessionIndex.get(hash) ?? [])
      .map((id) => this.#state.sessions[id]).filter((session) => session?.access_hash === hash);
    return structuredClone(sessions);
  }

  // Batch adjacent touches into one durable write. Reads and updates close
  // the batch so their ordering with respect to touches is preserved.
  async touchSession(id) {
    if (this.#touchBatch) {
      this.#touchBatch.ids.add(id);
      return this.#touchBatch.operation;
    }
    const batch = { ids: new Set([id]), operation: undefined };
    const operation = this.#queue.then(async () => {
      if (this.#touchBatch === batch) this.#touchBatch = undefined;
      const now = Math.floor(Date.now() / 1000);
      const updates = [];
      for (const sessionId of batch.ids) {
        const current = ownEntry(this.#state, 'sessions', sessionId);
        if (current && !current.revoked_at && current.last_used_at !== now) {
          updates.push([sessionId, { ...current, last_used_at: now }]);
        }
      }
      if (!updates.length) return;
      const next = { ...this.#state, sessions: {
        ...this.#state.sessions, ...Object.fromEntries(updates),
      } };
      await this.#persist(next);
      this.#state = next;
    });
    batch.operation = operation;
    this.#touchBatch = batch;
    this.#queue = operation.catch(() => {});
    return operation;
  }

  async update(mutator) {
    this.#touchBatch = undefined;
    const operation = this.#queue.then(async () => {
      const next = structuredClone(this.#state);
      const result = await mutator(next);
      const invalidateSessions = this.#sessionIndex && !sameSessionHashes(this.#state.sessions, next.sessions);
      await this.#persist(next);
      this.#state = next;
      if (invalidateSessions) this.#sessionIndex = undefined;
      return result;
    });
    this.#queue = operation.catch(() => {});
    return operation;
  }

  async #persist(state) {
    const temp = `${this.#path}.${process.pid}.${Date.now()}.tmp`;
    let handle;
    try {
      handle = await open(temp, 'wx', 0o600);
      await handle.writeFile(`${JSON.stringify(state)}\n`, 'utf8');
      await handle.sync();
      await handle.close();
      handle = undefined;
      await rename(temp, this.#path);
    } finally {
      await handle?.close().catch(() => {});
      await rm(temp, { force: true }).catch(() => {});
    }
  }
}
