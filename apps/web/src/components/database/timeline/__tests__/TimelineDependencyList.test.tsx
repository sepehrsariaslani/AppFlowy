import { act, fireEvent, render, screen, within } from '@testing-library/react';

import { TimelineDependencyType } from '@/application/database-yjs/database.type';

import { buildDependencyGraph } from '../scale/dependencies';
import { TimelineDependencyList, visibleTimelineDependencies } from '../TimelineDependencyList';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, values?: { title?: string; shown?: string; total?: string }) =>
      values?.title ? `${key}: ${values.title}` : values?.shown ? `${key}: ${values.shown}/${values.total}` : key,
    i18n: { dir: () => 'rtl', resolvedLanguage: 'fa' },
  }),
}));

const mockCopyText = jest.fn();
jest.mock('@/utils/copy', () => ({ copyTextToClipboard: (text: string) => mockCopyText(text) }));

const start = new Date(2026, 11, 5);
const rows = [
  { rowId: 'design', title: 'طراحی‌کار', start },
  { rowId: 'review', title: 'بازبینی', start },
  { rowId: 'publish', title: 'انتشار', start },
  { rowId: 'hidden', title: 'کار پنهان', start },
  { rowId: 'undated', title: 'کار بدون موعد', start: null },
];
const ids = rows.map(({ rowId }) => rowId);
const web = buildDependencyGraph(ids, new Map([
  ['review', ['design', 'design', 'hidden', 'undated']],
]), { links: { 'design:review': { type: TimelineDependencyType.StartToStart, lag: 2 } } });
const native = buildDependencyGraph(ids, new Map([
  ['review', ['design']],
  ['publish', ['review']],
]));
const visible = new Set(['design', 'review', 'publish', 'undated']);
const entries = visibleTimelineDependencies(rows, visible, web, native);

const openList = () => fireEvent.click(screen.getByRole('button', { name: 'timeline.dependencyList.title' }));

it('lists only distinct links between visible dated rows and retains the Web source on overlap', () => {
  expect(entries.map(({ from, to, source }) => [from, to, source])).toEqual([
    ['design', 'review', 'web'], ['review', 'publish', 'native'],
  ]);
  expect(visibleTimelineDependencies(rows, new Set(['design']), web, native)).toEqual([]);
});

it('opens the actual RTL dialog, finds Arabic spellings of Persian letters, and opens an exact task', () => {
  const onOpenTask = jest.fn();
  render(<TimelineDependencyList entries={entries} conflictKeys={new Set(['design:review'])} onOpenTask={onOpenTask} />);
  openList();
  const dialog = screen.getByRole('dialog');
  const search = within(dialog).getByRole('textbox', { name: 'timeline.dependencyList.search' });

  expect(dialog.getAttribute('dir')).toBe('rtl');
  expect(document.activeElement).toBe(search);
  expect(within(dialog).getByText('timeline.dependencyList.installed')).toBeTruthy();
  expect(within(dialog).getByText('timeline.dependencyList.conflict')).toBeTruthy();
  expect(within(dialog).queryByText('کار پنهان')).toBeNull();

  fireEvent.change(search, { target: { value: 'طراحي كار' } });
  expect(within(dialog).getAllByRole('listitem')).toHaveLength(1);
  fireEvent.click(within(dialog).getByRole('button', { name: 'timeline.dependencyList.openTask: بازبینی' }));
  expect(onOpenTask).toHaveBeenCalledWith('review');
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('copies only displayed dependency lines on an explicit click without task IDs or dates', async () => {
  mockCopyText.mockClear().mockResolvedValueOnce(undefined);
  render(<TimelineDependencyList entries={entries} conflictKeys={new Set(['design:review'])} />);
  openList();
  const dialog = within(screen.getByRole('dialog'));
  const search = dialog.getByRole('textbox');

  fireEvent.change(search, { target: { value: 'طراحي كار' } });
  expect(mockCopyText).not.toHaveBeenCalled();
  await act(async () => {
    fireEvent.click(dialog.getByRole('button', { name: 'timeline.dependencyList.copyDisplayed' }));
  });

  expect(mockCopyText).toHaveBeenCalledTimes(1);
  const copied = mockCopyText.mock.calls[0][0];
  expect(copied.split('\n')).toHaveLength(2);
  expect(copied).toContain('طراحی‌کار');
  expect(copied).toContain('بازبینی');
  expect(copied).toContain('timeline.dependencyList.conflict');
  expect(copied).not.toMatch(/hidden|design|publish|انتشار|کار پنهان|2026/);
  fireEvent.change(search, { target: { value: 'بدون نتیجه' } });
  expect(dialog.queryByRole('button', { name: 'timeline.dependencyList.copyDisplayed' })).toBeNull();
});

it('searches task names on just the selected side of a dependency', () => {
  render(<TimelineDependencyList entries={entries} conflictKeys={new Set()} />);
  openList();
  const dialog = within(screen.getByRole('dialog'));
  const search = dialog.getByRole('textbox');
  fireEvent.change(search, { target: { value: 'بازبینی' } });
  expect(dialog.getAllByRole('listitem')).toHaveLength(2);
  const scope = dialog.getByRole('combobox', { name: 'timeline.dependencyList.searchScope' });
  fireEvent.change(scope, { target: { value: 'predecessor' } });
  expect(dialog.getAllByRole('listitem')).toHaveLength(1);
  expect(dialog.getByText('انتشار')).toBeTruthy();
  fireEvent.change(scope, { target: { value: 'successor' } });
  expect(dialog.getAllByRole('listitem')).toHaveLength(1);
  expect(dialog.queryByText('انتشار')).toBeNull();
  fireEvent.click(dialog.getByRole('button', { name: 'timeline.dependencyList.clearFilters' }));
  expect(dialog.queryByRole('combobox', { name: 'timeline.dependencyList.searchScope' })).toBeNull();
  expect(dialog.getAllByRole('listitem')).toHaveLength(2);
});

it('keeps task titles read-only without a navigation callback and updates the empty result during search', () => {
  render(<TimelineDependencyList entries={entries} conflictKeys={new Set()} />);
  openList();
  const dialog = screen.getByRole('dialog');
  const search = within(dialog).getByRole('textbox');

  expect(within(dialog).queryByRole('button', { name: /timeline.dependencyList.openTask/ })).toBeNull();
  fireEvent.change(search, { target: { value: 'نام دیگر' } });
  expect(within(dialog).getByRole('status').textContent).toBe('timeline.dependencyList.empty');
});

it('pages the search results rather than mounting all their task controls', () => {
  const repeated = Array.from({ length: 42 }, (_, order) => ({
    ...entries[0], fromTitle: `کار ${order}`, key: `edge:${order}`,
  }));

  render(<TimelineDependencyList entries={repeated} conflictKeys={new Set()} />);
  openList();
  const dialog = screen.getByRole('dialog');

  const list = within(dialog);
  const more = () => list.getByRole('button', { name: 'timeline.dependencyList.more' });

  expect(list.getAllByRole('listitem')).toHaveLength(20);
  expect(list.getByRole('status').textContent).toBe('timeline.dependencyList.shownCount: ۲۰/۴۲');
  more().focus();
  fireEvent.click(more());
  expect(list.getAllByRole('listitem')).toHaveLength(40);
  expect(document.activeElement).toBe(list.getAllByRole('listitem')[20]);
  expect(list.getByRole('status').textContent).toBe('timeline.dependencyList.shownCount: ۴۰/۴۲');
  more().focus();
  fireEvent.click(more());
  expect(list.getAllByRole('listitem')).toHaveLength(42);
  expect(document.activeElement).toBe(list.getAllByRole('listitem')[40]);
  expect(list.getByRole('status').textContent).toBe('timeline.dependencyList.shownCount: ۴۲/۴۲');
  expect(list.queryByRole('button', { name: 'timeline.dependencyList.more' })).toBeNull();
});

it('filters visible conflicts locally, combines the filter with search, and resets on reopening', () => {
  render(<TimelineDependencyList entries={entries} conflictKeys={new Set(['design:review', 'hidden:other'])} />);
  openList();
  const dialog = screen.getByRole('dialog');
  const toggle = within(dialog).getByRole('switch', { name: 'timeline.dependencyList.onlyConflicts' });
  const search = within(dialog).getByRole('textbox');

  expect(toggle.getAttribute('aria-checked')).toBe('false');
  expect(within(dialog).getAllByRole('listitem')).toHaveLength(2);
  fireEvent.click(toggle);
  expect(toggle.getAttribute('aria-checked')).toBe('true');
  expect(within(dialog).getAllByRole('listitem')).toHaveLength(1);
  expect(within(dialog).getByText('بازبینی')).toBeTruthy();
  expect(within(dialog).queryByText('انتشار')).toBeNull();

  fireEvent.change(search, { target: { value: 'انتشار' } });
  expect(within(dialog).getByRole('status').textContent).toBe('timeline.dependencyList.noMatchingConflicts');
  fireEvent.click(toggle);
  expect(within(dialog).getAllByRole('listitem')).toHaveLength(1);
  expect(within(dialog).getByText('انتشار')).toBeTruthy();

  fireEvent.click(toggle);
  fireEvent.keyDown(search, { key: 'Escape' });
  expect(screen.queryByRole('dialog')).toBeNull();
  openList();
  const reopened = screen.getByRole('dialog');
  expect(within(reopened).getByRole('switch').getAttribute('aria-checked')).toBe('false');
  expect(within(reopened).getAllByRole('listitem')).toHaveLength(2);
});

it('reviews the recorded dependency type and lag while filtering only visible conflicts', () => {
  render(<TimelineDependencyList entries={entries} conflictKeys={new Set(['design:review'])} />);
  openList();
  const dialog = within(screen.getByRole('dialog'));
  const select = dialog.getByRole('combobox', { name: 'timeline.link.type' });

  fireEvent.change(select, { target: { value: String(TimelineDependencyType.StartToStart) } });
  let card = within(dialog.getByRole('listitem'));

  expect(card.getByText('timeline.link.startToStart')).toBeTruthy();
  expect(card.getByText('+۲')).toBeTruthy();
  expect(card.getByText('timeline.dependencyList.conflict')).toBeTruthy();
  expect(card.queryByText('انتشار')).toBeNull();

  fireEvent.change(select, { target: { value: String(TimelineDependencyType.FinishToStart) } });
  card = within(dialog.getByRole('listitem'));
  expect(card.getByText('timeline.link.finishToStart')).toBeTruthy();
  expect(card.getByText('انتشار')).toBeTruthy();
  expect(card.queryByText('+۲')).toBeNull();

  fireEvent.click(dialog.getByRole('switch'));
  expect(dialog.getByRole('status').textContent).toBe('timeline.dependencyList.noMatchingConflicts');
});

it('filters visible earlier, later and no-offset links without changing stored data', () => {
  const earlier = { ...entries[0], key: 'earlier', link: { ...entries[0].link, lag: -3 } };
  render(<TimelineDependencyList entries={[...entries, earlier]} conflictKeys={new Set(['earlier'])} />);
  openList();
  const dialog = within(screen.getByRole('dialog'));
  const offset = dialog.getByRole('combobox', { name: 'timeline.dependencyList.offset' });
  fireEvent.change(offset, { target: { value: 'earlier' } });
  expect(dialog.getAllByRole('listitem')).toHaveLength(1);
  expect(dialog.getByText(/۳/)).toBeTruthy();
  fireEvent.click(dialog.getByRole('switch'));
  expect(dialog.getAllByRole('listitem')).toHaveLength(1);
  fireEvent.change(offset, { target: { value: 'same' } });
  expect(dialog.queryAllByRole('listitem')).toHaveLength(0);
  fireEvent.click(dialog.getByRole('switch'));
  expect(dialog.getAllByRole('listitem')).toHaveLength(1);
  expect(dialog.getByText('انتشار')).toBeTruthy();
  fireEvent.change(offset, { target: { value: 'later' } });
  expect(dialog.getByText('+۲')).toBeTruthy();
  const search = dialog.getByRole('textbox', { name: 'timeline.dependencyList.search' }) as HTMLInputElement;
  const type = dialog.getByRole('combobox', { name: 'timeline.link.type' }) as HTMLSelectElement;
  fireEvent.change(search, { target: { value: 'انتشار' } });
  fireEvent.change(type, { target: { value: String(TimelineDependencyType.StartToStart) } });
  fireEvent.click(dialog.getByRole('switch'));
  fireEvent.click(dialog.getByRole('button', { name: 'timeline.dependencyList.clearFilters' }));
  expect(document.activeElement).toBe(search);
  expect(search.value).toBe('');
  expect(type.value).toBe('');
  expect((offset as HTMLSelectElement).value).toBe('all');
  expect(dialog.getByRole('switch').getAttribute('aria-checked')).toBe('false');
  expect(dialog.getAllByRole('listitem')).toHaveLength(3);
  expect(entries[0].link.lag).toBe(2);
  expect(earlier.link.lag).toBe(-3);
});

it('does not count off-screen conflicts and responds to current visible conflict data', () => {
  const { rerender } = render(
    <TimelineDependencyList entries={entries} conflictKeys={new Set(['hidden:other'])} />
  );
  openList();
  const dialog = screen.getByRole('dialog');

  fireEvent.click(within(dialog).getByRole('switch'));
  expect(within(dialog).getByRole('status').textContent).toBe('timeline.dependencyList.noVisibleConflicts');
  expect(within(dialog).queryAllByRole('listitem')).toHaveLength(0);
  rerender(<TimelineDependencyList entries={entries} conflictKeys={new Set(['review:publish'])} />);
  expect(within(dialog).getAllByRole('listitem')).toHaveLength(1);
  expect(within(dialog).getByText('انتشار')).toBeTruthy();
});

it('orders only the filtered visible items while retaining ties and unknown offsets', () => {
  const values = [5, -2, Number.NaN, 5, 0];
  const items = values.map((lag, index) => ({
    ...entries[0], fromTitle: index === 4 ? 'دیگر' : `نمونه ${index}`, toTitle: 'پایان',
    key: `edge:${index}`, link: { ...entries[0].link, lag },
  }));
  render(<TimelineDependencyList entries={items} conflictKeys={new Set(['edge:3'])} />);
  openList();
  const dialog = within(screen.getByRole('dialog'));
  const search = dialog.getByRole('textbox');
  const sort = dialog.getByRole('combobox', { name: 'timeline.dependencyList.sort' });
  const sequence = () => dialog.getAllByRole('listitem').map((item) => item.querySelector('dd')?.textContent);
  const names = (...indices: number[]) => indices.map((index) => `نمونه ${index}`);
  const changeSort = (value: string) => fireEvent.change(sort, { target: { value } });

  fireEvent.change(search, { target: { value: 'نمونه' } });
  changeSort('conflict');
  expect(sequence()).toEqual(names(3, 0, 1, 2));
  changeSort('lagAsc');
  expect(sequence()).toEqual(names(1, 0, 3, 2));
  changeSort('lagDesc');
  expect(sequence()).toEqual(names(0, 3, 1, 2));
  fireEvent.click(dialog.getByRole('button', { name: 'timeline.dependencyList.clearFilters' }));
  expect(sequence()).toEqual([...names(0, 1, 2, 3), 'دیگر']);
  expect(items.map(({ link }) => link.lag)).toEqual(values);
});

it('orders filtered dependency titles with Persian numeric names and keeps blanks last', () => {
  const items = [
    { ...entries[0], key: 'd:10', fromTitle: 'کار ۱۰', toTitle: 'مرحله ۲' },
    { ...entries[0], key: 'd:2', fromTitle: 'کار ۲', toTitle: 'مرحله ۱۲' },
    { ...entries[0], key: 'd:empty', fromTitle: '', toTitle: 'مرحله ۳' },
    { ...entries[0], key: 'd:hidden', fromTitle: 'کار ۱', toTitle: 'خارج' },
  ];
  render(<TimelineDependencyList entries={items} conflictKeys={new Set()} />);
  openList();
  const dialog = within(screen.getByRole('dialog'));
  const sort = dialog.getByRole('combobox', { name: 'timeline.dependencyList.sort' });
  const sequence = () => dialog.getAllByRole('listitem').map((item) => item.querySelectorAll('dd')[1]?.textContent);

  fireEvent.change(dialog.getByRole('textbox'), { target: { value: 'مرحله' } });
  fireEvent.change(sort, { target: { value: 'predecessor' } });
  expect(sequence()).toEqual(['مرحله ۱۲', 'مرحله ۲', 'مرحله ۳']);
  fireEvent.change(sort, { target: { value: 'successor' } });
  expect(sequence()).toEqual(['مرحله ۲', 'مرحله ۳', 'مرحله ۱۲']);
  expect(items.map(({ key }) => key)).toEqual(['d:10', 'd:2', 'd:empty', 'd:hidden']);
});

it('filters by displayed dependency source without losing the control when the view changes', () => {
  const { rerender } = render(<TimelineDependencyList entries={entries} conflictKeys={new Set()} />);
  openList();
  const dialog = within(screen.getByRole('dialog'));
  const source = dialog.getByRole('combobox', { name: 'timeline.dependencyList.sourceFilter' });

  fireEvent.change(dialog.getByRole('textbox'), { target: { value: 'بازبینی' } });
  fireEvent.change(source, { target: { value: 'native' } });
  expect(dialog.getAllByRole('listitem')).toHaveLength(1);
  expect(dialog.getByText('انتشار')).toBeTruthy();
  expect(dialog.queryByText('طراحی‌کار')).toBeNull();

  rerender(<TimelineDependencyList entries={entries.filter(({ source }) => source === 'web')} conflictKeys={new Set()} />);
  expect(dialog.getByRole('combobox', { name: 'timeline.dependencyList.sourceFilter' })).toBeTruthy();
  expect(dialog.queryByRole('listitem')).toBeNull();
  fireEvent.click(dialog.getByRole('button', { name: 'timeline.dependencyList.clearFilters' }));
  expect(dialog.getAllByRole('listitem')).toHaveLength(1);
  expect(dialog.queryByRole('combobox', { name: 'timeline.dependencyList.sourceFilter' })).toBeNull();
});

it('collapses the filtered dependency list without clearing the search or copying hidden results', async () => {
  mockCopyText.mockClear().mockResolvedValueOnce(undefined);
  const repeated = Array.from({ length: 22 }, (_, order) => ({
    ...entries[0], fromTitle: order === 21 ? 'متن دیگر' : `کار مرتبط ${order}`, key: `edge:${order}`,
  }));

  render(<TimelineDependencyList entries={repeated} conflictKeys={new Set()} />);
  openList();
  const dialog = within(screen.getByRole('dialog'));
  const search = dialog.getByRole('textbox') as HTMLInputElement;

  fireEvent.change(search, { target: { value: 'کار مرتبط' } });
  fireEvent.click(dialog.getByRole('button', { name: 'timeline.dependencyList.more' }));
  expect(dialog.getAllByRole('listitem')).toHaveLength(21);
  const fewer = dialog.getByRole('button', { name: 'nativeTaskDependencies.fewerLinks' });

  fewer.focus();
  fireEvent.click(fewer);
  expect(search.value).toBe('کار مرتبط');
  expect(dialog.getAllByRole('listitem')).toHaveLength(20);
  expect(dialog.getByRole('status').textContent).toBe('timeline.dependencyList.shownCount: ۲۰/۲۱');
  expect(document.activeElement).toBe(dialog.getByRole('button', { name: 'timeline.dependencyList.more' }));
  await act(async () => {
    fireEvent.click(dialog.getByRole('button', { name: 'timeline.dependencyList.copyDisplayed' }));
  });
  const copied = mockCopyText.mock.calls[0][0];

  expect(copied.split('\n')).toHaveLength(21);
  expect(copied).not.toContain('کار مرتبط 20');
  expect(copied).not.toContain('متن دیگر');
});
