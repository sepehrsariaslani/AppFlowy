import { createHash } from 'node:crypto';
import * as Y from 'yjs';
import { ToolError } from './tool-query.js';

// Hash the visible collab data, independent of Yjs client IDs, update encoding,
// insertion order and deleted structs. Text formatting is part of the revision.
function canonical(value) {
  if (value instanceof Y.Map) return ['map', [...value.entries()].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
    .map(([key, item]) => [key, canonical(item)])];
  if (value instanceof Y.Array) return ['array', value.toArray().map(canonical)];
  if (value instanceof Y.Text) return ['text', canonical(value.toDelta())];
  if (value instanceof Y.XmlFragment || value instanceof Y.XmlElement || value instanceof Y.XmlText) {
    return ['xml', value.toString()];
  }
  if (value instanceof Uint8Array) return ['bytes', Buffer.from(value).toString('base64')];
  if (Array.isArray(value)) return ['list', value.map(canonical)];
  if (value === null) return ['null'];
  if (typeof value === 'object') return ['object', Object.keys(value).sort().map((key) => [key, canonical(value[key])])];
  if (typeof value === 'number') return ['number', Object.is(value, -0) ? '-0' : String(value)];
  return [typeof value, String(value)];
}

export function nativeRevision(doc) {
  return createHash('sha256').update(JSON.stringify(canonical(doc.getMap('data')))).digest('hex');
}

export function requireRevision(current, expected, message = 'ساختار پس از خواندن تغییر کرده است.') {
  if (current !== expected) throw new ToolError('VERSION_CONFLICT', message, false, {
    expected_revision: expected, current_revision: current,
  });
}

// Serialize writes made by this MCP process. Cloud accepts Yjs updates without
// a compare-and-swap parameter, so external writers still require a fresh read.
const pending = new Map();
export async function withNativeWriteLock(key, operation) {
  const previous = pending.get(key) ?? Promise.resolve();
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const tail = previous.catch(() => {}).then(() => gate);
  pending.set(key, tail);
  await previous.catch(() => {});
  try { return await operation(); }
  finally {
    release();
    if (pending.get(key) === tail) pending.delete(key);
  }
}
