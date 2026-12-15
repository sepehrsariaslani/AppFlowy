import { isUuid } from './oauth.js';
import * as Y from 'yjs';
import { ToolError } from './tool-query.js';
import { readNativeRelationIds, readNativeRow, readNativeScalarValues } from './native-row.js';
import { describeNativeFields, readNativeDatabase } from './native-database.js';
import { arithmeticMean, arithmeticSum, formulaDependencies, midpoint, previewFormula, validateFormula } from './formula-validator.js';

export const rollupCalculations = Object.freeze({
  average: 0, max: 1, median: 2, min: 3, sum: 4, count: 5, count_empty: 6, count_nonempty: 7,
  earliest: 8, latest: 9, date_range: 10, number_range: 11, number_mode: 12,
  count_checked: 13, count_unchecked: 14, percent_empty: 15, percent_nonempty: 16,
  count_unique: 17, count_value: 18, percent_checked: 19, percent_unchecked: 20, percent_value: 21,
});
const supportedTypes = [0, 1, 2, 3, 4, 5, 6, 8, 9, 17, 18];
const numeric = new Set([0, 1, 2, 3, 4, 11, 12]);
const dates = new Set([8, 9, 10]);
const checks = new Set([13, 14, 19, 20]);

export function validateRollupCalculation(calculation, targetType) {
  if (!Object.values(rollupCalculations).includes(calculation) || !supportedTypes.includes(targetType) ||
      numeric.has(calculation) && targetType !== 1 || dates.has(calculation) && ![2, 8, 9].includes(targetType) ||
      checks.has(calculation) && targetType !== 5 || [18, 21].includes(calculation) && ![3, 4].includes(targetType)) {
    throw new ToolError('UNSUPPORTED_CAPABILITY', 'نوع فیلد مقصد برای این محاسبه Rollup پشتیبانی نمی‌شود.');
  }
}

export function validateRollupDisplay(showAs, calculation, targetType) {
  if (showAs === 0) return validateRollupCalculation(calculation, targetType);
  if (![1, 2].includes(showAs) || ![0, 3, 4].includes(targetType) || calculation !== 5) {
    throw new ToolError('UNSUPPORTED_CAPABILITY', 'فهرست Rollup برای متن و فیلد انتخاب با تنظیم شمارش پشتیبانی می‌شود.');
  }
}

export function rollupSelectOptions(field) {
  let content = field.options?.content;
  try { if (typeof content === 'string') content = JSON.parse(content); } catch { /* rejected below */ }
  const options = content?.options;
  if (!Array.isArray(options) || options.some((o) => !o || typeof o.id !== 'string' || typeof o.name !== 'string') ||
      new Set(options.map((o) => o.id)).size !== options.length) {
    throw new ToolError('VERSION_CONFLICT', 'گزینه‌های انتخاب مقصد معتبر نیستند.');
  }
  return options;
}

function readSelectIds(row, field) {
  const cell = row.row.get('cells').get(field.id);
  if (cell === undefined) return [];
  if (!(cell instanceof Y.Map) || Number(cell.get('field_type')) !== field.type ||
      cell.has('source_field_type') && Number(cell.get('source_field_type')) !== field.type) {
    throw new ToolError('VERSION_CONFLICT', 'نوع سلول انتخاب مقصد تغییر کرده است.');
  }
  const raw = cell.get('data');
  if (raw == null || raw === '') return [];
  if (typeof raw !== 'string') throw new ToolError('VERSION_CONFLICT', 'سلول انتخاب مقصد معتبر نیست.');
  return raw.split(',').map((id) => id.trim()).filter(Boolean);
}

export function readRollupCondition(raw = '') {
  if (typeof raw !== 'string') throw new ToolError('VERSION_CONFLICT', 'شرط Rollup معتبر نیست.');
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.every((id) => typeof id === 'string')) return [...new Set(parsed.filter(Boolean))];
  } catch { /* Single opaque option IDs use the original wire format. */ }
  return [raw];
}

// Formula targets use the editor's typed evaluator. Dependencies that need
// another database are excluded until their evaluation can share a cycle budget.
export function resolveRollupTarget(field, fields) {
  if (field.type !== 19) return { type: field.type };
  const expression = field.options?.expression;
  if (typeof expression !== 'string') throw new ToolError('VALIDATION_ERROR', 'فرمول مقصد Rollup معتبر نیست.');
  try {
    const result = validateFormula(expression, fields);
    const type = { text: 0, number: 1, date: 2, boolean: 5 }[result];
    if (type === undefined) throw new ToolError('UNSUPPORTED_CAPABILITY', 'نوع نتیجه فرمول مقصد پشتیبانی نمی‌شود.');
    const dependencies = new Map(), visiting = new Set([field.id]);
    function visit(source) {
      for (const id of formulaDependencies(source, fields)) {
        if (visiting.has(id)) throw new ToolError('VALIDATION_ERROR', 'وابستگی فرمول مقصد چرخه‌ای است.');
        if (dependencies.has(id)) continue;
        const dependency = fields.find((item) => item.id === id);
        if (!dependency || ![0, 1, 2, 5, 6, 19].includes(dependency.type)) {
          throw new ToolError('UNSUPPORTED_CAPABILITY', 'وابستگی فرمول مقصد برای Rollup پشتیبانی نمی‌شود.');
        }
        dependencies.set(id, dependency);
        if (dependency.type === 19) {
          visiting.add(id);
          visit(dependency.options?.expression);
          visiting.delete(id);
        }
      }
    }
    visit(expression);
    return { type, expression, fields, scalars: [...dependencies.values()].filter((item) => item.type !== 19) };
  } catch (error) {
    if (error instanceof ToolError) throw error;
    throw new ToolError('VALIDATION_ERROR', 'فرمول مقصد Rollup معتبر نیست.');
  }
}

// Match the web editor's calculated Rollup values. Every related row is read
// through the same permission-checked Cloud endpoint as a normal row.
export async function computeNativeRollup(context, fields, source, field, authorizeDatabase, budget = { remaining: 50 }) {
  const { cloud, token, workspaceId } = context;
  const option = field.options ?? {};
  const relation = fields.find((item) => item.id === option.relation_field_id && item.type === 10);
  const targetId = relation?.options?.database_id;
  const calculation = Number(option.calculation_type ?? 5);
  if (!isUuid(targetId) || !option.target_field_id) throw new ToolError('VALIDATION_ERROR', 'تنظیمات ارتباط Rollup معتبر نیست.');
  const showAs = Number(option.show_as ?? 0);
  await authorizeDatabase(cloud, token, '/api/workspace/' + workspaceId, targetId);
  const target = await readNativeDatabase({ cloud, token, workspaceId, databaseId: targetId });
  let targetField, resolved;
  try {
    const targetFields = describeNativeFields(target);
    targetField = targetFields.find((item) => item.id === option.target_field_id);
    if (targetField) resolved = resolveRollupTarget(targetField, targetFields);
  }
  finally { target.doc.destroy(); }
  if (!targetField) throw new ToolError('RESOURCE_NOT_FOUND', 'فیلد مقصد Rollup پیدا نشد.');
  validateRollupDisplay(showAs, calculation, resolved.type);
  const selectOptions = [3, 4].includes(targetField.type) ? rollupSelectOptions(targetField) : [];
  const condition = new Set([18, 21].includes(calculation) ? readRollupCondition(option.condition_value) : []);
  if ([18, 21].includes(calculation) && !condition.size) {
    throw new ToolError('VALIDATION_ERROR', 'برای شمارش گزینه باید شرط Rollup مشخص باشد.');
  }
  const ids = readNativeRelationIds(source, relation.id);
  if (ids.length > budget.remaining) throw new ToolError('LIMIT_EXCEEDED', 'محاسبه Rollup بیش از ۵۰ ردیف مرتبط پشتیبانی نمی‌شود.');
  budget.remaining -= ids.length;
  const refs = await cloud('/api/workspace/' + workspaceId + '/database/' + targetId + '/row', token);
  if (!Array.isArray(refs)) throw new ToolError('UPSTREAM_ERROR', 'فهرست ردیف‌های مقصد معتبر نیست.', true);
  const allowed = new Set(refs.map((ref) => ref.id));
  if (ids.some((id) => !isUuid(id) || !allowed.has(id))) {
    throw new ToolError('RESOURCE_NOT_FOUND', 'برخی ردیف‌های مرتبط در پایگاه مقصد پیدا نشدند.');
  }
  const values = [], selections = [], now = Date.now();
  for (const id of ids) {
    const row = await readNativeRow({ cloud, token, workspaceId, databaseId: targetId, rowId: id });
    try {
      let value;
      if (resolved.expression) {
        const values = readNativeScalarValues(row, resolved.scalars);
        let result;
        try { result = previewFormula(resolved.expression, resolved.fields, values, now, id).value; }
        catch { throw new ToolError('VALIDATION_ERROR', 'اجرای فرمول مقصد Rollup ممکن نیست.'); }
        if (result.type !== 'empty' && !['number', 'text', 'boolean', 'date'].includes(result.type)) {
          throw new ToolError('UNSUPPORTED_CAPABILITY', 'نتیجه فرمول مقصد پشتیبانی نمی‌شود.');
        }
        value = result.type === 'empty' ? undefined : result.value;
      } else if ([3, 4].includes(targetField.type)) {
        const selected = readSelectIds(row, targetField);
        selections.push(selected);
        value = selected.map((id) => selectOptions.find((o) => o.id === id || o.name === id)?.name)
          .filter(Boolean).join(',');
      } else if ([17, 18].includes(targetField.type)) {
        const raw = row.row.get(targetField.type === 17 ? 'created_by' : 'last_edited_by');
        if (raw !== undefined && raw !== null && raw !== '') {
          const uid = String(raw);
          if (!/^[1-9]\d*$/.test(uid)) throw new ToolError('VERSION_CONFLICT', 'شناسه انتساب ردیف معتبر نیست.');
          value = uid;
        }
      } else if ([8, 9].includes(targetField.type)) {
        const raw = row.row.get(targetField.type === 9 ? 'created_at' : 'last_modified');
        if (typeof raw === 'number' || typeof raw === 'string' && raw.trim()) {
          const n = Number(raw);
          if (!Number.isFinite(n)) throw new ToolError('VERSION_CONFLICT', 'زمان ردیف معتبر نیست.');
          value = { start: Math.abs(n) >= 1e12 ? n : n * 1000, includeTime: true };
        }
      } else {
        value = readNativeScalarValues(row, [targetField])[targetField.id];
        if (targetField.type === 6 && typeof value === 'string') value = value.trim();
      }
      values.push(value);
    } finally { row.doc.destroy(); }
  }
  const filled = values.filter((v) => v !== undefined && v !== null && (typeof v !== 'string' || v.trim() !== ''));
  if (showAs !== 0) return { value: showAs === 2 ? [...new Set(filled)] : filled,
    related_count: ids.length, target_database_id: targetId, result_type: 'list' };
  const emptyCount = ids.length - filled.length;
  const checked = values.filter((v) => v === true).length;
  const unchecked = ids.length - checked;
  let value = null;
  switch (calculation) {
    case 5: value = ids.length; break;
    case 6: value = emptyCount; break;
    case 7: value = filled.length; break;
    case 17: value = new Set(targetField.type === 4
      ? selections.filter((ids) => ids.length).map((ids) => [...ids].sort().join(','))
      : filled.map((v) => typeof v === 'object' ? String(v.start) : v)).size; break;
    case 18: case 21: {
      const count = selections.filter((ids) => ids.some((id) => condition.has(id))).length;
      value = calculation === 18 ? count : ids.length ? count / ids.length * 100 : null;
      break;
    }
    case 13: value = checked; break;
    case 14: value = unchecked; break;
    case 15: value = ids.length ? emptyCount / ids.length * 100 : null; break;
    case 16: value = ids.length ? filled.length / ids.length * 100 : null; break;
    case 19: value = ids.length ? checked / ids.length * 100 : null; break;
    case 20: value = ids.length ? unchecked / ids.length * 100 : null; break;
    default: {
      if (!filled.length) break;
      if (dates.has(calculation)) {
        if (filled.some((v) => !Number.isFinite(v?.start))) throw new ToolError('VERSION_CONFLICT', 'تاریخ Rollup معتبر نیست.');
        const starts = filled.map((v) => v.start);
        const min = Math.min(...starts), max = Math.max(...starts);
        const start = calculation === 9 ? max : min;
        value = { start, ...(calculation === 10 ? { end: max } : {}),
          includeTime: calculation === 10 ? filled.some((v) => v.includeTime) : Boolean(filled.findLast((v) => v.start === start)?.includeTime) };
        break;
      }
      if (filled.some((v) => typeof v !== 'number' || !Number.isFinite(v))) {
        throw new ToolError('VERSION_CONFLICT', 'مقدار عددی Rollup معتبر نیست.');
      }
      if (calculation === 0) value = arithmeticMean(filled);
      if (calculation === 1) value = Math.max(...filled);
      if (calculation === 2) {
        const sorted = [...filled].sort((a, b) => a - b), mid = Math.floor(sorted.length / 2);
        value = sorted.length % 2 ? sorted[mid] : midpoint(sorted[mid - 1], sorted[mid]);
      }
      if (calculation === 3) value = Math.min(...filled);
      if (calculation === 4) value = arithmeticSum(filled);
      if (calculation === 11) value = Math.max(...filled) - Math.min(...filled);
      if (calculation === 12) {
        const frequencies = new Map();
        for (const n of filled) {
          const rounded = Math.round(n * 100) / 100;
          frequencies.set(rounded, (frequencies.get(rounded) ?? 0) + 1);
        }
        let max = 0;
        for (const [n, count] of frequencies) if (count > max) { max = count; value = n; }
      }
    }
  }
  if (typeof value === 'number' && !Number.isFinite(value)) throw new ToolError('VALIDATION_ERROR', 'نتیجه عددی Rollup خارج از محدوده است.');
  return { value, related_count: ids.length, target_database_id: targetId };
}
