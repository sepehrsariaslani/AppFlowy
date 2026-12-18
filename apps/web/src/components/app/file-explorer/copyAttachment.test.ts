import { fetchFile } from '@/utils/download';
import { isAppFlowyFileStorageUrl } from '@/utils/file-storage-url';

import { copyAttachmentToExplorer } from './copyAttachment';
import { runExplorerOperation } from './fileExplorerApi';

jest.mock('@/utils/download', () => ({ fetchFile: jest.fn() }));
jest.mock('@/utils/file-storage-url', () => ({ isAppFlowyFileStorageUrl: jest.fn() }));
jest.mock('./fileExplorerApi', () => ({ runExplorerOperation: jest.fn() }));

beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(isAppFlowyFileStorageUrl).mockReturnValue(true);
});

it('copies an accessible attachment into the current personal root', async () => {
  const blob = new Blob(['hello'], { type: 'text/plain' });
  jest.mocked(fetchFile).mockResolvedValue({
    ok: true, body: null, headers: { get: (name: string) => name === 'content-type' ? 'text/plain' : null },
    blob: async () => blob,
  } as unknown as Response);
  await copyAttachmentToExplorer('workspace', '/api/file_storage/example', 'گزارش.txt');
  const operation = jest.mocked(runExplorerOperation).mock.calls[0][1];
  expect(operation.op).toBe('upload');
  if (operation.op !== 'upload') throw new Error('Expected upload');
  expect(operation.parent_id).toBeNull();
  expect(operation.file.name).toBe('گزارش.txt');
  expect(operation.file.size).toBe(5);
});

it('never fetches external URLs or uploads oversized files', async () => {
  jest.mocked(isAppFlowyFileStorageUrl).mockReturnValue(false);
  await expect(copyAttachmentToExplorer('workspace', 'https://example.com/file', 'file')).rejects.toThrow();
  expect(fetchFile).not.toHaveBeenCalled();
  jest.mocked(isAppFlowyFileStorageUrl).mockReturnValue(true);
  jest.mocked(fetchFile).mockResolvedValue({
    ok: true, headers: { get: () => String(26 * 1024 * 1024) },
  } as unknown as Response);
  await expect(copyAttachmentToExplorer('workspace', '/api/file_storage/example', 'file')).rejects.toThrow(RangeError);
  expect(runExplorerOperation).not.toHaveBeenCalled();
});
