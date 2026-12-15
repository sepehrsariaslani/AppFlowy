import { isUuid } from './oauth.js';
import { ToolError } from './tool-query.js';
import { readNativeDatabase, describeNativeFields } from './native-database.js';
import { readNativeRelationIds, readNativeRow, readNativeScalarValues, readNativeGroupIds } from './native-row.js';

// Resolve relation titles with the same permissions used to read ordinary rows.
// The shared budget bounds nested formula and rollup reads.
export async function readNativeFormulaValues(context, row, fields, authorizeDatabase, budget = { remaining: 50 }) {
  const values = readNativeScalarValues(row, fields.filter((f) => [0, 1, 2, 5, 6].includes(f.type)));
  for (const field of fields) {
    if ([3, 4].includes(field.type)) {
      let content = field.options?.content;
      try { if (typeof content === 'string') content = JSON.parse(content); } catch { /* rejected below */ }
      if (!Array.isArray(content?.options)) throw new ToolError('VERSION_CONFLICT', 'گزینه‌های فیلد معتبر نیستند.');
      const ids = readNativeGroupIds(row, field, content.options).filter((id) => id !== field.id);
      const names = ids.map((id) => content.options.find((item) => item.id === id)?.name ?? '');
      values[field.id] = field.type === 3 ? names[0] ?? '' : names;
    } else if (field.type === 10) {
      const ids = readNativeRelationIds(row, field.id);
      if (!ids.length) { values[field.id] = []; continue; }
      const targetId = field.options?.database_id;
      if (!isUuid(targetId)) throw new ToolError('VALIDATION_ERROR', 'پایگاه مقصد ارتباط معتبر نیست.');
      if (ids.length > budget.remaining) throw new ToolError('LIMIT_EXCEEDED', 'تعداد ردیف‌های مرتبط بیش از حد مجاز است.');
      budget.remaining -= ids.length;
      const { cloud, token, workspaceId } = context;
      await authorizeDatabase(cloud, token, '/api/workspace/' + workspaceId, targetId);
      const target = await readNativeDatabase({ cloud, token, workspaceId, databaseId: targetId });
      let primary;
      try { primary = describeNativeFields(target).find((f) => f.is_primary && f.type === 0); }
      finally { target.doc.destroy(); }
      if (!primary) throw new ToolError('UNSUPPORTED_CAPABILITY', 'فیلد عنوان پایگاه مقصد پیدا نشد.');
      const refs = await cloud('/api/workspace/' + workspaceId + '/database/' + targetId + '/row', token);
      if (!Array.isArray(refs)) throw new ToolError('UPSTREAM_ERROR', 'فهرست ردیف‌های مرتبط معتبر نیست.', true);
      const visible = new Set(refs.map((ref) => ref.id));
      const names = [];
      for (const id of ids) {
        if (!isUuid(id) || !visible.has(id)) continue;
        const related = await readNativeRow({ cloud, token, workspaceId, databaseId: targetId, rowId: id });
        try { names.push(readNativeScalarValues(related, [primary])[primary.id] ?? ''); }
        finally { related.doc.destroy(); }
      }
      values[field.id] = names;
    } else if (![0, 1, 2, 5, 6, 16, 19].includes(field.type)) {
      throw new ToolError('UNSUPPORTED_CAPABILITY', 'نوع فیلد برای ارزیابی فرمول پشتیبانی نمی‌شود.');
    }
  }
  return values;
}
