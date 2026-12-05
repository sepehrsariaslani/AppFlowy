/** Normalize decimal digits only; don't reinterpret punctuation or the calendar. */
export function normalizeDecimalDigits(value: string): string {
  return value
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660));
}

/** Normalize Persian and Arabic-Indic numeric input without using floating-point conversion. */
export function normalizeNumericInput(value: string): string {
  return normalizeDecimalDigits(value)
    .replace(/٫/g, '.')
    .replace(/٬/g, '')
    .replace(/−/g, '-');
}

/** Only presentation changes: no rounding, numeric conversion, or stored data mutation. */
export function localizeNumberDigits(value: string, locale: string): string {
  if (!/^fa(?:-|$)/i.test(locale)) return value;
  return value.replace(/[0-9]/g, (digit) => String.fromCharCode(0x06f0 + Number(digit)));
}
