import { createHash } from 'node:crypto';
import * as Y from 'yjs';

import {
  deleteNativeSimpleField, describeNativeFields, listNativeRowIds, mutateNativeDatabase, readNativeDatabase,
  restoreNativeSimpleField, setNativeSelectOptions, switchNativeEmptyField, updateNativeFieldOptions,
} from './native-database.js';
import { readNativeRow, restoreNativeCells, snapshotNativeCells } from './native-row.js';
import { nativeRevision, requireRevision } from './native-revision.js';
import { ToolError } from './tool-query.js';
import { databaseAccess } from './workspace-tools.js';
import { supportsManagedDataConversion } from '../workers/sdk/managed-schema.js';
import { convertStructuredCell, readSelectOptions } from './structured-field-values.js';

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

// These conversions use explicit scalar formats and retain the original cells
// in the journal. Other types need their own conversion rules.
function fieldSnapshot(field) {
  if (!(field instanceof Y.Map)) conflict();
  const doc = new Y.Doc();
  try {
    doc.getMap('snapshot').set('field', field.clone());
    return Buffer.from(Y.encodeStateAsUpdate(doc)).toString('base64');
  } finally { doc.destroy(); }
}

function conversionValueError(reason) {
  throw new ToolError('VALIDATION_ERROR', 'مقدار سلول با قواعد تبدیل سازگار نیست.', false, {reason});
}

function decimalValue(value) {
  if (typeof value!=='string') return null;
  const normalized=value.replace(/[۰-۹]/g,digit=>String(digit.charCodeAt(0)-0x6f0))
    .replace(/[٠-٩]/g,digit=>String(digit.charCodeAt(0)-0x660)).replace(/٫/g,'.');
  if (!/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(normalized)) return null;
  const [integer,fraction='']=normalized.replace(/^-/, '').split('.');
  // The editor uses a 96-bit decimal with at most 28 fractional digits.
  return fraction.length<=28 && integer.length+fraction.length<=29 &&
    BigInt(integer+fraction)<=79228162514264337593543950335n ? normalized : null;
}

function convertValue(value, from, to) {
  if (value == null || value==='') return value;
  if (from===5) {
    const normalized=typeof value==='string' ? value.toLowerCase() : value;
    if ([true,1,'yes','true','1'].includes(normalized)) return 'Yes';
    if ([false,0,'no','false','0'].includes(normalized)) return 'No';
    conversionValueError('field_conversion_checkbox');
  }
  if (typeof value!=='string') conflict();
  if (to===5) {
    if (!['Yes','No'].includes(value)) conversionValueError('field_conversion_checkbox');
    return value;
  }
  if (from===1 || to===1) {
    const number=decimalValue(value);
    if (number===null) conversionValueError('field_conversion_number');
    return number;
  }
  if (to===6) {
    let url;
    try { url = new URL(value); } catch { conversionValueError('field_conversion_value'); }
    if (!/^https?:\/\//i.test(value) || /[\u0000-\u0020\u007f]/.test(value) ||
        !['http:', 'https:'].includes(url.protocol) || !url.hostname || url.username || url.password) {
      conversionValueError('field_conversion_value');
    }
  }
  return value;
}

function convertedCell(row, fieldId, from, to, sourceOptions, targetOptions) {
  const source = row.row.get('cells').get(fieldId);
  cellRevision(source, from);
  if (source.has('rich_text')) conflict();
  const structured = [2, 3, 4].includes(from) || [2, 3, 4].includes(to);
  // Use the same validated text representation as the individual conversions.
  // Direct select-to-select conversions retain their existing option identities.
  const fromSelect = [3,4].includes(from), toSelect = [3,4].includes(to);
  let result;
  if (fromSelect && [1,5,6].includes(to)) {
    const text=convertStructuredCell(source,from,0,sourceOptions,targetOptions).data;
    result={data:convertValue(text,0,to)};
  } else if ([1,5,6].includes(from) && toSelect) {
    const text=convertValue(source.get('data'),from,0);
    if (from===6) convertValue(text,0,6);
    result=convertStructuredCell(new Map([['data',text]]),0,to,sourceOptions,targetOptions);
  } else {
    result=structured ? convertStructuredCell(source,from,to,sourceOptions,targetOptions)
      : {data:convertValue(source.get('data'),from,to)};
  }
  const doc = new Y.Doc();
  try {
    const copy = source.clone();
    doc.getMap('cells').set(fieldId, copy);
    if (structured) for (const key of ['include_time', 'is_range', 'end_timestamp', 'reminder_id']) copy.delete(key);
    for (const [key, value] of Object.entries(result)) if (value!==undefined) copy.set(key,value);
    copy.set('field_type', to);
    copy.delete('source_field_type');
    return Buffer.from(Y.encodeStateAsUpdate(doc)).toString('base64');
  } finally { doc.destroy(); }
}

export async function prepareManagedFieldConversion(native, fieldId, from, to, revision, properties = {}) {
  const sourceType = fieldTypes[from], targetType = fieldTypes[to];
  if (!supportsManagedDataConversion(from,to)) {
    throw new ToolError('UNSUPPORTED_CAPABILITY', 'این تبدیل داده پشتیبانی نمی‌شود.');
  }
  const ids = await rowIds(native, revision), state = await readNativeDatabase(native);
  let sourceSchema, targetSchema, sourceOptions, targetOptions;
  try {
    requireRevision(state.revision, revision);
    const field = state.database.get('fields')?.get(fieldId);
    if (!(field instanceof Y.Map) || Number(field.get('ty')) !== sourceType) conflict();
    if (properties.source && properties.source.type !== from || properties.target && properties.target.type !== to) conflict();
    if ([3, 4].includes(sourceType) && !Array.isArray(properties.source?.options)) conflict();
    if ([3, 4].includes(sourceType)) sourceOptions = readSelectOptions(field, sourceType);
    sourceSchema = fieldSnapshot(field);
    switchNativeEmptyField(state, fieldId, targetType, { structured:true });
    if ([3, 4].includes(targetType)) {
      if (!Array.isArray(properties.target?.options)) conflict();
      const prior = sourceOptions ?? [];
      if (prior.some(option => !properties.target.options.some(item =>
        item.name === option.name && (item.color === undefined || item.color === option.color)))) {
        conversionValueError('field_conversion_select');
      }
      updateNativeFieldOptions(state, fieldId, targetType, { content:JSON.stringify({ disable_color:false, options:prior }) });
      const requested = properties.target.options.map(item => {
        const existing = prior.find(option => option.name === item.name);
        return existing ? { ...item, id:existing.id } : item;
      });
      targetOptions = setNativeSelectOptions(state, fieldId, requested);
    }
    targetSchema = fieldSnapshot(field);
    if (sourceSchema.length > 65536 || targetSchema.length > 65536) limit();
  } finally { state.doc.destroy(); }
  const rows = [];
  const versions = await visitRows(native, ids, (row, id) => {
    const present = row.row.get('cells').has(fieldId);
    if (present) {
      const before = snapshotNativeCells(row, [fieldId]);
      const after = convertedCell(row, fieldId, sourceType, targetType, sourceOptions, targetOptions);
      rows.push({id, before, after});
    }
    return [id, row.revision, present ? 'source' : 'empty'];
  });
  if (digest(ids) !== digest(await rowIds(native, revision))) conflict();
  const snapshot = JSON.stringify({version:2, kind:'type_change', from, to, sourceSchema, targetSchema, rows,
    ...(properties.source ? {sourceProperty:properties.source} : {})});
  if (Buffer.byteLength(snapshot) > maxSnapshot || rows.some(row => row.after.length > 180000)) limit();
  return {snapshot, dataRevision:digest(versions), dataRows:rows.length};
}

function decodeConversion(backup) {
  if (typeof backup.snapshot !== 'string' || Buffer.byteLength(backup.snapshot) > maxSnapshot) conflict();
  let data;
  try { data = JSON.parse(backup.snapshot); } catch { conflict(); }
  if (data?.version !== 2 || data.kind !== 'type_change' || data.from !== backup.field_type ||
      !supportsManagedDataConversion(data.from,data.to) ||
      data.sourceProperty !== undefined && data.sourceProperty?.type !== data.from ||
      ['select','multi_select'].includes(data.from) && !Array.isArray(data.sourceProperty?.options) ||
      ![data.sourceSchema, data.targetSchema].every(value=>typeof value === 'string' && value.length <= 65536 && /^[A-Za-z0-9+/]+={0,2}$/.test(value)) ||
      !Array.isArray(data.rows) || data.rows.length > 50 || data.rows.some(row=>!row || !uuid.test(row.id)) ||
      new Set(data.rows.map(row=>row.id)).size !== data.rows.length) conflict();
  return data;
}

async function inspectConversion(native, backup, revision) {
  const data = decodeConversion(backup), sourceType = fieldTypes[data.from], targetType = fieldTypes[data.to];
  const sourceField = savedFieldRevision(data.sourceSchema, backup.field_id, backup.property, sourceType);
  const targetField = savedFieldRevision(data.targetSchema, backup.field_id, backup.property, targetType);
  const ids = await rowIds(native, revision), state = await readNativeDatabase(native);
  let fieldState;
  try {
    requireRevision(state.revision, revision);
    const field = state.database.get('fields')?.get(backup.field_id), actual = mapRevision(field);
    fieldState = actual === sourceField ? 'source' : actual === targetField ? 'target' : conflict();
    // A new dependency makes changing the field in either direction unsafe.
    switchNativeEmptyField(state, backup.field_id, fieldState === 'source' ? targetType : sourceType, { structured:true });
  } finally { state.doc.destroy(); }
  if (data.rows.some(row=>!ids.includes(row.id))) conflict();
  const saved = new Map(data.rows.map(row=>[row.id, {before:savedCell(row.before, backup.field_id, sourceType),
    after:savedCell(row.after, backup.field_id, targetType), beforeValue:row.before, afterValue:row.after}]));
  const versions = await visitRows(native, ids, (row, id) => {
    const cell = row.row.get('cells').get(backup.field_id), original = saved.get(id);
    if (!original) {
      if (cell !== undefined) conflict();
      return {id, revision:row.revision, state:'empty'};
    }
    if (!(cell instanceof Y.Map)) conflict();
    const type = Number(cell.get('field_type'));
    const actual = cellRevision(cell, type);
    const state = actual === original.before ? 'source' : actual === original.after ? 'target' : conflict();
    return {id, revision:row.revision, state, original};
  });
  if (digest(ids) !== digest(await rowIds(native, revision))) conflict();
  return {data, fieldState, sourceField, targetField, versions,
    dataRevision:digest(versions.map(({id,revision,state})=>[id,revision,state]))};
}

function replaceFieldSnapshot(state, id, snapshot, expected, destination) {
  const fields = state.database.get('fields'), field = fields?.get(id);
  if (mapRevision(field) !== expected) conflict();
  // Recheck dependencies immediately before the schema write.
  switchNativeEmptyField(state, id, destination, { structured:true });
  const saved = new Y.Doc();
  try {
    Y.applyUpdate(saved, Buffer.from(snapshot, 'base64'));
    const replacement = saved.getMap('snapshot').get('field');
    if (!(replacement instanceof Y.Map) || replacement.get('id') !== id) conflict();
    fields.set(id, replacement.clone());
  } finally { saved.destroy(); }
}

export async function prepareManagedFieldConversionRestore(native, backup, revision) {
  const current = await inspectConversion(native, backup, revision);
  await actorUid(native);
  return {revision, dataRevision:current.dataRevision, dataRows:current.data.rows.length, kind:'type_change'};
}

async function applyConversion(native, backup, revision, dataRevision, direction) {
  const current = await inspectConversion(native, backup, revision);
  if (current.dataRevision !== dataRevision) conflict();
  const actor = await actorUid(native), toSource = direction === 'source';
  if (!toSource && (current.fieldState !== 'source' || current.versions.some(row=>row.state === 'target'))) conflict();
  if (current.fieldState !== direction) {
    const expected = toSource ? current.targetField : current.sourceField;
    const snapshot = toSource ? current.data.sourceSchema : current.data.targetSchema;
    const destination = fieldTypes[toSource ? current.data.from : current.data.to];
    await mutateNativeDatabase(native, revision, state=>replaceFieldSnapshot(state, backup.field_id, snapshot, expected, destination));
  }
  for (const row of current.versions) {
    if (row.state === 'empty' || row.state === direction) continue;
    await restoreNativeCells({...native, rowId:row.id}, [backup.field_id],
      toSource ? row.original.beforeValue : row.original.afterValue, row.revision, actor);
  }
  const state = await readNativeDatabase(native);
  try {
    const after = await inspectConversion(native, backup, state.revision);
    if (after.fieldState !== direction || after.versions.some(row=>!['empty', direction].includes(row.state))) conflict();
  } finally { state.doc.destroy(); }
}

export async function applyManagedFieldConversion(native, backup, revision, dataRevision) {
  return applyConversion(native, backup, revision, dataRevision, 'target');
}

export async function restoreManagedFieldConversion(native, backup, revision, dataRevision) {
  return applyConversion(native, backup, revision, dataRevision, 'source');
}
