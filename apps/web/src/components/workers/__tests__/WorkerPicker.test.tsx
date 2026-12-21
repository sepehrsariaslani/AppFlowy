import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { agentApi } from '@/components/app/agents/api';

import { WorkerPicker } from '../WorkerPicker';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/components/app/agents/api', () => ({ agentApi: jest.fn() }));

const api = jest.mocked(agentApi);
const definition = {
  id: 'component-id', name: 'Team dashboard', kind: 'customBlock', current_version: 2,
  manifest: { databases: {}, placements: ['block'] },
};

beforeEach(() => jest.clearAllMocks());

it('explains a failed definition load and retries without showing it as a permission failure', async () => {
  api.mockRejectedValueOnce(new Error('temporary network error')).mockResolvedValueOnce([definition]);

  render(<WorkerPicker open onClose={jest.fn()} workspaceId='workspace' kind='customBlock'
    targetType='page' targetId='page-id' onCreated={jest.fn()} />);

  expect((await screen.findByRole('alert')).textContent).toContain('workerPlatform.definitionsUnavailable');
  const select = screen.getByRole('combobox', { name: 'workerPlatform.component' });

  expect((select as HTMLSelectElement).disabled).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'workerPlatform.retry' }));

  expect(await screen.findByRole('option', { name: 'Team dashboard' })).toBeTruthy();
  await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  expect((select as HTMLSelectElement).disabled).toBe(false);
  expect(api).toHaveBeenCalledTimes(2);
});

it('shows the empty state only after a successful empty response', async () => {
  api.mockResolvedValueOnce([]);

  render(<WorkerPicker open onClose={jest.fn()} workspaceId='workspace' kind='customBlock'
    targetType='page' targetId='page-id' onCreated={jest.fn()} />);

  await waitFor(() => expect(api).toHaveBeenCalledTimes(1));
  expect(await screen.findByText('workerPlatform.noDefinitions')).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.getByRole('combobox', { name: 'workerPlatform.component' }).disabled).toBe(true);
});

it('opens Worker Studio from the empty state and reloads definitions when the tab regains focus', async () => {
  api.mockResolvedValueOnce([]).mockResolvedValueOnce([definition]);
  const opened = jest.spyOn(window, 'open').mockReturnValue({} as Window);

  try {
    render(<WorkerPicker open onClose={jest.fn()} workspaceId='workspace' kind='customBlock'
      targetType='page' targetId='page-id' onCreated={jest.fn()} />);

    const openButton = await screen.findByRole('button', { name: 'workerPlatform.openStudio' });

    fireEvent.click(openButton);
    expect(opened).toHaveBeenCalledWith(
      expect.stringMatching(/\/app\/workspace\?agents=agents&workerStudio=1$/),
      '_blank',
      'noopener,noreferrer'
    );

    fireEvent(window, new Event('focus'));
    expect(await screen.findByRole('option', { name: 'Team dashboard' })).toBeTruthy();
    expect(api).toHaveBeenCalledTimes(2);
  } finally {
    opened.mockRestore();
  }
});

it('shows the permission reason returned by the placement service', async () => {
  api.mockResolvedValueOnce([definition]).mockRejectedValueOnce(Object.assign(new Error('worker_denied'), {
    code: 'worker_denied',
  }));

  render(<WorkerPicker open onClose={jest.fn()} workspaceId='workspace' kind='customBlock'
    targetType='page' targetId='page-id' onCreated={jest.fn()} />);

  fireEvent.change(await screen.findByRole('combobox', { name: 'workerPlatform.component' }), {
    target: { value: definition.id },
  });
  fireEvent.click(screen.getByRole('button', { name: 'workerPlatform.add' }));

  expect((await screen.findByRole('alert')).textContent).toContain('workerPlatform.permissionUnavailable');
});

it('clears a revoked component selection and its stale error after refreshing the list', async () => {
  api.mockResolvedValueOnce([definition]).mockRejectedValueOnce(Object.assign(new Error('worker_denied'), {
    code: 'worker_denied',
  })).mockResolvedValueOnce([]);

  render(<WorkerPicker open onClose={jest.fn()} workspaceId='workspace' kind='customBlock'
    targetType='page' targetId='page-id' onCreated={jest.fn()} />);

  const select = await screen.findByRole('combobox', { name: 'workerPlatform.component' });

  fireEvent.change(select, { target: { value: definition.id } });
  fireEvent.click(screen.getByRole('button', { name: 'workerPlatform.add' }));
  expect((await screen.findByRole('alert')).textContent).toContain('workerPlatform.permissionUnavailable');

  fireEvent(window, new Event('focus'));
  await waitFor(() => {
    expect(api).toHaveBeenCalledTimes(3);
    expect((select as HTMLSelectElement).value).toBe('');
  });
  expect(screen.queryByRole('option', { name: 'Team dashboard' })).toBeNull();
  expect(screen.queryByRole('alert')).toBeNull();
});
