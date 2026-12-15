import { isUuid } from './oauth.js';
import { ToolError } from './tool-query.js';
import { readNativeRelationIds, readNativeRow, readNativeScalarValues } from './native-row.js';
import { describeNativeFields, readNativeDatabase } from './native-database.js';
import { arithmeticMean, arithmeticSum, midpoint } from './formula-validator.js';

// Calculated scalar rollups only. List, date, formula and nested rollup targets
// require the editor's typed display and dependency machinery.
export async function computeNativeRollup(context, fields, source, field, authorizeDatabase, budget = { remaining: 50 }) {
  const { cloud, token, workspaceId } = context;
  const option = field.options ?? {};
  const relation = fields.find((item) => item.id === option.relation_field_id && item.type === 10);
  const targetId = relation?.options?.database_id;
  const calculation = Number(option.calculation_type ?? 5);
  if (!isUuid(targetId) || !option.target_field_id) throw new ToolError('VALIDATION_ERROR', 'تنظیمات ارتباط Rollup معتبر نیست.');
  if (Number(option.show_as ?? 0) !== 0 || ![0, 1, 2, 3, 4, 5, 6, 7, 17].includes(calculation)) {
    throw new ToolError('UNSUPPORTED_CAPABILITY', 'این نوع محاسبه Rollup پشتیبانی نمی‌شود.');
  }
  await authorizeDatabase(cloud, token, '/api/workspace/' + workspaceId, targetId);
  const target = await readNativeDatabase({ cloud, token, workspaceId, databaseId: targetId });
  let targetField;
  try { targetField = describeNativeFields(target).find((item) => item.id === option.target_field_id); }
  finally { target.doc.destroy(); }
  if (!targetField) throw new ToolError('RESOURCE_NOT_FOUND', 'فیلد مقصد Rollup پیدا نشد.');
  if (![0, 1, 2, 5, 6].includes(targetField.type) ||
      calculation <= 4 && targetField.type !== 1 || calculation === 17 && ![0, 6].includes(targetField.type)) {
    throw new ToolError('UNSUPPORTED_CAPABILITY', 'نوع فیلد مقصد برای این محاسبه Rollup پشتیبانی نمی‌شود.');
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
  const values = [];
  for (const id of ids) {
    const row = await readNativeRow({ cloud, token, workspaceId, databaseId: targetId, rowId: id });
    try {
      const decoded = readNativeScalarValues(row, [targetField]);
      let value = decoded[targetField.id];
      if (targetField.type === 5 && row.row.get('cells').has(targetField.id) && value === undefined) value = false;
      if (targetField.type === 6 && typeof value === 'string') value = value.trim();
      values.push(value);
    } finally { row.doc.destroy(); }
  }
  const nonempty = (v) => v !== undefined && v !== null && (typeof v !== 'string' || v.trim() !== '');
  const filled = values.filter(nonempty);
  let value;
  if (calculation === 5) value = ids.length;
  else if (calculation === 6) value = ids.length - filled.length;
  else if (calculation === 7) value = filled.length;
  else if (calculation === 17) value = new Set(filled).size;
  else if (!filled.length) value = null;
  else {
    const numbers = filled;
    if (numbers.some((v) => typeof v !== 'number' || !Number.isFinite(v))) {
      throw new ToolError('VERSION_CONFLICT', 'مقدار عددی Rollup معتبر نیست.');
    }
    if (calculation === 0) value = arithmeticMean(numbers);
    if (calculation === 1) value = Math.max(...numbers);
    if (calculation === 2) {
      const sorted = [...numbers].sort((a, b) => a - b), mid = Math.floor(sorted.length / 2);
      value = sorted.length % 2 ? sorted[mid] : midpoint(sorted[mid - 1], sorted[mid]);
    }
    if (calculation === 3) value = Math.min(...numbers);
    if (calculation === 4) value = arithmeticSum(numbers);
    if (!Number.isFinite(value)) throw new ToolError('VALIDATION_ERROR', 'نتیجه عددی Rollup خارج از محدوده است.');
  }
  return { value, related_count: ids.length, target_database_id: targetId };
}
