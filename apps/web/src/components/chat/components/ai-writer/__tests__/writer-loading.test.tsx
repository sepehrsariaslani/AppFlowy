import { fireEvent, render, screen } from '@testing-library/react';
import { createInstance } from 'i18next';
import { I18nextProvider } from 'react-i18next';

import { Loading } from '../loading';

const mockStop = jest.fn();

jest.mock('@/components/chat/writer/context', () => ({
  useWriterContext: () => ({ isApplying: false, isFetching: true, stop: mockStop }),
}));

it('announces writer progress and names the existing stop action in Persian', async () => {
  const instance = createInstance();

  await instance.init({
    lng: 'fa',
    resources: { fa: { translation: jest.requireActual('@/@types/translations/fa.json') } },
  });
  render(
    <I18nextProvider i18n={instance}>
      <Loading />
    </I18nextProvider>
  );

  expect(screen.getByRole('status').textContent).toBe(instance.t('chat.writer.analyzing'));
  const stop = screen.getByRole('button', { name: 'توقف تولید' });

  expect(stop.getAttribute('type')).toBe('button');
  expect(mockStop).not.toHaveBeenCalled();
  fireEvent.click(stop);
  expect(mockStop).toHaveBeenCalledTimes(1);
});
