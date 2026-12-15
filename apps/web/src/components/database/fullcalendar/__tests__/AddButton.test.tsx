import { fireEvent, render, screen } from '@testing-library/react';
import { createInstance } from 'i18next';
import { I18nextProvider } from 'react-i18next';

import { TooltipProvider } from '@/components/ui/tooltip';

import { AddButton } from '../AddButton';

it('names the existing calendar add action with its Persian date', async () => {
  const instance = createInstance();
  const onClick = jest.fn();

  await instance.init({
    lng: 'fa',
    resources: { fa: { translation: jest.requireActual('@/@types/translations/fa.json') } },
  });
  const button = (visible: boolean, date: Date | null) => (
    <I18nextProvider i18n={instance}>
      <TooltipProvider>
        <AddButton visible={visible} date={date} position={{ top: 0, left: 0 }}
          onClick={onClick} onMouseLeave={jest.fn()} />
      </TooltipProvider>
    </I18nextProvider>
  );
  const date = new Date(2026, 2, 21, 12);
  const { rerender } = render(button(true, date));

  const add = screen.getByRole('button', { name: /افزودن رویداد در.*فروردین/ });

  expect(add.getAttribute('type')).toBe('button');
  expect(onClick).not.toHaveBeenCalled();
  fireEvent.click(add);
  expect(onClick).toHaveBeenCalledTimes(1);

  rerender(button(false, date));
  expect(screen.queryByRole('button')).toBeNull();
  rerender(button(true, null));
  expect(screen.queryByRole('button')).toBeNull();
  expect(onClick).toHaveBeenCalledTimes(1);
});
