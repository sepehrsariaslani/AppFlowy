import { fireEvent, render, screen } from '@testing-library/react';

import { mockResizeObserver } from '@/__mocks__/resizeObserver';
import { useReadOnly } from '@/application/database-yjs';
import DatabaseRowModal from '@/components/database/DatabaseRowModal';

mockResizeObserver();

jest.mock('@/application/database-yjs', () => ({
  useDatabaseContextOptional: jest.fn(() => ({ workspaceId: 'workspace', databasePageId: 'database' })),
  useDatabase: () => undefined,
  useDatabaseView: () => undefined,
  usePrimaryFieldId: () => '',
  useRowDataSelector: () => ({ row: undefined }),
  useRowMetaSelector: () => undefined,
  useReadOnly: jest.fn(),
  useRowOrdersSelector: () => [],
  useNavigateToRow: () => undefined,
}));

jest.mock('@/application/database-yjs/dispatch', () => ({
  useDuplicateRowDispatch: jest.fn(() => jest.fn()),
  useTrashAwareDeleteRowsDispatch: jest.fn(() => jest.fn()),
}));

jest.mock('@/components/database/DatabaseRow', () => ({
  DatabaseRow: ({ rowId }: { rowId: string }) => <div data-testid={`database-row-${rowId}`} />,
}));
jest.mock('@/components/database/print/DatabaseRowPrintAction', () => () => null);
jest.mock('@/components/database/row-peek/RowPeekDocumentActions', () => ({
  RowPeekDocumentActions: ({ children }: { children?: import('react').ReactNode }) => children,
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const mockUseReadOnly = useReadOnly as jest.MockedFunction<typeof useReadOnly>;

describe('DatabaseRowModal readonly actions', () => {
  it('keeps printing and navigation available while removing duplicate and delete controls', async () => {
    mockUseReadOnly.mockReturnValue(true);
    const openPage = jest.fn();

    render(<DatabaseRowModal onOpenChange={jest.fn()} open openPage={openPage} rowId='row-1' />);

    expect(screen.getByTestId('database-row-row-1')).toBeTruthy();
    fireEvent.keyDown(screen.getByTestId('row-detail-more-actions'), { key: 'Enter' });
    expect(await screen.findByTestId('row-detail-print')).toBeTruthy();
    expect(screen.queryByTestId('row-detail-duplicate')).toBeNull();
    expect(screen.queryByTestId('row-detail-delete')).toBeNull();
    expect(screen.getByTestId('row-detail-open-full-page')).toBeTruthy();
  });

  it('keeps the row mutation menu available for editable databases', () => {
    mockUseReadOnly.mockReturnValue(false);

    render(<DatabaseRowModal onOpenChange={jest.fn()} open openPage={jest.fn()} rowId='row-1' />);

    expect(screen.getByTestId('row-detail-open-full-page')).toBeTruthy();
    expect(screen.getByTestId('row-detail-more-actions')).toBeTruthy();
  });
});
