import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';

import CardField from '../CardField';

const mockCellRenders = jest.fn();
const mockUpdate = jest.fn();
let mockFieldType = 0;
let mockReadOnly = true;
// A rich text field (`ty` 0) that is not the primary one.
const mockField = { get: (key: string) => (key === 'ty' ? mockFieldType : key === 'name' ? 'Done' : undefined) };
const mockCell = { data: 'Engineering' };

jest.mock('@/application/database-yjs', () => ({
  FieldType: { Checkbox: 5, Media: 14, LastEditedTime: 8, CreatedTime: 9, CreatedBy: 13, LastEditedBy: 12 },
  useCellSelector: () => mockCell,
  useFieldSelector: () => ({ field: mockField, clock: 0 }),
  useReadOnly: () => mockReadOnly,
}));

jest.mock('@/application/database-yjs/dispatch', () => ({
  useUpdateCellDispatch: () => mockUpdate,
}));

jest.mock('@/components/database/components/cell/Cell', () => ({
  CellValue: ({ children }: { children: (cell: typeof mockCell) => React.ReactNode }) => children(mockCell),
  Cell: ({ cell }: { cell?: { data: string } }) => {
    mockCellRenders();
    return <span>{cell?.data}</span>;
  },
}));

jest.mock('@/components/database/components/cell/primary', () => ({
  PrimaryCell: () => null,
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

describe('CardField', () => {
  beforeEach(() => {
    mockUpdate.mockClear();
    mockFieldType = 0;
    mockReadOnly = true;
  });
  it('renders again only when its own props change, not with every render of its card', () => {
    let rerenderCard: () => void = () => undefined;
    let startEditing: () => void = () => undefined;
    const setEditing = jest.fn();

    function Card() {
      const [, setRenders] = useState(0);
      const [editing, setEditingState] = useState(false);

      rerenderCard = () => setRenders((renders) => renders + 1);
      startEditing = () => setEditingState(true);
      return <CardField editing={editing} fieldId='department' rowId='row-1' setEditing={setEditing} />;
    }

    render(<Card />);
    expect(screen.getByText('Engineering')).toBeTruthy();
    const firstRenders = mockCellRenders.mock.calls.length;

    act(() => rerenderCard());
    expect(mockCellRenders).toHaveBeenCalledTimes(firstRenders);

    act(() => startEditing());
    expect(mockCellRenders.mock.calls.length).toBeGreaterThan(firstRenders);
  });

  it('does not toggle a read-only card checkbox even in an editable board', () => {
    mockFieldType = 5;
    mockReadOnly = false;
    const { rerender } = render(<CardField fieldId='done' forceReadOnly rowId='row-1' />);

    fireEvent.click(screen.getByText('Done'));
    expect(mockUpdate).not.toHaveBeenCalled();

    rerender(<CardField fieldId='done' rowId='row-1' />);
    fireEvent.click(screen.getByText('Done'));
    expect(mockUpdate).toHaveBeenCalledTimes(1);
  });
});
