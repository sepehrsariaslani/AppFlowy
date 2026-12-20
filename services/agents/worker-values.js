const sensitive = /(?:password|passwd|secret|token|authorization|cookie|api.?key|credential)/i;
// Cloud row cells use display names, while writes use field IDs.
export function workerRowCells(row, fieldKeys) {
  if (!row || typeof row !== 'object' || !row.cells || typeof row.cells !== 'object') return row;
  const cells = {};
  for (const [id, key] of fieldKeys) {
    if (Object.hasOwn(row.cells, id)) cells[id] = row.cells[id];
    else if (Object.hasOwn(row.cells, key)) cells[id] = row.cells[key];
  }
  return { ...row, cells };
}
export function redactWorkerValue(value, secrets=[], depth=0) {
  if (depth>12) return '[redacted]';
  if (typeof value === 'string') {
    let result=value;
    for (const secret of secrets.filter(s => typeof s === 'string' && s.length >= 4).sort((a,b)=>b.length-a.length))
      result=result.split(secret).join('[redacted]');
    return result;
  }
  if (Array.isArray(value)) return value.slice(0,1000).map(v => redactWorkerValue(v,secrets,depth+1));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).slice(0,1000)
    .map(([key,v]) => [key,sensitive.test(key) ? '[redacted]' : redactWorkerValue(v,secrets,depth+1)]));
  return value;
}
