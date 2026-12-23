import { access, mkdir, open, readFile, rename, rm, statfs } from 'node:fs/promises';
import { constants as fsConstants } from 'node:fs';
import { dirname } from 'node:path';
import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { scopedCollections, StoreJournal, syncStoreDirectory } from './store-journal.js';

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

// Apply committed changes without copying an entire collection. Readers only
// receive detached values and the store queue serializes all access.
function withEntries(entries, changes) {
  const writable = entries && Object.isExtensible(entries) &&
    [...changes.keys()].every((id) => !Object.hasOwn(entries, id) || Object.getOwnPropertyDescriptor(entries, id)?.configurable);
  const result = writable ? entries : { ...entries };
  for (const [id, value] of changes) {
    Object.defineProperty(result, id, { value, enumerable: true, writable: true, configurable: true });
  }
  return result;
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

// Appending a reservation should preserve the indexes of unrelated owners.
// Integer property names sort before other keys in Object.entries, so rebuild
// for those uncommon IDs to retain the same ordering.
function extendOperationIndex(index, previous, next, changes, added) {
  if (!index || index.source !== previous) return undefined;
  for (const id of added) {
    const number = Number(id);
    if (Number.isInteger(number) && number >= 0 && number < 0xffffffff && String(number) === id) return undefined;
  }
  const existing = [...changes.keys()].filter((id) => !added.has(id)).map((id) => ({ id, changed: true }));
  index = refreshOperationIndex(index, previous, next, existing);
  if (!index) return undefined;
  for (const id of added) {
    const entry = next[id];
    if (!entry || !Object.hasOwn(entry, 'userId') || !Object.hasOwn(entry, 'workspaceId')) continue;
    let byWorkspace = index.byUser.get(entry.userId);
    if (!byWorkspace) index.byUser.set(entry.userId, byWorkspace = new Map());
    let group = byWorkspace.get(entry.workspaceId);
    if (!group) byWorkspace.set(entry.workspaceId, group = { entries: [] });
    const pair = [id, entry];
    const slot = { group, position: group.entries.length };
    index.byId.set(id, slot);
    group.entries.push(pair);
    if (group.ordered) {
      if (!Number.isFinite(entry.started)) group.ordered = null;
      else {
        // Keep equal timestamps in insertion order, as in the full sort.
        let low = 0, high = group.ordered.length;
        while (low < high) {
          const middle = Math.floor((low + high) / 2);
          if (group.ordered[middle][1].started >= entry.started) low = middle + 1;
          else high = middle;
        }
        group.ordered.splice(low, 0, pair);
        for (let position = low; position < group.ordered.length; position++) {
          index.byId.get(group.ordered[position][0]).orderedPosition = position;
        }
      }
    }
    group.statusSelection = undefined;
    group.statusQueryKey = undefined;
  }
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

export async function updateStoreCollections(store, collections, mutate) {
  if (typeof store.updateCollections === 'function') return store.updateCollections(collections, mutate);
  return store.update(mutate);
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

export class StoreUnavailableError extends Error {
  constructor(cause) {
    super('MCP store requires recovery after a storage failure', { cause });
    this.name = 'StoreUnavailableError';
  }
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
  #journal;
  #storageFault;
  #closePromise;
  #closing = false;

  constructor(path) {
    this.#path = path;
  }

  get healthy() { return !this.#storageFault && !this.#closing; }

  async checkHealth() {
    if (!this.healthy) return false;
    try {
      const directory = dirname(this.#path);
      const [, space] = await Promise.all([access(directory, fsConstants.W_OK), statfs(directory)]);
      return space.bavail > 0;
    } catch { return false; }
  }

  async open() {
    await mkdir(dirname(this.#path), { recursive: true, mode: 0o700 });
    this.#journal = new StoreJournal(this.#path);
    let text, state;
    try {
      text = await readFile(this.#path, 'utf8');
      state = JSON.parse(text);
      if (state?.version !== 1 || typeof state.clients !== 'object' || typeof state.sessions !== 'object') {
        throw new Error('Unsupported or invalid MCP store format');
      }
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error;
    }
    this.#state = { ...EMPTY_STATE(), ...await this.#journal.recover(text, state ?? EMPTY_STATE()) };
    if (text === undefined) this.#journal.setBase(await this.#persist(this.#state, 0));
    this.#sessionIndex = undefined;
    this.#operationIndex = undefined;
    this.#nextOperationExpiry = undefined;
    return this;
  }

  #ensureHealthy() {
    if (this.#storageFault) throw new StoreUnavailableError(this.#storageFault);
  }

  #ensureAccepting() {
    this.#ensureHealthy();
    if (this.#closing) throw new Error('MCP store is closing');
  }

  async #save(next, changes) {
    this.#ensureHealthy();
    try {
      const persist = (state, sequence) => this.#persist(state, sequence);
      if (changes) await this.#journal.append(this.#state, next, changes, persist);
      else await this.#journal.checkpoint(next, persist);
    } catch (error) {
      // An interrupted append or rename has an uncertain outcome. Stop serving
      // this instance until recovery has reconciled the snapshot and journal.
      this.#storageFault = error;
      // Only report known filesystem codes. Paths and error messages may contain
      // private data from the store or its deployment.
      const code = ['ENOSPC', 'EIO', 'EROFS', 'EACCES', 'EPERM', 'EISDIR'].includes(error?.code)
        ? error.code : 'unknown';
      console.error('[local-mcp] store write failed:', code);
      throw new StoreUnavailableError(error);
    }
  }

  async close() {
    if (this.#closePromise) return this.#closePromise;
    this.#closing = true;
    this.#closeBatches();
    this.#closePromise = this.#queue.then(async () => {
      this.#ensureHealthy();
      if (this.#journal.pending) await this.#save(this.#state);
    });
    return this.#closePromise;
  }

  async read(select) {
    this.#ensureAccepting();
    this.#closeBatches();
    await this.#queue;
    this.#ensureHealthy();
    return select(structuredClone(this.#state));
  }

  async readEntry(collection, id) {
    this.#ensureAccepting();
    this.#closeBatches();
    await this.#queue;
    this.#ensureHealthy();
    return structuredClone(ownEntry(this.#state, collection, id));
  }

  async readCollections(collections, select) {
    this.#ensureAccepting();
    this.#closeBatches();
    await this.#queue;
    this.#ensureHealthy();
    const snapshot = Object.fromEntries(collections
      .filter((name) => Object.hasOwn(this.#state, name))
      .map((name) => [name, this.#state[name]]));
    return select(structuredClone(snapshot));
  }

  async readEntries(collection, match, fields, options) {
    this.#ensureAccepting();
    this.#closeBatches();
    await this.#queue;
    this.#ensureHealthy();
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
    this.#ensureAccepting();
    this.#closeBatches();
    await this.#queue;
    this.#ensureHealthy();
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
    this.#ensureAccepting();
    id = String(id);
    this.#operationBatch = undefined;
    this.#reservationBatch = undefined;
    if (this.#touchBatch) {
      this.#touchBatch.ids.add(id);
      return this.#touchBatch.operation;
    }
    const batch = { ids: new Set([id]), operation: undefined };
    const operation = this.#queue.then(async () => {
      this.#ensureHealthy();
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
      const next = () => ({ ...this.#state, sessions: {
        ...this.#state.sessions, ...Object.fromEntries(updates),
      } });
      await this.#save(next, updates.map(([id, value]) => ['sessions', id, value]));
      this.#state = { ...this.#state, sessions: withEntries(this.#state.sessions, new Map(updates)) };
    });
    batch.operation = operation;
    this.#touchBatch = batch;
    this.#queue = operation.catch(() => {});
    return operation;
  }

  async update(mutator) {
    this.#ensureAccepting();
    this.#closeBatches();
    const operation = this.#queue.then(async () => {
      this.#ensureHealthy();
      const next = structuredClone(this.#state);
      const result = await mutator(next);
      const invalidateSessions = this.#sessionIndex && !sameSessionHashes(this.#state.sessions, next.sessions);
      await this.#save(next);
      this.#state = next;
      if (invalidateSessions) this.#sessionIndex = undefined;
      this.#operationIndex = undefined;
      this.#nextOperationExpiry = undefined;
      return result;
    });
    this.#queue = operation.catch(() => {});
    return operation;
  }

  // Keep related collection changes atomic without copying unrelated data.
  async updateCollections(collections, mutator) {
    this.#ensureAccepting();
    const names = new Set(collections);
    if ([...names].some((name) => !scopedCollections.includes(name))) throw new Error('Unsupported store collection');
    this.#closeBatches();
    const operation = this.#queue.then(async () => {
      this.#ensureHealthy();
      const draft = structuredClone(Object.fromEntries([...names]
        .filter((name) => Object.hasOwn(this.#state, name)).map((name) => [name, this.#state[name]])));
      const result = await mutator(draft);
      if (Object.keys(draft).some((name) => !names.has(name))) throw new Error('Unexpected store collection');
      const changes = [];
      for (const name of names) {
        if (!Object.hasOwn(draft, name)) {
          if (Object.hasOwn(this.#state, name)) throw new Error('Store collection cannot be removed');
          continue;
        }
        if (draft[name] === undefined) throw new Error('Store collection cannot be undefined');
        if (!isDeepStrictEqual(this.#state[name], draft[name])) changes.push(['state', name, draft[name]]);
      }
      if (changes.length) {
        const next = { ...this.#state, ...Object.fromEntries(changes.map(([, name, value]) => [name, value])) };
        const invalidateSessions = changes.some(([, name]) => name === 'sessions') && this.#sessionIndex &&
          !sameSessionHashes(this.#state.sessions, next.sessions);
        const records = changes.flatMap((change) => {
          const [, name, value] = change;
          if (name !== 'sessions' || !value || !this.#state.sessions ||
              Object.keys(this.#state.sessions).some((id) => !Object.hasOwn(value, id))) return [change];
          // Session rotation and revocation usually change one record. A full
          // collection replacement remains available when records are removed.
          return Object.entries(value).filter(([id, session]) => !isDeepStrictEqual(this.#state.sessions[id], session))
            .map(([id, session]) => ['sessions', id, session]);
        });
        await this.#save(next, records);
        this.#state = next;
        if (invalidateSessions) this.#sessionIndex = undefined;
      }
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
    this.#ensureAccepting();
    id = String(id);
    this.#touchBatch = undefined;
    this.#operationBatch = undefined;
    let batch = this.#reservationBatch;
    if (!batch) {
      batch = { entries: [], operation: undefined };
      const operation = this.#queue.then(async () => {
        this.#ensureHealthy();
        if (this.#reservationBatch === batch) this.#reservationBatch = undefined;
        const operations = this.#state.operations ?? {};
        let expiry = this.#nextOperationExpiry ?? nextOperationSnapshotExpiry(operations);
        let changes = new Map();
        for (const entry of batch.entries) {
          try {
            const now = Date.now();
            let candidate = changes;
            let candidateExpiry = expiry;
            if (now >= expiry) {
              const combined = { ...operations, ...Object.fromEntries(changes) };
              const expired = expireOperationSnapshots(combined, now);
              candidate = new Map(changes);
              for (const [id, value] of Object.entries(expired)) {
                if (combined[id] !== value) candidate.set(id, value);
              }
              candidateExpiry = nextOperationSnapshotExpiry(expired);
            }
            const current = candidate.has(entry.id) ? candidate.get(entry.id) : ownEntry({ operations }, 'operations', entry.id);
            const decision = await entry.decide(structuredClone(current));
            if (decision.operation !== undefined) {
              if ((candidate.has(entry.id) || Object.hasOwn(operations, entry.id)) &&
                  !(decision.replace === true && current?.status === 'failed' &&
                  current.error_details?.write_not_started === true &&
                  current.fingerprint === decision.operation.fingerprint &&
                  current.userId === decision.operation.userId && current.workspaceId === decision.operation.workspaceId &&
                  current.name === decision.operation.name)) throw new Error('Operation already exists');
              const record = structuredClone(decision.operation);
              candidate.set(entry.id, record);
              if (!sameSnapshotExpiry(undefined, record)) {
                candidateExpiry = Math.min(candidateExpiry, nextOperationSnapshotExpiry({ [entry.id]: record }));
              }
            }
            changes = candidate;
            expiry = candidateExpiry;
            entry.result = decision.result;
          } catch (error) {
            entry.failed = true;
            entry.error = error;
          }
        }
        if (changes.size) {
          const next = () => ({ ...this.#state, operations: { ...operations, ...Object.fromEntries(changes) } });
          const added = new Set([...changes.keys()].filter((id) => !Object.hasOwn(operations, id)));
          await this.#save(next, [...changes].map(([id, value]) => ['operations', id, value]));
          const updated = withEntries(operations, changes);
          this.#state = { ...this.#state, operations: updated };
          this.#operationIndex = extendOperationIndex(this.#operationIndex, operations, updated, changes, added);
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
    this.#ensureAccepting();
    id = String(id);
    this.#touchBatch = undefined;
    this.#reservationBatch = undefined;
    let batch = this.#operationBatch;
    if (!batch) {
      batch = { entries: [], operation: undefined };
      const operation = this.#queue.then(async () => {
        this.#ensureHealthy();
        if (this.#operationBatch === batch) this.#operationBatch = undefined;
        const operations = this.#state.operations;
        const changes = new Map();
        const previous = new Map();
        for (const entry of batch.entries) {
          try {
            const current = changes.has(entry.id) ? changes.get(entry.id) :
              operations && Object.hasOwn(operations, entry.id) ? operations[entry.id] : undefined;
            const draft = structuredClone(current);
            entry.result = await entry.mutate(draft);
            if (current === undefined) continue;
            if (!previous.has(entry.id)) previous.set(entry.id, current);
            changes.set(entry.id, draft);
            entry.changed = true;
          } catch (error) {
            entry.failed = true;
            entry.error = error;
          }
        }
        if (!changes.size) return;
        const next = () => ({ ...this.#state, operations: { ...operations, ...Object.fromEntries(changes) } });
        await this.#save(next, [...changes].map(([id, value]) => ['operations', id, value]));
        const updated = withEntries(operations, changes);
        this.#state = { ...this.#state, operations: updated };
        this.#operationIndex = refreshOperationIndex(this.#operationIndex, operations, updated, batch.entries);
        if (this.#nextOperationExpiry !== undefined && [...changes].some(([id, value]) =>
            !sameSnapshotExpiry(previous.get(id), value))) {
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

  async #persist(state, sequence) {
    const temp = `${this.#path}.${process.pid}.${randomUUID()}.tmp`;
    const text = JSON.stringify(sequence ? { ...state, [StoreJournal.sequenceKey]: sequence } : state) + '\n';
    let handle;
    try {
      handle = await open(temp, 'wx', 0o600);
      await handle.writeFile(text, 'utf8');
      await handle.sync();
      await handle.close();
      handle = undefined;
      await rename(temp, this.#path);
      await syncStoreDirectory(this.#path);
      return StoreJournal.hash(text);
    } finally {
      await handle?.close().catch(() => {});
      await rm(temp, { force: true }).catch(() => {});
    }
  }
}
