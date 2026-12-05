import { partitionNativeSubgroups, readNativeSubgroupSettings } from '../native-subgroups';

const rows = ['a', 'b', 'c', 'd'].map((id) => ({ id }));
const select = {
  kind: 'multiSelect' as const,
  options: [
    { id: 'to-do', name: 'کار' },
    { id: 'review', name: 'کار' },
    { id: 'done', name: 'انجام‌شده' },
  ],
};

it('accepts only the supported native version and boolean hide setting', () => {
  expect(readNativeSubgroupSettings({ databaseSubgroupV1: { version: 1, fieldId: 'status', hideEmpty: true } }))
    .toEqual({ fieldId: 'status', hideEmpty: true });
  expect(readNativeSubgroupSettings({ databaseSubgroupV1: { version: 2, fieldId: 'status' } })).toBeNull();
  expect(readNativeSubgroupSettings({ databaseSubgroupV1: { version: 1, fieldId: 'status', hideEmpty: 'true' } })).toBeNull();
});

it('preserves view order and matches multiple options without inventing unavailable values', () => {
  const values = new Map<string, readonly string[] | null>([
    ['a', ['review', 'to-do', 'review', 'deleted']],
    ['b', null],
    ['c', ['review']],
    ['outside', ['done']],
  ]);
  const sections = partitionNativeSubgroups([...rows, rows[0]], select, values, true);

  expect(sections.map(({ id, rows }) => [id, rows.map((row) => row.id)])).toEqual([
    ['option:to-do', ['a']],
    ['option:review', ['a', 'c']],
    ['empty', ['b']],
    ['unknown', ['a', 'd']],
  ]);
  expect(sections[0].label).toBe(sections[1].label);
});

it('keeps configured empty sections only when requested and handles checkbox and invalid single-select values', () => {
  const selected = new Map([['a', ['to-do', 'review']]]);
  const singles = partitionNativeSubgroups(rows.slice(0, 1), { ...select, kind: 'singleSelect' }, selected, false);
  expect(singles.map(({ id, rows }) => [id, rows.length])).toEqual([
    ['option:to-do', 0], ['option:review', 0], ['option:done', 0], ['empty', 0], ['unknown', 1],
  ]);
  const values = new Map<string, boolean | null>([['a', true], ['b', false], ['c', null]]);
  const checks = partitionNativeSubgroups(rows, { kind: 'checkbox' }, values, true);
  expect(checks.map(({ id, rows }) => [id, rows.map((row) => row.id)])).toEqual([
    ['checked', ['a']], ['unchecked', ['b', 'c']], ['unknown', ['d']],
  ]);
});
