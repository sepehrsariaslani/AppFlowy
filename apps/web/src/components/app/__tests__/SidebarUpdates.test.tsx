import { fireEvent, render, screen } from '@testing-library/react';

import { SidebarUpdates } from '../SidebarUpdates';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/i18n/useAppLocale', () => ({ useAppLocale: () => 'fa-IR' }));

it('opens the actual release notes with localized Jalali dates', async () => {
  render(<SidebarUpdates />);
  fireEvent.click(screen.getByRole('button', { name: 'questionBubble.whatsNew' }));
  expect(await screen.findByText('questionBubble.updates.timelineBulk')).toBeTruthy();
  expect(screen.getByText('questionBubble.updates.calendarBulk')).toBeTruthy();
  expect(screen.getByText('questionBubble.updates.gridBulk')).toBeTruthy();
  expect(document.querySelector('time')?.getAttribute('datetime')).toBe('2026-12-05');
  expect(document.querySelector('time')?.textContent).toContain('۱۴۰۵');
});
