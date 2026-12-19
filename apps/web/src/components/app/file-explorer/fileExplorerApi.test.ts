import axios, { type InternalAxiosRequestConfig } from 'axios';

import { runExplorerOperation } from './fileExplorerApi';

const mockAdapter = jest.fn(async (config: InternalAxiosRequestConfig) => ({
  config, status: 200, statusText: 'OK', headers: {}, data: { code: 0, data: { id: 'file' } },
}));
const mockClient = axios.create({ adapter: mockAdapter });

jest.mock('@/application/services/js-services/http/core', () => ({
  getAxios: () => mockClient,
  executeAPIRequest: async (request: () => Promise<{ data: { data: unknown } }>) => (await request()).data.data,
}));

beforeEach(() => { mockAdapter.mockClear(); });

it('sends the original file bytes, name and folder to the scoped upload endpoint', async () => {
  const file = new File(['سلام'], 'گزارش.txt', { type: 'text/plain' });
  await expect(runExplorerOperation('workspace', { op: 'upload', file, parent_id: 'folder' })).resolves.toEqual({ id: 'file' });
  const config = mockAdapter.mock.calls[0][0];
  expect(config.url).toBe('/api/hambaft-file-explorer/workspace/files');
  expect(config.data).toBe(file);
  expect(config.params).toEqual({ name: 'گزارش.txt', parent_id: 'folder' });
  expect(config.headers.get('Content-Type')).toBe('text/plain');
});

it('rejects oversized files before making a request', async () => {
  const file = new File([], 'large.bin');
  Object.defineProperty(file, 'size', { value: 25 * 1024 * 1024 + 1 });
  await expect(runExplorerOperation('workspace', { op: 'upload', file, parent_id: null })).rejects.toThrow(RangeError);
  expect(mockAdapter).not.toHaveBeenCalled();
});
