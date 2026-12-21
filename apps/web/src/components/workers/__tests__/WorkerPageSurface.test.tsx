import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { executeAPIVoidRequest } from '@/application/services/js-services/http/core';
import { WorkerPageSurface } from '../WorkerPageSurface';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('sonner', () => ({ toast: { error: jest.fn() } }));
jest.mock('@/application/services/js-services/http/core', () => ({
  executeAPIVoidRequest: jest.fn(), getAxios: jest.fn(),
}));
jest.mock('../WorkerFrame', () => ({ WorkerFrame: () => <div>custom page</div> }));
jest.mock('../WorkerPicker', () => ({ WorkerPicker: ({ onCreated }: { onCreated: (id: string) => Promise<void> }) =>
  <button onClick={() => void onCreated('new-instance').catch(() => undefined)}>install</button> }));

it('recognizes a previously committed installation after a lost response', async () => {
  const loadViewMeta = jest.fn().mockResolvedValue({ view_id:'page', is_locked:false,
    extra:{ hambaft_worker_page_v1:{ instanceId:'new-instance' } } });
  render(<WorkerPageSurface workspaceId='workspace' viewId='page' readOnly={false} canWrite
    loadViewMeta={loadViewMeta}><div>original</div></WorkerPageSurface>);
  fireEvent.click(screen.getByText('workerPlatform.customPage'));
  fireEvent.click(screen.getByRole('button', { name:'button.confirm' }));
  fireEvent.click(screen.getByText('install'));
  await waitFor(() => expect(screen.getByText('custom page')).toBeTruthy());
  expect(executeAPIVoidRequest).not.toHaveBeenCalled();
  jest.restoreAllMocks();
});

it('keeps the document visible when custom page mode is cancelled', () => {
  render(<WorkerPageSurface workspaceId='workspace' viewId='page' readOnly={false} canWrite
    loadViewMeta={jest.fn()}><div>original</div></WorkerPageSurface>);
  fireEvent.click(screen.getByText('workerPlatform.customPage'));
  fireEvent.click(screen.getByRole('button', { name:'button.cancel' }));
  expect(screen.getByText('original')).toBeTruthy();
  expect(screen.queryByText('install')).toBeNull();
});
