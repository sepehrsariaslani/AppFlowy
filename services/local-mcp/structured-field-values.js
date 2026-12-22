import { ToolError } from './tool-query.js';

const invalid = reason => {
  throw new ToolError('VALIDATION_ERROR', 'مقدار سلول با قواعد تبدیل سازگار نیست.', false, { reason });
};

export function readSelectOptions(field, type) {
  const option = field.get('type_option')?.get?.(String(type));
  let content;
  try { content = JSON.parse(option?.get?.('content')); } catch { invalid('field_conversion_select'); }
  if (!Array.isArray(content?.options) || content.options.some(item => !item ||
      typeof item.id !== 'string' || !item.id || item.id.includes(',') ||
      typeof item.name !== 'string' || !item.name || item.name !== item.name.trim()) ||
      new Set(content.options.map(item => item.id)).size !== content.options.length ||
      new Set(content.options.map(item => item.name)).size !== content.options.length) invalid('field_conversion_select');
  return content.options;
}

function selectValue(value, from, to, sourceOptions, targetOptions) {
  const fail = () => invalid('field_conversion_select');
  const options = from === 0 ? targetOptions : sourceOptions;
  if (!Array.isArray(options) || (from === 4 || to === 4) && options.some(option => option.name.includes(','))) fail();
  if ((from === 3 || from === 4) && typeof value !== 'string') fail();
  const names = from === 0
    ? to === 4 ? value.split(',').map(name => name.trim()) : [value]
    : value.split(',').map(id => options.find(option => option.id === id)?.name ?? fail());
  if (names.some(name => !name) || new Set(names).size !== names.length ||
      (from === 3 || to === 3) && names.length !== 1) fail();
  if (to === 0) return names.join(', ');
  if (!Array.isArray(targetOptions) || (to === 4 && targetOptions.some(option => option.name.includes(',')))) fail();
  return names.map(name => targetOptions.find(option => option.name === name)?.id ?? fail()).join(',');
}

function parseInstant(text) {
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(text);
  const timestamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(text);
  if (!dateOnly && !timestamp) invalid('field_conversion_date');
  const canonical = dateOnly ? text + 'T00:00:00.000Z' : text.replace('Z', '.000Z');
  const millis = Date.parse(canonical);
  if (!Number.isFinite(millis) || new Date(millis).toISOString() !== canonical) invalid('field_conversion_date');
  return { seconds: millis / 1000, includeTime: timestamp };
}

function formatInstant(raw, includeTime) {
  if (typeof raw !== 'string' && typeof raw !== 'number' || !/^-?\d+$/.test(String(raw))) invalid('field_conversion_date');
  const seconds = Number(raw), date = new Date(seconds * 1000);
  if (!Number.isSafeInteger(seconds) || !Number.isFinite(date.getTime()) ||
      date.getUTCFullYear() < 0 || date.getUTCFullYear() > 9999) invalid('field_conversion_date');
  const iso = date.toISOString();
  if (!includeTime && !iso.endsWith('T00:00:00.000Z')) invalid('field_conversion_date');
  return includeTime ? iso.replace('.000Z', 'Z') : iso.slice(0, 10);
}

// Only explicit, reversible formats are accepted. The journal retains all original cell metadata.
export function convertStructuredCell(source, from, to, sourceOptions, targetOptions) {
  const value = source.get('data');
  if (source.has('rich_text')) invalid('field_conversion_value');
  if (from === 2) {
    if (source.get('reminder_id')) invalid('field_conversion_date');
    const range = source.get('is_range'), includeTime = source.get('include_time'), end = source.get('end_timestamp');
    if (range !== undefined && typeof range !== 'boolean' || includeTime !== undefined && typeof includeTime !== 'boolean' ||
        !range && end !== undefined && end !== null && end !== '') invalid('field_conversion_date');
    if (value == null || value === '') {
      if (range || end) invalid('field_conversion_date');
      return { data: value };
    }
    const startText = formatInstant(value, includeTime === true);
    if (!range) return { data: startText };
    const endText = formatInstant(end, includeTime === true);
    if (parseInstant(endText).seconds < parseInstant(startText).seconds) invalid('field_conversion_date');
    return { data: startText + ' / ' + endText };
  }
  if (value == null || value === '') return { data: value };
  if (typeof value !== 'string') invalid(from === 0 && to === 2 ? 'field_conversion_date' : 'field_conversion_select');
  if (to === 2) {
    const parts = value.split(' / ');
    if (parts.length > 2) invalid('field_conversion_date');
    const start = parseInstant(parts[0]), end = parts.length === 2 ? parseInstant(parts[1]) : null;
    if (end && (end.includeTime !== start.includeTime || end.seconds < start.seconds)) invalid('field_conversion_date');
    return { data: String(start.seconds), include_time: start.includeTime, is_range: !!end,
      end_timestamp: end ? String(end.seconds) : '', reminder_id: '' };
  }
  return { data: selectValue(value, from, to, sourceOptions, targetOptions) };
}
