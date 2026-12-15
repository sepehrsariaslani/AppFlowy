import { fireEvent, render, screen } from '@testing-library/react';

import PresentationLoading, { MindMapLoading } from '../PresentationLoading';
import SlideCountDropdown from '../SlideCountDropdown';

jest.mock('react-i18next', () => ({
  ...jest.requireActual('react-i18next'),
  useTranslation: () => ({
    i18n: { resolvedLanguage: 'fa' },
    t: (key: string) => {
      const locale = jest.requireActual('@/@types/translations/fa.json');

      return locale.presentationSurface[key.split('.')[1]] as string;
    },
  }),
}));

test('keeps the existing close action available with a Persian label during loading', () => {
  const close = jest.fn();
  const { rerender } = render(<PresentationLoading message='وضعیت بارگیری' onClose={close} />);

  expect(screen.getByRole('status').textContent).toBe('وضعیت بارگیری');
  fireEvent.click(screen.getByRole('button', { name: 'بازگشت به صفحه' }));
  expect(close).toHaveBeenCalledTimes(1);

  rerender(<MindMapLoading onClose={close} />);
  expect(screen.getByRole('status').textContent?.trim()).toBe('در حال بارگیری نقشهٔ ذهنی…');
  const back = screen.getByRole('button', { name: 'بازگشت به صفحه' });

  expect(back.getAttribute('title')).toBe('بستن (Esc)');
  fireEvent.click(back);
  expect(close).toHaveBeenCalledTimes(2);
});

test('labels the custom slide count in Persian without changing the numeric selection', () => {
  const change = jest.fn();
  const { rerender } = render(<SlideCountDropdown disabled={false} maxCount={3} onValueChange={change} />);

  fireEvent.keyDown(screen.getByRole('button', { name: 'تعداد دلخواه' }), { key: 'ArrowDown' });
  expect(screen.getByRole('group', { name: 'تعداد دلخواه اسلایدها' })).toBeTruthy();
  fireEvent.click(screen.getByRole('menuitemradio', { name: '۲' }));
  expect(change).toHaveBeenCalledWith(2);

  rerender(<SlideCountDropdown disabled value={2} maxCount={3} onValueChange={change} />);
  const trigger = screen.getByRole('button', { name: 'تعداد دلخواه · ۲' });
  expect((trigger as HTMLButtonElement).disabled).toBe(true);
  expect(trigger.getAttribute('aria-pressed')).toBe('true');
});
