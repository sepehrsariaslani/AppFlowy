import '@testing-library/jest-dom';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';

import type { View } from '@/application/types';
import { filterAndSortLibrary, LibraryCatalog, type LibraryItem } from '../LibraryCatalog';

const mockTranslate = (key: string) => key;
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: mockTranslate, i18n: { language: 'fa', resolvedLanguage: 'fa' } }),
}));
jest.mock('@/components/_shared/view-icon/PageIcon', () => () => <span aria-hidden>▦</span>);
jest.mock('@/components/database/components/field/FieldTypeIcon', () => ({ FieldTypeIcon: () => null }));


function item(id: string, name: string, owner = '', edited = '2026-12-22T12:00:00Z'): LibraryItem {
  return {
    databaseId: id, viewId: `view-${id}`, viewIds: [`view-${id}`],
    view: { name, last_edited_time: edited, extra: {
      hambaft_library: { version: 1, owner, status: 'فعال', description: 'شرح', properties: [{ id: 'p', name: 'نوع', value: 'نمونه' }] },
    } } as View,
  };
}
const items = [item('1', 'کتاب', 'مریم'), item('2', 'صفحات', 'علی', '2026-12-20T12:00:00Z')];

function Catalog({ onOpen = jest.fn() }: { onOpen?: (id: string) => void }) {
  const [query, setQuery] = useState('');
  return <LibraryCatalog items={items} query={query} onQueryChange={setQuery} onOpen={onOpen} renderDetails={(item) => <button>details {item.databaseId}</button>} />;
}

it('searches normalized titles and metadata and keeps missing values last when sorting', () => {
  expect(filterAndSortLibrary(items, 'كتاب', null, 'fa-IR')).toEqual([items[0]]);
  expect(filterAndSortLibrary(items, 'نمونه', null, 'fa-IR')).toHaveLength(2);
  const missing = { ...items[0], view: { ...items[0].view, extra: null } };
  expect(filterAndSortLibrary([missing, items[1]], '', { column: 'owner', direction: 'descending' }, 'fa-IR'))
    .toEqual([items[1], missing]);
  expect(filterAndSortLibrary(items, '', { column: 'lastEdited', direction: 'ascending' }, 'fa-IR'))
    .toEqual([items[1], items[0]]);
});

it('uses the grid and list surfaces, sorts headers, and opens the real view id', () => {
  const onOpen = jest.fn();
  render(<Catalog onOpen={onOpen} />);
  const table = screen.getByRole('table');
  expect(within(table).getAllByRole('row')).toHaveLength(3);
  const owner = within(table).getByRole('columnheader', { name: 'databaseLibrary.owner' });
  fireEvent.click(within(owner).getByRole('button'));
  expect(owner).toHaveAttribute('aria-sort', 'ascending');
  fireEvent.click(within(owner).getByRole('button'));
  expect(owner).toHaveAttribute('aria-sort', 'descending');
  fireEvent.click(screen.getByRole('button', { name: 'databaseLibrary.listView' }));
  expect(screen.queryByRole('table')).not.toBeInTheDocument();
  expect(screen.getAllByRole('listitem')).toHaveLength(2);
  fireEvent.click(screen.getByRole('button', { name: 'کتاب' }));
  expect(onOpen).toHaveBeenCalledWith('view-1');
  expect(screen.getByRole('button', { name: 'details 1' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'databaseLibrary.gridView' }));
  expect(screen.getByRole('table')).toBeInTheDocument();
});

it('shows a recoverable empty search state', () => {
  render(<Catalog />);
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'ناموجود' } });
  expect(screen.getByText('databaseLibrary.noResults')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'databaseLibrary.clearSearch' }));
  expect(screen.getByRole('table')).toBeInTheDocument();
});
