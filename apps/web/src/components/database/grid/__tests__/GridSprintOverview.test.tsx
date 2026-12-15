import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';

import * as Y from 'yjs';

import type { GridGrouping } from '@/application/database-yjs';
import { FieldType } from '@/application/database-yjs/database.type';
import { YjsDatabaseKey, YjsEditorKey, type YDoc } from '@/application/types';

import { GridSprintOverview } from '../GridSprintOverview';

let mockLocale = 'en';
let mockRowMap: Record<string, YDoc> | undefined;
let mockDoneField: string | undefined;
let mockDoneType: number = FieldType.Checkbox;
let mockDoneValues: Record<string, unknown> = {};
let mockUnloaded = new Set<string>();

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: { value: string } | { sprints: string; tasks: string }) =>
      !options ? key : 'value' in options ? `${key}:${options.value}` : `${key}:${options.sprints}:${options.tasks}`,
    i18n: { resolvedLanguage: mockLocale },
  }),
}));
const mockNavigate = jest.fn();
const mockCopyText = jest.fn();
const mockToastSuccess = jest.fn();
const mockToastError = jest.fn();
jest.mock('@/utils/copy', () => ({ copyTextToClipboard: (text: string) => mockCopyText(text) }));
jest.mock('sonner', () => ({
  toast: {
    success: (message: string) => mockToastSuccess(message),
    error: (message: string) => mockToastError(message),
  },
}));
jest.mock('@/application/database-yjs', () => ({
  useDatabaseContext: () => ({ navigateToRow: mockNavigate, rowMap: mockRowMap }),
  usePrimaryFieldId: () => 'title',
  useIsRowLoaded: (id: string) => !mockUnloaded.has(id),
  useFieldSelector: (id: string) => ({ field: id === mockDoneField ? { get: () => mockDoneType } : undefined }),
  useCellSelector: ({ rowId, fieldId }: { rowId: string; fieldId: string }) => ({ data: fieldId === mockDoneField ? mockDoneValues[rowId] : `Task ${rowId}` }),
}));
jest.mock('@/application/database-yjs/hooks/useNativeViewExtra', () => ({
  useNativeViewExtra: (enabled: boolean) => ({
    scope: 'view',
    extra: enabled ? {
      databaseSprintsV1: {
        version: 1,
        doneField: mockDoneField,
        assignments: { matched: 's1', incomplete: 's1', hidden: 's1', unsnapshotted: 's1', outside: 's2', active: 's3', 'active-pending': 's3', 'active-unknown': 's3', 'active-hidden': 's3', localization: 's4', 'filtered-persian': 's5', 'second-persian': 's6' },
        sprints: [
          {
            id: 's1', name: 'Visible release', phase: 'closed', start: '2026-12-01', end: '2026-12-08',
            closedDone: 2, closedTotal: 3, closedCompletion: { matched: true, incomplete: false, hidden: true },
          },
          { id: 's2', name: 'Outside release', phase: 'planned', start: '2026-12-09', end: '2026-12-16' },
          { id: 's3', name: 'Active release', phase: 'active', start: '2026-12-01', end: '2026-12-08' },
          { id: 's4', name: 'پکیج ۱۲', phase: 'planned', start: '2026-12-09', end: '2026-12-16' },
          { id: 's5', name: 'پکیج ۱۲ پنهان', phase: 'planned', start: '2026-12-01', end: '2026-12-08' },
          { id: 's6', name: 'پکیج ۲', phase: 'planned', start: '2027-01-15', end: '2027-01-22' },
        ],
      },
    } : null,
  }),
}));

describe('GridSprintOverview', () => {
  beforeEach(() => {
    mockLocale = 'en';
    mockRowMap = undefined;
    mockDoneField = undefined;
    mockDoneType = FieldType.Checkbox;
    mockDoneValues = {};
    mockUnloaded = new Set();
    mockCopyText.mockReset();
  });
  it('moves focus into each newly shown backlog page, including when the trigger disappears', () => {
    const grouping: GridGrouping = {
      isGrouped: false, hideEmptyGroups: false, ready: true, groups: [], visibleGroups: [],
      rowOrders: Array.from({ length: 41 }, (_, index) => ({ id: `pending-${index + 1}`, height: 0 })),
    };

    render(<GridSprintOverview grouping={grouping} />);
    fireEvent.click(screen.getByText('nativeSprint.overview'));
    fireEvent.click(screen.getByText('nativeSprint.backlog'));
    expect(screen.queryByRole('button', { name: 'Task pending-21' })).toBeNull();
    const more = screen.getByRole('button', { name: 'nativeSprint.moreTasks' });

    more.focus();
    fireEvent.click(more);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Task pending-21' }));
    expect(screen.queryByRole('button', { name: 'Task pending-41' })).toBeNull();

    more.focus();
    fireEvent.click(more);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Task pending-41' }));
    expect(screen.queryByRole('button', { name: 'nativeSprint.moreTasks' })).toBeNull();
    fireEvent.click(document.activeElement!);
    expect(mockNavigate).toHaveBeenLastCalledWith('pending-41');

    const fewer = screen.getByRole('button', { name: 'nativeSprint.fewerTasks' });
    expect(fewer.getAttribute('aria-controls')).toBe(more.getAttribute('aria-controls'));
    fewer.focus();
    fireEvent.click(fewer);

    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'nativeSprint.moreTasks' }));
    expect(screen.queryByRole('button', { name: 'Task pending-21' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'nativeSprint.fewerTasks' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Task pending-20' })).toBeTruthy();
    expect(mockNavigate).toHaveBeenCalledTimes(1);
  });

  it('returns focus to the backlog header if the expected task changes during pagination', () => {
    const grouping: GridGrouping = {
      isGrouped: false, hideEmptyGroups: false, ready: true, groups: [], visibleGroups: [],
      rowOrders: Array.from({ length: 21 }, (_, index) => ({ id: `pending-${index + 1}`, height: 0 })),
    };
    function ConcurrentRows() {
      const [current, setCurrent] = useState(grouping);

      return <div onClick={(event) => {
        if (event.target instanceof HTMLButtonElement && event.target.textContent === 'nativeSprint.moreTasks') {
          setCurrent({ ...grouping, rowOrders: [...grouping.rowOrders!.slice(0, 20), { id: 'replacement', height: 0 }] });
        }
      }}><GridSprintOverview grouping={current} /></div>;
    }

    render(<ConcurrentRows />);
    fireEvent.click(screen.getByText('nativeSprint.overview'));
    const heading = screen.getByText('nativeSprint.backlog').closest('button');
    expect(heading).not.toBeNull();
    fireEvent.click(heading!);
    const more = screen.getByRole('button', { name: 'nativeSprint.moreTasks' });

    more.focus();
    // Both updates occur in the same event, before React commits the new list.
    fireEvent.click(more);

    expect(screen.getByRole('button', { name: 'Task replacement' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Task pending-21' })).toBeNull();
    expect(document.activeElement).toBe(heading);
  });

  it('labels and copies the real next and last closed sprints without replacing a hidden next sprint', async () => {
    const grouping: GridGrouping = {
      isGrouped: false, hideEmptyGroups: false, ready: true, groups: [], visibleGroups: [],
      rowOrders: ['active', 'matched', 'backlog', 'localization'].map((id) => ({ id, height: 0 })),
    };
    const { rerender } = render(<GridSprintOverview grouping={grouping} />);
    fireEvent.click(screen.getByText('nativeSprint.overview'));
    fireEvent.click(screen.getByRole('button', { name: 'nativeSprint.reviewModes.planning' }));
    expect(screen.getByText('Active release')).toBeTruthy();
    expect(screen.getByText('Visible release')).toBeTruthy();
    expect(screen.getByText('nativeSprint.backlog')).toBeTruthy();
    expect(screen.queryByText('پکیج ۱۲')).toBeNull();
    expect(screen.queryByText('پکیج ۱۲ پنهان')).toBeNull();
    expect(screen.queryByText('nativeSprint.planningNext')).toBeNull();
    expect(screen.getByText('nativeSprint.planningLastClosed')).toBeTruthy();

    rerender(<GridSprintOverview grouping={{
      ...grouping,
      rowOrders: [...grouping.rowOrders!, { id: 'filtered-persian', height: 0 }],
    }} />);
    expect(screen.getByText('پکیج ۱۲ پنهان')).toBeTruthy();
    expect(screen.queryByText('پکیج ۱۲')).toBeNull();
    expect(screen.getByRole('button', { name: 'nativeSprint.reviewModes.planning' })
      .getAttribute('aria-pressed')).toBe('true');
    const next = screen.getByText('پکیج ۱۲ پنهان').closest('li')!;

    expect(within(next).getByText('nativeSprint.planningNext')).toBeTruthy();
    const listings = () => screen.getAllByRole('listitem').map((item) => item.textContent);
    const order = screen.getByRole('combobox', { name: 'nativeSprint.reviewOrder' });

    expect(listings()).toEqual([
      expect.stringContaining('Active release'),
      expect.stringContaining('پکیج ۱۲ پنهان'),
      expect.stringContaining('Visible release'),
      expect.stringContaining('nativeSprint.backlog'),
    ]);
    expect(screen.getByRole('option', { name: 'nativeSprint.planningOrder' })).toBeTruthy();
    fireEvent.change(order, { target: { value: 'startOld' } });
    expect(listings()[0]).toContain('Visible release');
    fireEvent.change(order, { target: { value: 'view' } });
    expect(listings()[1]).toContain('پکیج ۱۲ پنهان');
    mockCopyText.mockResolvedValueOnce(undefined);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'nativeSprint.copyReview' })); });
    const copied = mockCopyText.mock.calls[0]?.[0];

    expect(copied).toContain('پکیج ۱۲ پنهان · nativeSprint.planningNext');
    expect(copied).toContain('Visible release · nativeSprint.planningLastClosed');
    expect(copied.indexOf('Active release')).toBeLessThan(copied.indexOf('پکیج ۱۲ پنهان'));
    expect(copied.indexOf('پکیج ۱۲ پنهان')).toBeLessThan(copied.indexOf('Visible release'));
    expect(copied).not.toContain('Outside release');

    fireEvent.click(screen.getByRole('button', { name: 'nativeSprint.reviewModes.all' }));
    expect(screen.queryByText('nativeSprint.planningNext')).toBeNull();
    expect(screen.queryByText('nativeSprint.planningLastClosed')).toBeNull();
  });

  it('counts matched rows once even across groups, without including hidden or out-of-filter rows', () => {
    const group = (id: string, ids: string[]) => ({
      id, label: id, rows: ids.map((id) => ({ id, height: 0 })), isDefault: false, visible: true,
      hidden: false, automaticallyHidden: false, collapsed: false,
    });
    const grouping: GridGrouping = {
      isGrouped: true,
      hideEmptyGroups: true,
      ready: true,
      groups: [],
      rowOrders: ['matched', 'hidden', 'unsnapshotted', 'backlog'].map((id) => ({ id, height: 0 })),
      visibleGroups: [
        group('alpha', ['matched', 'outside']),
        group('beta', ['matched', 'unsnapshotted', 'backlog']),
      ],
    };
    const { rerender } = render(<GridSprintOverview grouping={grouping} />);

    expect(screen.getByText('Visible release')).toBeTruthy();
    expect(screen.getByText('nativeSprint.backlog')).toBeTruthy();
    expect(screen.getByText('nativeSprint.taskCount:1')).toBeTruthy();
    expect(screen.getByText('nativeSprint.taskCount:2')).toBeTruthy();
    expect(screen.getByText(/nativeSprint.visibleCompletedAtClose:1.*nativeSprint.visibleIncompleteAtClose:0/)).toBeTruthy();
    expect(screen.getByText(/nativeSprint.visibleUnknownAtClose:1/)).toBeTruthy();
    expect(screen.queryByText('Outside release')).toBeNull();

    fireEvent.click(screen.getByText('Visible release'));
    expect(screen.getAllByText('Task matched')).toHaveLength(1);
    expect(screen.queryByText('Task hidden')).toBeNull();
    expect(screen.queryByText('Task outside')).toBeNull();
    fireEvent.click(screen.getByText('Task matched'));
    expect(mockNavigate).toHaveBeenCalledWith('matched');

    fireEvent.click(screen.getByText('nativeSprint.backlog'));
    fireEvent.click(screen.getByText('Task backlog'));
    expect(mockNavigate).toHaveBeenCalledWith('backlog');

    rerender(<GridSprintOverview grouping={{ ...grouping, rowOrders: [{ id: 'backlog', height: 0 }] }} />);
    expect(screen.queryByText('Task matched')).toBeNull();
    expect(screen.getByText('nativeSprint.backlog')).toBeTruthy();

    rerender(<GridSprintOverview grouping={{ ...grouping, hydrating: { ready: 1, total: 3 } }} />);
    expect(screen.queryByText('nativeSprint.overview')).toBeNull();
  });

  it('shows each visible task’s saved result at close without guessing missing history', () => {
    const grouping: GridGrouping = {
      isGrouped: false, hideEmptyGroups: false, ready: true, groups: [], visibleGroups: [],
      rowOrders: ['matched', 'incomplete', 'unsnapshotted', 'active', 'backlog'].map((id) => ({ id, height: 0 })),
    };

    render(<GridSprintOverview grouping={grouping} />);
    fireEvent.click(screen.getByText('nativeSprint.overview'));
    fireEvent.click(screen.getByText('Visible release'));
    for (const [id, label] of [
      ['matched', 'completedAtClose'], ['incomplete', 'incompleteAtClose'], ['unsnapshotted', 'unknownAtClose'],
    ]) {
      const row = screen.getByRole('button', { name: `Task ${id}` }).closest('li')!;
      expect(within(row).getByText(`nativeSprint.${label}`)).toBeTruthy();
    }
    expect(screen.queryByText('Task hidden')).toBeNull();

    fireEvent.click(screen.getByText('Active release'));
    const active = screen.getByRole('button', { name: 'Task active' }).closest('li')!;
    expect(within(active).queryByText(/AtClose/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Task incomplete' }));
    expect(mockNavigate).toHaveBeenLastCalledWith('incomplete');
  });

  it('filters only visible closed sprint rows by their recorded result at close', () => {
    const grouping: GridGrouping = {
      isGrouped: false, hideEmptyGroups: false, ready: true, groups: [], visibleGroups: [],
      rowOrders: ['matched', 'incomplete', 'unsnapshotted', 'active'].map((id) => ({ id, height: 0 })),
    };
    const { rerender } = render(<GridSprintOverview grouping={grouping} />);
    fireEvent.click(screen.getByText('nativeSprint.overview'));
    fireEvent.click(screen.getByText('Visible release'));
    const options = within(screen.getByRole('group', { name: 'nativeSprint.closeOutcomeScope' }));
    const expectCount = (choice: string, count: number) => {
      const button = options.getByRole('button', { name: `nativeSprint.closeOutcomeChoices.${choice}` });

      expect(button.querySelector('[aria-hidden="true"]')?.textContent).toBe(String(count));
      expect(document.getElementById(button.getAttribute('aria-describedby') ?? '')?.textContent?.trim())
        .toBe(`nativeSprint.closeOutcomeOptionCount:${count}`);
    };

    expectCount('all', 3);
    expectCount('finished', 1);
    expectCount('unfinished', 1);
    expectCount('unknown', 1);
    fireEvent.click(options.getByRole('button', { name: 'nativeSprint.closeOutcomeChoices.unfinished' }));
    expect(screen.getByRole('button', { name: 'Task incomplete' })).toBeTruthy();
    expect(screen.getByText('nativeSprint.matchedTaskCount:1')).toBeTruthy();
    expect(screen.queryByText('Task matched')).toBeNull();
    expect(screen.queryByText('Task unsnapshotted')).toBeNull();
    expect(screen.queryByText('Task hidden')).toBeNull();

    fireEvent.click(options.getByRole('button', { name: 'nativeSprint.closeOutcomeChoices.unknown' }));
    expect(screen.queryByText('Task incomplete')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Task unsnapshotted' }));
    expect(mockNavigate).toHaveBeenLastCalledWith('unsnapshotted');

    rerender(<GridSprintOverview grouping={{ ...grouping, rowOrders: [{ id: 'matched', height: 0 }] }} />);
    expect(screen.getByRole('status').textContent).toBe('nativeSprint.noVisibleCloseOutcome');
    expect(screen.queryByText('Task unsnapshotted')).toBeNull();
    expectCount('all', 1);
    expectCount('finished', 1);
    expectCount('unfinished', 0);
    expectCount('unknown', 0);
    fireEvent.click(options.getByRole('button', { name: 'nativeSprint.closeOutcomeChoices.finished' }));
    expect(screen.getByRole('button', { name: 'Task matched' })).toBeTruthy();
  });

  it('shows stored sprint dates in the Persian calendar without shifting the civil day', () => {
    mockLocale = 'fa';
    const grouping: GridGrouping = {
      isGrouped: false, hideEmptyGroups: false, ready: true, groups: [], visibleGroups: [],
      rowOrders: [{ id: 'matched', height: 0 }],
    };

    render(<GridSprintOverview grouping={grouping} />);
    const overview = screen.getByText('Visible release').closest('li')!;
    const times = Array.from(overview.querySelectorAll('time'));
    const formatter = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { dateStyle: 'medium', timeZone: 'UTC' });

    expect(times.map((time) => time.getAttribute('datetime'))).toEqual(['2026-12-01', '2026-12-08']);
    expect(times.map((time) => time.textContent)).toEqual([
      formatter.format(new Date('2026-12-01T00:00:00Z')),
      formatter.format(new Date('2026-12-08T00:00:00Z')),
    ]);
    expect(screen.queryByText('Outside release')).toBeNull();
  });

  it('searches only visible sprint names using Persian or Arabic keyboard variants', () => {
    const grouping: GridGrouping = {
      isGrouped: false,
      hideEmptyGroups: false,
      ready: true,
      groups: [],
      rowOrders: ['matched', 'localization', 'backlog'].map((id) => ({ id, height: 0 })),
      visibleGroups: [],
    };

    render(<GridSprintOverview grouping={grouping} />);
    fireEvent.click(screen.getByText('nativeSprint.overview'));
    const search = screen.getByRole('searchbox', { name: 'nativeSprint.searchName' });

    fireEvent.change(search, { target: { value: 'پكيج ١٢' } });
    const one = new Intl.NumberFormat(mockLocale).format(1);

    expect(screen.getByRole('status').textContent).toBe(`nativeSprint.sprintSearchResultCount:${one}:${one}`);
    expect(screen.getByText('پکیج ۱۲')).toBeTruthy();
    expect(screen.queryByText('Visible release')).toBeNull();
    expect(screen.queryByText('پکیج ۱۲ پنهان')).toBeNull();
    expect(screen.queryByText('nativeSprint.backlog')).toBeNull();
    fireEvent.click(screen.getByText('پکیج ۱۲'));
    fireEvent.click(screen.getByText('Task localization'));
    expect(mockNavigate).toHaveBeenCalledWith('localization');

    const planned = screen.getByRole('button', { name: 'nativeSprint.reviewModes.planned' });
    fireEvent.click(planned);
    search.focus();
    fireEvent.keyDown(search, { key: 'Escape', isComposing: true });
    expect((search as HTMLInputElement).value).toBe('پكيج ١٢');
    fireEvent.keyDown(search, { key: 'Escape', keyCode: 229 });
    expect((search as HTMLInputElement).value).toBe('پكيج ١٢');
    fireEvent.keyDown(search, { key: 'Escape' });
    expect((search as HTMLInputElement).value).toBe('');
    expect(document.activeElement).toBe(search);
    expect(screen.queryByText(/nativeSprint.sprintSearchResultCount/)).toBeNull();
    fireEvent.change(search, { target: { value: 'پنهان' } });
    fireEvent.click(screen.getByRole('button', { name: 'nativeSprint.clearSearch' }));
    expect((search as HTMLInputElement).value).toBe('');
    expect(document.activeElement).toBe(search);
    expect(planned.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('پکیج ۱۲')).toBeTruthy();
    expect(screen.queryByText('Visible release')).toBeNull();

    fireEvent.change(search, { target: { value: 'پنهان' } });
    expect(screen.getByRole('status').textContent).toBe('nativeSprint.noSprintSearchMatches');
    fireEvent.click(screen.getByText('nativeSprint.reviewModes.backlog'));
    expect(screen.queryByRole('searchbox')).toBeNull();
    expect(screen.getByText('nativeSprint.backlog')).toBeTruthy();
    fireEvent.click(screen.getByText('nativeSprint.reviewModes.all'));
    expect((screen.getByRole('searchbox') as HTMLInputElement).value).toBe('');
    expect(screen.getByText('Visible release')).toBeTruthy();
  });

  it('focuses the panel on active sprint or backlog without adding tasks outside this view', () => {
    const grouping: GridGrouping = {
      isGrouped: false,
      hideEmptyGroups: false,
      ready: true,
      groups: [],
      rowOrders: ['matched', 'active', 'backlog'].map((id) => ({ id, height: 0 })),
      visibleGroups: [],
    };
    const { rerender } = render(<GridSprintOverview grouping={grouping} />);

    fireEvent.click(screen.getByText('nativeSprint.overview'));
    fireEvent.click(screen.getByText('nativeSprint.reviewModes.active'));
    expect(screen.getByText('nativeSprint.reviewModes.active').getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByText('Visible release')).toBeNull();
    expect(screen.queryByText('Outside release')).toBeNull();
    expect(screen.queryByText('nativeSprint.backlog')).toBeNull();
    fireEvent.click(screen.getByText('Active release'));
    fireEvent.click(screen.getByText('Task active'));
    expect(mockNavigate).toHaveBeenCalledWith('active');

    rerender(<GridSprintOverview grouping={{ ...grouping, rowOrders: [{ id: 'backlog', height: 0 }] }} />);
    expect(screen.getByRole('status').textContent).toBe('nativeSprint.noActiveInView');
    fireEvent.click(screen.getByText('nativeSprint.reviewModes.backlog'));
    expect(screen.queryByText('Active release')).toBeNull();
    expect(screen.getByText('nativeSprint.backlog')).toBeTruthy();
  });
  it('reviews planned and closed sprints separately without exposing off-view tasks', () => {
    const grouping: GridGrouping = {
      isGrouped: false, hideEmptyGroups: false, ready: true, groups: [], visibleGroups: [],
      rowOrders: ['matched', 'active', 'localization', 'backlog'].map((id) => ({ id, height: 0 })),
    };
    const { rerender } = render(<GridSprintOverview grouping={grouping} />);
    fireEvent.click(screen.getByText('nativeSprint.overview'));
    fireEvent.click(screen.getByRole('button', { name: 'nativeSprint.reviewModes.planned' }));
    expect(screen.getByText('پکیج ۱۲')).toBeTruthy();
    expect(screen.queryByText('Visible release')).toBeNull();
    expect(screen.queryByText('Active release')).toBeNull();
    expect(screen.queryByText('Outside release')).toBeNull();
    expect(screen.queryByText('nativeSprint.backlog')).toBeNull();

    const search = screen.getByRole('searchbox', { name: 'nativeSprint.searchName' });
    fireEvent.change(search, { target: { value: 'release' } });
    expect(screen.getByRole('status').textContent).toBe('nativeSprint.noSprintSearchMatches');
    fireEvent.click(screen.getByRole('button', { name: 'nativeSprint.reviewModes.closed' }));
    expect(screen.getByText('Visible release')).toBeTruthy();
    expect(screen.queryByText('Active release')).toBeNull();
    expect(screen.queryByText('پکیج ۱۲')).toBeNull();

    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '' } });
    rerender(<GridSprintOverview grouping={{ ...grouping, rowOrders: [{ id: 'localization', height: 0 }] }} />);
    expect(screen.getByRole('status').textContent).toBe('nativeSprint.noClosedInView');
    fireEvent.click(screen.getByRole('button', { name: 'nativeSprint.reviewModes.planned' }));
    expect(screen.getByText('پکیج ۱۲')).toBeTruthy();
    rerender(<GridSprintOverview grouping={{ ...grouping, rowOrders: [{ id: 'active', height: 0 }] }} />);
    expect(screen.getByRole('status').textContent).toBe('nativeSprint.noPlannedInView');
  });
  it('only reorders visible matching sprints by their stored start dates and keeps tied rows and backlog', () => {
    const grouping: GridGrouping = {
      isGrouped: false, hideEmptyGroups: false, ready: true, groups: [], visibleGroups: [],
      rowOrders: ['matched', 'active', 'localization', 'backlog'].map((id) => ({ id, height: 0 })),
    };
    render(<GridSprintOverview grouping={grouping} />);
    fireEvent.click(screen.getByText('nativeSprint.overview'));
    const order = screen.getByRole('combobox', { name: 'nativeSprint.reviewOrder' });
    const sequence = () => screen.getAllByRole('listitem').map((item) => item.querySelector('button > span')?.textContent);
    expect(sequence()).toEqual(['Visible release', 'Active release', 'پکیج ۱۲', 'nativeSprint.backlog']);

    fireEvent.change(order, { target: { value: 'startNew' } });
    expect(sequence()).toEqual(['پکیج ۱۲', 'Visible release', 'Active release', 'nativeSprint.backlog']);
    fireEvent.change(order, { target: { value: 'startOld' } });
    expect(sequence()).toEqual(['Visible release', 'Active release', 'پکیج ۱۲', 'nativeSprint.backlog']);

    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'release' } });
    expect(sequence()).toEqual(['Visible release', 'Active release']);
    expect(screen.queryByText('Outside release')).toBeNull();
    fireEvent.click(screen.getByText('nativeSprint.reviewModes.closed'));
    expect(sequence()).toEqual(['Visible release']);
  });
  it('shows current checkbox completion in open active rows without overwriting closed history', () => {
    mockDoneField = 'done';
    mockDoneValues = { active: 'Yes', matched: 'No' };
    const grouping = {
      isGrouped: false, hydrating: false, visibleGroups: [],
      rowOrders: ['active', 'matched'].map((id) => ({ id, height: 0 })),
    } as GridGrouping;
    const { rerender } = render(<GridSprintOverview grouping={grouping} />);
    fireEvent.click(screen.getByText('nativeSprint.overview'));
    fireEvent.click(screen.getByText('Active release'));
    fireEvent.click(screen.getByText('Visible release'));
    expect(screen.getByText('nativeSprint.completed')).toBeTruthy();
    expect(screen.getByText('nativeSprint.completedAtClose')).toBeTruthy();
    expect(screen.queryByText('nativeSprint.unfinished')).toBeNull();

    mockUnloaded.add('active');
    rerender(<GridSprintOverview grouping={grouping} />);
    expect(screen.getByText('nativeSprint.currentCompletionUnknown')).toBeTruthy();
    expect(screen.getByText('nativeSprint.completedAtClose')).toBeTruthy();

    mockUnloaded.clear();
    mockDoneType = FieldType.SingleSelect;
    rerender(<GridSprintOverview grouping={grouping} />);
    expect(screen.queryByText('nativeSprint.completed')).toBeNull();
    expect(screen.queryByText('nativeSprint.currentCompletionUnknown')).toBeNull();
    expect(screen.getByText('nativeSprint.completedAtClose')).toBeTruthy();
  });

  it('filters current sprint checkboxes without treating unloaded tasks as unfinished', async () => {
    mockLocale = 'fa';

    function row(title: string, value: string) {
      const doc = new Y.Doc() as YDoc;
      const meta = new Y.Map();
      const cells = new Y.Map();
      const done = new Y.Map();
      const name = new Y.Map();

      doc.getMap(YjsEditorKey.data_section).set(YjsEditorKey.database_row, meta);
      meta.set(YjsDatabaseKey.cells, cells);
      cells.set('done', done);
      cells.set('title', name);
      done.set(YjsDatabaseKey.data, value);
      name.set(YjsDatabaseKey.data, title);
      return { doc, done };
    }

    mockDoneField = 'done';
    const finished = row('نسخه ۱۲', 'Yes');
    const pending = row('نسخه ۱۳', 'No');
    const hidden = row('نسخه ۱۲', 'No');
    mockRowMap = { active: finished.doc, 'active-pending': pending.doc, 'active-hidden': hidden.doc };
    mockUnloaded.add('active-unknown');
    const grouping = {
      isGrouped: false, hydrating: false, visibleGroups: [],
      rowOrders: ['active', 'active-pending', 'active-unknown', 'matched'].map((id) => ({ id, height: 0 })),
    } as GridGrouping;

    const { unmount, rerender } = render(<GridSprintOverview grouping={grouping} />);
    fireEvent.click(screen.getByText('nativeSprint.overview'));
    fireEvent.click(screen.getByText('Active release'));
    fireEvent.click(screen.getByText('Visible release'));

    const choose = (choice: string) => fireEvent.click(screen.getByRole('button', { name: 'nativeSprint.currentCompletionChoices.' + choice }));
    const task = (id: string) => screen.queryByRole('button', { name: 'Task ' + id });
    expect(screen.queryByText(/nativeSprint.matchedTaskCount/)).toBeNull();
    choose('unfinished');
    expect(screen.getByText('nativeSprint.matchedTaskCount:۱')).toBeTruthy();
    expect(task('active-pending')).toBeTruthy();
    expect(task('active')).toBeNull();
    expect(task('active-unknown')).toBeNull();
    expect(task('active-hidden')).toBeNull();
    expect(screen.getByText('nativeSprint.completedAtClose')).toBeTruthy();

    const activeRelease = screen.getByText('Active release').closest('li');

    expect(activeRelease).not.toBeNull();
    const search = within(activeRelease!).getByRole('searchbox', { name: 'nativeSprint.searchTaskTitles' });

    fireEvent.change(search, { target: { value: 'نسخه ١٢' } });
    expect(task('active-pending')).toBeNull();
    await act(async () => { finished.done.set(YjsDatabaseKey.data, 'No'); });
    expect(task('active')).toBeTruthy();
    expect(screen.getByText('nativeSprint.matchedTaskCount:۱')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'nativeSprint.clearTaskSearch' }));
    expect(screen.getByText('nativeSprint.matchedTaskCount:۲')).toBeTruthy();
    expect((search as HTMLInputElement).value).toBe('');
    expect(document.activeElement).toBe(search);
    expect(screen.getByRole('button', { name: 'nativeSprint.currentCompletionChoices.unfinished' })
      .getAttribute('aria-pressed')).toBe('true');
    expect(task('active-unknown')).toBeNull();

    fireEvent.change(search, { target: { value: 'نسخه ١٢' } });
    fireEvent.keyDown(search, { key: 'Escape', isComposing: true });
    expect((search as HTMLInputElement).value).toBe('نسخه ١٢');
    fireEvent.keyDown(search, { key: 'Escape', keyCode: 229 });
    expect((search as HTMLInputElement).value).toBe('نسخه ١٢');
    fireEvent.keyDown(search, { key: 'Escape' });
    expect((search as HTMLInputElement).value).toBe('');
    expect(task('active-pending')).toBeTruthy();

    choose('unknown');
    expect(task('active-unknown')).toBeTruthy();
    expect(task('active')).toBeNull();
    expect(task('active-pending')).toBeNull();

    const activeScope = within(activeRelease!);
    const order = activeScope.getByRole<HTMLSelectElement>('combobox', { name: 'nativeSprint.taskOrder' });

    fireEvent.click(screen.getByRole('button', { name: 'nativeSprint.closeOutcomeChoices.finished' }));
    fireEvent.change(search, { target: { value: 'نسخه' } });
    fireEvent.change(order, { target: { value: 'nameDescending' } });
    fireEvent.click(activeScope.getByRole('button', { name: 'nativeSprint.resetTaskReview' }));
    expect((search as HTMLInputElement).value).toBe('');
    expect(order.value).toBe('view');
    expect(document.activeElement).toBe(search);
    expect(activeScope.getByRole('button', { name: 'nativeSprint.currentCompletionChoices.all' })
      .getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: 'nativeSprint.closeOutcomeChoices.finished' })
      .getAttribute('aria-pressed')).toBe('true');
    expect(task('active')).toBeTruthy();
    expect(task('active-pending')).toBeTruthy();
    expect(task('active-unknown')).toBeTruthy();
    expect(task('active-hidden')).toBeNull();
    expect(finished.done.get(YjsDatabaseKey.data)).toBe('No');

    choose('unknown');
    mockDoneType = FieldType.SingleSelect;
    rerender(<GridSprintOverview grouping={grouping} />);
    expect(screen.queryByRole('group', { name: 'nativeSprint.currentCompletionScope' })).toBeNull();
    expect(task('active')).toBeTruthy();
    expect(screen.getByText('nativeSprint.completedAtClose')).toBeTruthy();

    unmount();
    Object.values(mockRowMap).forEach((doc) => doc.destroy());
  });

  it('filters visible unassigned tasks by the configured checkbox without reading other sprint rows', () => {
    mockDoneField = 'done';
    function doneDoc(value: string) {
      const doc = new Y.Doc() as YDoc;
      const row = new Y.Map();
      const cells = new Y.Map();
      const done = new Y.Map();

      doc.getMap(YjsEditorKey.data_section).set(YjsEditorKey.database_row, row);
      row.set(YjsDatabaseKey.cells, cells);
      cells.set('done', done);
      done.set(YjsDatabaseKey.data, value);
      return doc;
    }

    mockRowMap = { todo: doneDoc('No'), done: doneDoc('Yes'), outside: doneDoc('No'), active: doneDoc('No') };
    mockDoneValues = { todo: 'No', done: 'Yes' };
    mockUnloaded.add('pending');
    const grouping = {
      isGrouped: false, hydrating: false, visibleGroups: [],
      rowOrders: ['todo', 'done', 'pending', 'active'].map((id) => ({ id, height: 0 })),
    } as GridGrouping;

    const { unmount, rerender } = render(<GridSprintOverview grouping={grouping} />);
    fireEvent.click(screen.getByText('nativeSprint.overview'));
    fireEvent.click(screen.getByRole('button', { name: 'nativeSprint.reviewModes.backlog' }));
    fireEvent.click(screen.getByText('nativeSprint.backlog'));
    const choose = (choice: string) =>
      fireEvent.click(screen.getByRole('button', { name: 'nativeSprint.currentCompletionChoices.' + choice }));
    const task = (id: string) => screen.queryByRole('button', { name: 'Task ' + id });

    choose('unfinished');
    expect(task('todo')).not.toBeNull();
    for (const id of ['done', 'pending', 'outside', 'active']) expect(task(id)).toBeNull();
    choose('unknown');
    expect(task('pending')).not.toBeNull();
    expect(task('todo')).toBeNull();

    mockDoneType = FieldType.SingleSelect;
    rerender(<GridSprintOverview grouping={grouping} />);
    expect(screen.queryByRole('group', { name: 'nativeSprint.currentCompletionScope' })).toBeNull();
    expect(task('done')).not.toBeNull();

    mockDoneType = FieldType.Checkbox;
    rerender(<GridSprintOverview grouping={grouping} />);
    expect(screen.getByRole('button', { name: 'nativeSprint.currentCompletionChoices.all' })
      .getAttribute('aria-pressed')).toBe('true');
    expect(task('done')).not.toBeNull();
    expect(task('todo')).not.toBeNull();

    unmount();
    Object.values(mockRowMap).forEach((doc) => doc.destroy());
  });

  it('searches only loaded titles in the open sprint and selected outcome', () => {
    function row(title: string) {
      const doc = new Y.Doc() as YDoc;
      const meta = new Y.Map();
      const cells = new Y.Map();
      const cell = new Y.Map();

      doc.getMap(YjsEditorKey.data_section).set(YjsEditorKey.database_row, meta);
      meta.set(YjsDatabaseKey.cells, cells);
      cells.set('title', cell);
      cell.set(YjsDatabaseKey.data, title);
      return doc;
    }
    mockRowMap = { matched: row('پکیج ۱۲'), incomplete: row('پکیج ۱۲ ناتمام'), hidden: row('پکیج ۱۲ پنهان') };
    const grouping = {
      isGrouped: false, hydrating: false, visibleGroups: [],
      rowOrders: ['matched', 'incomplete', 'unsnapshotted'].map((id) => ({ id, height: 0 })),
    } as GridGrouping;

    const { unmount } = render(<GridSprintOverview grouping={grouping} />);
    fireEvent.click(screen.getByText('nativeSprint.overview'));
    fireEvent.click(screen.getByText('Visible release'));
    const search = screen.getByRole('searchbox', { name: 'nativeSprint.searchTaskTitles' });
    fireEvent.change(search, { target: { value: 'پكيج ١٢' } });
    expect(screen.getByRole('button', { name: 'Task matched' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Task incomplete' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Task hidden' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Task unsnapshotted' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'nativeSprint.closeOutcomeChoices.finished' }));
    expect(screen.getByRole('button', { name: 'Task matched' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Task incomplete' })).toBeNull();

    unmount();
    Object.values(mockRowMap).forEach((doc) => doc.destroy());
  });

  it('sorts already loaded task titles within the open sprint, with unready titles last in both directions', () => {
    function row(title: string) {
      const doc = new Y.Doc() as YDoc;
      const meta = new Y.Map();
      const cells = new Y.Map();
      const cell = new Y.Map();

      doc.getMap(YjsEditorKey.data_section).set(YjsEditorKey.database_row, meta);
      meta.set(YjsDatabaseKey.cells, cells);
      cells.set('title', cell);
      cell.set(YjsDatabaseKey.data, title);
      return doc;
    }

    mockLocale = 'fa';
    mockRowMap = { matched: row('پکیج ۱۲'), incomplete: row('پکیج ۲'), hidden: row('پکیج ۱') };
    const grouping: GridGrouping = {
      isGrouped: false, hideEmptyGroups: false, ready: true, groups: [], visibleGroups: [],
      rowOrders: ['unsnapshotted', 'matched', 'incomplete'].map((id) => ({ id, height: 0 })),
    };

    const { unmount } = render(<GridSprintOverview grouping={grouping} />);
    fireEvent.click(screen.getByText('nativeSprint.overview'));
    fireEvent.click(screen.getByText('Visible release'));
    const order = screen.getByRole('combobox', { name: 'nativeSprint.taskOrder' });
    const rowLabels = () => screen.getAllByRole('button', { name: /^Task / }).map((node) => node.textContent);

    expect(rowLabels()).toEqual(['Task unsnapshotted', 'Task matched', 'Task incomplete']);
    fireEvent.change(order, { target: { value: 'nameAscending' } });
    expect(rowLabels()).toEqual(['Task incomplete', 'Task matched', 'Task unsnapshotted']);
    fireEvent.change(order, { target: { value: 'nameDescending' } });
    expect(rowLabels()).toEqual(['Task matched', 'Task incomplete', 'Task unsnapshotted']);
    expect(screen.queryByRole('button', { name: 'Task hidden' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'nativeSprint.closeOutcomeChoices.finished' }));
    expect(rowLabels()).toEqual(['Task matched']);
    fireEvent.click(screen.getByRole('button', { name: 'nativeSprint.resetTaskReview' }));
    expect(rowLabels()).toEqual(['Task unsnapshotted', 'Task matched', 'Task incomplete']);
    expect(screen.getByRole('button', { name: 'nativeSprint.closeOutcomeChoices.all' }).getAttribute('aria-pressed')).toBe('true');
    unmount();
    Object.values(mockRowMap).forEach((doc) => doc.destroy());
  });

  it('keeps focus when turning off task-name sorting after the sprint shrinks to one task', () => {
    const grouping: GridGrouping = {
      isGrouped: false, hideEmptyGroups: false, ready: true, groups: [], visibleGroups: [],
      rowOrders: ['matched', 'incomplete'].map((id) => ({ id, height: 0 })),
    };

    const { rerender } = render(<GridSprintOverview grouping={grouping} />);
    fireEvent.click(screen.getByText('nativeSprint.overview'));
    fireEvent.click(screen.getByText('Visible release'));
    const order = screen.getByRole<HTMLSelectElement>('combobox', { name: 'nativeSprint.taskOrder' });

    order.focus();
    fireEvent.change(order, { target: { value: 'nameAscending' } });
    rerender(<GridSprintOverview grouping={{
      ...grouping, rowOrders: [{ id: 'incomplete', height: 0 }],
    }} />);
    expect(document.activeElement).toBe(order);
    expect(order.value).toBe('nameAscending');
    fireEvent.change(order, { target: { value: 'view' } });
    expect(screen.queryByRole('combobox', { name: 'nativeSprint.taskOrder' })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('searchbox', { name: 'nativeSprint.searchTaskTitles' }));
    expect(screen.getByRole('button', { name: 'Task incomplete' })).toBeTruthy();
  });

  it('keeps task search visible and clearable when the view shrinks to one task', () => {
    const grouping: GridGrouping = {
      isGrouped: false, hideEmptyGroups: false, ready: true, groups: [], visibleGroups: [],
      rowOrders: ['matched', 'incomplete'].map((id) => ({ id, height: 0 })),
    };

    const { rerender } = render(<GridSprintOverview grouping={grouping} />);
    fireEvent.click(screen.getByText('nativeSprint.overview'));
    fireEvent.click(screen.getByText('Visible release'));
    const search = screen.getByRole('searchbox', { name: 'nativeSprint.searchTaskTitles' }) as HTMLInputElement;

    search.focus();
    fireEvent.change(search, { target: { value: 'بدون تطابق' } });
    rerender(<GridSprintOverview grouping={{
      ...grouping, rowOrders: [{ id: 'incomplete', height: 0 }],
    }} />);
    expect(screen.getByRole('searchbox', { name: 'nativeSprint.searchTaskTitles' })).toBe(search);
    expect(document.activeElement).toBe(search);
    expect(search.value).toBe('بدون تطابق');
    expect(screen.queryByRole('button', { name: 'Task incomplete' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'nativeSprint.clearTaskSearch' }));
    expect(search.value).toBe('');
    expect(document.activeElement).toBe(search);
    expect(screen.getByRole('button', { name: 'Task incomplete' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Task matched' })).toBeNull();
  });

  it('orders only visible sprint names numerically in Persian, and keeps backlog after them', async () => {
    mockLocale = 'fa';
    const grouping: GridGrouping = {
      isGrouped: false, hideEmptyGroups: false, ready: true, groups: [], visibleGroups: [],
      rowOrders: ['localization', 'second-persian', 'backlog'].map((id) => ({ id, height: 0 })),
    };

    render(<GridSprintOverview grouping={grouping} />);
    fireEvent.click(screen.getByText('nativeSprint.overview'));
    const order = screen.getByRole('combobox', { name: 'nativeSprint.reviewOrder' });
    const sprintNames = () => screen.getAllByText(/^پکیج [۰-۹]/u).map((node) => node.textContent);

    expect(sprintNames()).toEqual(['پکیج ۱۲', 'پکیج ۲']);
    fireEvent.change(order, { target: { value: 'nameAscending' } });
    expect(sprintNames()).toEqual(['پکیج ۲', 'پکیج ۱۲']);
    expect(screen.queryByText('پکیج ۱۲ پنهان')).toBeNull();
    expect(screen.getByText('nativeSprint.backlog')).toBeTruthy();
    mockCopyText.mockClear().mockResolvedValueOnce(undefined);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'nativeSprint.copyReview' })); });
    const lines = mockCopyText.mock.calls[0][0].split('\n');

    expect(lines[1]).toContain('پکیج ۲');
    expect(lines[2]).toContain('پکیج ۱۲');
    expect(lines[3]).toContain('nativeSprint.backlog');

    fireEvent.change(order, { target: { value: 'nameDescending' } });
    expect(sprintNames()).toEqual(['پکیج ۱۲', 'پکیج ۲']);

    const planned = screen.getByRole('button', { name: 'nativeSprint.reviewModes.planned' });
    const search = screen.getByRole<HTMLInputElement>('searchbox', { name: 'nativeSprint.searchName' });

    fireEvent.click(planned);
    fireEvent.change(order, { target: { value: 'nameAscending' } });
    fireEvent.change(search, { target: { value: 'پکیج ۲' } });
    expect(sprintNames()).toEqual(['پکیج ۲', 'پکیج ۱۲']);
    fireEvent.change(search, { target: { value: 'پکیج ۱۲' } });
    expect(sprintNames()).toEqual(['پکیج ۱۲']);
    fireEvent.click(screen.getByRole('button', { name: 'nativeSprint.resetSprintList' }));
    expect(search.value).toBe('');
    expect(document.activeElement).toBe(search);
    expect((order as HTMLSelectElement).value).toBe('view');
    expect(planned.getAttribute('aria-pressed')).toBe('true');
    expect(sprintNames()).toEqual(['پکیج ۱۲', 'پکیج ۲']);
    expect(screen.queryByText('nativeSprint.backlog')).toBeNull();
    expect(screen.queryByRole('button', { name: 'nativeSprint.resetSprintList' })).toBeNull();
  });

  it('keeps the active sort accessible when the view shrinks to one sprint', () => {
    const grouping: GridGrouping = {
      isGrouped: false, hideEmptyGroups: false, ready: true, groups: [], visibleGroups: [],
      rowOrders: ['localization', 'second-persian', 'backlog'].map((id) => ({ id, height: 0 })),
    };
    const { rerender } = render(<GridSprintOverview grouping={grouping} />);
    fireEvent.click(screen.getByText('nativeSprint.overview'));
    const order = screen.getByRole<HTMLSelectElement>('combobox', { name: 'nativeSprint.reviewOrder' });
    order.focus();
    fireEvent.change(order, { target: { value: 'nameAscending' } });

    rerender(<GridSprintOverview grouping={{
      ...grouping, rowOrders: ['localization', 'backlog'].map((id) => ({ id, height: 0 })),
    }} />);
    expect(screen.getByRole('combobox', { name: 'nativeSprint.reviewOrder' })).toBe(order);
    expect(document.activeElement).toBe(order);
    expect(order.value).toBe('nameAscending');
    expect(screen.queryByText('پکیج ۲')).toBeNull();

    fireEvent.change(order, { target: { value: 'view' } });
    expect(screen.queryByRole('combobox', { name: 'nativeSprint.reviewOrder' })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('searchbox', { name: 'nativeSprint.searchName' }));
    expect(screen.getByText('پکیج ۱۲')).toBeTruthy();
    expect(screen.getByText('nativeSprint.backlog')).toBeTruthy();
  });

  it('counts filtered view tasks per phase without changing totals during sprint-name search', () => {
    mockLocale = 'fa';
    const grouping: GridGrouping = {
      isGrouped: false, hideEmptyGroups: false, ready: true, groups: [], visibleGroups: [],
      rowOrders: ['matched', 'matched', 'active', 'localization', 'backlog'].map((id) => ({ id, height: 0 })),
    };
    const { rerender } = render(<GridSprintOverview grouping={grouping} />);
    fireEvent.click(screen.getByText('nativeSprint.overview'));
    const buttonFor = (phase: string) => screen.getByRole('button', { name: `nativeSprint.reviewModes.${phase}` });
    const countFor = (phase: string) => buttonFor(phase).querySelector('[aria-hidden=true]')?.textContent;

    expect(countFor('all')).toBe('۴');
    for (const phase of ['active', 'planned', 'closed', 'backlog']) {
      expect(countFor(phase)).toBe('۱');
    }
    const closed = buttonFor('closed');
    const description = document.getElementById(closed.getAttribute('aria-describedby') ?? '');

    expect(description?.textContent).toContain('nativeSprint.reviewScopeCount:۱');
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'پکیج' } });
    expect(screen.queryByText('Visible release')).toBeNull();
    expect(countFor('closed')).toBe('۱');
    expect(countFor('all')).toBe('۴');

    rerender(<GridSprintOverview grouping={{
      ...grouping, rowOrders: [{ id: 'localization', height: 0 }],
    }} />);
    expect(countFor('all')).toBe('۱');
    expect(countFor('closed')).toBe('۰');
  });
  it('copies only the filtered sprint summary and reports clipboard rejection', async () => {
    const grouping: GridGrouping = {
      isGrouped: false, hideEmptyGroups: false, ready: true, groups: [], visibleGroups: [],
      rowOrders: ['matched', 'incomplete', 'unsnapshotted', 'active', 'localization', 'backlog'].map((id) => ({ id, height: 0 })),
    };
    render(<GridSprintOverview grouping={grouping} />);
    fireEvent.click(screen.getByText('nativeSprint.overview'));
    fireEvent.click(screen.getByText('nativeSprint.reviewModes.closed'));
    const copy = () => screen.getByRole('button', { name: 'nativeSprint.copyReview' });

    mockCopyText.mockResolvedValueOnce(undefined);
    await act(async () => { fireEvent.click(copy()); });
    const copied = mockCopyText.mock.calls[0][0];

    expect(copied).toContain('Visible release');
    expect(copied).toContain('nativeSprint.taskCount:3');
    expect(copied).toContain('nativeSprint.visibleCompletedAtClose:1');
    expect(copied).toContain('nativeSprint.visibleIncompleteAtClose:1');
    expect(copied).toContain('nativeSprint.visibleUnknownAtClose:1');
    expect(copied).not.toContain('Outside release');
    expect(copied).not.toContain('Active release');
    expect(copied).not.toContain('nativeSprint.backlog');
    expect(copied).not.toContain('Task matched');
    expect(copied).not.toContain('Task incomplete');
    expect(copied).not.toContain('Task unsnapshotted');
    expect(mockToastSuccess).toHaveBeenLastCalledWith('nativeSprint.copyReviewSuccess');

    mockCopyText.mockRejectedValueOnce(new Error('Clipboard denied'));
    await act(async () => { fireEvent.click(copy()); });
    expect(mockToastError).toHaveBeenLastCalledWith('nativeSprint.copyReviewFailed');
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'no matches' } });
    expect(screen.queryByRole('button', { name: 'nativeSprint.copyReview' })).toBeNull();
  });
});
