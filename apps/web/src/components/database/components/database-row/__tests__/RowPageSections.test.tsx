import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';

import * as pageService from '@/application/services/domains/page';
import { RowPeekNavigationContext } from '@/components/database/row-peek/RowPeekNavigation';

import { RowPageSections } from '../RowPageSections';

const mockContext: Record<string, unknown> = {};
let mockRelatedSubtableSnapshot = '[]';
const mockView = {
  view_id: 'default-view',
  workspace_id: 'workspace',
  extra: {
    appflowy_row_page_layout_v1: {
      version: 1,
      structure: 'tabbed',
      groups: [{ id: 'group-one', name: 'گروه آزمایشی', fields: ['field-one'] }],
    },
  },
};

jest.mock('@/application/database-yjs', () => ({
  useDatabase: () => ({ get: (key: string) => (key === 'id' ? 'database-id' : undefined) }),
  useDatabaseContext: () => mockContext,
  usePrimaryFieldId: () => 'primary-field',
  usePropertiesSelector: () => ({
    properties: [
      { id: 'field-one', name: 'وضعیت' },
      { id: 'field-two', name: 'موعد' },
      { id: 'related-field', name: 'مشتری' },
    ],
    hiddenProperties: [],
  }),
  useDatabaseSelector: () => mockRelatedSubtableSnapshot,
  YjsDatabaseKey: { id: 'id' },
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, values?: Record<string, string>) =>
      [
        'grid.rowPage.linkedDatabaseTabOption',
        'grid.rowPage.pinPropertyOption',
        'grid.rowPage.detailPropertyOption',
        'grid.rowPage.moveFieldUp',
        'grid.rowPage.moveFieldDown',
        'grid.rowPage.removeTab',
        'grid.rowPage.tabPropertyOption',
      ].includes(key)
        ? `${key}:${values?.name}`
        : key,
  }),
}));

jest.mock('@/components/database/components/database-row/RowRelatedSubtables', () => ({
  __esModule: true,
  default: ({ fieldIds }: { fieldIds: string[] }) => fieldIds.length ? <div data-testid='inline-subtables'>{fieldIds.join(',')}</div> : null,
  RowRelatedSubtableTab: ({ rowId, fieldId }: { rowId: string; fieldId: string }) => (
    <div data-testid={`linked-tab-${fieldId}`}>{rowId}</div>
  ),
}));

it('places unassigned subtables after discussion and before the document', async () => {
  mockRelatedSubtableSnapshot = '["related-field"]';
  render(<RowPageSections rowId='row-one' properties='properties' discussion={<div data-testid='discussion'>discussion</div>} content={<div data-testid='document'>document</div>} />);
  const subtable = await screen.findByTestId('inline-subtables');

  expect(screen.getByTestId('discussion').compareDocumentPosition(subtable) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(subtable.compareDocumentPosition(screen.getByTestId('document')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

jest.mock('@/application/services/domains/page', () => ({ updateExtraIfUnchanged: jest.fn() }));

function Draft() {
  const [value, setValue] = useState('');

  return <input aria-label='draft' value={value} onChange={(event) => setValue(event.target.value)} />;
}

function setContext(overrides: Record<string, unknown> = {}) {
  Object.assign(mockContext, {
    readOnly: true,
    canWrite: false,
    dataSource: undefined,
    databaseDoc: { guid: 'database-id' },
    databasePageId: 'page-view',
    activeViewId: 'source-view',
    workspaceId: 'workspace',
    getViewIdFromDatabaseId: jest.fn().mockResolvedValue('default-view'),
    loadViewMeta: jest.fn().mockResolvedValue(mockView),
    updatePage: jest.fn(),
    eventEmitter: { on: jest.fn(), off: jest.fn() },
    ...overrides,
  });
}

beforeEach(() => {
  mockRelatedSubtableSnapshot = '[]';
  jest.mocked(pageService.updateExtraIfUnchanged).mockReset();
  setContext();
});

it('offers layout editing when the database has no resolved default view', async () => {
  let extra: Record<string, unknown> = {};
  const loadViewMeta = jest.fn().mockImplementation(async () => ({ ...mockView, view_id: 'page-view', extra }));

  jest.mocked(pageService.updateExtraIfUnchanged).mockImplementation(async (_workspaceId, _viewId, _expected, next) => {
    extra = next;
  });

  setContext({
    readOnly: false,
    canWrite: true,
    getViewIdFromDatabaseId: jest.fn().mockResolvedValue(null),
    loadViewMeta,
  });
  render(<RowPageSections rowId='row-one' properties='properties' discussion='discussion' content='content' />);

  fireEvent.click(await screen.findByRole('button', { name: 'grid.rowPage.customizeLayout' }));
  expect(await screen.findByRole('dialog')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'grid.rowPage.addTab' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'grid.rowPage.tabName' }), { target: { value: 'کالاها' } });
  fireEvent.click(screen.getByRole('button', { name: 'button.save' }));
  expect(await screen.findByRole('tab', { name: 'کالاها' })).toBeTruthy();
  expect(pageService.updateExtraIfUnchanged).toHaveBeenCalledWith('workspace', 'page-view', {}, expect.any(Object));
  expect(loadViewMeta).toHaveBeenCalledWith('page-view', undefined, { authoritative: true });
});

it('does not save layout when the destination view is locked', async () => {
  const loadViewMeta = jest.fn().mockResolvedValue({ ...mockView, is_locked: true });

  setContext({ readOnly: false, canWrite: true, loadViewMeta });
  render(<RowPageSections rowId='row-one' properties='properties' discussion='discussion' content='content' />);

  fireEvent.click(await screen.findByRole('button', { name: 'grid.rowPage.customizeLayout' }));
  fireEvent.click(screen.getByRole('button', { name: 'button.save' }));
  expect(await screen.findByRole('alert')).toBeTruthy();
  expect(pageService.updateExtraIfUnchanged).not.toHaveBeenCalled();
});

it('loads the shared tabbed layout and keeps the row document mounted across tabs', async () => {
  render(
    <RowPageSections
      rowId='row-one'
      properties={<span>property value</span>}
      discussion={<span>discussion</span>}
      content={<Draft />}
    />
  );

  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });

  await screen.findByRole('tab', { name: 'grid.rowPage.contentTab' });
  fireEvent.change(screen.getByLabelText('draft'), { target: { value: 'نوشته آزمایشی' } });
  fireEvent.click(screen.getByRole('tab', { name: 'grid.rowPage.propertiesTab' }));
  await waitFor(() =>
    expect(screen.getByRole('tab', { name: 'grid.rowPage.propertiesTab' }).getAttribute('aria-selected')).toBe('true')
  );
  fireEvent.click(screen.getByRole('tab', { name: 'گروه آزمایشی' }));
  expect(screen.getByLabelText('draft', { hidden: true }).value).toBe('نوشته آزمایشی');
  fireEvent.keyDown(screen.getByRole('tab', { name: 'گروه آزمایشی' }), { key: 'Home' });
  await waitFor(() =>
    expect(screen.getByRole('tab', { name: 'grid.rowPage.contentTab' }).getAttribute('aria-selected')).toBe('true')
  );
  expect(screen.getByLabelText('draft').value).toBe('نوشته آزمایشی');
  expect(mockContext.loadViewMeta).toHaveBeenCalledWith('default-view', undefined, { authoritative: true });
});

it('does not switch tabs when an editor refuses row navigation', async () => {
  const navigation = {
    prepare: jest.fn().mockResolvedValue(false),
    register: jest.fn(),
    trackFocusedEditor: jest.fn(),
  };

  render(
    <RowPeekNavigationContext.Provider value={navigation}>
      <RowPageSections rowId='row-one' properties='properties' discussion='discussion' content='content' />
    </RowPeekNavigationContext.Provider>
  );
  fireEvent.click(await screen.findByRole('tab', { name: 'grid.rowPage.propertiesTab' }));
  expect(await screen.findByRole('alert')).toBeTruthy();
  expect(screen.getByRole('tab', { name: 'grid.rowPage.contentTab' }).getAttribute('aria-selected')).toBe('true');
  expect(navigation.prepare).toHaveBeenCalledTimes(1);
});

it('enables tabs and saves mixed property tabs from a simple row layout', async () => {
  const simpleExtra = { ...mockView.extra, appflowy_row_page_layout_v1: { ...mockView.extra.appflowy_row_page_layout_v1, structure: 'simple' } };
  let persistedExtra: Record<string, unknown> = simpleExtra;
  const loadViewMeta = jest.fn().mockImplementation(async () => ({ ...mockView, extra: persistedExtra }));

  jest.mocked(pageService.updateExtraIfUnchanged).mockImplementation(async (_workspaceId, _viewId, _expected, extra) => {
    persistedExtra = extra;
  });
  setContext({ canWrite: true, readOnly: false, loadViewMeta });

  render(<RowPageSections rowId='row-one' properties='properties' discussion='discussion' content='content' />);

  fireEvent.click(await screen.findByRole('button', { name: 'grid.rowPage.customizeLayout' }));
  fireEvent.click(screen.getByRole('button', { name: 'grid.rowPage.addTab' }));

  const groupNameInputs = screen.getAllByRole('textbox', { name: 'grid.rowPage.tabName' });

  fireEvent.change(groupNameInputs[1], { target: { value: 'پیگیری' } });

  const groups = screen.getAllByRole('group', { name: 'grid.rowPage.tabNumber' });

  fireEvent.click(within(groups[1]).getByLabelText('grid.rowPage.tabPropertyOption:موعد'));
  fireEvent.click(screen.getByRole('button', { name: 'button.save' }));

  expect(await screen.findByRole('tab', { name: 'پیگیری' })).toBeTruthy();
  expect(pageService.updateExtraIfUnchanged).toHaveBeenCalledWith(
    'workspace',
    'default-view',
    simpleExtra,
    expect.objectContaining({
      appflowy_row_page_layout_v1: expect.objectContaining({
        structure: 'tabbed',
        tabs: expect.arrayContaining([expect.objectContaining({ name: 'پیگیری', fields: ['field-two'] })]),
      }),
    })
  );
  expect(loadViewMeta).toHaveBeenCalledTimes(3);
}, 15_000);

it('saves the chosen field order within a tab without changing database column order', async () => {
  const simpleView = { ...mockView, extra: {} };
  let persistedExtra: Record<string, unknown> = simpleView.extra;
  const loadViewMeta = jest.fn().mockImplementation(async () => ({ ...simpleView, extra: persistedExtra }));

  jest.mocked(pageService.updateExtraIfUnchanged).mockImplementation(async (_workspaceId, _viewId, _expected, extra) => {
    persistedExtra = extra;
  });
  setContext({ canWrite: true, readOnly: false, loadViewMeta });

  render(<RowPageSections rowId='row-one' properties='properties' discussion='discussion' content='content' />);

  fireEvent.click(await screen.findByRole('button', { name: 'grid.rowPage.customizeLayout' }));
  fireEvent.click(screen.getByRole('button', { name: 'grid.rowPage.addTab' }));
  const group = screen.getByRole('group', { name: 'grid.rowPage.tabNumber' });

  fireEvent.change(screen.getByRole('textbox', { name: 'grid.rowPage.tabName' }), { target: { value: 'ترتیب دلخواه' } });
  fireEvent.click(within(group).getByLabelText('grid.rowPage.tabPropertyOption:وضعیت'));
  fireEvent.click(within(group).getByLabelText('grid.rowPage.tabPropertyOption:موعد'));
  fireEvent.click(within(group).getByRole('button', { name: 'grid.rowPage.moveFieldUp:موعد' }));
  fireEvent.click(screen.getByRole('button', { name: 'button.save' }));

  await waitFor(() =>
    expect(persistedExtra.appflowy_row_page_layout_v1).toMatchObject({
      tabs: [expect.objectContaining({ name: 'ترتیب دلخواه', fields: ['field-two', 'field-one'] })],
    })
  );
  expect(loadViewMeta).toHaveBeenCalledTimes(3);
});

it('adds an authenticated related subtable as a persistent row page tab', async () => {
  mockRelatedSubtableSnapshot = JSON.stringify(['related-field']);
  const simpleView = { ...mockView, extra: {} };
  let persistedExtra: Record<string, unknown> = simpleView.extra;
  const loadViewMeta = jest.fn().mockImplementation(async () => ({ ...simpleView, extra: persistedExtra }));

  jest.mocked(pageService.updateExtraIfUnchanged).mockImplementation(async (_workspaceId, _viewId, _expected, extra) => {
    persistedExtra = extra;
  });
  setContext({ canWrite: true, readOnly: false, loadViewMeta });

  render(<RowPageSections rowId='row-one' properties='properties' discussion='discussion' content='content' />);

  fireEvent.click(await screen.findByRole('button', { name: 'grid.rowPage.customizeLayout' }));
  fireEvent.click(screen.getByRole('button', { name: 'grid.rowPage.addTab' }));
  fireEvent.click(screen.getAllByRole('checkbox', { name: 'grid.rowPage.linkedDatabaseTabOption:مشتری' })[0]);
  fireEvent.click(screen.getByRole('button', { name: 'button.save' }));

  const relatedTab = await screen.findByRole('tab', { name: 'مشتری' });

  expect(pageService.updateExtraIfUnchanged).toHaveBeenCalledWith(
    'workspace',
    'default-view',
    simpleView.extra,
    expect.objectContaining({
      appflowy_row_page_layout_v1: expect.objectContaining({
        structure: 'tabbed',
        tabs: [expect.objectContaining({ linked_databases: ['related-field'] })],
      }),
    })
  );

  fireEvent.click(relatedTab);
  expect((await screen.findByTestId('linked-tab-related-field')).textContent).toBe('row-one');
}, 15_000);

it('pins important properties below the title and places selected details in the side panel', async () => {
  const simpleView = { ...mockView, extra: {} };
  let persistedExtra: Record<string, unknown> = simpleView.extra;
  const loadViewMeta = jest.fn().mockImplementation(async () => ({ ...simpleView, extra: persistedExtra }));
  const propertySlot = jest.fn((options?: { fieldIds?: string[] }) => (
    <div data-testid={`rendered-${options?.fieldIds?.join('-') || 'remaining-properties'}`} />
  ));

  jest.mocked(pageService.updateExtraIfUnchanged).mockImplementation(async (_workspaceId, _viewId, _expected, extra) => {
    persistedExtra = extra;
  });
  setContext({ canWrite: true, readOnly: false, loadViewMeta });

  render(<RowPageSections rowId='row-one' properties={propertySlot} discussion='discussion' content='content' />);

  fireEvent.click(await screen.findByRole('button', { name: 'grid.rowPage.customizeLayout' }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'grid.rowPage.pinPropertyOption:وضعیت' }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'grid.rowPage.detailPropertyOption:موعد' }));
  fireEvent.click(screen.getByRole('button', { name: 'button.save' }));

  expect(await screen.findByTestId('rendered-field-one')).toBeTruthy();
  expect(await screen.findByTestId('rendered-field-two')).toBeTruthy();
  expect(screen.getByRole('complementary', { name: 'grid.rowPage.detailsPanel' })).toBeTruthy();
  expect(propertySlot).toHaveBeenCalledWith(
    expect.objectContaining({ fieldIds: ['field-one'], showAuxiliary: false, displayMode: 'cards' })
  );
  expect(propertySlot).toHaveBeenCalledWith(expect.objectContaining({ fieldIds: ['field-two'], showAuxiliary: false }));
  expect(persistedExtra.appflowy_row_page_layout_v1).toMatchObject({
    pinned: ['field-one'],
    details: ['field-two'],
  });
}, 15_000);
