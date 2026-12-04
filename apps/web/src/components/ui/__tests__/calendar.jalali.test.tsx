import { fireEvent, render, screen } from '@testing-library/react';

import { Calendar } from '../calendar';

jest.mock('@/i18n/useAppLocale', () => ({ useAppLocale: () => 'fa-IR-u-ca-persian' }));
jest.mock('react-i18next', () => ({
  ...jest.requireActual('react-i18next'),
  useTranslation: () => ({ t: (key: string) => key }),
}));

it('shows and selects dates in the Jalali month while returning Gregorian Date values', () => {
  const onSelect = jest.fn();
  const selected = new Date(2026, 11, 4, 12);

  render(<Calendar mode='single' selected={selected} onSelect={onSelect} />);

  expect(screen.getByTestId('jalali-calendar')).toBeTruthy();
  expect(screen.getByText('آذر ۱۴۰۵')).toBeTruthy();
  expect(screen.getByRole('button', { name: /آذر ۱۳/ })).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: /آذر ۱۴/ }));
  expect(onSelect).toHaveBeenLastCalledWith(new Date(2026, 11, 5));

  fireEvent.click(screen.getByRole('button', { name: 'calendar.navigation.previousMonth' }));
  expect(screen.getByText('آبان ۱۴۰۵')).toBeTruthy();
});
