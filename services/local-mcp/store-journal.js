import { createHash } from 'node:crypto';
import { open, readFile, stat } from 'node:fs/promises';
import { dirname } from 'node:path';

const SEQUENCE = '_hambaftJournalSequence';
const MAX_JOURNAL_BYTES = 64 * 1024 * 1024;
const CHECKPOINT_BYTES = 1024 * 1024;
const CHECKPOINT_RECORDS = 256;
const collections = new Set(['operations', 'sessions']);
export const scopedCollections = Object.freeze([
  'clients', 'codes', 'sessions', 'workspaces', 'requests',
  'automations', 'automationWatches', 'automationWatchRuns', 'recurringTemplates', 'recurringRuns',
]);
const scoped = new Set(scopedCollections);
const hash = (value) => createHash('sha256').update(value).digest('hex');

export async function syncStoreDirectory(path) {
  const directory = await open(dirname(path), 'r');
  try { await directory.sync(); } finally { await directory.close(); }
}

function applyChanges(state, changes) {
  if (!Array.isArray(changes) || !changes.length) throw new Error('Invalid store journal changes');
  for (const change of changes) {
    if (!Array.isArray(change) || change.length !== 3 || !(collections.has(change[0]) || change[0] === 'state') ||
        typeof change[1] !== 'string' || change[2] === undefined) throw new Error('Invalid store journal change');
    const [collection, id, value] = change;
    if (collection === 'state') {
      if (!scoped.has(id)) throw new Error('Invalid store journal collection');
      Object.defineProperty(state, id, { value, enumerable: true, writable: true, configurable: true });
      continue;
    }
    state[collection] ??= {};
    Object.defineProperty(state[collection], id, { value, enumerable: true, writable: true, configurable: true });
  }
}

// Single-writer journal. A snapshot is always present before the first append.
// Each acknowledged record is synced before its changes become visible.
export class StoreJournal {
  #path;
  #sequence = 0;
  #base;
  #bytes = 0;
  #records = 0;

  constructor(snapshotPath) { this.#path = snapshotPath + '.journal'; }

  setBase(snapshotHash) { this.#base = snapshotHash; }
  get sequence() { return this.#sequence; }
  get pending() { return this.#bytes > 0; }
  static sequenceKey = SEQUENCE;
  static hash = hash;

  async recover(snapshotText, snapshot) {
    const sequence = snapshot[SEQUENCE] ?? 0;
    if (!Number.isSafeInteger(sequence) || sequence < 0) throw new Error('Invalid store journal sequence');
    this.#sequence = sequence;
    this.#base = snapshotText === undefined ? undefined : hash(snapshotText);
    const state = { ...snapshot };
    delete state[SEQUENCE];
    let bytes;
    try {
      const info = await stat(this.#path);
      if (info.size > MAX_JOURNAL_BYTES) throw new Error('Store journal exceeds recovery limit');
      bytes = await readFile(this.#path);
    } catch (error) {
      if (error?.code === 'ENOENT') return state;
      throw error;
    }
    if (bytes.length && !this.#base) throw new Error('Store snapshot missing for journal recovery');
    const end = bytes.lastIndexOf(10) + 1;
    const lines = bytes.subarray(0, end).toString('utf8').split('\n');
    lines.pop();
    let previous;
    for (const line of lines) {
      const record = JSON.parse(line);
      const { sequence: next, base, changes, checksum } = record;
      if (!Number.isSafeInteger(next) || next < 1 || previous !== undefined && next !== previous + 1 ||
          checksum !== hash(JSON.stringify({ sequence: next, base, changes }))) throw new Error('Invalid store journal record');
      previous = next;
      if (next <= sequence) continue;
      if (next !== this.#sequence + 1 || base !== this.#base) throw new Error('Store journal does not match snapshot');
      applyChanges(state, changes);
      this.#sequence = next;
    }
    // An interrupted append cannot have been acknowledged without its newline.
    if (end !== bytes.length) {
      const file = await open(this.#path, 'r+');
      try { await file.truncate(end); await file.sync(); } finally { await file.close(); }
    }
    this.#bytes = end;
    this.#records = lines.length;
    return state;
  }

  async checkpoint(state, persist) {
    // Publish and sync the snapshot first. Old journal records are ignored by
    // sequence if a crash interrupts the subsequent truncation.
    this.#base = await persist(state, this.#sequence);
    if (!this.#bytes) return;
    const file = await open(this.#path, 'r+');
    try { await file.truncate(0); await file.sync(); } finally { await file.close(); }
    this.#bytes = 0;
    this.#records = 0;
  }

  async append(current, next, changes, persist) {
    if (!this.#base || !changes.length) throw new Error('Store journal is not initialized');
    if (this.#bytes >= CHECKPOINT_BYTES || this.#records >= CHECKPOINT_RECORDS) {
      await this.checkpoint(current, persist);
    }
    const sequence = this.#sequence + 1;
    if (!Number.isSafeInteger(sequence)) throw new Error('Store journal sequence exhausted');
    const payload = JSON.stringify({ sequence, base: this.#base, changes });
    const line = payload.slice(0, -1) + ',"checksum":"' + hash(payload) + '"}\n';
    const size = Buffer.byteLength(line);
    // Large changes are checkpointed directly, keeping recovery bounded.
    if (size >= CHECKPOINT_BYTES || size > MAX_JOURNAL_BYTES - this.#bytes) {
      await this.checkpoint(typeof next === 'function' ? next() : next, persist);
      return;
    }
    const create = this.#bytes === 0;
    const file = await open(this.#path, 'a', 0o600);
    try { await file.writeFile(line, 'utf8'); await file.sync(); } finally { await file.close(); }
    if (create) await syncStoreDirectory(this.#path);
    this.#sequence = sequence;
    this.#bytes += size;
    this.#records++;
  }
}
