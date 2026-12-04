import { fireEvent, render, screen } from '@testing-library/react';

import { DatabaseRowDependencies } from '../DatabaseRowDependencies';

const mockNavigate = jest.fn();
const mockRows = [{ id: 'current' }, { id: 'prep' }, { id: 'after' }];
let mockSource: 'history' | undefined;

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/application/database-yjs', () => ({
  useDatabaseContext: () => ({ navigateToRow: mockNavigate, dataSource: mockSource ? { type: mockSource } : undefined }),
  usePrimaryFieldId: () => 'title',
  useCellSelector: ({ rowId }: { rowId: string }) => ({ data: rowId === 'prep' ? 'Prepare' : 'Finish' }),
  useIsRowLoaded: () => true,
}));
jest.mock('@/application/database-yjs/row-orders-store', () => ({
  usePublishedRowOrders: () => ({ published: true, rows: mockRows }),
}));
jest.mock('@/application/database-yjs/hooks/useNativeViewExtra', () => ({
  useNativeViewExtra: (enabled: boolean) => ({
    scope: 'test',
    extra: enabled ? { databaseTaskDependenciesV1: {
      version: 1, prerequisites: { current: ['prep', 'private'], after: ['current'] },
    } } : null,
  }),
}));

describe('DatabaseRowDependencies', () => {
  beforeEach(() => {
    mockSource = undefined;
    mockNavigate.mockReset();
  });

  it('navigates to visible prerequisites and dependents, not hidden IDs', () => {
    render(<DatabaseRowDependencies rowId='current' />);

    expect(screen.getByText('nativeTaskDependencies.before')).toBeInTheDocument();
    expect(screen.getByText('nativeTaskDependencies.after')).toBeInTheDocument();
    expect(screen.getAllByRole('button')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Prepare' }));
    fireEvent.click(screen.getByRole('button', { name: 'Finish' }));
    expect(mockNavigate.mock.calls).toEqual([['prep'], ['after']]);
  });

  it('does not open a live view for historical rows', () => {
    mockSource = 'history';
    render(<DatabaseRowDependencies rowId='current' />);

    expect(screen.queryByRole('button')).toBeNull();
    expect(mockNavigate).not.toHaveBeenCalled();
  });
});
