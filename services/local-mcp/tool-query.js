import { createHash } from 'node:crypto';

export class ToolError extends Error {
  constructor(code, message, retryable = false, details = {}) {
    super(message);
    this.code = code;
    this.retryable = retryable;
    this.details = details;
  }
}

// The web editor persists these numeric condition codes in view filter nodes.
export const simpleFilterConditions = {
  0: { equals: 0, not_equals: 1, contains: 2, not_contains: 3, starts_with: 4, ends_with: 5, is_empty: 6, is_not_empty: 7 },
  1: { equals: 0, not_equals: 1, greater_than: 2, less_than: 3, at_least: 4, at_most: 5, is_empty: 6, is_not_empty: 7 },
  2: { on: 0, before: 1, after: 2, on_or_before: 3, on_or_after: 4, between: 5, is_empty: 6, is_not_empty: 7,
    end_on: 8, end_before: 9, end_after: 10, end_on_or_before: 11, end_on_or_after: 12, end_between: 13,
    end_is_empty: 14, end_is_not_empty: 15, today: 16, yesterday: 17, tomorrow: 18, this_week: 19, last_week: 20, next_week: 21,
    end_today: 22, end_yesterday: 23, end_tomorrow: 24, end_this_week: 25, end_last_week: 26, end_next_week: 27,
    relative: 28, end_relative: 29 },
  3: { equals: 0, not_equals: 1, contains: 2, not_contains: 3, is_empty: 4, is_not_empty: 5 },
  4: { equals: 0, not_equals: 1, contains: 2, not_contains: 3, is_empty: 4, is_not_empty: 5 },
  5: { checked: 0, unchecked: 1 },
  10: { is_empty: 0, is_not_empty: 1, contains: 2, not_contains: 3 },
  15: { contains: 0, not_contains: 1, is_empty: 2, is_not_empty: 3 },
};

function simpleFieldType(field) {
  if (typeof field?.type === 'number') return field.type;
  return ({ richtext: 0, text: 0, number: 1, datetime: 2, date: 2, singleselect: 3, multiselect: 4, checkbox: 5, relation: 10, person: 15 })[String(field?.field_type).toLowerCase()];
}

function dateFilterContent(value, range) {
  let parsed;
  try { parsed = JSON.parse(value); } catch { parsed = null; }
  const keys = range ? ['start', 'end'] : ['timestamp'];
  const valid = (n) => Number.isSafeInteger(n) && n >= -2208988800 && n <= 253402300799;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || Object.keys(parsed).some((k) => !keys.includes(k)) ||
      keys.some((k) => !valid(parsed[k])) || range && parsed.start > parsed.end) {
    throw new ToolError('VALIDATION_ERROR', 'زمان یونیکس فیلتر تاریخ معتبر نیست.');
  }
  return Object.fromEntries(keys.map((key) => [key, parsed[key]]));
}

function dayFormatter(timeZone) {
  if (!timeZone) throw new ToolError('VALIDATION_ERROR', 'برای مقایسه تاریخ نما، منطقه زمانی را مشخص کنید.');
  try { return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }); }
  catch { throw new ToolError('VALIDATION_ERROR', 'منطقه زمانی معتبر نیست.'); }
}

function relativeDateSpec(value) {
  let spec;
  try { spec = JSON.parse(value); } catch { spec = null; }
  if (!spec || typeof spec !== 'object' || Array.isArray(spec) ||
      Object.keys(spec).some((key) => !['relative_direction', 'relative_amount', 'relative_unit'].includes(key)) ||
      !['past', 'this', 'next'].includes(spec.relative_direction) || !Number.isInteger(spec.relative_amount) ||
      spec.relative_amount < 1 || spec.relative_amount > 9999 || !['day', 'week', 'month', 'year'].includes(spec.relative_unit)) {
    throw new ToolError('VALIDATION_ERROR', 'تنظیمات تاریخ نسبی معتبر نیست.');
  }
  return { relative_direction: spec.relative_direction, relative_amount: spec.relative_amount, relative_unit: spec.relative_unit };
}

// UTC dates here represent calendar days in the requested time zone.
function relativeDays(condition, content, formatter, now) {
  const today = Date.parse(dayKey(formatter, now) + 'T00:00:00Z'), dayMs = 86400000;
  const shift = (date, unit, count) => {
    if (unit === 'day' || unit === 'week') return date + count * (unit === 'week' ? 7 : 1) * dayMs;
    const d = new Date(date), originalDay = d.getUTCDate();
    d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + count * (unit === 'year' ? 12 : 1));
    const last = new Date(d.getTime()); last.setUTCMonth(last.getUTCMonth() + 1, 0);
    d.setUTCDate(Math.min(originalDay, last.getUTCDate()));
    return d.getTime();
  };
  const weekStart = () => today - ((new Date(today).getUTCDay() + 6) % 7) * dayMs;
  if (condition < 28) {
    const preset = (condition - 16) % 6;
    if (preset < 3) { const date = today + [0, -1, 1][preset] * dayMs; return [date, date]; }
    const start = weekStart() + [0, -7, 7][preset - 3] * 7 * dayMs;
    return [start, start + 6 * dayMs];
  }
  const spec = relativeDateSpec(content), amount = spec.relative_amount, unit = spec.relative_unit;
  if (spec.relative_direction === 'past') return [shift(today, unit, -amount), today];
  if (spec.relative_direction === 'next') return [today, shift(today, unit, amount)];
  if (unit === 'day') return [today, today];
  if (unit === 'week') return [weekStart(), weekStart() + 6 * dayMs];
  const start = new Date(today);
  start.setUTCDate(1); if (unit === 'year') start.setUTCMonth(0);
  const end = new Date(start.getTime()); end.setUTCMonth(end.getUTCMonth() + (unit === 'year' ? 12 : 1), 0);
  return [start.getTime(), end.getTime()];
}

function dayKey(formatter, timestamp) {
  const parts = Object.fromEntries(formatter.formatToParts(new Date(timestamp)).map((p) => [p.type, p.value]));
  return `${parts.year.padStart(4, '0')}-${parts.month}-${parts.day}`;
}

const rowUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function personFilterIds(value) {
  let ids;
  try { ids = JSON.parse(value); } catch { ids = null; }
  if (!Array.isArray(ids) || !ids.length || ids.length > 20 || ids.some((id) => typeof id !== 'string' || !rowUuid.test(id)) || new Set(ids).size !== ids.length) {
    throw new ToolError('VALIDATION_ERROR', 'شناسه‌های افراد فیلتر معتبر نیستند.');
  }
  return ids;
}

export function relationFilterIds(value) {
  let ids;
  try { ids = JSON.parse(value); } catch { ids = null; }
  if (!Array.isArray(ids) || !ids.length || ids.length > 20 || ids.some((id) => typeof id !== 'string' || !rowUuid.test(id)) || new Set(ids).size !== ids.length) {
    throw new ToolError('VALIDATION_ERROR', 'شناسه‌های ردیف ارتباطی فیلتر معتبر نیستند.');
  }
  return ids;
}

function selectOptions(field) {
  const options = field?.options ?? field?.type_option;
  let content = options;
  if (typeof options?.content === 'string') {
    try { content = JSON.parse(options.content); } catch { content = null; }
  } else if (options?.content && typeof options.content === 'object') content = options.content;
  if (!Array.isArray(content?.options) || content.options.some((o) => !o || typeof o.id !== 'string' || typeof o.name !== 'string') ||
      new Set(content.options.map((o) => o.id)).size !== content.options.length) {
    throw new ToolError('UNSUPPORTED_CAPABILITY', 'گزینه‌های فیلد انتخاب معتبر نیستند.');
  }
  return content.options;
}

function decimalParts(value) {
  const raw = String(value);
  const match = raw.match(/^([+-]?)(\d*)(?:\.(\d*))?(?:e([+-]?\d+))?$/i);
  if (!match || !(match[2] || match[3]) || raw.length > 256 || Math.abs(Number(match[4] ?? 0)) > 256) return null;
  const scale = (match[3]?.length ?? 0) - Number(match[4] ?? 0);
  return { digits: BigInt((match[1] === '-' ? '-' : '') + (match[2] || '0') + (match[3] ?? '')), scale };
}

function decimalCompare(left, right) {
  if (!left || !right) return null;
  const scale = Math.max(left.scale, right.scale);
  const x = left.digits * 10n ** BigInt(scale - left.scale);
  const y = right.digits * 10n ** BigInt(scale - right.scale);
  return x < y ? -1 : x > y ? 1 : 0;
}

export function compileSimpleViewFilters(fields, rules) {
  return rules.map((rule) => {
    const field = fields.find((f) => f.id === rule.field_id);
    if (!field) throw new ToolError('RESOURCE_NOT_FOUND', 'فیلد فیلتر نما پیدا نشد.');
    const type = simpleFieldType(field);
    const condition = simpleFilterConditions[type]?.[rule.condition];
    if (condition === undefined) throw new ToolError('INVALID_FIELD_TYPE', 'شرط با نوع فیلد نما سازگار نیست.');
    const noValue = type === 5 || ['is_empty', 'is_not_empty', 'end_is_empty', 'end_is_not_empty'].includes(rule.condition) ||
      type === 2 && ['today', 'yesterday', 'tomorrow', 'this_week', 'last_week', 'next_week', 'end_today', 'end_yesterday',
        'end_tomorrow', 'end_this_week', 'end_last_week', 'end_next_week'].includes(rule.condition);
    if (noValue && rule.value !== undefined || !noValue && (typeof rule.value !== 'string' || !rule.value.length ||
        type === 1 && !decimalParts(rule.value))) {
      throw new ToolError('VALIDATION_ERROR', 'مقدار فیلتر نما معتبر نیست.');
    }
    if ([3, 4].includes(type)) {
      const options = selectOptions(field);
      const ids = noValue ? [] : rule.value.split(',').map((id) => id.trim());
      if (ids.some((id) => !options.some((o) => o.id === id)) || new Set(ids).size !== ids.length) {
        throw new ToolError('VALIDATION_ERROR', 'شناسه گزینه فیلتر معتبر نیست.');
      }
      return { field_id: field.id, ty: type, condition, ...(noValue ? {} : { content: ids.join(',') }) };
    }
    if (type === 15) {
      const ids = noValue ? [] : personFilterIds(rule.value);
      return { field_id: field.id, ty: type, condition, ...(noValue ? {} : { content: JSON.stringify(ids) }) };
    }
    if (type === 10) {
      const ids = noValue ? [] : relationFilterIds(rule.value);
      return { field_id: field.id, ty: type, condition, ...(noValue ? {} : { content: JSON.stringify(ids) }) };
    }
    if (type === 2) {
      const content = noValue ? undefined : JSON.stringify(rule.condition.endsWith('relative') ? relativeDateSpec(rule.value)
        : dateFilterContent(rule.value, rule.condition.endsWith('between')));
      return { field_id: field.id, ty: type, condition, ...(content === undefined ? {} : { content }) };
    }
    return { field_id: field.id, ty: type, condition, ...(noValue ? {} : { content: rule.value }) };
  });
}

function compileStoredViewFilters(nodes, fields, keys, timeZone, now) {
  let count = 0;
  const dateDays = new Map();
  function compile(node, depth) {
    if (!node || typeof node !== 'object' || depth > 8 || ++count > 100) {
      throw new ToolError('UNSUPPORTED_CAPABILITY', 'ساختار فیلتر ذخیره‌شده نما پشتیبانی نمی‌شود.');
    }
    const kind = Number(node.filter_type);
    if (kind === 0 || kind === 1) {
      if (!Array.isArray(node.children)) throw new ToolError('UNSUPPORTED_CAPABILITY', 'گروه فیلتر نما معتبر نیست.');
      const children = node.children.map((child) => compile(child, depth + 1));
      return (row) => !children.length || (kind === 0 ? children.every((fn) => fn(row)) : children.some((fn) => fn(row)));
    }
    const field = fields.find((f) => f.id === node.field_id);
    const type = simpleFieldType(field), condition = Number(node.condition);
    if (kind !== 2 || !field || !keys.has(field.id) || type !== Number(node.ty) ||
        !Object.values(simpleFilterConditions[type] ?? {}).includes(condition)) {
      throw new ToolError('UNSUPPORTED_CAPABILITY', 'نوع فیلتر ذخیره‌شده نما پشتیبانی نمی‌شود.');
    }
    const content = typeof node.content === 'string' ? node.content : '';
    const key = keys.get(field.id);
    if (type === 2) {
      const noValue = [6, 7, 14, 15].includes(condition), relative = condition >= 16, range = [5, 13].includes(condition);
      const formatter = noValue ? null : dayFormatter(timeZone);
      const expected = noValue || relative ? null : dateFilterContent(content, range);
      const relativeRange = relative ? relativeDays(condition, content, formatter, now) : null;
      const start = expected ? dayKey(formatter, (range ? expected.start : expected.timestamp) * 1000) : null;
      const end = expected && range ? dayKey(formatter, expected.end * 1000) : start;
      return (row) => {
        const raw = row.cells?.[key];
        if (raw != null && (typeof raw !== 'object' || Array.isArray(raw))) {
          throw new ToolError('UNSUPPORTED_CAPABILITY', 'قالب سلول تاریخ پشتیبانی نمی‌شود.');
        }
        const endCondition = condition >= 8 && condition <= 15 || condition >= 22 && condition <= 27 || condition === 29;
        const value = endCondition ? (relative ? raw?.end || raw?.start : raw?.end) : raw?.start;
        if (noValue) return [6, 14].includes(condition) ? !value : Boolean(value);
        if (!value) return false;
        let day = dateDays.get(value);
        if (day === undefined) {
          const timestamp = typeof value === 'string' ? Date.parse(value) : NaN;
          if (!Number.isFinite(timestamp)) throw new ToolError('UNSUPPORTED_CAPABILITY', 'تاریخ سلول معتبر نیست.');
          day = dayKey(formatter, timestamp);
          if (dateDays.size < 2048) dateDays.set(value, day);
        }
        if (relative) {
          const calendarDay = Date.parse(day + 'T00:00:00Z');
          return calendarDay >= relativeRange[0] && calendarDay <= relativeRange[1];
        }
        return [day === start, day < start, day > start, day <= start, day >= start, day >= start && day <= end][condition % 8];
      };
    }
    if (type === 15) {
      const wanted = condition < 2 && content ? personFilterIds(content) : [];
      return (row) => {
        let raw = row.cells?.[key];
        if (typeof raw === 'string') {
          try { raw = raw ? JSON.parse(raw) : []; } catch { throw new ToolError('UNSUPPORTED_CAPABILITY', 'قالب سلول شخص معتبر نیست.'); }
        }
        if (raw && !Array.isArray(raw) && typeof raw === 'object') {
          raw = raw.data ?? [];
          if (typeof raw === 'string') {
            try { raw = raw ? JSON.parse(raw) : []; } catch { throw new ToolError('UNSUPPORTED_CAPABILITY', 'قالب سلول شخص معتبر نیست.'); }
          }
        }
        const ids = raw ?? [];
        if (!Array.isArray(ids) || ids.some((id) => typeof id !== 'string')) throw new ToolError('UNSUPPORTED_CAPABILITY', 'شناسه‌های سلول شخص معتبر نیستند.');
        if (condition === 2) return ids.length === 0;
        if (condition === 3) return ids.length > 0;
        if (!wanted.length) return true;
        return condition === 0 ? wanted.every((id) => ids.includes(id)) : wanted.every((id) => !ids.includes(id));
      };
    }
    if (type === 10) {
      const wanted = condition >= 2 && content ? relationFilterIds(content) : [];
      return (row) => {
        const ids = row.relations?.[field.id];
        if (!Array.isArray(ids)) throw new ToolError('UNSUPPORTED_CAPABILITY', 'شناسه ارتباط فیلتر خوانده نشده است.');
        if (condition === 0) return ids.length === 0;
        if (condition === 1) return ids.length > 0;
        if (!wanted.length) return true;
        const any = wanted.some((id) => ids.includes(id));
        return condition === 2 ? any : !any;
      };
    }
    if ([3, 4].includes(type)) {
      const options = selectOptions(field), lookup = new Map();
      for (const option of options) { lookup.set(option.id, option.id); lookup.set(option.name, option.id); }
      const wanted = content.split(',').map((id) => id.trim()).filter(Boolean), selected = new Set(wanted);
      return (row) => {
        const raw = row.cells?.[key];
        if (raw != null && typeof raw !== 'string' && !Array.isArray(raw)) {
          throw new ToolError('UNSUPPORTED_CAPABILITY', 'قالب سلول انتخاب پشتیبانی نمی‌شود.');
        }
        const values = (Array.isArray(raw) ? raw : String(raw ?? '').split(','))
          .map((value) => {
            if (value && typeof value === 'object') value = value.id ?? value.name;
            if (typeof value !== 'string') throw new ToolError('UNSUPPORTED_CAPABILITY', 'گزینه سلول انتخاب معتبر نیست.');
            return lookup.get(value.trim());
          }).filter(Boolean);
        if (condition === 4) return values.length === 0;
        if (condition === 5) return values.length > 0;
        if (!content) return true;
        if (condition === 0) return values.length > 0 && values.every((id) => selected.has(id));
        if (condition === 1) return values.length === 0 || !values.every((id) => selected.has(id));
        if (condition === 2) return values.some((id) => selected.has(id));
        return values.every((id) => !selected.has(id));
      };
    }
    const expectedNumber = type === 1 ? decimalParts(content) : null;
    const expectedText = content.toLocaleLowerCase();
    return (row) => {
      const raw = row.cells?.[key];
      if (type === 5) {
        const checked = typeof raw === 'boolean' ? raw : typeof raw === 'number' ? raw === 1
          : ['yes', 'true', '1', 'checked', 'x', '[x]', 'on'].includes(String(raw ?? '').trim().toLowerCase());
        return condition === 0 ? checked : !checked;
      }
      if (raw != null && typeof raw === 'object') throw new ToolError('UNSUPPORTED_CAPABILITY', 'قالب سلول فیلتر نما پشتیبانی نمی‌شود.');
      const value = String(raw ?? '');
      if (condition === 6) return value === '';
      if (condition === 7) return value !== '';
      if (type === 1) {
        if (!content.trim()) return true;
        if (!value) return false;
        const n = decimalCompare(decimalParts(value), expectedNumber);
        if (n === null) return false;
        return [n === 0, n !== 0, n > 0, n < 0, n >= 0, n <= 0][condition];
      }
      const a = value.toLocaleLowerCase(), b = expectedText;
      return [a === b, a !== b, a.includes(b), !a.includes(b), a.startsWith(b), a.endsWith(b)][condition];
    };
  }
  const predicates = nodes.map((node) => compile(node, 0));
  return (row) => predicates.every((fn) => fn(row));
}

export function digest(value) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

const normalize = (value) => String(value ?? '').normalize('NFKC').replace(/ي/g, 'ی').replace(/ك/g, 'ک').toLocaleLowerCase('fa');
const compareText = new Intl.Collator('fa', { numeric: true }).compare;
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

const comparisonText=value=>normalize(typeof value === 'object' ? JSON.stringify(value) : value);

function compare(a, b, left, right) {
  if (empty(a) || empty(b)) return empty(a) && empty(b) ? 0 : empty(a) ? -1 : 1;
  if (typeof a === 'number' && typeof b === 'number') return Math.sign(a - b);
  if (typeof a === 'boolean' && typeof b === 'boolean') return Number(a) - Number(b);
  return compareText(left ? (left.text ??= comparisonText(a)) : comparisonText(a),
    right ? (right.text ??= comparisonText(b)) : comparisonText(b));
}

async function readRowBatches(cloud, path, ids, token) {
  const rows=[];
  for (let i=0;i<ids.length;i+=400) {
    const chunks=[];
    for (let j=i;j<Math.min(i+400,ids.length);j+=100) chunks.push(ids.slice(j,j+100));
    const batches=await Promise.all(chunks.map(chunk=>cloud(path+'/row/detail?'+new URLSearchParams({ids:chunk.join(','),with_doc:'false'}),token)));
    for (const batch of batches) {
      if (!Array.isArray(batch)) throw new ToolError('UPSTREAM_ERROR', 'جزئیات ردیف معتبر نیست.', true);
      rows.push(...batch);
    }
  }
  return rows;
}

function sortRows(rows, sorts, fields, keys, breakTiesById=false) {
  const plan=sorts.map(sort=>({...sort,field:fields.get(sort.field_id),key:keys.get(sort.field_id)}));
  const values=new WeakMap();
  const value=(row,i)=>{
    let cached=values.get(row);
    if (!cached) { cached=[]; values.set(row,cached); }
    if (!(i in cached)) cached[i]={value:comparable(row.cells?.[plan[i].key],plan[i].field)};
    return cached[i];
  };
  return rows.sort((a,b)=>{
    for (let i=0;i<plan.length;i++) {
      const left=value(a,i), right=value(b,i);
      const n=compare(left.value,right.value,left,right);
      if (n) return plan[i].direction==='asc' ? n : -n;
    }
    return breakTiesById ? a.id.localeCompare(b.id) : 0;
  });
}

export async function readRelationCells({ cloud, base, token, databaseId, fields, rows, authorizeDatabase, rowCache, cacheFields }) {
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
      let data = rowCache?.get(row.id);
      if (!data) {
        const raw = await cloud('/api/workspace/v1/' + workspaceId + '/collab/' + row.id + '/json?collab_type=4', token);
        data = raw?.collab?.data;
        if (rowCache && data?.database_id === databaseId && data.cells && typeof data.cells === 'object') {
          const cells = {};
          for (const field of cacheFields ?? fields) {
            if (String(field.field_type).toLowerCase() === 'relation' && Object.hasOwn(data.cells, field.id)) {
              cells[field.id] = data.cells[field.id];
            }
          }
          rowCache.set(row.id, { database_id: data.database_id, cells });
        }
      }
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

function compileCondition(condition, field) {
  let initialized = false, expected, expectedList, expectedText;
  return (raw) => {
    const value = comparable(raw, field);
    if (!initialized) {
      expected = ['is_empty', 'is_not_empty'].includes(condition.operator) ? null : comparable(condition.value, field);
      expectedList = Array.isArray(expected) ? expected : [expected];
      initialized = true;
    }
    const includes = () => Array.isArray(value)
      ? value.some((v) => expectedList.some((e) => compare(v, e) === 0))
      : normalize(typeof value === 'object' ? JSON.stringify(value) : value).includes(expectedText ??= normalize(expected));
    switch (condition.operator) {
      case 'is_empty': return empty(value);
      case 'is_not_empty': return !empty(value);
      case 'equals': return Array.isArray(value) ? includes() : compare(value, expected) === 0;
      case 'not_equals': return Array.isArray(value) ? !includes() : compare(value, expected) !== 0;
      case 'contains': return includes();
      case 'not_contains': return !includes();
      case 'gt': return compare(value, expected) > 0;
      case 'gte': return compare(value, expected) >= 0;
      case 'lt': return compare(value, expected) < 0;
      case 'lte': return compare(value, expected) <= 0;
      default: throw new ToolError('VALIDATION_ERROR', 'عملگر فیلتر معتبر نیست.');
    }
  };
}

// Cloud returns cells by field name, disambiguating duplicate names by field id.
export function cellKeys(fields) {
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
  const fieldById = new Map(fields.map(field=>[field.id,field]));
  for (const item of [...(filters?.conditions ?? []), ...sorts]) {
    const field = fieldById.get(item.field_id);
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
  let signature = !advanced && cursor ? digest(shape) : undefined;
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
  const rows = await readRowBatches(cloud,path,selected,token);
  const byId = new Map(rows.map((r) => [r.id, r]));
  if (selected.some((id) => !byId.has(id))) throw new ToolError('VERSION_CONFLICT', 'برخی ردیف‌ها هنگام خواندن تغییر کردند؛ دوباره تلاش کنید.', true);
  let ordered = selected.map((id) => byId.get(id));
  const snapshot = ordered;
  const snapshotSignature = () => digest({ ...shape, cells: snapshot.map(({ id, cells }) => ({ id, cells })) });
  if (advanced && decoded) {
    signature = snapshotSignature();
    if (decoded.signature !== signature) {
      throw new ToolError('VERSION_CONFLICT', 'داده‌های جست‌وجو تغییر کرده‌اند؛ جست‌وجو را از ابتدا اجرا کنید.');
    }
  }
  if (search) {
    const needle = normalize(search), normalized = new Map();
    const includesNeedle = (value) => {
      const raw = typeof value === 'object' ? JSON.stringify(value) : value;
      if (typeof raw !== 'string') return normalize(raw).includes(needle);
      let text = normalized.get(raw);
      if (text === undefined) {
        text = normalize(raw);
        if (raw.length <= 2048 && normalized.size < 2048) normalized.set(raw, text);
      }
      return text.includes(needle);
    };
    ordered = ordered.filter((row) => Object.values(row.cells ?? {}).some(includesNeedle));
  }
  if (filters?.conditions?.length) {
    const conditions = filters.conditions.map((c) => ({
      key: keys.get(c.field_id), matches: compileCondition(c, fieldById.get(c.field_id)),
    }));
    ordered = ordered.filter((row) => {
      let matched = 0;
      for (const condition of conditions) if (condition.matches(row.cells?.[condition.key])) matched++;
      return filters.operator === 'and' ? matched === conditions.length : matched > 0;
    });
  }
  // Single-page results never expose a cursor, so they need no snapshot hash.
  if (!signature && (advanced ? ordered.length : ids.length) > offset + limit) {
    signature = advanced ? snapshotSignature() : digest(shape);
  }
  if (sorts.length) sortRows(ordered,sorts,fieldById,keys,true);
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

// Read the saved grid order and supported filter tree. Unsupported filters
// are rejected rather than returning rows that differ from the web editor.
export async function queryGridView({ cloud, base, token, databaseId, view, args, authorizeDatabase, nativeFields = [], now = Date.now() }) {
  if (Number(view.layout) !== 0 || !Array.isArray(view.row_orders) || !Array.isArray(view.filters) || view.groups?.length) {
    throw new ToolError('UNSUPPORTED_CAPABILITY', 'پرس‌وجوی این نما با چیدمان یا فیلتر ذخیره‌شده هنوز پشتیبانی نمی‌شود.');
  }
  const ids = view.row_orders.filter((row) => !row.is_deleted).map((row) => row.id);
  if (ids.some((id) => typeof id !== 'string') || new Set(ids).size !== ids.length) {
    throw new ToolError('VERSION_CONFLICT', 'ترتیب ردیف‌های نما معتبر نیست.');
  }
  const path = `${base}/database/${databaseId}`;
  const rawFields = await cloud(path + '/fields', token);
  if (!Array.isArray(rawFields)) throw new ToolError('UPSTREAM_ERROR', 'ساختار فیلدها معتبر نیست.', true);
  const nativeRelations=new Map(nativeFields.filter(field=>field.type===10).map(field=>[field.id,field]));
  const fields = rawFields.map((field) => {
    const native = nativeRelations.get(field.id);
    return native ? { ...field, field_type: 'Relation', type_option: native.options } : field;
  });
  const keys = cellKeys(fields);
  const fieldById = new Map(fields.map(field=>[field.id,field]));
  const filter = compileStoredViewFilters(view.filters, fields, keys, args.time_zone, now);
  const relationIds = new Set();
  let relative = false;
  function collectRelations(nodes) {
    for (const node of nodes) {
      if (Number(node.filter_type) === 2 && Number(node.ty) === 2 && Number(node.condition) >= 16) relative = true;
      if (Number(node.filter_type) === 2 && Number(node.ty) === 10) relationIds.add(node.field_id);
      else if (Array.isArray(node.children)) collectRelations(node.children);
    }
  }
  collectRelations(view.filters);
  if (relationIds.size && view.row_orders.length > 200) {
    throw new ToolError('LIMIT_EXCEEDED', 'فیلتر ارتباط تا ۲۰۰ ردیف نما پشتیبانی می‌شود.');
  }
  const sorts = (view.sorts ?? []).map((s) => ({ field_id: s.field_id, direction: Number(s.condition) === 0 ? 'asc' : Number(s.condition) === 1 ? 'desc' : null }));
  if (sorts.some((s) => !s.direction || !keys.has(s.field_id) || /relation|formula|rollup/i.test(fieldById.get(s.field_id)?.field_type))) {
    throw new ToolError('UNSUPPORTED_CAPABILITY', 'مرتب‌سازی ذخیره‌شده این نما پشتیبانی نمی‌شود.');
  }
  const advanced = Boolean(sorts.length || view.filters.length);
  if (advanced && ids.length > 2000) throw new ToolError('LIMIT_EXCEEDED', 'فیلتر و مرتب‌سازی نما تا ۲۰۰۰ ردیف پشتیبانی می‌شود.');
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
  const selected = advanced ? ids : ids.slice(offset, offset + limit);
  const rows = await readRowBatches(cloud,path,selected,token);
  const byId = new Map(rows.map((r) => [r.id, r]));
  if (selected.some((id) => !byId.has(id))) throw new ToolError('VERSION_CONFLICT', 'ردیف‌های نما هنگام خواندن تغییر کردند.', true);
  let ordered = selected.map((id) => byId.get(id));
  const rowCache = relationIds.size && args.include_relations ? new Map() : undefined;
  if (relationIds.size) ordered = await readRelationCells({ cloud, base, token, databaseId,
    fields: fields.filter((field) => relationIds.has(field.id)), rows: ordered, authorizeDatabase, rowCache, cacheFields: fields });
  const snapshot = ordered;
  const snapshotSignature = () => digest({ view: view.id, ids, sorts, filters: view.filters, time_zone: args.time_zone,
    relative_day: relative ? dayKey(dayFormatter(args.time_zone), now) : undefined, fields: fields.map(({ id, name, field_type }) => ({ id, name, field_type })),
    cells: view.filters.length ? snapshot.map((r) => [r.cells, r.relations]) :
      sorts.length ? snapshot.map((r) => sorts.map((s) => r.cells?.[keys.get(s.field_id)])) : undefined });
  let signature = cursor ? snapshotSignature() : undefined;
  if (cursor && cursor.signature !== signature) throw new ToolError('VERSION_CONFLICT', 'نما تغییر کرده است؛ از ابتدا بخوانید.');
  if (view.filters.length) ordered = ordered.filter(filter);
  if (!signature && (advanced ? ordered.length : ids.length) > offset + limit) signature = snapshotSignature();
  if (sorts.length) sortRows(ordered,sorts,fieldById,keys);
  const total = advanced ? ordered.length : ids.length;
  if (offset > total) throw new ToolError('VERSION_CONFLICT', 'جایگاه صفحه‌بندی نما معتبر نیست.');
  if (advanced) ordered = ordered.slice(offset, offset + limit);
  if (args.include_relations) ordered = await readRelationCells({ cloud, base, token, databaseId, fields, rows: ordered, authorizeDatabase, rowCache });
  else if (relationIds.size) ordered = ordered.map(({ relations, ...row }) => row);
  const next = offset + ordered.length;
  return { rows: ordered, total, has_more: next < total,
    next_cursor: next < total ? Buffer.from(JSON.stringify({ offset: next, signature })).toString('base64url') : null };
}
