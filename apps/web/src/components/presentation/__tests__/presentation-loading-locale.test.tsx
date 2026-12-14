import { fireEvent, render, screen } from '@testing-library/react';

import PresentationLoading, { MindMapLoading } from '../PresentationLoading';

jest.mock('react-i18next', () => ({
  ...jest.requireActual('react-i18next'),
  useTranslation: () => ({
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
