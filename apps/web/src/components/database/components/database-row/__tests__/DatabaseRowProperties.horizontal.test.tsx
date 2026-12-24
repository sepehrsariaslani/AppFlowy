import { fireEvent, render, screen } from '@testing-library/react';
import { createContext } from 'react';

import DatabaseRowProperties from '../DatabaseRowProperties';

jest.mock('@/application/database-yjs', () => ({
  isAIFieldType: () => false,
  useDatabaseContext: () => ({}),
  useDatabaseSelector: () => '[]',
  usePrimaryFieldId: () => 'title',
  usePropertiesSelector: () => ({
    properties: [{ id: 'owner', name: 'Owner', type: 0 }],
    hiddenProperties: [{ id: 'status', name: 'Status', type: 0 }],
  }),
  useReadOnly: () => false,
}));
jest.mock('@/application/database-yjs/dispatch', () => ({ useReorderColumnDispatch: () => jest.fn() }));
jest.mock('@/application/database-yjs/related-subtables', () => ({ getRelatedSubtableSnapshot: () => '[]' }));
jest.mock('@/components/app/app.hooks', () => ({ useAIEnabled: () => false }));
jest.mock('@/components/database/components/database-row/DatabaseRowDependencies', () => ({ __esModule: true, DatabaseRowDependencies: () => null }));
jest.mock('@/components/database/components/database-row/RowNewProperty', () => ({
  __esModule: true,
  default: () => <button type='button'>Add property</button>,
}));
jest.mock('@/components/database/components/database-row/RowProperty', () => ({
  __esModule: true,
  default: ({ fieldId }: { fieldId: string }) => <div data-testid={`property-${fieldId}`}>{fieldId}</div>,
}));
jest.mock('@/components/database/components/database-row/RowRelatedSubtables', () => ({ __esModule: true, default: () => null }));
jest.mock('@/components/database/components/database-row/RowSwitchFieldsHidden', () => ({ __esModule: true, default: () => null }));
jest.mock('@/components/database/components/drag-and-drop/useDragContext', () => ({
  DragContext: createContext(null),
  useDragContextValue: () => ({}),
}));
jest.mock('@/components/global-comment/utils', () => ({ getScrollParent: () => null }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

it('uses the explicit horizontal layout and exposes hidden properties and add-property in the menu', () => {
  const { container } = render(<DatabaseRowProperties rowId='row-one' displayMode='horizontal' />);

  expect(container.querySelector('.row-properties')?.className).toContain('flex-wrap');
  expect(screen.getByTestId('property-owner')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'grid.row.moreProperties' }));
  expect(screen.getByTestId('property-status')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Add property' })).toBeTruthy();
});

it('keeps ordinary database row details in the vertical layout by default', () => {
  const { container } = render(<DatabaseRowProperties rowId='row-one' />);

  expect(container.querySelector('.row-properties')?.className).toContain('flex-col');
  expect(screen.getByTestId('property-owner')).toBeTruthy();
  expect(screen.queryByTestId('property-status')).toBeNull();
  expect(screen.queryByRole('button', { name: 'grid.row.moreProperties' })).toBeNull();
});
