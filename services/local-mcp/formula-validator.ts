// The same parser and type checker used by the web editor validate MCP formulas.
import { parseFormula } from '../../apps/web/src/application/database-yjs/fields/formula/parser';
import { inferFormulaType } from '../../apps/web/src/application/database-yjs/fields/formula/checker';
import { FormulaError } from '../../apps/web/src/application/database-yjs/fields/formula/errors';
import type { FormulaType } from '../../apps/web/src/application/database-yjs/fields/formula/values';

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
          const nested = field.options?.expression;
          if (typeof nested !== 'string' || !nested.trim()) throw new FormulaError('Empty formula: ' + ref, position);
          visiting.add(field.id);
          try { return check(nested); } finally { visiting.delete(field.id); }
        }
        default: throw new FormulaError('Unsupported property: ' + ref, position);
      }
    },
  });
  return check(expression);
}
