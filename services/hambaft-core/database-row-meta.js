import { createHash } from 'node:crypto';

const UUID_SHAPE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Match AppFlowy Rust's Uuid::new_v5(row_id, meta_key), including raw legacy UUID bytes. */
export function databaseRowMetaId(rowId, key) {
  if (typeof rowId !== 'string' || !UUID_SHAPE.test(rowId) || typeof key !== 'string') {
    throw new TypeError('A row UUID and metadata key are required.');
  }
  const namespace = Buffer.from(rowId.replaceAll('-', ''), 'hex');
  const bytes = createHash('sha1').update(namespace).update(key, 'utf8').digest().subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function databaseRowDocumentId(rowId) {
  return databaseRowMetaId(rowId, 'document_id');
}
