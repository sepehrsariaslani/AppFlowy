import { fireEvent, render, screen } from '@testing-library/react';

import AddGroupColumn from '../AddGroupColumn';

const mockAddOption = jest.fn();
const mockOptions: Array<{ id: string; name: string }> = [];

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/application/database-yjs', () => ({ useSelectFieldOptions: () => mockOptions }));
jest.mock('@/application/database-yjs/dispatch', () => ({ useAddSelectOption: () => mockAddOption }));
jest.mock('@/application/database-yjs/fields/select-option/utils', () => ({ getColorByOption: () => 'green' }));
jest.mock('@/components/ui/tooltip', () => ({
  Tooltip: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  TooltipTrigger: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  TooltipContent: () => null,
}));
jest.mock('@/components/ui/popover', () => ({
  Popover: ({ children, open }: { children: React.ReactNode; open: boolean }) => open ? <>{children}</> : null,
  PopoverTrigger: () => null,
  PopoverContent: ({ children, onKeyDown }: { children: React.ReactNode; onKeyDown: React.KeyboardEventHandler }) =>
    <div onKeyDown={onKeyDown}>{children}</div>,
}));

it('rejects whitespace and composing Enter, and uses the same validated action for click and Enter', () => {
  render(<AddGroupColumn fieldId='status' groupId='board-status' />);
  const open = () => fireEvent.click(screen.getByTestId('board-add-group-button'));
  const input = () => screen.getByTestId('board-add-group-input');
  const submit = () => screen.getByTestId('board-add-group-submit');

  open();
  fireEvent.change(input(), { target: { value: '   ' } });
  expect((submit() as HTMLButtonElement).disabled).toBe(true);
  fireEvent.keyDown(input(), { key: 'Enter', code: 'Enter', which: 13, keyCode: 13 });
  expect(mockAddOption).not.toHaveBeenCalled();
  expect(input()).toBeTruthy();

  fireEvent.change(input(), { target: { value: '  در انتظار بازبینی  ' } });
  fireEvent.keyDown(input(), { key: 'Enter', code: 'Enter', which: 13, keyCode: 13, isComposing: true });
  expect(mockAddOption).not.toHaveBeenCalled();
  fireEvent.keyDown(input(), { key: 'Enter', code: 'Enter', which: 13, keyCode: 13 });
  expect(mockAddOption).toHaveBeenNthCalledWith(1, {
    id: 'در انتظار بازبینی', name: 'در انتظار بازبینی', color: 'green',
  });
  expect(screen.queryByTestId('board-add-group-input')).toBeNull();

  open();
  fireEvent.change(input(), { target: { value: '  آماده  ' } });
  fireEvent.click(submit());
  expect(mockAddOption).toHaveBeenNthCalledWith(2, { id: 'آماده', name: 'آماده', color: 'green' });
  expect(mockAddOption).toHaveBeenCalledTimes(2);
  expect(screen.queryByTestId('board-add-group-input')).toBeNull();
});


it('does not send an existing name with a different storage ID or a reused ID', () => {
  mockAddOption.mockClear();
  mockOptions.push({ id: 'existing-id', name: 'در انتظار' });
  try {
    render(<AddGroupColumn fieldId='status' groupId='board-status' />);
    fireEvent.click(screen.getByTestId('board-add-group-button'));
    const input = screen.getByTestId('board-add-group-input');
    const submit = screen.getByTestId('board-add-group-submit') as HTMLButtonElement;

    for (const value of ['  در انتظار  ', 'existing-id']) {
      fireEvent.change(input, { target: { value } });
      expect(submit.disabled).toBe(true);
      expect(screen.getByRole('status').textContent).toBe('board.column.duplicateColumnName');
      fireEvent.keyDown(input, { key: 'Enter', code: 'Enter', which: 13, keyCode: 13 });
      expect(mockAddOption).not.toHaveBeenCalled();
    }

    fireEvent.change(input, { target: { value: 'آماده' } });
    expect(submit.disabled).toBe(false);
    expect(screen.queryByRole('status')).toBeNull();
    fireEvent.click(submit);
    expect(mockAddOption).toHaveBeenCalledWith({ id: 'آماده', name: 'آماده', color: 'green' });
  } finally {
    mockOptions.length = 0;
  }
});
