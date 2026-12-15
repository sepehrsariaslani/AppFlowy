import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { DatabaseRowDependencies } from '../DatabaseRowDependencies';

const mockNavigate = jest.fn();
const mockUpdateSprintCell = jest.fn();
let mockReadOnly = false;
const mockRows = [{ id: 'current' }, { id: 'prep' }, { id: 'after' }];
let mockSprint: false | 'active' | 'closed' = false;
let mockClosedSnapshot: Record<string, boolean>;
let mockCheckboxValue: unknown;
let mockRowLoaded = true;
let mockFieldType = 4;
let mockSubItems: Record<string, unknown> | undefined;
let mockVisibleRows = mockRows;
let mockSource: 'history' | undefined;

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/application/database-yjs', () => ({
  useDatabaseContext: () => ({ navigateToRow: mockNavigate, dataSource: mockSource ? { type: mockSource } : undefined }),
  usePrimaryFieldId: () => 'title',
  useReadOnly: () => mockReadOnly,
  FieldType: { Checkbox: 4 },
  useCellSelector: ({ rowId, fieldId }: { rowId: string; fieldId: string }) => ({
    data: fieldId === 'done' ? mockCheckboxValue
      : ({ prep: 'Prepare', after: 'Finish', parent: 'Project', child: 'Subtask' } as Record<string, string>)[rowId],
  }),
  useFieldSelector: () => ({ field: { get: () => mockFieldType } }),
  useIsRowLoaded: () => mockRowLoaded,
}));
jest.mock('@/application/database-yjs/dispatch/cell', () => ({
  useUpdateCellDispatch: () => mockUpdateSprintCell,
}));
jest.mock('@/application/database-yjs/row-orders-store', () => ({
  usePublishedRowOrders: () => ({ published: true, rows: mockVisibleRows }),
}));
jest.mock('@/application/database-yjs/hooks/useNativeViewExtra', () => ({
  useNativeViewExtra: (enabled: boolean) => ({
    scope: 'test',
    extra: enabled ? { databaseTaskDependenciesV1: {
      version: 1, prerequisites: { current: ['prep', 'private'], after: ['current'] },
    }, databaseSubItemsV1: mockSubItems, ...(mockSprint ? { databaseSprintsV1: {
      version: 1,
      doneField: 'done',
      sprints: [{
        id: 's1', name: 'December release', phase: mockSprint, start: '2026-12-01', end: '2026-12-04',
        ...(mockSprint === 'closed' ? { closedTotal: 2, closedDone: 1, closedCompletion: mockClosedSnapshot } : {}),
      }],
      assignments: { current: 's1' },
    } } : {}) } : null,
  }),
}));

describe('DatabaseRowDependencies', () => {
  beforeEach(() => {
    mockSource = undefined;
    mockSprint = false;
    mockClosedSnapshot = { current: false, private: true };
    mockCheckboxValue = undefined;
    mockRowLoaded = true;
    mockFieldType = 4;
    mockSubItems = undefined;
    mockVisibleRows = mockRows;
    mockNavigate.mockReset();
    mockReadOnly = false;
    mockUpdateSprintCell.mockReset().mockResolvedValue('written');
  });

  it('navigates to visible prerequisites and dependents, not hidden IDs', () => {
    render(<DatabaseRowDependencies rowId='current' />);

    expect(screen.getByText('nativeTaskDependencies.before').textContent).toBe('nativeTaskDependencies.before');
    expect(screen.getByText('nativeTaskDependencies.after').textContent).toBe('nativeTaskDependencies.after');
    expect(screen.getAllByRole('button')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Prepare' }));
    fireEvent.click(screen.getByRole('button', { name: 'Finish' }));
    expect(mockNavigate.mock.calls).toEqual([['prep'], ['after']]);
  });

  it('shows the assigned sprint in the real project-section component', () => {
    mockSprint = 'active';
    render(<DatabaseRowDependencies rowId='current' />);

    expect(screen.getByText('December release').textContent).toBe('December release');
    expect(screen.getByText('nativeSprint.phase.active').textContent).toBe('nativeSprint.phase.active');
  });

  it('reflects the configured live checkbox, but not an unloaded row or a changed field type', () => {
    mockSprint = 'active';
    const { rerender } = render(<DatabaseRowDependencies rowId='current' />);

    expect(screen.getByText('nativeSprint.unfinished')).toBeTruthy();
    mockCheckboxValue = 'Yes';
    rerender(<DatabaseRowDependencies rowId='current' />);
    expect(screen.getByText('nativeSprint.completed')).toBeTruthy();

    mockRowLoaded = false;
    rerender(<DatabaseRowDependencies rowId='current' />);
    expect(screen.queryByText('nativeSprint.completed')).toBeNull();
    expect(screen.queryByText('nativeSprint.unfinished')).toBeNull();

    mockRowLoaded = true;
    mockFieldType = 0;
    rerender(<DatabaseRowDependencies rowId='current' />);
    expect(screen.queryByText('nativeSprint.completed')).toBeNull();
  });

  it('edits the real checkbox only for an open sprint in an editable view', async () => {
    mockSprint = 'active';
    const { rerender } = render(<DatabaseRowDependencies rowId='current' />);

    fireEvent.click(screen.getByRole('checkbox', { name: 'nativeSprint.toggleCompletion' }));
    expect(mockUpdateSprintCell).toHaveBeenCalledWith('Yes', undefined, { shouldWrite: expect.any(Function) });
    const { shouldWrite } = mockUpdateSprintCell.mock.calls[0][2];

    expect(shouldWrite({ get: () => 'No' })).toBe(true);
    expect(shouldWrite({ get: () => 'Yes' })).toBe(false);
    await waitFor(() => expect((screen.getByRole('checkbox') as HTMLInputElement).disabled).toBe(false));

    mockReadOnly = true;
    rerender(<DatabaseRowDependencies rowId='current' />);
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(shouldWrite({ get: () => 'No' })).toBe(false);
  });

  it('shows the unfinished snapshot only for the visible task in a closed sprint', () => {
    mockSprint = 'closed';
    mockCheckboxValue = 'Yes';
    const { rerender } = render(<DatabaseRowDependencies rowId='current' />);

    expect(screen.getByText('nativeSprint.incompleteAtClose')).toBeTruthy();
    expect(screen.queryByText('nativeSprint.completedAtClose')).toBeNull();
    expect(screen.queryByText('nativeSprint.completed')).toBeNull();
    expect(screen.queryByRole('checkbox')).toBeNull();
    rerender(<DatabaseRowDependencies rowId='private' />);
    expect(screen.queryByText('December release')).toBeNull();
  });

  it('distinguishes an unrecorded close result from the live checkbox and hides it outside the view', () => {
    mockSprint = 'closed';
    mockClosedSnapshot = { private: true };
    mockCheckboxValue = 'Yes';
    const { rerender } = render(<DatabaseRowDependencies rowId='current' />);

    expect(screen.getByText('nativeSprint.unknownAtClose')).toBeTruthy();
    expect(screen.queryByText('nativeSprint.incompleteAtClose')).toBeNull();
    expect(screen.queryByText('nativeSprint.completedAtClose')).toBeNull();
    expect(screen.queryByText('nativeSprint.completed')).toBeNull();
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(mockUpdateSprintCell).not.toHaveBeenCalled();

    mockVisibleRows = mockRows.filter(({ id }) => id !== 'current');
    rerender(<DatabaseRowDependencies rowId='current' />);
    expect(screen.queryByText('nativeSprint.unknownAtClose')).toBeNull();
  });

  it('moves focus from show more to the first newly shown authorized subtask', () => {
    const children = Array.from({ length: 22 }, (_, index) => ({ id: `sub-${index}` }));
    mockVisibleRows = [...mockRows, ...children.slice(0, 21)];
    mockSubItems = {
      version: 1,
      enabled: true,
      parents: Object.fromEntries(children.map(({ id }) => [id, 'current'])),
    };
    render(<DatabaseRowDependencies rowId='current' />);

    const more = screen.getByRole('button', { name: 'nativeTaskDependencies.more' });
    expect(screen.getAllByRole('button', { name: 'nativeTaskDependencies.untitled' })).toHaveLength(20);
    more.focus();
    fireEvent.click(more);

    const visible = screen.getAllByRole('button', { name: 'nativeTaskDependencies.untitled' });
    expect(visible).toHaveLength(21);
    expect(document.activeElement).toBe(visible[20]);
    expect(screen.queryByRole('button', { name: 'nativeTaskDependencies.more' })).toBeNull();
    expect(mockNavigate).not.toHaveBeenCalled();
    fireEvent.click(visible[20]);
    expect(mockNavigate).toHaveBeenCalledWith('sub-20');

    const fewer = screen.getByRole('button', { name: 'nativeTaskDependencies.fewerLinks' });
    expect(fewer.getAttribute('aria-controls')).toBe(more.getAttribute('aria-controls'));
    fewer.focus();
    fireEvent.click(fewer);

    expect(screen.getAllByRole('button', { name: 'nativeTaskDependencies.untitled' })).toHaveLength(20);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'nativeTaskDependencies.more' }));
    expect(screen.queryByRole('button', { name: 'nativeTaskDependencies.fewerLinks' })).toBeNull();
    expect(mockNavigate).toHaveBeenCalledTimes(1);
  });

  it('opens only visible direct parents and children without exposing hidden subtasks', () => {
    mockSubItems = { version: 1, enabled: true, parents: {
      current: 'parent', child: 'current', private: 'current', grandchild: 'child',
    } };
    mockVisibleRows = [...mockRows, { id: 'parent' }, { id: 'child' }, { id: 'grandchild' }];
    const { rerender } = render(<DatabaseRowDependencies rowId='current' />);

    expect(screen.getByText('nativeSubItems.parent')).toBeTruthy();
    expect(screen.getByText('nativeSubItems.children')).toBeTruthy();
    expect(screen.getAllByRole('button')).toHaveLength(4);
    fireEvent.click(screen.getByRole('button', { name: 'Project' }));
    fireEvent.click(screen.getByRole('button', { name: 'Subtask' }));
    expect(mockNavigate.mock.calls).toEqual([['parent'], ['child']]);

    mockVisibleRows = [...mockRows, { id: 'child' }];
    rerender(<DatabaseRowDependencies rowId='current' />);
    expect(screen.queryByText('nativeSubItems.parent')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Project' })).toBeNull();
    expect(screen.getAllByRole('button')).toHaveLength(3);
  });

  it('does not open a live view for historical rows', () => {
    mockSource = 'history';
    render(<DatabaseRowDependencies rowId='current' />);

    expect(screen.queryByRole('button')).toBeNull();
    expect(mockNavigate).not.toHaveBeenCalled();
  });
});
