import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createApi } from 'unsplash-js';

import { Unsplash } from '../Unsplash';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('unsplash-js', () => ({
  createApi: jest.fn(() => ({
    search: { getPhotos: jest.fn() },
    photos: { list: jest.fn(), trackDownload: jest.fn() },
  })),
}));
it('keeps Unsplash available in a self-hosted deployment', async () => {
  const { search, photos } = jest.mocked(createApi).mock.results[0].value;
  const photo = {
    id: 'image-1',
    urls: { thumb: 'https://images.unsplash.com/thumb', full: 'https://images.unsplash.com/full' },
    alt_description: 'A green field',
    links: { download_location: 'https://api.unsplash.com/photos/image-1/download' },
  };

  jest.mocked(photos.list).mockResolvedValue({ response: { results: [photo] } } as never);
  jest.mocked(photos.trackDownload).mockResolvedValue({} as never);
  const onDone = jest.fn();

  render(<Unsplash onDone={onDone} />);

  await waitFor(() => expect(photos.list).toHaveBeenCalledWith({ perPage: 18, page: 1 }, expect.any(Object)));
  expect(search.getPhotos).not.toHaveBeenCalled();
  fireEvent.click(await screen.findByRole('option', { name: 'A green field' }));
  expect(onDone).toHaveBeenCalledWith(photo.urls.full);
  expect(photos.trackDownload).toHaveBeenCalledWith({ downloadLocation: photo.links.download_location });
});
