import { NumberFormat } from '@/application/database-yjs/fields/number/number.type';
import { parseDesktopNumberValue } from '@/application/database-yjs/fields/number/parse';

/** Only accept a full number; bulk input must never partially parse or silently clear. */
export function parseGridBulkNumber(input: string): string | null {
  const normalized = input.trim()
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/٫/g, '.')
    .replace(/^([+-]?)\./, (_match, sign: string) => sign + '0.')
    .replace('E', 'e');

  if (normalized.length > 128 ||
      !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/.test(normalized) ||
      !Number.isFinite(Number(normalized))) return null;

  return parseDesktopNumberValue(normalized.replace(/^\+/, ''), NumberFormat.Num) || null;
}
