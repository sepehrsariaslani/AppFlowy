import { render, screen } from '@testing-library/react';
import { createApi } from 'unsplash-js';

import { isLocalOnlyMode } from '@/utils/runtime-config';

import { Unsplash } from '../Unsplash';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('unsplash-js', () => ({
  createApi: jest.fn(() => ({
    search: { getPhotos: jest.fn() },
    photos: { list: jest.fn(), trackDownload: jest.fn() },
  })),
}));
jest.mock('@/utils/runtime-config', () => ({ isLocalOnlyMode: jest.fn(() => true) }));

it('explains that remote image search is unavailable and makes no Unsplash requests', () => {
  jest.mocked(isLocalOnlyMode).mockReturnValue(true);
  const { search, photos } = jest.mocked(createApi).mock.results[0].value;

  render(<Unsplash />);

  expect(screen.getByRole('status').textContent).toBe('web.imageBlock.localOnlyUnavailable');
  expect(search.getPhotos).not.toHaveBeenCalled();
  expect(photos.list).not.toHaveBeenCalled();
});
