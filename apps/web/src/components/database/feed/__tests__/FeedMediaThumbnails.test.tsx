import { render, screen } from '@testing-library/react';

import { FileMediaType } from '@/application/database-yjs/cell.type';
import { useAuthenticatedImage } from '@/components/_shared/hooks/useAuthenticatedImage';

import { FeedMediaThumbnails } from '../FeedMediaThumbnails';

jest.mock('@/components/_shared/hooks/useAuthenticatedImage', () => ({ useAuthenticatedImage: jest.fn() }));
jest.mock('@/utils/runtime-config', () => ({ getConfigValue: () => 'https://appflowy.example' }));

it('requests only eligible private image previews among the first two attachments', () => {
  jest.mocked(useAuthenticatedImage).mockReturnValue('blob:preview');
  const url = 'https://appflowy.example/api/file_storage/workspace/v1/blob/page/photo.jpg';

  render(<FeedMediaThumbnails data={[
    { file_type: FileMediaType.Image, url: url.replace('appflowy.example', 'other.example'), name: 'external' },
    { file_type: FileMediaType.Image, url, name: 'project image' },
    { file_type: FileMediaType.Image, url: url.replace('photo.jpg', 'later.jpg'), name: 'later image' },
  ]} />);

  expect(useAuthenticatedImage).toHaveBeenCalledTimes(1);
  expect(useAuthenticatedImage).toHaveBeenCalledWith(url, expect.objectContaining({ fit: 'contain' }));
  expect(screen.getByRole('img', { name: 'project image' }).getAttribute('src')).toBe('blob:preview');
});
