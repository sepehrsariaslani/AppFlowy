import { fireEvent, render, screen } from '@testing-library/react';

import { createRowSelection, GridRowCheckbox, GridRowSelectionContext, GridSelectionSummary } from '../GridRowSelection';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string, values?: { count?: number }) => `${key}:${values?.count ?? ''}` }),
}));

it('selects separate rows, keeps duplicate representations in sync, and clears the selection', () => {
  const selection = createRowSelection();

  render(
    <GridRowSelectionContext.Provider value={selection}>
      <GridSelectionSummary />
      <GridRowCheckbox rowId='a' />
      <GridRowCheckbox rowId='a' />
      <GridRowCheckbox rowId='b' />
    </GridRowSelectionContext.Provider>
  );
  const boxes = screen.getAllByRole<HTMLInputElement>('checkbox');

  fireEvent.click(boxes[0]);
  expect(boxes[1].checked).toBe(true);
  fireEvent.click(boxes[2]);
  expect(screen.getByRole('status').textContent).toContain('grid.rowSelection.count:2');
  fireEvent.click(screen.getByRole('button'));
  expect(boxes.every((box) => !box.checked)).toBe(true);
  expect(screen.queryByRole('status')).toBeNull();
});

it('removes selection for rows no longer present', () => {
  const selection = createRowSelection();

  selection.toggle('a');
  selection.toggle('b');
  selection.retain(new Set(['b']));
  expect(selection.has('a')).toBe(false);
  expect(selection.has('b')).toBe(true);
});
