// The editor calls list cardinality length(). Accept the common count() spelling
// at the MCP boundary and store the editor's spelling in the database.
export function normalizeFormulaInput(source) {
  if (typeof source !== 'string') return source;
  let result = '', i = 0;
  while (i < source.length) {
    const ch = source[i];
    if (ch === '"' || ch === "'") {
      const start = i++;
      while (i < source.length) {
        if (source[i] === '\\') { i += 2; continue; }
        if (source[i++] === ch) break;
      }
      result += source.slice(start, i);
    } else if (source.startsWith('/*', i)) {
      const end = source.indexOf('*/', i + 2);
      const next = end < 0 ? source.length : end + 2;
      result += source.slice(i, next); i = next;
    } else if (source.startsWith('count', i) && (i === 0 || !/[\p{L}\p{N}_]/u.test(source[i - 1])) &&
        /^count\s*\(/u.test(source.slice(i))) {
      result += 'length'; i += 5;
    } else { result += ch; i++; }
  }
  return result;
}
