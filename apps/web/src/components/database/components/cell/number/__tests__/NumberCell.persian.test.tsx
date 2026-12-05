import { render, screen } from '@testing-library/react';

import { NumberCell } from '../NumberCell';

let mockLocale = 'fa-IR';
jest.mock('@/i18n/useAppLocale', () => ({ useAppLocale: () => mockLocale }));
jest.mock('@/components/database/components/cell/Cell.hooks', () => ({ useFieldTypeOption: () => undefined }));
jest.mock('@/application/database-yjs/dispatch', () => ({ useUpdateCellDispatch: () => jest.fn() }));

it('shows stored numbers with Persian digits and leaves English display unchanged', () => {
  const props = { cell: { data: '123456789' }, fieldId: 'n', rowId: 'r' } as React.ComponentProps<typeof NumberCell>;
  const { rerender } = render(<NumberCell {...props} />);

  expect(screen.getByText('۱۲۳۴۵۶۷۸۹')).toBeTruthy();
  mockLocale = 'en-US';
  rerender(<NumberCell {...props} />);
  expect(screen.getByText('123456789')).toBeTruthy();
});
