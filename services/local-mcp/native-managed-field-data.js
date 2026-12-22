import { createHash } from 'node:crypto';
import * as Y from 'yjs';

import {
  deleteNativeSimpleField, describeNativeFields, listNativeRowIds, mutateNativeDatabase, readNativeDatabase, restoreNativeSimpleField,
} from './native-database.js';
import { readNativeRow, restoreNativeCells, snapshotNativeCells } from './native-row.js';
import { nativeRevision, requireRevision } from './native-revision.js';
import { ToolError } from './tool-query.js';
import { databaseAccess } from './workspace-tools.js';

const maxSnapshot = 1024 * 1024;
const fieldTypes = {text:0, number:1, date:2, select:3, multi_select:4, checkbox:5, url:6};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const conflict = () => { throw new ToolError('VERSION_CONFLICT', 'ردیف یا پشتیبان فیلد تغییر کرده است.'); };
const limit = () => { throw new ToolError('LIMIT_EXCEEDED', 'پشتیبان فیلد از سقف مجاز بزرگ‌تر است.'); };

async function actorUid({cloud, token, userId}) {
  const profile = await cloud('/api/user/profile', token);
  if (!userId || profile?.uuid !== userId || typeof profile.uid_string !== 'string' || !/^\d+$/.test(profile.uid_string)) {
    throw new ToolError('PERMISSION_DENIED', 'هویت نویسنده تأیید نشد.');
  }
  return profile.uid_string;
}

// Compare Yjs values with their types and formatting preserved.
function mapRevision(value) {
  if (!(value instanceof Y.Map)) conflict();
  const doc = new Y.Doc();
  try {
    doc.getMap('data').set('value', value.clone());
    return nativeRevision(doc);
  } finally { doc.destroy(); }
}

function cellRevision(cell, type) {
  if (!(cell instanceof Y.Map) || Number(cell.get('field_type')) !== type ||
      cell.has('source_field_type') && Number(cell.get('source_field_type')) !== type) conflict();
  return mapRevision(cell);
}

function savedFieldRevision(snapshot, id, name, type) {
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, Buffer.from(snapshot, 'base64'));
    const field = doc.getMap('snapshot').get('field');
    if (doc.store.pendingStructs || doc.store.pendingDs || !(field instanceof Y.Map) || field.get('id') !== id ||
        field.get('name') !== name || Number(field.get('ty')) !== type || field.get('is_primary') === true) conflict();
    return mapRevision(field);
  } catch { conflict(); } finally { doc.destroy(); }
}

function savedCell(snapshot, fieldId, type) {
  if (typeof snapshot !== 'string' || snapshot.length > 180000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(snapshot)) conflict();
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, Buffer.from(snapshot, 'base64'));
    const cells = doc.getMap('cells');
    if (doc.store.pendingStructs || doc.store.pendingDs || cells.size !== 1 || !cells.has(fieldId)) conflict();
    return cellRevision(cells.get(fieldId), type);
  } catch { conflict(); } finally { doc.destroy(); }
}

function decode(snapshot) {
  if (typeof snapshot !== 'string' || Buffer.byteLength(snapshot) > maxSnapshot) conflict();
  let data;
  try { data = JSON.parse(snapshot); } catch { conflict(); }
  if (data?.version !== 1 || typeof data.schema !== 'string' || data.schema.length > 65536 ||
      !Array.isArray(data.rows) || data.rows.length > 50 ||
      data.rows.some(row => !row || !uuid.test(row.id) || typeof row.cell !== 'string') ||
      new Set(data.rows.map(row => row.id)).size !== data.rows.length) conflict();
  return data;
}

// Include archived rows and rows retained by any view. Every row must be
// writable by the caller so a later restore can be authorized independently.
async function rowIds(native, expectedRevision) {
  const {cloud, token, workspaceId, databaseId} = native;
  const base = '/api/workspace/' + workspaceId;
  await databaseAccess(cloud, token, base, databaseId, true);
  const state = await readNativeDatabase(native);
  try {
    requireRevision(state.revision, expectedRevision);
    const ordered = listNativeRowIds(state);
    const rows = await cloud(base + '/database/' + databaseId + '/row', token);
    if (!Array.isArray(rows) || rows.some(row => !row || !uuid.test(row.id)) ||
        new Set(rows.map(row => row.id)).size !== rows.length || ordered.some(id => !uuid.test(id))) conflict();
    const ids = [...new Set([...ordered, ...rows.map(row => row.id)])].sort();
    if (ids.length > 50) throw new ToolError('LIMIT_EXCEEDED', 'بررسی پشتیبان تا ۵۰ ردیف پشتیبانی می‌شود.');
    return ids;
  } finally { state.doc.destroy(); }
}

async function visitRows(native, ids, visit) {
  const results = [];
  for (let offset = 0; offset < ids.length; offset += 8) {
    const batch = ids.slice(offset, offset + 8);
    const states = await Promise.allSettled(batch.map(rowId => readNativeRow({...native, rowId, write:true})));
    try {
      const failure = states.find(state => state.status === 'rejected');
      if (failure) throw failure.reason;
      for (let index = 0; index < batch.length; index++) results.push(visit(states[index].value, batch[index]));
    } finally {
      for (const state of states) if (state.status === 'fulfilled') state.value.doc.destroy();
    }
  }
  return results;
}

export async function prepareManagedFieldDataRemoval(native, fieldId, revision) {
  const ids = await rowIds(native, revision);
  const state = await readNativeDatabase(native);
  let schema, type;
  try {
    requireRevision(state.revision, revision);
    type = describeNativeFields(state).find(field => field.id === fieldId)?.type;
    if (![0, 1, 2, 3, 4, 5, 6].includes(type)) conflict();
    schema = deleteNativeSimpleField(state, fieldId);
  } finally { state.doc.destroy(); }
  const rows = [];
  const versions = await visitRows(native, ids, (row, id) => {
    const cell = row.row.get('cells').get(fieldId);
    if (cell !== undefined) {
      cellRevision(cell, type);
      rows.push({id, cell:snapshotNativeCells(row, [fieldId])});
    }
    return [id, row.revision];
  });
  if (digest(ids) !== digest(await rowIds(native, revision))) conflict();
  const snapshot = JSON.stringify({version:1, schema, rows});
  if (Buffer.byteLength(snapshot) > maxSnapshot) limit();
  return {snapshot, dataRevision:digest(versions), dataRows:rows.length};
}

export async function removeManagedFieldData(native, fieldId, revision, dataRevision) {
  const current = await prepareManagedFieldDataRemoval(native, fieldId, revision);
  if (current.dataRevision !== dataRevision) conflict();
  return mutateNativeDatabase(native, revision, state => deleteNativeSimpleField(state, fieldId));
}

async function inspectData(native, backup, revision, allowRestored) {
  const data = decode(backup.snapshot);
  const type = fieldTypes[backup.field_type];
  if (typeof type !== 'number' || !/^[A-Za-z0-9+/]+={0,2}$/.test(data.schema)) conflict();
  const fieldRevision = savedFieldRevision(data.schema, backup.field_id, backup.property, type);
  const ids = await rowIds(native, revision);
  const state = await readNativeDatabase(native);
  let hasField;
  try {
    requireRevision(state.revision, revision);
    const fields = state.database.get('fields'), field = fields.get(backup.field_id);
    for (const [id, candidate] of fields) {
      if (id !== backup.field_id && candidate instanceof Y.Map && candidate.get('name') === backup.property) conflict();
    }
    hasField = field !== undefined;
    if (hasField) {
      if (!allowRestored || !(field instanceof Y.Map) || field.get('name') !== backup.property ||
          field.get('is_primary') === true || Number(field.get('ty')) !== type || mapRevision(field) !== fieldRevision) conflict();
    } else {
      // Validate the exact schema snapshot without writing it to Cloud.
      restoreNativeSimpleField(state, backup.field_id, data.schema);
      const restored = describeNativeFields(state).find(item => item.id === backup.field_id);
      if (!restored || restored.name !== backup.property || restored.type !== type || restored.is_primary) conflict();
    }
  } finally { state.doc.destroy(); }
  if (data.rows.some(row => !ids.includes(row.id))) conflict();
  const saved = new Map(data.rows.map(row => [row.id, savedCell(row.cell, backup.field_id, type)]));
  const versions = await visitRows(native, ids, (row, id) => {
    const cell = row.row.get('cells').get(backup.field_id);
    if (!saved.has(id)) {
      if (!hasField && cell !== undefined) conflict();
      return {id, revision:row.revision, state:'untracked'};
    }
    const same = cell !== undefined && cellRevision(cell, type) === saved.get(id);
    return {id, revision:row.revision, state:same ? 'same' : cell === undefined ? 'missing' : 'changed'};
  });
  if (digest(ids) !== digest(await rowIds(native, revision))) conflict();
  return {data, hasField, versions, dataRevision:digest(versions)};
}

export async function prepareManagedFieldDataRestore(native, backup, revision) {
  const current = await inspectData(native, backup, revision, backup.status === 'restore_pending');
  if (current.versions.some(row => row.state === 'changed')) conflict();
  await actorUid(native);
  return {revision, dataRevision:current.dataRevision, dataRows:current.data.rows.length};
}

export async function inspectManagedFieldDataRestore(native, backup, revision) {
  const current = await inspectData(native, backup, revision, true);
  return current.hasField && current.versions.every(row => row.state === 'same' || row.state === 'untracked');
}

export async function restoreManagedFieldData(native, backup, revision, dataRevision) {
  const current = await inspectData(native, backup, revision, backup.status === 'restore_pending');
  if (current.dataRevision !== dataRevision || current.versions.some(row => row.state === 'changed')) conflict();
  const actor = await actorUid(native);
  if (!current.hasField) {
    await mutateNativeDatabase(native, revision, state => restoreNativeSimpleField(state, backup.field_id, current.data.schema));
  }
  const saved = new Map(current.data.rows.map(row => [row.id, row.cell]));
  for (const entry of current.versions) {
    if (entry.state !== 'missing') continue;
    const context = {...native, rowId:entry.id};
    const row = await readNativeRow({...context, write:true});
    try { requireRevision(row.revision, entry.revision); } finally { row.doc.destroy(); }
    await restoreNativeCells(context, [backup.field_id], saved.get(entry.id), entry.revision, actor);
  }
  const state = await readNativeDatabase(native);
  try {
    if (!await inspectManagedFieldDataRestore(native, backup, state.revision)) conflict();
  } finally { state.doc.destroy(); }
}
