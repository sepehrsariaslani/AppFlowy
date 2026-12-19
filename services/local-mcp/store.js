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

const SNAPSHOT_EXPIRY_FIELDS = [
  ['bulkSnapshots', 'bulkSnapshotExpiresAt'],
  ['bulkLinkSnapshots', 'bulkLinkExpiresAt'],
];

function sameSessionHashes(previous, next) {
  const ids = Object.keys(next);
  return ids.length === Object.keys(previous).length && ids.every((id) =>
    Object.hasOwn(previous, id) && previous[id]?.access_hash === next[id]?.access_hash);
}

function ownEntry(state, collection, id) {
  const entries = Object.hasOwn(state, collection) ? state[collection] : undefined;
  return entries && Object.hasOwn(entries, id) ? entries[id] : undefined;
}

// Expire only saved snapshots, keeping the operation and its audit metadata.
// Copy records only when a snapshot actually expires.
function expireOperationSnapshots(operations, now) {
  let next = operations;
  for (const [id, operation] of Object.entries(operations ?? {})) {
    if (!operation || typeof operation !== 'object') continue;
    const bulk = Object.hasOwn(operation, 'bulkSnapshots') && operation.bulkSnapshotExpiresAt <= now;
    const links = Object.hasOwn(operation, 'bulkLinkSnapshots') && operation.bulkLinkExpiresAt <= now;
    if (!bulk && !links) continue;
    if (next === operations) next = { ...operations };
    const copy = { ...operation };
    if (bulk) delete copy.bulkSnapshots;
    if (links) delete copy.bulkLinkSnapshots;
    next[id] = copy;
  }
  return next;
}

function nextOperationSnapshotExpiry(operations) {
  let next = Infinity;
  for (const operation of Object.values(operations ?? {})) {
    if (!operation || typeof operation !== 'object') continue;
    for (const [snapshot, expiry] of SNAPSHOT_EXPIRY_FIELDS) {
      if (!Object.hasOwn(operation, snapshot)) continue;
      const time = Number(operation[expiry]);
      if (!Number.isNaN(time)) next = Math.min(next, time);
    }
  }
  return next;
}

function sameSnapshotExpiry(previous, next) {
  for (const [snapshot, expiry] of SNAPSHOT_EXPIRY_FIELDS) {
    const hadSnapshot = Boolean(previous && Object.hasOwn(previous, snapshot));
    const hasSnapshot = Boolean(next && Object.hasOwn(next, snapshot));
    if (hadSnapshot !== hasSnapshot || (hadSnapshot && !Object.is(previous[expiry], next[expiry]))) return false;
  }
  return true;
}

// Keep unaffected owner groups when an audit update leaves its scope intact.
// The index is changed only after the new state has been persisted.
function refreshOperationIndex(index, previous, next, entries) {
  if (!index || index.source !== previous) return undefined;
  const replacements = new Map();
  for (const { id, changed } of entries) {
    if (!changed || replacements.has(id)) continue;
    const slot = index.byId.get(id);
    const before = slot?.group.entries[slot.position]?.[1];
    const after = Object.hasOwn(next, id) ? next[id] : undefined;
    if (!slot || !before || !after || !Object.hasOwn(after, 'userId') ||
        !Object.hasOwn(after, 'workspaceId') ||
        !Object.is(before.userId, after.userId) ||
        !Object.is(before.workspaceId, after.workspaceId)) return undefined;
    replacements.set(id, { slot, after });
  }
  for (const [id, { slot, after }] of replacements) {
    const { group } = slot;
    const before = group.entries[slot.position][1];
    const pair = [id, after];
    group.entries[slot.position] = pair;
    if (group.ordered && Object.is(before.started, after.started)) {
      group.ordered[slot.orderedPosition] = pair;
    } else {
      group.ordered = undefined;
    }
    group.statusSelection = undefined;
    group.statusQueryKey = undefined;
  }
  index.source = next;
  return index;
}

function selectEntries(state, collection, match, fields, { oneOf = {}, orderBy, limit } = {}, candidates, ordered = false) {
  // Filter and order before copying payloads. orderBy is descending.
  const entries = Object.hasOwn(state, collection) ? state[collection] : undefined;
  const conditions = Object.entries(match);
  const choices = Object.entries(oneOf);
  const matches = ([, entry]) => entry &&
    conditions.every(([key, value]) => Object.hasOwn(entry, key) && entry[key] === value) &&
    choices.every(([key, values]) => Object.hasOwn(entry, key) && values.includes(entry[key]));
  const source = candidates ?? Object.entries(entries ?? {});
  let selected;
  if (ordered && Number.isSafeInteger(limit) && limit >= 0) {
    selected = [];
    for (const pair of source) {
      if (selected.length >= limit) break;
      if (matches(pair)) selected.push(pair);
    }
  } else {
    selected = source.filter(matches);
    if (orderBy) selected.sort((a, b) => b[1][orderBy] - a[1][orderBy]);
    if (limit !== undefined) selected = selected.slice(0, limit);
  }
  return selected.map(([id, entry]) => {
    const projection = {};
    for (const key of fields) if (Object.hasOwn(entry, key)) {
      Object.defineProperty(projection, key, { value: entry[key], enumerable: true, writable: true, configurable: true });
    }
    return [id, projection];
  });
}

// Projections already have fresh objects. Clone only when they contain values
// that could still reference the stored state.
function detachEntries(entries) {
  for (const [, projection] of entries) {
    for (const key of Reflect.ownKeys(projection)) {
      if (typeof key === 'symbol') return structuredClone(entries);
      const value = projection[key];
      const type = typeof value;
      if (value !== null && (type === 'object' || type === 'function' || type === 'symbol')) {
        return structuredClone(entries);
      }
    }
  }
  return entries;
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

export async function updateStoreOperation(store, id, mutate) {
  if (typeof store.updateOperation === 'function') return store.updateOperation(id, mutate);
  return store.update((state) => mutate(ownEntry(state, 'operations', id)));
}

// The decision receives a detached existing record and returns a result with
// an optional new operation. The fallback retains the generic store contract.
export async function reserveStoreOperation(store, id, decide) {
  if (typeof store.reserveOperation === 'function') return store.reserveOperation(id, decide);
  return store.update(async (state) => {
    state.operations = expireOperationSnapshots(state.operations ?? {}, Date.now());
    const decision = await decide(structuredClone(ownEntry(state, 'operations', id)));
    if (decision.operation !== undefined) Object.defineProperty(state.operations, id, {
      value: structuredClone(decision.operation), enumerable: true, writable: true, configurable: true,
    });
    return decision.result;
  });
}

/** Durable, single-instance storage. Credentials are represented only by hashes. */
export class JsonStore {
  #path;
  #state = EMPTY_STATE();
  #queue = Promise.resolve();
  #sessionIndex;
  #touchBatch;
  #operationBatch;
  #reservationBatch;
  #operationIndex;
  #nextOperationExpiry;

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
    this.#operationIndex = undefined;
    this.#nextOperationExpiry = undefined;
    return this;
  }

  async read(select) {
    this.#closeBatches();
    await this.#queue;
    return select(structuredClone(this.#state));
  }

  async readEntry(collection, id) {
    this.#closeBatches();
    await this.#queue;
    return structuredClone(ownEntry(this.#state, collection, id));
  }

  async readCollections(collections, select) {
    this.#closeBatches();
    await this.#queue;
    const snapshot = Object.fromEntries(collections
      .filter((name) => Object.hasOwn(this.#state, name))
      .map((name) => [name, this.#state[name]]));
    return select(structuredClone(snapshot));
  }

  async readEntries(collection, match, fields, options) {
    this.#closeBatches();
    await this.#queue;
    const operations = this.#state.operations;
    if (collection === 'operations' && operations && typeof operations === 'object' &&
        Object.hasOwn(match, 'userId') && Object.hasOwn(match, 'workspaceId')) {
      // Session touches preserve the operations object. General updates
      // invalidate the index; scoped audit updates refresh affected groups.
      if (this.#operationIndex?.source !== operations) {
        const byUser = new Map();
        const byId = new Map();
        for (const [id, entry] of Object.entries(operations)) {
          if (!entry || !Object.hasOwn(entry, 'userId') || !Object.hasOwn(entry, 'workspaceId')) continue;
          let byWorkspace = byUser.get(entry.userId);
          if (!byWorkspace) byUser.set(entry.userId, byWorkspace = new Map());
          let group = byWorkspace.get(entry.workspaceId);
          if (!group) byWorkspace.set(entry.workspaceId, group = { entries: [] });
          byId.set(id, { group, position: group.entries.length });
          group.entries.push([id, entry]);
        }
        this.#operationIndex = { source: operations, byUser, byId };
      }
      const group = this.#operationIndex.byUser.get(match.userId)?.get(match.workspaceId);
      if (group && options?.orderBy === 'started' && Number.isSafeInteger(options.limit) && options.limit >= 0) {
        // Sort once per owner and stop after the requested number of matches.
        // Non-numeric timestamps retain the original sorting behavior.
        if (group.ordered === undefined) {
          group.ordered = group.entries.every(([, entry]) => Number.isFinite(entry.started))
            ? [...group.entries].sort((a, b) => b[1].started - a[1].started) : null;
          if (group.ordered) group.ordered.forEach(([id], position) => {
            this.#operationIndex.byId.get(id).orderedPosition = position;
          });
        }
        if (group.ordered) {
          let candidates = group.ordered;
          const statuses = options.oneOf?.status;
          if (options.oneOf && Object.hasOwn(options.oneOf, 'status') &&
              Array.isArray(statuses) && statuses.every((status) => typeof status === 'string')) {
            const key = JSON.stringify(statuses);
            // A single limited query can scan the ordered entries until it
            // finds enough matches. Cache the full selection only on reuse.
            if (group.statusQueryKey === key && group.statusSelection?.key !== key) {
              group.statusSelection = { key, entries: candidates.filter(([, entry]) =>
                Object.hasOwn(entry, 'status') && statuses.includes(entry.status)) };
            }
            group.statusQueryKey = key;
            if (group.statusSelection?.key === key) candidates = group.statusSelection.entries;
          }
          return detachEntries(selectEntries(this.#state, collection, match, fields, options, candidates, true));
        }
      }
      return detachEntries(selectEntries(this.#state, collection, match, fields, options, group?.entries ?? []));
    }
    return detachEntries(selectEntries(this.#state, collection, match, fields, options));
  }

  // Index IDs only. Resolve the current session on every lookup so expiry,
  // rotation and revocation are checked against the latest committed state.
  async sessionsByAccessHash(hash) {
    this.#closeBatches();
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
    this.#operationBatch = undefined;
    this.#reservationBatch = undefined;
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
    this.#closeBatches();
    const operation = this.#queue.then(async () => {
      const next = structuredClone(this.#state);
      const result = await mutator(next);
      const invalidateSessions = this.#sessionIndex && !sameSessionHashes(this.#state.sessions, next.sessions);
      await this.#persist(next);
      this.#state = next;
      if (invalidateSessions) this.#sessionIndex = undefined;
      this.#operationIndex = undefined;
      this.#nextOperationExpiry = undefined;
      return result;
    });
    this.#queue = operation.catch(() => {});
    return operation;
  }

  #closeBatches() {
    this.#touchBatch = undefined;
    this.#operationBatch = undefined;
    this.#reservationBatch = undefined;
  }

  // Reserve adjacent keys in order and make the whole group durable before
  // allowing any external operation to start. Reads and other writes close it.
  async reserveOperation(id, decide) {
    this.#touchBatch = undefined;
    this.#operationBatch = undefined;
    let batch = this.#reservationBatch;
    if (!batch) {
      batch = { entries: [], operation: undefined };
      const operation = this.#queue.then(async () => {
        if (this.#reservationBatch === batch) this.#reservationBatch = undefined;
        let operations = this.#state.operations ?? {};
        let expiry = this.#nextOperationExpiry ?? nextOperationSnapshotExpiry(operations);
        let changed = false;
        for (const entry of batch.entries) {
          try {
            const now = Date.now();
            let candidate = now >= expiry ? expireOperationSnapshots(operations, now) : operations;
            let candidateExpiry = candidate === operations ? expiry : nextOperationSnapshotExpiry(candidate);
            const decision = await entry.decide(structuredClone(ownEntry({ operations: candidate }, 'operations', entry.id)));
            if (decision.operation !== undefined) {
              if (Object.hasOwn(candidate, entry.id)) throw new Error('Operation already exists');
              const record = structuredClone(decision.operation);
              if (candidate === operations && !changed) candidate = { ...candidate };
              Object.defineProperty(candidate, entry.id, {
                value: record, enumerable: true, writable: true, configurable: true,
              });
              if (!sameSnapshotExpiry(undefined, record)) {
                candidateExpiry = Math.min(candidateExpiry, nextOperationSnapshotExpiry({ [entry.id]: record }));
              }
            }
            if (candidate !== operations) {
              operations = candidate;
              changed = true;
            }
            expiry = candidateExpiry;
            entry.result = decision.result;
          } catch (error) {
            entry.failed = true;
            entry.error = error;
          }
        }
        if (changed) {
          const next = { ...this.#state, operations };
          await this.#persist(next);
          this.#state = next;
          this.#operationIndex = undefined;
        }
        this.#nextOperationExpiry = expiry;
      });
      batch.operation = operation;
      this.#reservationBatch = batch;
      this.#queue = operation.catch(() => {});
    }
    const entry = { id, decide };
    batch.entries.push(entry);
    return batch.operation.then(() => {
      if (entry.failed) throw entry.error;
      return entry.result;
    }, (error) => {
      if (entry.failed) throw entry.error;
      throw error;
    });
  }

  // Adjacent audit updates share a durable write. Reads, session touches and
  // general updates close the batch to preserve their order in the queue.
  async updateOperation(id, mutator) {
    this.#touchBatch = undefined;
    this.#reservationBatch = undefined;
    let batch = this.#operationBatch;
    if (!batch) {
      batch = { entries: [], operation: undefined };
      const operation = this.#queue.then(async () => {
        if (this.#operationBatch === batch) this.#operationBatch = undefined;
        let operations = this.#state.operations;
        let changed = false;
        for (const entry of batch.entries) {
          try {
            const current = operations && Object.hasOwn(operations, entry.id) ? operations[entry.id] : undefined;
            const draft = structuredClone(current);
            entry.result = await entry.mutate(draft);
            if (current === undefined) continue;
            if (!changed) {
              operations = { ...operations };
              changed = true;
            }
            operations[entry.id] = draft;
            entry.changed = true;
          } catch (error) {
            entry.failed = true;
            entry.error = error;
          }
        }
        if (!changed) return;
        const previousOperations = this.#state.operations;
        const next = { ...this.#state, operations };
        await this.#persist(next);
        this.#state = next;
        this.#operationIndex = refreshOperationIndex(this.#operationIndex, previousOperations, operations, batch.entries);
        if (this.#nextOperationExpiry !== undefined && batch.entries.some((entry) => entry.changed &&
            !sameSnapshotExpiry(previousOperations?.[entry.id], operations[entry.id]))) {
          this.#nextOperationExpiry = undefined;
        }
      });
      batch.operation = operation;
      this.#operationBatch = batch;
      this.#queue = operation.catch(() => {});
    }
    const entry = { id, mutate: mutator };
    batch.entries.push(entry);
    return batch.operation.then(() => {
      if (entry.failed) throw entry.error;
      return entry.result;
    }, (error) => {
      if (entry.failed) throw entry.error;
      if (entry.changed) throw error;
      return entry.result;
    });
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
