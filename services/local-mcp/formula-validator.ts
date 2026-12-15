// The same parser and type checker used by the web editor validate MCP formulas.
import { parseFormula } from '../../apps/web/src/application/database-yjs/fields/formula/parser';
import { inferFormulaType } from '../../apps/web/src/application/database-yjs/fields/formula/checker';
import { FormulaError } from '../../apps/web/src/application/database-yjs/fields/formula/errors';
import type { FormulaType } from '../../apps/web/src/application/database-yjs/fields/formula/values';
import { collectPropRefs } from '../../apps/web/src/application/database-yjs/fields/formula/ast';
import { evaluateFormula } from '../../apps/web/src/application/database-yjs/fields/formula/evaluator';
import { FORMULA_FUNCTIONS } from '../../apps/web/src/application/database-yjs/fields/formula/functions';
import { EMPTY, bool, date, list, num, text } from '../../apps/web/src/application/database-yjs/fields/formula/values';
import type { FormulaValue } from '../../apps/web/src/application/database-yjs/fields/formula/values';
import { FormulaEvaluationBudget } from '../../apps/web/src/application/database-yjs/fields/formula/budget';
export { arithmeticSum, arithmeticMean, midpoint } from '../../apps/web/src/application/database-yjs/fields/number/finite-aggregates';

interface Field {
  id: string;
  name: string;
  type: number;
  options?: Record<string, unknown>;
}

export function validateFormula(expression: string, fields: Field[]): FormulaType {
  if (!expression.trim() || expression.length > 4000) throw new Error('فرمول خالی یا بیش از اندازه بلند است.');
  const byId = new Map(fields.map((field) => [field.id, field]));
  const byName = new Map<string, Field>();
  for (const field of fields) if (!byName.has(field.name)) byName.set(field.name, field);
  const visiting = new Set<string>();
  const resolved = new Map<string, FormulaType>();
  const check = (source: string): FormulaType => inferFormulaType(parseFormula(source), {
    getPropType(ref, position) {
      const field = byId.get(ref) ?? byName.get(ref);
      if (!field) throw new FormulaError('Unknown property: ' + ref, position);
      switch (field.type) {
        case 0: case 6: case 11: case 12: return 'text';
        case 1: case 7: case 13: return 'number';
        case 2: case 8: case 9: return 'date';
        case 5: return 'boolean';
        case 3: return 'text';
        case 4: case 10: case 14: case 15: case 17: case 18: return { list: 'text' };
        case 16: {
          const calculation = Number(field.options?.calculation_type);
          const display = Number(field.options?.show_as ?? 0);
          if (display === 1 || display === 2) return { list: 'text' };
          if ([8, 9, 10].includes(calculation)) return 'date';
          if ([0, 1, 2, 3, 4, 5, 6, 7, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21].includes(calculation)) return 'number';
          throw new FormulaError('Unknown rollup type: ' + ref, position);
        }
        case 19: {
          if (visiting.has(field.id) || visiting.size >= 15) throw new FormulaError('Circular formula reference: ' + ref, position);
          const cached = resolved.get(field.id);
          if (cached !== undefined) return cached;
          const nested = field.options?.expression;
          if (typeof nested !== 'string' || !nested.trim()) throw new FormulaError('Empty formula: ' + ref, position);
          visiting.add(field.id);
          try {
            const type = check(nested);
            resolved.set(field.id, type);
            return type;
          } finally { visiting.delete(field.id); }
        }
        default: throw new FormulaError('Unsupported property: ' + ref, position);
      }
    },
  });
  return check(expression);
}

function resolveField(ref: string, fields: Field[]): Field {
  const byId = fields.find((field) => field.id === ref);
  if (byId) return byId;
  const matches = fields.filter((field) => field.name === ref);
  if (matches.length !== 1) throw new Error('ارجاع فیلد نامشخص یا تکراری است.');
  return matches[0];
}

export function formulaDependencies(expression: string, fields: Field[]): string[] {
  validateFormula(expression, fields);
  return [...new Set(collectPropRefs(parseFormula(expression)).map((ref) => resolveField(ref, fields).id))];
}

export function formulaFunctions() {
  return FORMULA_FUNCTIONS.map(({ name, category, signature }) => ({ name, category, signature }));
}

export function previewFormula(expression: string, fields: Field[], values: Record<string, unknown>, now?: number, rowId?: string) {
  const resultType = validateFormula(expression, fields);
  const dependencies = formulaDependencies(expression, fields);
  const visiting = new Set<string>();
  const budget = new FormulaEvaluationBudget();
  const timestamp = now ?? Date.now();
  const evaluate = (source: string): FormulaValue => evaluateFormula(parseFormula(source), {
    now: () => timestamp, rowId, budget,
    getProp(ref) {
      const field = resolveField(ref, fields);
      if (field.type === 19) {
        const nested = field.options?.expression;
        if (typeof nested !== 'string' || visiting.has(field.id) || visiting.size >= 15) throw new Error('ارجاع فرمول چرخه‌ای یا نامعتبر است.');
        visiting.add(field.id);
        try { return evaluate(nested); } finally { visiting.delete(field.id); }
      }
      const value = values[field.id];
      if (field.type === 16) {
        const calculation = Number(field.options?.calculation_type);
        if (Number(field.options?.show_as ?? 0) !== 0 || ![0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 19, 20].includes(calculation)) {
          throw new Error('نوع Rollup در محاسبه فرمول پشتیبانی نمی‌شود.');
        }
        if (value == null) return EMPTY;
        if ([8, 9, 10].includes(calculation) && typeof value === 'object') {
          const d = value as { start?: unknown; end?: unknown; includeTime?: unknown };
          if (typeof d.start === 'number' && Number.isFinite(d.start) && typeof d.includeTime === 'boolean' &&
              (d.end === undefined || typeof d.end === 'number' && Number.isFinite(d.end))) {
            return date({ start: d.start, end: d.end as number | undefined, includeTime: d.includeTime });
          }
          throw new Error('تاریخ Rollup معتبر نیست.');
        }
        if (typeof value === 'number' && Number.isFinite(value)) return num(value);
        throw new Error('مقدار Rollup معتبر نیست.');
      }
      if (field.type === 3 && (value == null || typeof value === 'string')) return text(value ?? '');
      if ([4, 10].includes(field.type)) {
        if (value == null) return list([]);
        if (Array.isArray(value) && value.every((item) => typeof item === 'string')) return list(value.map(text));
        throw new Error('مقدار فهرست فیلد معتبر نیست.');
      }
      if (![0, 1, 2, 5, 6].includes(field.type)) throw new Error('نوع فیلد در پیش‌نمایش محاسبه پشتیبانی نمی‌شود.');
      if (value === undefined || value === null) return field.type === 0 || field.type === 6 ? text('') : field.type === 5 ? bool(false) : EMPTY;
      if ((field.type === 0 || field.type === 6) && typeof value === 'string') return text(value);
      if (field.type === 1 && typeof value === 'number' && Number.isFinite(value)) return num(value);
      if (field.type === 5 && typeof value === 'boolean') return bool(value);
      if (field.type === 2 && typeof value === 'string' && Number.isFinite(Date.parse(value))) {
        return date({ start: Date.parse(value), includeTime: value.includes('T') });
      }
      if (field.type === 2 && typeof value === 'object' && value !== null) {
        const d = value as { start?: unknown; end?: unknown; includeTime?: unknown };
        if (typeof d.start === 'number' && Number.isFinite(d.start) && typeof d.includeTime === 'boolean' &&
            (d.end === undefined || typeof d.end === 'number' && Number.isFinite(d.end))) {
          return date({ start: d.start, end: d.end as number | undefined, includeTime: d.includeTime });
        }
      }
      throw new Error('مقدار فیلد با نوع آن سازگار نیست.');
    },
  });
  return { result_type: resultType, dependencies, value: evaluate(expression) };
}
