import { localizeNumberDigits, normalizeNumericInput } from '../persian-number';

it('converts only the display digits without rounding long integers', () => {
  expect(localizeNumberDigits('123456789012345678901234.567', 'fa-IR')).toBe('۱۲۳۴۵۶۷۸۹۰۱۲۳۴۵۶۷۸۹۰۱۲۳۴.۵۶۷');
  expect(localizeNumberDigits('123.5', 'en-US')).toBe('123.5');
});

it('normalizes Persian and Arabic digits and separators without losing precision', () => {
  expect(normalizeNumericInput('−۱٬۲۳۴٫۵۶')).toBe('-1234.56');
  expect(normalizeNumericInput('١٢٣٤٥٦٧٨٩')).toBe('123456789');
});
