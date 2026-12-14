import { fireEvent, render, screen } from '@testing-library/react';

import AddGroupColumn from '../AddGroupColumn';

const mockAddOption = jest.fn();

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/application/database-yjs', () => ({ useSelectFieldOptions: () => [] }));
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
