import { createHash } from 'node:crypto';
import { nativeRevision, requireRevision } from './native-revision.js';
import * as Y from 'yjs';
import { ToolError } from './tool-query.js';

const TYPES = { richtext: 0, text: 0, number: 1, datetime: 2, date: 2, singleselect: 3, multiselect: 4, checkbox: 5, url: 6, checklist: 7, relation: 10, person: 15 };

// Read the same collab state and encoding used by the web editor. The caller
// separately checks database access and row membership before entering here.
export async function readNativeRow({ cloud, token, workspaceId, databaseId, rowId, write = false, includeRevision = true }) {
  const base = '/api/workspace/' + workspaceId;
  const permission = await cloud(base + '/collab/' + rowId + '/permission?collab_type=4', token);
  if (permission?.object_id !== rowId || permission.collab_type !== 4 || permission.can_read !== true ||
      write && permission.can_write !== true) {
    throw new ToolError('PERMISSION_DENIED', 'مجوز لازم برای ردیف تأیید نشد.');
  }
  const state = await cloud('/api/workspace/v1/' + workspaceId + '/collab/' + rowId + '?collab_type=4', token);
  if (state?.object_id !== rowId || ![0, 1].includes(state.version) ||
      !Array.isArray(state.doc_state) || !state.doc_state.length ||
      state.doc_state.some((b) => !Number.isInteger(b) || b < 0 || b > 255)) {
    throw new ToolError('UPSTREAM_ERROR', 'وضعیت همگام‌سازی ردیف معتبر نیست.', true);
  }
  const doc = new Y.Doc();
  try {
    (state.version === 1 ? Y.applyUpdateV2 : Y.applyUpdate)(doc, Uint8Array.from(state.doc_state));
    if (doc.store.pendingStructs || doc.store.pendingDs) throw new Error('incomplete');
    const row = doc.getMap('data').get('data');
    if (!(row instanceof Y.Map) || row.get('id') !== rowId || row.get('database_id') !== databaseId ||
        !(row.get('cells') instanceof Y.Map)) throw new Error('invalid row');
    // Read-only projections can omit the full-document hash. Writes always
    // retain the revision used for conflict checks.
    const revision = includeRevision || write ? nativeRevision(doc) : undefined;
    return { doc, row, revision };
  } catch {
    doc.destroy();
    throw new ToolError('VERSION_CONFLICT', 'ساختار همگام‌سازی ردیف کامل یا سازگار نیست.', true);
  }
}

// Read independent rows in bounded batches. Each row still passes its own
// permission and database checks. The iterator owns and releases the documents.
export async function* readNativeRows({ cloud, token, workspaceId, databaseId }, ids) {
  for (let offset = 0; offset < ids.length; offset += 8) {
    const batch = ids.slice(offset, offset + 8);
    const results = await Promise.allSettled(batch.map((rowId) =>
      readNativeRow({ cloud, token, workspaceId, databaseId, rowId, includeRevision: false })));
    try {
      const failure = results.find((result) => result.status === 'rejected');
      if (failure) throw failure.reason;
      for (let index = 0; index < results.length; index++) {
        yield { id: batch[index], row: results[index].value };
        results[index].value.doc.destroy();
        results[index].value = undefined;
      }
    } finally {
      for (const result of results) if (result.status === 'fulfilled') result.value?.doc.destroy();
    }
  }
}

export function readNativeRelationIds(state, fieldId) {
  const cell = state.row.get('cells').get(fieldId);
  if (!cell) return [];
  const data = cell instanceof Y.Map && cell.get('data');
  if (!(cell instanceof Y.Map) || Number(cell.get('field_type')) !== 10 ||
      cell.has('source_field_type') && Number(cell.get('source_field_type')) !== 10 ||
      data !== undefined && !(data instanceof Y.Array)) {
    throw new ToolError('VERSION_CONFLICT', 'ساختار سلول ارتباطی تغییر کرده است.');
  }
  const ids = data?.toArray() ?? [];
  if (new Set(ids).size !== ids.length || ids.some((id) => typeof id !== 'string')) {
    throw new ToolError('VERSION_CONFLICT', 'شناسه‌های سلول ارتباطی معتبر نیستند.');
  }
  return ids;
}

// Resolve the same checkbox and select group IDs used by the board editor.
export function readNativeGroupIds(state, field, options = []) {
  const cell = state.row.get('cells').get(field.id);
  if (cell === undefined) return field.type === 5 ? ['No'] : [field.id];
  if (!(cell instanceof Y.Map) || Number(cell.get('field_type')) !== field.type ||
      cell.has('source_field_type') && Number(cell.get('source_field_type')) !== field.type) {
    throw new ToolError('VERSION_CONFLICT', 'نوع سلول گروه‌بندی تغییر کرده است.');
  }
  const raw = cell.get('data');
  if (raw != null && typeof raw !== 'string' && typeof raw !== 'boolean' && typeof raw !== 'number') {
    throw new ToolError('UNSUPPORTED_CAPABILITY', 'قالب سلول گروه‌بندی پشتیبانی نمی‌شود.');
  }
  if (field.type === 5) {
    const checked = raw === true || raw === 1 || ['yes', 'true', '1', 'checked', 'x', '[x]', 'on'].includes(String(raw ?? '').trim().toLowerCase());
    return [checked ? 'Yes' : 'No'];
  }
  if (![3, 4].includes(field.type)) throw new ToolError('INVALID_FIELD_TYPE', 'نوع فیلد گروه‌بندی معتبر نیست.');
  const ids = String(raw ?? '').split(',').map((part) => {
    const value = part.trim();
    return options.find((option) => option.id === value || option.name === value)?.id;
  }).filter(Boolean);
  return ids.length ? [...new Set(ids)] : [field.id];
}

// Decode only the scalar cell encodings understood by the formula preview.
export function readNativeScalarValues(state, fields) {
  const cells = state.row.get('cells'), result = {};
  for (const field of fields) {
    if (![0, 1, 2, 5, 6].includes(field.type)) {
      throw new ToolError('UNSUPPORTED_CAPABILITY', 'نوع فیلد در محاسبه ردیف پشتیبانی نمی‌شود.');
    }
    const cell = cells.get(field.id);
    if (cell === undefined) continue;
    if (!(cell instanceof Y.Map) || Number(cell.get('field_type')) !== field.type || cell.has('rich_text') ||
        cell.has('source_field_type') && Number(cell.get('source_field_type')) !== field.type) {
      throw new ToolError('VERSION_CONFLICT', 'قالب سلول برای محاسبه معتبر نیست.');
    }
    const raw = cell.get('data');
    if (raw === undefined || raw === null || raw === '' || field.type === 1 && typeof raw === 'string' && !raw.trim()) continue;
    if (field.type === 0 || field.type === 6) {
      if (typeof raw !== 'string' && typeof raw !== 'number') throw new ToolError('VERSION_CONFLICT', 'متن سلول معتبر نیست.');
      result[field.id] = String(raw);
    } else if (field.type === 5) {
      result[field.id] = raw === true || raw === 1 || ['yes', '1', 'true', 'checked', 'x', '[x]', 'on'].includes(String(raw).trim().toLowerCase());
    } else {
      const number = field.type === 1 ? parseNativeNumber(raw) : Number(raw);
      if (number === undefined || !Number.isFinite(number)) throw new ToolError('VERSION_CONFLICT', 'مقدار عددی سلول معتبر نیست.');
      if (field.type === 1) result[field.id] = number;
      else {
        const milliseconds = (value) => Math.abs(value) > 1e12 ? value : value * 1000;
        const end = cell.get('is_range') && cell.get('end_timestamp') != null ? Number(cell.get('end_timestamp')) : undefined;
        if (end !== undefined && !Number.isFinite(end)) throw new ToolError('VERSION_CONFLICT', 'پایان تاریخ معتبر نیست.');
        result[field.id] = { start: milliseconds(number), includeTime: Boolean(cell.get('include_time')),
          ...(end === undefined ? {} : { end: milliseconds(end) }) };
      }
    }
  }
  return result;
}

// Use the editor's typed-number normalization for imported Persian/Arabic digits.
function parseNativeNumber(raw) {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : undefined;
  if (typeof raw !== 'string' || !raw.trim()) return undefined;
  let normalized = raw.trim().replace(/[۰-۹٠-٩]/g, (char) =>
    String(char.charCodeAt(0) - (char >= '۰' ? 0x6f0 : 0x660))).replace(/٫/g, '.').replace(/٬/g, '');
  normalized = /^\d{1,3}(,\d{3})+$/.test(normalized) ? normalized.replace(/,/g, '') : normalized.replace(/,/g, '.');
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(normalized)) return undefined;
  const value = Number(normalized);
  return Number.isFinite(value) ? value : undefined;
}

// Convert only cells that the normal row-creation API can accept. Report
// unsupported encodings instead of silently turning them into blank values.
export function exportNativeCells(state, fields) {
  const cells = {}, omitted = [], stored = state.row.get('cells');
  for (const field of fields) {
    const cell = stored.get(field.id);
    if (cell === undefined) continue;
    try {
      if (!(cell instanceof Y.Map) || Number(cell.get('field_type')) !== field.type ||
          cell.has('source_field_type') && Number(cell.get('source_field_type')) !== field.type || cell.has('rich_text')) {
        omitted.push(field.id); continue;
      }
      if ([0, 1, 2, 5, 6].includes(field.type)) {
        const value = readNativeScalarValues(state, [field])[field.id];
        if (field.type === 2 && value) {
          const date = new Date(value.start);
          if (!Number.isFinite(date.getTime())) { omitted.push(field.id); continue; }
          if (value.end !== undefined) {
            const end = new Date(value.end);
            if (!Number.isFinite(end.getTime())) { omitted.push(field.id); continue; }
            cells[field.id] = { start: date.toISOString(), end: end.toISOString(), include_time: value.includeTime };
          } else cells[field.id] = { start: date.toISOString(), include_time: value.includeTime };
        } else if (value !== undefined) cells[field.id] = value;
        else if (field.type === 5) cells[field.id] = false;
      } else if ([3, 4].includes(field.type)) {
        const raw = cell.get('data');
        if (raw == null || raw === '') continue;
        if (typeof raw !== 'string') { omitted.push(field.id); continue; }
        const ids = raw.split(',').map((id) => id.trim()).filter(Boolean);
        if (field.type === 3 && ids.length !== 1) { omitted.push(field.id); continue; }
        cells[field.id] = ids.map((id) => ({ id }));
      } else if (field.type === 10 && !field.options?.is_two_way) {
        cells[field.id] = readNativeRelationIds(state, field.id);
      } else if (field.type === 15) {
        let people;
        try { people = JSON.parse(cell.get('data') ?? '[]'); } catch { /* Report malformed values below. */ }
        if (!Array.isArray(people) || people.some((id) => typeof id !== 'string') || new Set(people).size !== people.length) {
          omitted.push(field.id);
        } else cells[field.id] = people;
      } else if (field.type === 7) {
        let checklist;
        try { checklist = JSON.parse(cell.get('data') ?? '{}'); } catch { /* Report malformed values below. */ }
        if (!Array.isArray(checklist?.options) || !Array.isArray(checklist?.selected_option_ids)) omitted.push(field.id);
        else cells[field.id] = checklist;
      } else omitted.push(field.id);
    } catch (error) {
      if (!(error instanceof ToolError) || !['VERSION_CONFLICT', 'UNSUPPORTED_CAPABILITY'].includes(error.code)) throw error;
      omitted.push(field.id);
    }
  }
  return { cells, omitted_field_ids: omitted };
}

export function cloneNativeFieldCell(state, fieldId, newId, actorUid) {
  const cells = state.row.get('cells'), cell = cells.get(fieldId);
  if (cells.has(newId) || cell !== undefined && !(cell instanceof Y.Map)) {
    throw new ToolError('VERSION_CONFLICT', 'سلول مبدأ یا مقصد برای کپی معتبر نیست.');
  }
  if (!cell) return false;
  state.doc.transact(() => {
    cells.set(newId, cell.clone());
    state.row.set('last_modified', String(Math.floor(Date.now() / 1000)));
    if (typeof actorUid === 'string' && /^\d+$/.test(actorUid)) state.row.set('last_edited_by', actorUid);
  }, 'hambaft-mcp');
  return true;
}

export function readNativeMediaItems(state, fieldId) {
  const cell = state.row.get('cells').get(fieldId);
  if (cell === undefined) return [];
  const data = cell instanceof Y.Map && cell.get('data');
  if (!(cell instanceof Y.Map) || Number(cell.get('field_type')) !== 14 ||
      cell.has('source_field_type') && Number(cell.get('source_field_type')) !== 14 ||
      data !== undefined && !(data instanceof Y.Array)) {
    throw new ToolError('VERSION_CONFLICT', 'ساختار سلول فایل معتبر نیست.');
  }
  return (data?.toArray() ?? []).map((entry) => {
    let item;
    try { item = JSON.parse(entry); } catch { /* rejected below */ }
    if (!item || typeof item.id !== 'string' || typeof item.url !== 'string' || typeof item.name !== 'string' ||
        !Number.isInteger(item.file_type) || ![1, 2].includes(item.upload_type)) {
      throw new ToolError('VERSION_CONFLICT', 'قالب یکی از فایل‌های سلول معتبر نیست.');
    }
    return item;
  });
}

// Append one editor-compatible file entry, retaining the existing Y.Array.
export async function appendNativeRowMedia(context, fieldId, item, expectedRevision, actorUid) {
  const state = await readNativeRow({ ...context, write: true });
  try {
    requireRevision(state.revision, expectedRevision, 'ردیف پس از پیش‌نمایش تغییر کرده است.');
    const items = readNativeMediaItems(state, fieldId);
    if (items.length >= 100 || items.some((entry) => entry.id === item.id)) {
      throw new ToolError('LIMIT_EXCEEDED', 'سقف فایل‌های سلول پر است یا شناسه تکراری است.');
    }
    const before = Y.encodeStateVector(state.doc), cells = state.row.get('cells');
    const now = String(Math.floor(Date.now() / 1000));
    state.doc.transact(() => {
      let cell = cells.get(fieldId);
      if (!cell) { cell = new Y.Map(); cell.set('created_at', now); cell.set('field_type', 14); cells.set(fieldId, cell); }
      let data = cell.get('data');
      if (!data) { data = new Y.Array(); cell.set('data', data); }
      data.push([JSON.stringify(item)]);
      cell.set('last_modified', now); state.row.set('last_modified', now);
      if (typeof actorUid === 'string' && /^\d+$/.test(actorUid)) state.row.set('last_edited_by', actorUid);
    }, 'hambaft-mcp');
    const update = Y.encodeStateAsUpdate(state.doc, before);
    const current = await readNativeRow({ ...context, write: true });
    try {
      requireRevision(current.revision, expectedRevision, 'ردیف هنگام افزودن فایل تغییر کرده است.');
    } finally { current.doc.destroy(); }
    const revision = nativeRevision(state.doc);
    await context.cloud('/api/workspace/v1/' + context.workspaceId + '/collab/' + context.rowId + '/web-update',
      context.token, { method: 'POST', body: { collab_type: 4, doc_state: Array.from(update) } });
    return { row_id: context.rowId, revision, attachment: item };
  } finally { state.doc.destroy(); }
}

export async function copyNativeRowCell(context, fieldId, newId, expectedRevision, actorUid) {
  const state = await readNativeRow({ ...context, write: true });
  try {
    requireRevision(state.revision, expectedRevision, 'ردیف پس از خواندن تغییر کرده است.');
    const before = Y.encodeStateVector(state.doc);
    if (!cloneNativeFieldCell(state, fieldId, newId, actorUid)) return false;
    const update = Y.encodeStateAsUpdate(state.doc, before);
    const current = await readNativeRow({ ...context, write: true });
    try {
      requireRevision(current.revision, expectedRevision, 'ردیف هنگام کپی تغییر کرده است.');
    } finally { current.doc.destroy(); }
    await context.cloud('/api/workspace/v1/' + context.workspaceId + '/collab/' + context.rowId + '/web-update',
      context.token, { method: 'POST', body: { collab_type: 4, doc_state: Array.from(update) } });
    return true;
  } finally { state.doc.destroy(); }
}

// Values have already been validated and normalized against the live schema.
export function applyNativeCells(state, fields, values, actorUid, now = Math.floor(Date.now() / 1000)) {
  const cells = state.row.get('cells');
  state.doc.transact(() => {
    for (const [id, value] of Object.entries(values)) {
      const field = fields.find((f) => f.id === id);
      const type = TYPES[String(field?.field_type).toLowerCase()];
      if (type === undefined) throw new ToolError('UNSUPPORTED_CAPABILITY', 'نوع فیلد برای ویرایش پشتیبانی نمی‌شود.');
      let cell = cells.get(id);
      if (cell && (!(cell instanceof Y.Map) || cell.has('rich_text') ||
          cell.has('source_field_type') && Number(cell.get('source_field_type')) !== type ||
          Number(cell.get('field_type')) !== type)) {
        throw new ToolError('VERSION_CONFLICT', 'سلول قالب یا نوع متفاوتی دارد. آن را در ویرایشگر بررسی کنید.');
      }
      if (!cell) {
        cell = new Y.Map();
        cell.set('created_at', String(now));
        cell.set('field_type', type);
        cells.set(id, cell);
      }
      if (type === 10) {
        let data = cell.get('data');
        if (data && !(data instanceof Y.Array)) throw new ToolError('VERSION_CONFLICT', 'قالب سلول ارتباطی تغییر کرده است.');
        if (!data) { data = new Y.Array(); cell.set('data', data); }
        if (data.length) data.delete(0, data.length);
        if (value.row_ids.length) data.insert(0, value.row_ids);
      } else {
        const dateValue = type === 2 && typeof value === 'object' ? value : null;
        const data = type === 7 || type === 15 ? JSON.stringify(value)
          : type === 3 || type === 4 ? value.map((v) => v.id).join(',')
          : type === 2 ? String(Math.floor(Date.parse(dateValue?.start ?? value) / 1000))
          : String(value);
        cell.set('data', data);
        if (type === 2) {
          cell.set('include_time', dateValue?.include_time ?? (dateValue?.start ?? value).includes('T'));
          cell.set('is_range', Boolean(dateValue?.end));
          if (dateValue?.end) cell.set('end_timestamp', String(Math.floor(Date.parse(dateValue.end) / 1000)));
          else cell.delete('end_timestamp');
          cell.delete('reminder_id');
        }
      }
      cell.set('field_type', type);
      cell.delete('source_field_type');
      cell.set('last_modified', String(now));
    }
    state.row.set('last_modified', String(now));
    if (typeof actorUid === 'string' && /^\d+$/.test(actorUid)) state.row.set('last_edited_by', actorUid);
  }, 'hambaft-mcp');
}

export async function updateNativeRow(context, fields, values, expectedRevision, actorUid) {
  const state = await readNativeRow({ ...context, write: true });
  try {
    requireRevision(state.revision, expectedRevision, 'ردیف پس از خواندن تغییر کرده است.');
    const before = Y.encodeStateVector(state.doc);
    applyNativeCells(state, fields, values, actorUid);
    const revision = nativeRevision(state.doc);
    const update = Y.encodeStateAsUpdate(state.doc, before);
    const current = await readNativeRow({ ...context, write: true });
    try {
      requireRevision(current.revision, expectedRevision, 'ردیف هنگام ویرایش تغییر کرده است.');
    } finally { current.doc.destroy(); }
    const path = '/api/workspace/v1/' + context.workspaceId + '/collab/' + context.rowId + '/web-update';
    await context.cloud(path, context.token, { method: 'POST', body: { collab_type: 4, doc_state: Array.from(update) } });
    return { row_id: context.rowId, accepted: true, revision };
  } finally { state.doc.destroy(); }
}

// The web editor derives row metadata keys with UUID v5 in the row namespace.
export function nativeRowMetaKey(rowId, name) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(rowId) ||
      !['icon_id','cover_id'].includes(name)) throw new ToolError('VALIDATION_ERROR','مشخصات ردیف معتبر نیست.');
  const bytes=createHash('sha1').update(Buffer.from(rowId.replaceAll('-',''),'hex')).update(name).digest().subarray(0,16);
  bytes[6]=(bytes[6]&15)|80; bytes[8]=(bytes[8]&63)|128;
  const hex=bytes.toString('hex');
  return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
}

export async function updateNativeRowMetadata(context, values, expectedRevision, actorUid) {
  if (!values || typeof values!=='object' || Array.isArray(values) || !Object.keys(values).length ||
      Object.entries(values).some(([key,value])=>!['icon_id','cover_id'].includes(key) ||
        value!==null && (typeof value!=='string' || value.length>4096))) {
    throw new ToolError('VALIDATION_ERROR','مشخصات ردیف معتبر نیست.');
  }
  const state=await readNativeRow({...context,write:true});
  try {
    requireRevision(state.revision,expectedRevision,'ردیف پس از خواندن تغییر کرده است.');
    let meta=state.doc.getMap('data').get('meta');
    if (meta!==undefined && !(meta instanceof Y.Map)) throw new ToolError('VERSION_CONFLICT','ساختار مشخصات ردیف معتبر نیست.');
    const entries=Object.entries(values).map(([name,value])=>[nativeRowMetaKey(context.rowId,name),value]);
    if (entries.every(([key,value])=>value===null ? !meta?.has(key) || meta.get(key)==='' : meta?.get(key)===value)) return;
    const vector=Y.encodeStateVector(state.doc);
    state.doc.transact(()=>{
      if (!meta) {meta=new Y.Map();state.doc.getMap('data').set('meta',meta);}
      for (const [key,value] of entries) value===null ? meta.delete(key) : meta.set(key,value);
      state.row.set('last_modified',String(Math.floor(Date.now()/1000)));
      if (typeof actorUid==='string' && /^\d+$/.test(actorUid)) state.row.set('last_edited_by',actorUid);
    },'hambaft-mcp');
    const update=Y.encodeStateAsUpdate(state.doc,vector);
    const current=await readNativeRow({...context,write:true});
    try {requireRevision(current.revision,expectedRevision,'ردیف هنگام ویرایش تغییر کرده است.');}
    finally {current.doc.destroy();}
    await context.cloud('/api/workspace/v1/'+context.workspaceId+'/collab/'+context.rowId+'/web-update',
      context.token,{method:'POST',body:{collab_type:4,doc_state:Array.from(update)}});
    const saved=await readNativeRow(context);
    try {
      const savedMeta=saved.doc.getMap('data').get('meta');
      if (!(savedMeta instanceof Y.Map) || entries.some(([key,value])=>
        value===null ? savedMeta.has(key) : savedMeta.get(key)!==value)) {
        throw new ToolError('PARTIAL_FAILURE','ذخیره مشخصات ردیف تأیید نشد.');
      }
    } finally {saved.doc.destroy();}
  } finally {state.doc.destroy();}
}

// Keep exact cell encodings for a bounded, server-side undo snapshot.
export function snapshotNativeCells(state, ids) {
  const doc = new Y.Doc(), dest = doc.getMap('cells'), cells = state.row.get('cells');
  try {
    for (const id of ids) {
      const cell = cells.get(id);
      if (cell === undefined) continue;
      if (!(cell instanceof Y.Map)) throw new ToolError('VERSION_CONFLICT', 'ساختار سلول معتبر نیست.');
      dest.set(id, cell.clone());
    }
    const encoded = Y.encodeStateAsUpdate(doc);
    if (encoded.length > 128 * 1024) throw new ToolError('LIMIT_EXCEEDED', 'نسخه پشتیبان ردیف از سقف مجاز بزرگ‌تر است.');
    return Buffer.from(encoded).toString('base64');
  } finally { doc.destroy(); }
}

export async function restoreNativeCells(context, ids, snapshot, expectedRevision, actorUid) {
  const saved = new Y.Doc();
  try {
    Y.applyUpdate(saved, Buffer.from(snapshot, 'base64'));
    if (saved.store.pendingStructs || saved.store.pendingDs) throw new ToolError('VERSION_CONFLICT', 'نسخه پشتیبان سلول معتبر نیست.');
    const originals = saved.getMap('cells');
    const state = await readNativeRow({ ...context, write: true });
    try {
      requireRevision(state.revision, expectedRevision, 'ردیف پس از ویرایش تغییر کرده است.');
      const before = Y.encodeStateVector(state.doc), cells = state.row.get('cells');
      state.doc.transact(() => {
        for (const id of ids) {
          const original = originals.get(id);
          if (original !== undefined && !(original instanceof Y.Map)) throw new ToolError('VERSION_CONFLICT', 'نسخه پشتیبان سلول معتبر نیست.');
          if (original) cells.set(id, original.clone()); else cells.delete(id);
        }
        state.row.set('last_modified', String(Math.floor(Date.now() / 1000)));
        if (typeof actorUid === 'string' && /^\d+$/.test(actorUid)) state.row.set('last_edited_by', actorUid);
      }, 'hambaft-mcp');
      const update = Y.encodeStateAsUpdate(state.doc, before);
      const current = await readNativeRow({ ...context, write: true });
      try {
        requireRevision(current.revision, expectedRevision, 'ردیف هنگام بازیابی تغییر کرده است.');
      } finally { current.doc.destroy(); }
      await context.cloud('/api/workspace/v1/' + context.workspaceId + '/collab/' + context.rowId + '/web-update',
        context.token, { method: 'POST', body: { collab_type: 4, doc_state: Array.from(update) } });
      return { row_id: context.rowId, accepted: true };
    } finally { state.doc.destroy(); }
  } finally { saved.destroy(); }
}
