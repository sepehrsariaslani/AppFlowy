import { normalizeDatabaseSearchText } from '@/application/database-yjs/search-normalization';

/** Search already disclosed field names; never rewrite or re-fetch a field. */
export function filterRollupTargetFields<T extends { name: string }>(fields: readonly T[], query: string): readonly T[] {
  const match = normalizeDatabaseSearchText(query.trim());

  return match ? fields.filter(({ name }) => normalizeDatabaseSearchText(name).includes(match)) : fields;
}
