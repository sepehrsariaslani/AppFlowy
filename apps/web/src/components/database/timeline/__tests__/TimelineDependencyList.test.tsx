import { fireEvent, render, screen, within } from '@testing-library/react';

import { buildDependencyGraph } from '../scale/dependencies';
import { TimelineDependencyList, visibleTimelineDependencies } from '../TimelineDependencyList';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, values?: { title?: string }) => values?.title ? `${key}: ${values.title}` : key,
    i18n: { dir: () => 'rtl', resolvedLanguage: 'fa' },
  }),
}));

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
]));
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
  const repeated = Array.from({ length: 22 }, (_, order) => ({
    ...entries[0], fromTitle: `کار ${order}`, key: `edge:${order}`,
  }));

  render(<TimelineDependencyList entries={repeated} conflictKeys={new Set()} />);
  openList();
  const dialog = screen.getByRole('dialog');

  expect(within(dialog).getAllByRole('listitem')).toHaveLength(20);
  fireEvent.click(within(dialog).getByRole('button', { name: 'timeline.dependencyList.more' }));
  expect(within(dialog).getAllByRole('listitem')).toHaveLength(22);
});
