import { buildNativeBoardLanes, partitionNativeSubgroups, readNativeSubgroupSettings } from '../native-subgroups';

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

it('aligns secondary lanes across visible columns and counts each task once per lane', () => {
  const [a, b, c, d] = rows;
  const values = new Map<string, readonly string[] | null>([
    ['a', ['review', 'to-do', 'to-do']],
    ['b', ['to-do']],
    ['c', ['done']],
  ]);
  const groupResult = new Map([
    ['backlog', [b, a, a]],
    ['in-progress', [d, a]],
    ['hidden', [c]],
  ]);

  const lanes = buildNativeBoardLanes({
    visibleColumnIds: ['in-progress', 'backlog'],
    groupResult,
    field: select,
    values,
    hideEmpty: true,
  });

  expect(lanes.map(({ id, uniqueCount }) => [id, uniqueCount])).toEqual([
    ['option:to-do', 2],
    ['option:review', 1],
    ['unknown', 1],
  ]);
  expect([...lanes[0].rowsByColumn]).toEqual([['in-progress', [a]], ['backlog', [b, a]]]);
  expect([...lanes[1].rowsByColumn]).toEqual([['in-progress', [a]], ['backlog', [a]]]);
  expect([...lanes[2].rowsByColumn]).toEqual([['in-progress', [d]]]);
});

it('keeps configured empty lanes when requested but never creates a false unknown lane', () => {
  const values = new Map<string, boolean | null>([['a', null], ['b', true]]);
  const lanes = buildNativeBoardLanes({
    visibleColumnIds: ['one', 'empty'],
    groupResult: new Map([['one', rows.slice(0, 1)]]),
    field: { kind: 'checkbox' },
    values,
    hideEmpty: false,
  });

  expect(lanes.map(({ id, uniqueCount }) => [id, uniqueCount])).toEqual([
    ['checked', 0],
    ['unchecked', 1],
  ]);
  expect(lanes[0].rowsByColumn.size).toBe(0);
  expect(lanes[1].rowsByColumn.get('one')).toEqual([rows[0]]);
});
