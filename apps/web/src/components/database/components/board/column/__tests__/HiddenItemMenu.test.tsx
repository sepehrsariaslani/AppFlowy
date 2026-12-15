import { fireEvent, render, screen } from '@testing-library/react';

import { HiddenItemMenu } from '../HiddenItemMenu';

const mockNavigateToRow = jest.fn();
const mockIconClick = jest.fn();

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

jest.mock('@/application/database-yjs', () => ({
  useDatabaseContext: jest.fn(),
  usePrimaryFieldId: () => 'title',
}));

jest.mock('@/components/database/components/field/CardField', () => ({
  CardField: ({ rowId }: { rowId: string }) => (
    <>
      <button type='button' aria-label={`Icon ${rowId}`} onClick={mockIconClick} />
      <span>{rowId}</span>
    </>
  ),
}));

jest.mock('@/components/ui/popover', () => ({
  Popover: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  PopoverTrigger: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  PopoverContent: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

const mockUseDatabaseContext = jest.requireMock('@/application/database-yjs').useDatabaseContext as jest.Mock;
type MenuRows = ReturnType<React.ComponentProps<typeof HiddenItemMenu>['getRows']>;
const getRows = () => [{ id: 'Task A' }, { id: 'Task B' }] as MenuRows;
const renderMenu = () =>
  render(
    <HiddenItemMenu getRows={getRows}>
      <button type='button'>Preview</button>
    </HiddenItemMenu>
  );

beforeEach(() => {
  jest.clearAllMocks();
  mockUseDatabaseContext.mockReturnValue({ navigateToRow: mockNavigateToRow });
});

it('offers a focusable native action named for the selected row', () => {
  renderMenu();

  const open = screen.getByRole('button', { name: /board\.column\.openPreviewRow .*Task B/ });

  open.focus();
  expect(document.activeElement).toBe(open);
  expect(open.tagName).toBe('BUTTON');
  expect(open.getAttribute('type')).toBe('button');
  fireEvent.click(open);
  expect(mockNavigateToRow).toHaveBeenCalledTimes(1);
  expect(mockNavigateToRow).toHaveBeenCalledWith('Task B');
});

it('keeps title clicks and icon actions independent', () => {
  renderMenu();

  fireEvent.click(screen.getByRole('button', { name: 'Icon Task A' }));
  expect(mockIconClick).toHaveBeenCalledTimes(1);
  expect(mockNavigateToRow).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Task A'));
  expect(mockNavigateToRow).toHaveBeenCalledTimes(1);
  expect(mockNavigateToRow).toHaveBeenCalledWith('Task A');
});

it('does not advertise opening a row without an existing navigation callback', () => {
  mockUseDatabaseContext.mockReturnValue({});
  renderMenu();

  expect(screen.queryByRole('button', { name: /board.column.openPreviewRow/ })).toBeNull();
  expect(screen.getByText('Task A')).toBeTruthy();
});
