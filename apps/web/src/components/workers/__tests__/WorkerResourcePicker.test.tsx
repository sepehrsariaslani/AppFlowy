import { act, fireEvent, render, screen } from '@testing-library/react';

import { agentApi } from '@/components/app/agents/api';

import { WorkerResourcePicker } from '../WorkerResourcePicker';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/components/app/agents/api', () => ({ agentApi: jest.fn() }));

const api = jest.mocked(agentApi);

beforeEach(() => { jest.clearAllMocks(); jest.useFakeTimers(); });
afterEach(() => jest.useRealTimers());

async function runSearch() {
  await act(async () => { jest.advanceTimersByTime(250); });
}

it.each([
  ['database', 'workerPlatform.database', 'Film database'],
  ['page', 'workerPlatform.page', 'Movie page'],
] as const)('searches %s by name and returns the selected resource ID', async (type, label, name) => {
  api.mockResolvedValue([{ id: `${type}-id`, name }]);
  const onChange = jest.fn();

  render(<WorkerResourcePicker workspaceId='workspace' type={type} value='' onChange={onChange} />);

  const search = screen.getByRole('textbox', { name: 'workerPlatform.searchResource' });

  fireEvent.change(search, { target: { value: type === 'database' ? 'Film' : 'Movie' } });

  await runSearch();
  const option = screen.getByRole('option', { name });
  const select = screen.getByRole('combobox', { name: label });

  expect(api).toHaveBeenLastCalledWith('workspace', 'workers/catalog', 'POST', {
    type,
    query: type === 'database' ? 'Film' : 'Movie',
  }, expect.any(AbortSignal));
  fireEvent.change(select, { target: { value: option.getAttribute('value') } });
  expect(onChange).toHaveBeenCalledWith(`${type}-id`);
});

it('ignores a slower result after the search query changes', async () => {
  let resolveOld!: (value: Array<{ id: string; name: string }>) => void;

  api.mockImplementation((_workspace, _path, _method, data) => {
    const query = (data as { query: string }).query;

    if (query === 'Old') return new Promise<Array<{ id: string; name: string }>>((resolve) => { resolveOld = resolve; });
    return Promise.resolve([{ id: 'new-page', name: 'New page' }]);
  });

  render(<WorkerResourcePicker workspaceId='workspace' type='page' value='' onChange={jest.fn()} />);
  const search = screen.getByRole('textbox', { name: 'workerPlatform.searchResource' });

  fireEvent.change(search, { target: { value: 'Old' } });
  await runSearch();
  expect(api).toHaveBeenCalledWith('workspace', 'workers/catalog', 'POST', {
    type: 'page', query: 'Old',
  }, expect.any(AbortSignal));

  fireEvent.change(search, { target: { value: 'New' } });
  await runSearch();
  expect(screen.getByRole('option', { name: 'New page' })).toBeTruthy();
  await act(async () => { resolveOld([{ id: 'old-page', name: 'Old page' }]); });

  expect(screen.queryByRole('option', { name: 'Old page' })).toBeNull();
  expect(screen.getByRole('option', { name: 'New page' })).toBeTruthy();
});
