import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { TimelineDateJump } from '../TimelineDateJump';

let mockLocale = 'fa-IR-u-ca-persian';
jest.mock('@/i18n/useAppLocale', () => ({ useAppLocale: () => mockLocale }));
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

it('jumps directly from a Persian calendar date and does not roll over invalid days', async () => {
  const onJump = jest.fn();

  render(<TimelineDateJump anchorDate={new Date(2026, 11, 4)} onJump={onJump} />);
  fireEvent.click(screen.getByRole('button', { name: 'timeline.jumpToDate' }));
  const field = await screen.findByRole('textbox', { name: 'timeline.jumpDatePersian' });
  const submit = screen.getByRole('button', { name: 'timeline.jumpDateApply' });

  fireEvent.change(field, { target: { value: '۱۴۰۴/۰۷/۳۱' } });
  fireEvent.click(submit);
  expect(screen.getByRole('alert').textContent).toContain('timeline.jumpDateInvalid');
  expect(document.activeElement).toBe(field);
  expect(onJump).not.toHaveBeenCalled();

  fireEvent.change(field, { target: { value: '۱۴۰۴/۰۱/۰۱' } });
  fireEvent.click(submit);
  expect(onJump).toHaveBeenCalledTimes(1);
  expect(onJump).toHaveBeenCalledWith(new Date(2025, 2, 21));
});

it('explicitly uses the Gregorian calendar when the interface is English', async () => {
  mockLocale = 'en-US';
  try {
    const onJump = jest.fn();

    render(<TimelineDateJump anchorDate={new Date(2026, 11, 4)} onJump={onJump} />);
    fireEvent.click(screen.getByRole('button', { name: 'timeline.jumpToDate' }));
    const field = await screen.findByRole('textbox', { name: 'timeline.jumpDateGregorian' });

    fireEvent.change(field, { target: { value: '2025-03-21' } });
    fireEvent.click(screen.getByRole('button', { name: 'timeline.jumpDateApply' }));
    expect(onJump).toHaveBeenCalledWith(new Date(2025, 2, 21));
  } finally {
    mockLocale = 'fa-IR-u-ca-persian';
  }
});
