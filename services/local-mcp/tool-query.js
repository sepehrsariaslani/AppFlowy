import { createHash } from 'node:crypto';

export class ToolError extends Error {
  constructor(code, message, retryable = false, details = {}) {
    super(message);
    this.code = code;
    this.retryable = retryable;
    this.details = details;
  }
}

export function digest(value) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

const normalize = (value) => String(value ?? '').normalize('NFKC').replace(/ي/g, 'ی').replace(/ك/g, 'ک').toLocaleLowerCase('fa');
const operators = ['equals', 'not_equals', 'contains', 'not_contains', 'is_empty', 'is_not_empty', 'gt', 'gte', 'lt', 'lte'];

export const filterSchema = {
  type: 'object', additionalProperties: false, required: ['operator', 'conditions'],
  properties: {
    operator: { type: 'string', enum: ['and', 'or'] },
    conditions: { type: 'array', maxItems: 20, items: {
      type: 'object', additionalProperties: false, required: ['field_id', 'operator'],
      properties: {
        field_id: { type: 'string', minLength: 1, maxLength: 128 },
        operator: { type: 'string', enum: operators },
        value: {},
      },
    } },
  },
};

export const sortSchema = {
  type: 'array', maxItems: 5, items: {
    type: 'object', additionalProperties: false, required: ['field_id', 'direction'],
    properties: {
      field_id: { type: 'string', minLength: 1, maxLength: 128 },
      direction: { type: 'string', enum: ['asc', 'desc'] },
    },
  },
};

function empty(value) {
  return value == null || value === '' || Array.isArray(value) && value.length === 0;
}

function comparable(value, field) {
  const type = String(field?.field_type).toLowerCase();
  if (type === 'datetime' || type === 'date') {
    const raw = value && typeof value === 'object' ? value.start : value;
    if (raw == null || raw === '') return null;
    const timestamp = typeof raw === 'number' ? raw * 1000 : Date.parse(raw);
    if (!Number.isFinite(timestamp)) throw new ToolError('VALIDATION_ERROR', 'تاریخ فیلتر معتبر نیست.');
    return timestamp;
  }
  if (type === 'number' && value !== null && value !== undefined && value !== '') {
    const n = Number(value);
    if (!Number.isFinite(n)) throw new ToolError('VALIDATION_ERROR', 'عدد فیلتر معتبر نیست.');
    return n;
  }
  if (type === 'singleselect' || type === 'multiselect') {
    if (value == null) return [];
    return (Array.isArray(value) ? value : [value]).map((v) => typeof v === 'object' ? v.name ?? v.id : v);
  }
  return value;
}

function compare(a, b) {
  if (empty(a) || empty(b)) return empty(a) && empty(b) ? 0 : empty(a) ? -1 : 1;
  if (typeof a === 'number' && typeof b === 'number') return Math.sign(a - b);
  if (typeof a === 'boolean' && typeof b === 'boolean') return Number(a) - Number(b);
  return normalize(typeof a === 'object' ? JSON.stringify(a) : a)
    .localeCompare(normalize(typeof b === 'object' ? JSON.stringify(b) : b), 'fa', { numeric: true });
}

export async function readRelationCells({ cloud, base, token, databaseId, fields, rows, authorizeDatabase }) {
  const relations = fields.filter((f) => String(f.field_type).toLowerCase() === 'relation');
  if (!relations.length) return rows;
  for (const target of new Set(relations.map((f) => f.type_option?.database_id))) {
    if (!target || !authorizeDatabase) throw new ToolError('UNSUPPORTED_CAPABILITY', 'پایگاه مقصد ارتباط مشخص نیست.');
    await authorizeDatabase(cloud, token, base, target);
  }
  const workspaceId = base.split('/').at(-1);
  const output = [];
  for (let i = 0; i < rows.length; i += 8) {
    const batch = await Promise.all(rows.slice(i, i + 8).map(async (row) => {
      const raw = await cloud('/api/workspace/v1/' + workspaceId + '/collab/' + row.id + '/json?collab_type=4', token);
      const data = raw?.collab?.data;
      if (data?.database_id !== databaseId || !data.cells || typeof data.cells !== 'object') {
        throw new ToolError('VERSION_CONFLICT', 'ساختار ردیف ارتباطی تغییر کرده است.', true);
      }
      const values = {};
      for (const field of relations) {
        const cell = data.cells[field.id];
        if (!cell) { values[field.id] = []; continue; }
        if (cell.field_type !== 10 || cell.source_field_type != null && cell.source_field_type !== 10) {
          values[field.id] = [];
          continue;
        }
        let ids = cell.data;
        if (typeof ids === 'string') {
          try { ids = JSON.parse(ids); } catch { ids = ids.split(',').map((v) => v.trim()); }
        }
        if (!Array.isArray(ids) || ids.some((id) => typeof id !== 'string')) {
          throw new ToolError('UPSTREAM_ERROR', 'مقدار ارتباط ردیف معتبر نیست.', true);
        }
        values[field.id] = [...new Set(ids)];
      }
      return { ...row, relations: values };
    }));
    output.push(...batch);
  }
  return output;
}

function matches(raw, condition, field) {
  const value = comparable(raw, field);
  const expected = ['is_empty', 'is_not_empty'].includes(condition.operator) ? null : comparable(condition.value, field);
  const includes = Array.isArray(value)
    ? value.some((v) => (Array.isArray(expected) ? expected : [expected]).some((e) => compare(v, e) === 0))
    : normalize(typeof value === 'object' ? JSON.stringify(value) : value).includes(normalize(expected));
  switch (condition.operator) {
    case 'is_empty': return empty(value);
    case 'is_not_empty': return !empty(value);
    case 'equals': return Array.isArray(value) ? includes : compare(value, expected) === 0;
    case 'not_equals': return Array.isArray(value) ? !includes : compare(value, expected) !== 0;
    case 'contains': return includes;
    case 'not_contains': return !includes;
    case 'gt': return compare(value, expected) > 0;
    case 'gte': return compare(value, expected) >= 0;
    case 'lt': return compare(value, expected) < 0;
    case 'lte': return compare(value, expected) <= 0;
    default: throw new ToolError('VALIDATION_ERROR', 'عملگر فیلتر معتبر نیست.');
  }
}

// Cloud returns cells by field name, disambiguating duplicate names by field id.
function cellKeys(fields) {
  const names = new Set();
  const result = new Map();
  for (const field of [...fields].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)) {
    const name = names.has(field.name) ? `${field.name}-${field.id}` : field.name;
    names.add(name);
    result.set(field.id, name);
  }
  return result;
}

export async function queryRows({ cloud, base, token, args, authorizeDatabase }) {
  const { database_id: id, limit = 50, cursor, search, filters, sorts = [], include_relations = false } = args;
  const path = `${base}/database/${id}`;
  const [refs, fields] = await Promise.all([cloud(path + '/row', token), cloud(path + '/fields', token)]);
  if (!Array.isArray(refs) || !Array.isArray(fields)) throw new ToolError('UPSTREAM_ERROR', 'پاسخ پایگاه داده معتبر نیست.', true);
  const keys = cellKeys(fields);
  for (const item of [...(filters?.conditions ?? []), ...sorts]) {
    const field = fields.find((f) => f.id === item.field_id);
    if (!field) throw new ToolError('VALIDATION_ERROR', 'شناسه فیلد در پایگاه داده وجود ندارد.', false, { field_id: item.field_id });
    if (/relation|rollup|formula/i.test(field.field_type)) {
      throw new ToolError('UNSUPPORTED_CAPABILITY', 'فیلتر و مرتب‌سازی این نوع فیلد در API فعلی پشتیبانی نمی‌شود.');
    }
  }
  for (const condition of filters?.conditions ?? []) {
    if (!['is_empty', 'is_not_empty'].includes(condition.operator) &&
        (!Object.hasOwn(condition, 'value') || condition.value === null || typeof condition.value === 'object')) {
      throw new ToolError('VALIDATION_ERROR', 'مقدار فیلتر باید یک مقدار ساده باشد.');
    }
  }
  const advanced = Boolean(search || filters?.conditions?.length || sorts.length);
  if (advanced && refs.length > 2000) throw new ToolError('LIMIT_EXCEEDED', 'جست‌وجو و مرتب‌سازی محلی تا ۲۰۰۰ ردیف پشتیبانی می‌شود.');
  const ids = refs.map((r) => r.id).filter((id) => typeof id === 'string');
  if (ids.length !== refs.length || new Set(ids).size !== ids.length) throw new ToolError('UPSTREAM_ERROR', 'شناسه‌های ردیف معتبر نیستند.', true);
  const shape = { id, ids, fields: fields.map(({ id, name, field_type }) => ({ id, name, field_type })), search, filters, sorts };
  let signature = digest(shape);
  let offset = 0;
  let decoded;
  if (cursor) {
    try { decoded = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')); } catch { /* invalid below */ }
    if (!decoded || !Number.isSafeInteger(decoded.offset) || decoded.offset < 0 || !advanced && decoded.signature !== signature) {
      throw new ToolError('VERSION_CONFLICT', 'صفحه‌بندی تغییر کرده است؛ جست‌وجو را از ابتدا اجرا کنید.');
    }
    offset = decoded.offset;
  }
  const selected = advanced ? ids : ids.slice(offset, offset + limit);
  const rows = [];
  for (let i = 0; i < selected.length; i += 100) {
    const params = new URLSearchParams({ ids: selected.slice(i, i + 100).join(','), with_doc: 'false' });
    const batch = await cloud(path + '/row/detail?' + params, token);
    if (!Array.isArray(batch)) throw new ToolError('UPSTREAM_ERROR', 'جزئیات ردیف معتبر نیست.', true);
    rows.push(...batch);
  }
  const byId = new Map(rows.map((r) => [r.id, r]));
  if (selected.some((id) => !byId.has(id))) throw new ToolError('VERSION_CONFLICT', 'برخی ردیف‌ها هنگام خواندن تغییر کردند؛ دوباره تلاش کنید.', true);
  let ordered = selected.map((id) => byId.get(id));
  if (advanced) {
    signature = digest({ ...shape, cells: ordered.map(({ id, cells }) => ({ id, cells })) });
    if (decoded && decoded.signature !== signature) {
      throw new ToolError('VERSION_CONFLICT', 'داده‌های جست‌وجو تغییر کرده‌اند؛ جست‌وجو را از ابتدا اجرا کنید.');
    }
  }
  if (search) ordered = ordered.filter((r) => Object.values(r.cells ?? {}).some((v) =>
    normalize(typeof v === 'object' ? JSON.stringify(v) : v).includes(normalize(search))));
  if (filters?.conditions?.length) ordered = ordered.filter((r) => {
    const checks = filters.conditions.map((c) => matches(r.cells?.[keys.get(c.field_id)], c, fields.find((f) => f.id === c.field_id)));
    return filters.operator === 'and' ? checks.every(Boolean) : checks.some(Boolean);
  });
  if (sorts.length) ordered.sort((a, b) => {
    for (const sort of sorts) {
      const key = keys.get(sort.field_id);
      const field = fields.find((f) => f.id === sort.field_id);
      const n = compare(comparable(a.cells?.[key], field), comparable(b.cells?.[key], field));
      if (n) return sort.direction === 'asc' ? n : -n;
    }
    return a.id.localeCompare(b.id);
  });
  let result = advanced ? ordered.slice(offset, offset + limit) : ordered;
  if (include_relations) result = await readRelationCells({
    cloud, base, token, databaseId: id, fields, rows: result, authorizeDatabase,
  });
  const total = advanced ? ordered.length : ids.length;
  if (offset > total) throw new ToolError('VERSION_CONFLICT', 'جایگاه صفحه‌بندی معتبر نیست.');
  const next = offset + result.length;
  return { rows: result, total, has_more: next < total,
    next_cursor: next < total ? Buffer.from(JSON.stringify({ offset: next, signature })).toString('base64url') : null };
}

// Read the saved grid order. Unsupported saved filters are rejected rather
// than returning a view that silently differs from the web editor.
export async function queryGridView({ cloud, base, token, databaseId, view, args, authorizeDatabase }) {
  if (Number(view.layout) !== 0 || !Array.isArray(view.row_orders) || !Array.isArray(view.filters) || view.filters.length || view.groups?.length) {
    throw new ToolError('UNSUPPORTED_CAPABILITY', 'پرس‌وجوی این نما با چیدمان یا فیلتر ذخیره‌شده هنوز پشتیبانی نمی‌شود.');
  }
  const ids = view.row_orders.filter((row) => !row.is_deleted).map((row) => row.id);
  if (ids.some((id) => typeof id !== 'string') || new Set(ids).size !== ids.length) {
    throw new ToolError('VERSION_CONFLICT', 'ترتیب ردیف‌های نما معتبر نیست.');
  }
  const path = `${base}/database/${databaseId}`;
  const fields = await cloud(path + '/fields', token);
  if (!Array.isArray(fields)) throw new ToolError('UPSTREAM_ERROR', 'ساختار فیلدها معتبر نیست.', true);
  const keys = cellKeys(fields);
  const sorts = (view.sorts ?? []).map((s) => ({ field_id: s.field_id, direction: Number(s.condition) === 0 ? 'asc' : Number(s.condition) === 1 ? 'desc' : null }));
  if (sorts.some((s) => !s.direction || !keys.has(s.field_id) || /relation|formula|rollup/i.test(fields.find((f) => f.id === s.field_id)?.field_type))) {
    throw new ToolError('UNSUPPORTED_CAPABILITY', 'مرتب‌سازی ذخیره‌شده این نما پشتیبانی نمی‌شود.');
  }
  if (sorts.length && ids.length > 2000) throw new ToolError('LIMIT_EXCEEDED', 'مرتب‌سازی نما تا ۲۰۰۰ ردیف پشتیبانی می‌شود.');
  const limit = args.limit ?? 50;
  let offset = 0;
  let cursor;
  if (args.cursor) {
    try { cursor = JSON.parse(Buffer.from(args.cursor, 'base64url').toString('utf8')); } catch { /* rejected below */ }
    if (!cursor || !Number.isSafeInteger(cursor.offset) || cursor.offset < 0 || cursor.offset > ids.length) {
      throw new ToolError('VERSION_CONFLICT', 'صفحه‌بندی نما معتبر نیست.');
    }
    offset = cursor.offset;
  }
  const selected = sorts.length ? ids : ids.slice(offset, offset + limit);
  const rows = [];
  for (let i = 0; i < selected.length; i += 100) {
    const batch = await cloud(path + '/row/detail?' + new URLSearchParams({ ids: selected.slice(i, i + 100).join(','), with_doc: 'false' }), token);
    if (!Array.isArray(batch)) throw new ToolError('UPSTREAM_ERROR', 'جزئیات ردیف معتبر نیست.', true);
    rows.push(...batch);
  }
  const byId = new Map(rows.map((r) => [r.id, r]));
  if (selected.some((id) => !byId.has(id))) throw new ToolError('VERSION_CONFLICT', 'ردیف‌های نما هنگام خواندن تغییر کردند.', true);
  let ordered = selected.map((id) => byId.get(id));
  const signature = digest({ view: view.id, ids, sorts, fields: fields.map(({ id, name, field_type }) => ({ id, name, field_type })),
    sortCells: sorts.length ? ordered.map((r) => sorts.map((s) => r.cells?.[keys.get(s.field_id)])) : undefined });
  if (cursor && cursor.signature !== signature) throw new ToolError('VERSION_CONFLICT', 'نما تغییر کرده است؛ از ابتدا بخوانید.');
  if (sorts.length) {
    ordered.sort((a, b) => {
      for (const sort of sorts) {
        const field = fields.find((f) => f.id === sort.field_id);
        const key = keys.get(sort.field_id);
        const n = compare(comparable(a.cells?.[key], field), comparable(b.cells?.[key], field));
        if (n) return sort.direction === 'asc' ? n : -n;
      }
      return 0;
    });
    ordered = ordered.slice(offset, offset + limit);
  }
  if (args.include_relations) ordered = await readRelationCells({ cloud, base, token, databaseId, fields, rows: ordered, authorizeDatabase });
  const next = offset + ordered.length;
  return { rows: ordered, total: ids.length, has_more: next < ids.length,
    next_cursor: next < ids.length ? Buffer.from(JSON.stringify({ offset: next, signature })).toString('base64url') : null };
}
