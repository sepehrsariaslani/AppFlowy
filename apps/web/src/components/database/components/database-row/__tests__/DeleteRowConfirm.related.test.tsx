import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { DeleteRowConfirm } from '../DeleteRowConfirm';

const mockUnlink = jest.fn();
const mockDelete = jest.fn();
let mockMode: 'owned' | 'linked' = 'linked';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/application/database-yjs', () => ({ useDatabaseViewLayout: () => undefined }));
jest.mock('@/application/database-yjs/context', () => ({
  useDatabaseContextOptional: () => ({ relatedSubtableRowActions: { mode: mockMode, unlink: mockUnlink } }),
}));
jest.mock('@/application/database-yjs/dispatch', () => ({
  useTrashAwareDeleteRowsDispatch: () => mockDelete,
}));
jest.mock('@/components/_shared/modal/ConfirmModal', () => ({
  ConfirmModal: ({ title, onConfirm }: { title: string; onConfirm: () => void }) =>
    <button onClick={onConfirm}>{title}</button>,
}));

it('unlinks a shared row without deleting the original record', async () => {
  mockMode = 'linked';
  mockUnlink.mockResolvedValue(undefined);
  const close = jest.fn();

  render(<DeleteRowConfirm open rowIds={['child']} onClose={close} />);
  fireEvent.click(screen.getByRole('button', { name: 'relatedSubtables.unlinkRow' }));
  await waitFor(() => expect(close).toHaveBeenCalled());
  expect(mockUnlink).toHaveBeenCalledWith('child');
  expect(mockDelete).not.toHaveBeenCalled();
});

it('deletes an owned row through the trash-aware action', async () => {
  mockMode = 'owned';
  mockDelete.mockResolvedValue(undefined);
  const close = jest.fn();

  render(<DeleteRowConfirm open rowIds={['child']} onClose={close} />);
  fireEvent.click(screen.getByRole('button', { name: 'relatedSubtables.deleteRow' }));
  await waitFor(() => expect(close).toHaveBeenCalled());
  expect(mockDelete).toHaveBeenCalledWith(['child']);
});
