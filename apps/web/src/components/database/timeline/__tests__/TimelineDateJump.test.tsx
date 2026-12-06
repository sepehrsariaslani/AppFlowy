import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { TimelineDateJump } from '../TimelineDateJump';

jest.mock('@/i18n/useAppLocale', () => ({ useAppLocale: () => 'fa-IR-u-ca-persian' }));
jest.mock('react-i18next', () => ({
  ...jest.requireActual('react-i18next'),
  useTranslation: () => ({ t: (key: string) => key }),
}));

beforeAll(() => {
  Object.defineProperty(window, 'ResizeObserver', { configurable: true, value: class {
    observe() { /* no layout in JSDOM */ }
    unobserve() { /* no layout in JSDOM */ }
    disconnect() { /* no layout in JSDOM */ }
  } });
});

it('opens the visible Jalali month and jumps once on selecting a date', async () => {
  const onJump = jest.fn();

  render(<TimelineDateJump anchorDate={new Date(2026, 11, 4, 12)} onJump={onJump} />);
  fireEvent.click(screen.getByRole('button', { name: 'timeline.jumpToDate' }));
  expect(await screen.findByRole('dialog', { name: 'timeline.jumpToDate' })).toBeTruthy();
  expect(screen.getByText('آذر ۱۴۰۵')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /آذر ۱۴/ }));
  expect(onJump).toHaveBeenCalledTimes(1);
  expect(onJump).toHaveBeenCalledWith(new Date(2026, 11, 5));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
});

it('disables opening while an incompatible interaction is active', () => {
  const onJump = jest.fn();

  render(<TimelineDateJump anchorDate={new Date(2026, 11, 4)} disabled onJump={onJump} />);
  const trigger = screen.getByRole('button', { name: 'timeline.jumpToDate' }) as HTMLButtonElement;

  expect(trigger.disabled).toBe(true);
  fireEvent.click(trigger);
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(onJump).not.toHaveBeenCalled();
});
